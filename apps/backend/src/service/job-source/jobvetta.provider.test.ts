import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UnrecoverableError } from "bullmq";

vi.mock("./jobvetta-quota.service.js", () => ({
  default: {
    consumeRequest: vi.fn().mockResolvedValue(1),
  },
}));

import JobvettaProvider from "./jobvetta.provider.js";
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
        workMode: ["remote"],
        requiredSkills: ["Node.js", "Express"],
        preferredSkills: ["PostgreSQL"],
        salaryMin: 800000,
        salaryMax: 1200000,
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});
