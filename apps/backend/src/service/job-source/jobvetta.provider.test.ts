import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UnrecoverableError } from "bullmq";

const jobModelMocks = vi.hoisted(() => ({
  find: vi.fn(),
}));

vi.mock("../../models/job.model.js", () => ({
  default: {
    find: jobModelMocks.find,
  },
}));

vi.mock("./jobvetta-quota.service.js", () => ({
  default: {
    consumeRequest: vi.fn().mockResolvedValue(1),
    getRemainingRequests: vi.fn().mockResolvedValue(5),
  },
}));

import JobvettaProvider from "./jobvetta.provider.js";
import JobvettaQuotaService from "./jobvetta-quota.service.js";
import type { JobSearchCriteria } from "../../types/job.interface.js";

const originalApiKey = process.env.JOBVETTA_API_KEY;

const criteria: JobSearchCriteria = {
  targetRoles: ["Backend Developer"],
  preferredLocations: ["Bengaluru"],
  workMode: ["remote", "hybrid"],
  minSalaryLpa: 6,
  experienceYears: 2,
  mandatorySkills: ["Node.js", "Express"],
  preferredSkills: ["PostgreSQL"],
};

const createResponse = (status: number, body: unknown) => {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
};

const createSearchResponse = () =>
  createResponse(200, {
    total: 1,
    jobs: [
      {
        job_id: "job-123",
        title: "Backend Developer",
        company: "Test Company",
        location: "Bengaluru",
        url: "https://example.com/job-123",
      },
    ],
  });

describe("JobvettaProvider", () => {
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

  beforeEach(() => {
    process.env.JOBVETTA_API_KEY = "test-api-key";

    vi.mocked(JobvettaQuotaService.consumeRequest)
      .mockReset()
      .mockResolvedValue(1);
    vi.mocked(JobvettaQuotaService.getRemainingRequests)
      .mockReset()
      .mockResolvedValue(5);

    jobModelMocks.find.mockReset().mockReturnValue({
      select: vi.fn().mockResolvedValue([]),
    });

    fetchMock = vi.fn<typeof fetch>();

    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();

    if (originalApiKey === undefined) {
      delete process.env.JOBVETTA_API_KEY;
    } else {
      process.env.JOBVETTA_API_KEY = originalApiKey;
    }
  });

  describe("search endpoint errors", () => {
    it("should not spend the final request without budget for job details", async () => {
      vi.mocked(JobvettaQuotaService.getRemainingRequests).mockResolvedValueOnce(
        1,
      );

      await expect(
        JobvettaProvider.searchJobs(criteria),
      ).rejects.toBeInstanceOf(UnrecoverableError);

      expect(fetchMock).not.toHaveBeenCalled();
      expect(JobvettaQuotaService.consumeRequest).not.toHaveBeenCalled();
    });

    it("should throw UnrecoverableError for HTTP 429", async () => {
      fetchMock.mockResolvedValueOnce(
        createResponse(429, { error: "Daily limit reached" }),
      );

      await expect(
        JobvettaProvider.searchJobs(criteria),
      ).rejects.toBeInstanceOf(UnrecoverableError);
    });

    it("should throw UnrecoverableError for HTTP 401", async () => {
      fetchMock.mockResolvedValueOnce(
        createResponse(401, { error: "Unauthorized" }),
      );

      await expect(
        JobvettaProvider.searchJobs(criteria),
      ).rejects.toBeInstanceOf(UnrecoverableError);
    });

    it("should throw a normal Error for HTTP 503", async () => {
      fetchMock.mockResolvedValueOnce(
        createResponse(503, { error: "Service unavailable" }),
      );

      await expect(JobvettaProvider.searchJobs(criteria)).rejects.toThrow(
        "Jobvetta search failed: 503",
      );
    });
  });

  describe("job details endpoint errors", () => {
    it("should propagate UnrecoverableError from the details endpoint", async () => {
      fetchMock
        .mockResolvedValueOnce(createSearchResponse())
        .mockResolvedValueOnce(
          createResponse(429, { error: "Daily limit reached" }),
        );

      await expect(
        JobvettaProvider.searchJobs(criteria),
      ).rejects.toBeInstanceOf(UnrecoverableError);
    });

    it("should propagate temporary errors from the details endpoint", async () => {
      fetchMock
        .mockResolvedValueOnce(createSearchResponse())
        .mockResolvedValueOnce(
          createResponse(503, { error: "Service unavailable" }),
        );

      await expect(JobvettaProvider.searchJobs(criteria)).rejects.toThrow(
        "Jobvetta details fetch failed: 503",
      );
    });
  });

  describe("successful discovery", () => {
    it("should return mapped job details", async () => {
      fetchMock
        .mockResolvedValueOnce(createSearchResponse())
        .mockResolvedValueOnce(
          createResponse(200, {
            job_id: "job-123",
            title: "Backend Developer",
            company: "Test Company",
            location: "Bengaluru",
            description: "Node.js backend development",
            work_model: "Remote",
            employment_type: "Full-time",
            skills_required: ["Node.js", "Express"],
            preferred_qualifications: ["PostgreSQL"],
            salary_min: 800000,
            salary_max: 1200000,
            salary_currency: "INR",
            years_experience_numeric: 3,
            url: "https://example.com/job-123",
          }),
        );

      const result = await JobvettaProvider.searchJobs(criteria);

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        title: "Backend Developer",
        company: "Test Company",
        source: "jobvetta",
        externalId: "job-123",
        applicationUrl: "https://example.com/job-123",
        applicationEmail: null,
        experienceMin: 3,
        workMode: ["remote"],
        requiredSkills: ["Node.js", "Express"],
        preferredSkills: ["PostgreSQL"],
        salaryMin: 800000,
        salaryMax: 1200000,
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("uses the employer apply URL when the API plan provides it", async () => {
      fetchMock
        .mockResolvedValueOnce(createSearchResponse())
        .mockResolvedValueOnce(
          createResponse(200, {
            job_id: "job-123",
            title: "Backend Developer",
            company: "Test Company",
            location: "Bengaluru",
            url: "https://www.jobvetta.com/jobs/job-123",
            apply_url: "https://careers.example.com/jobs/job-123",
          }),
        );

      const result = await JobvettaProvider.searchJobs(criteria);

      expect(result[0].applicationUrl).toBe(
        "https://careers.example.com/jobs/job-123",
      );
    });

    it("normalizes a Jobvetta experience range to numeric bounds", async () => {
      fetchMock
        .mockResolvedValueOnce(createSearchResponse())
        .mockResolvedValueOnce(
          createResponse(200, {
            job_id: "job-123",
            title: "Backend Developer",
            company: "Test Company",
            location: "Bengaluru",
            years_experience_numeric: "0-3",
            url: "https://example.com/job-123",
          }),
        );

      const result = await JobvettaProvider.searchJobs(criteria);

      expect(result[0]).toMatchObject({
        experienceMin: 0,
        experienceMax: 3,
      });
    });

    it("parses ISO publication dates without producing Invalid Date", async () => {
      fetchMock
        .mockResolvedValueOnce(createSearchResponse())
        .mockResolvedValueOnce(
          createResponse(200, {
            job_id: "job-123",
            title: "Backend Developer",
            company: "Test Company",
            location: "Bengaluru",
            created_at: "2025-01-03T00:00:00.000Z",
            url: "https://example.com/job-123",
          }),
        );

      const result = await JobvettaProvider.searchJobs(criteria);

      expect(result[0].postedAt?.toISOString()).toBe(
        "2025-01-03T00:00:00.000Z",
      );
    });

    it("ignores unrecognized experience text instead of passing it to MongoDB", async () => {
      fetchMock
        .mockResolvedValueOnce(createSearchResponse())
        .mockResolvedValueOnce(
          createResponse(200, {
            job_id: "job-123",
            title: "Backend Developer",
            company: "Test Company",
            location: "Bengaluru",
            years_experience_numeric: "Entry level",
            url: "https://example.com/job-123",
          }),
        );

      const result = await JobvettaProvider.searchJobs(criteria);

      expect(result[0]).toMatchObject({
        experienceMin: null,
        experienceMax: null,
      });
    });

    it("keeps successful job details when another detail request fails", async () => {
      fetchMock
        .mockResolvedValueOnce(
          createResponse(200, {
            total: 2,
            jobs: [
              {
                job_id: "job-failed",
                title: "Backend Developer",
                company: "Example Corp",
                location: "Bengaluru",
                url: "https://www.jobvetta.com/jobs/job-failed",
              },
              {
                job_id: "job-success",
                title: "Backend Developer",
                company: "Example Corp",
                location: "Bengaluru",
                url: "https://www.jobvetta.com/jobs/job-success",
              },
            ],
          }),
        )
        .mockResolvedValueOnce(
          createResponse(503, { error: "Service unavailable" }),
        )
        .mockResolvedValueOnce(
          createResponse(200, {
            job_id: "job-success",
            title: "Backend Developer",
            company: "Example Corp",
            location: "Bengaluru",
            description: "Node.js backend development",
            url: "https://www.jobvetta.com/jobs/job-success",
          }),
        );
      vi.spyOn(console, "error").mockImplementation(() => undefined);

      const result = await JobvettaProvider.searchJobs(criteria);

      expect(result).toHaveLength(1);
      expect(result[0].externalId).toBe("job-success");
    });

    it("should cap total daily requests at five including job details", async () => {
      fetchMock.mockResolvedValueOnce(
        createResponse(200, {
          total: 5,
          jobs: Array.from({ length: 5 }, (_, index) => ({
            job_id: `job-${index + 1}`,
            title: "Backend Developer",
            company: "Test Company",
            location: "Bengaluru",
            url: `https://example.com/job-${index + 1}`,
          })),
        }),
      );

      for (let index = 0; index < 4; index++) {
        fetchMock.mockResolvedValueOnce(
          createResponse(200, {
            job_id: `job-${index + 1}`,
            title: "Backend Developer",
            company: "Test Company",
            location: "Bengaluru",
            description: "Node.js backend development",
            url: `https://example.com/job-${index + 1}`,
          }),
        );
      }

      const result = await JobvettaProvider.searchJobs(criteria);

      expect(result).toHaveLength(4);
      expect(fetchMock).toHaveBeenCalledTimes(5);
      expect(JobvettaQuotaService.consumeRequest).toHaveBeenCalledTimes(5);
    });

    it("skips detail fetches for jobs already persisted in MongoDB", async () => {
      fetchMock.mockResolvedValueOnce(
        createResponse(200, {
          total: 2,
          jobs: [
            {
              job_id: "job-existing",
              title: "Backend Developer",
              company: "Test Company",
              location: "Bengaluru",
              url: "https://example.com/job-existing",
            },
            {
              job_id: "job-new",
              title: "Node.js Developer",
              company: "New Company",
              location: "Bengaluru",
              url: "https://example.com/job-new",
            },
          ],
        }),
      );
      fetchMock.mockResolvedValueOnce(
        createResponse(200, {
          job_id: "job-new",
          title: "Node.js Developer",
          company: "New Company",
          location: "Bengaluru",
          description: "Node.js role",
          url: "https://example.com/job-new",
        }),
      );
      jobModelMocks.find.mockReturnValueOnce({
        select: vi.fn().mockResolvedValue([{ externalId: "job-existing" }]),
      });

      const result = await JobvettaProvider.searchJobs(criteria);

      expect(result).toHaveLength(1);
      expect(result[0].externalId).toBe("job-new");
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(JobvettaQuotaService.consumeRequest).toHaveBeenCalledTimes(2);
    });
  });
});
