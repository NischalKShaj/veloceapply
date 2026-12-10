import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findOne: vi.fn(),
  findOneAndUpdate: vi.fn(),
  updateMany: vi.fn(),
  applicationUpdateMany: vi.fn(),
}));

vi.mock("../models/job.model.js", () => ({
  default: {
    findOne: mocks.findOne,
    findOneAndUpdate: mocks.findOneAndUpdate,
    updateMany: mocks.updateMany,
  },
}));

vi.mock("../models/application.model.js", () => ({
  default: {
    updateMany: mocks.applicationUpdateMany,
  },
}));

import JobIngestionService, { normalizeApplicationUrl } from "./job.service.js";

const JOB_ID = "6b0408afc847f51faec9a012";
const newApplicationUrl = "https://careers.example.com/jobs/job-123";

const job = {
  title: "Backend Developer",
  company: "Example Corp",
  description: "Backend role",
  location: ["Bengaluru"],
  workMode: ["remote"],
  employmentType: "full-time",
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: null,
  requiredSkills: [],
  preferredSkills: [],
  experienceMin: null,
  experienceMax: null,
  source: "jobvetta",
  externalId: "job-123",
  applicationUrl: newApplicationUrl,
  applicationEmail: null,
  postedAt: null,
};

describe("JobIngestionService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findOne.mockReturnValue({
      select: vi.fn().mockResolvedValue({
        _id: JOB_ID,
      }),
    });
    mocks.findOneAndUpdate.mockResolvedValue({});
    mocks.updateMany.mockResolvedValue({ modifiedCount: 2 });
    mocks.applicationUpdateMany.mockResolvedValue({ modifiedCount: 1 });
  });

  it("refreshes prepared portal application links when the provider adds a direct apply URL", async () => {
    const result = await JobIngestionService.saveJobs([job]);

    expect(mocks.applicationUpdateMany).toHaveBeenCalledWith(
      {
        jobId: JOB_ID,
        method: "external_portal",
        result: "prepared",
      },
      {
        $set: {
          "jobSnapshot.applicationUrl": newApplicationUrl,
        },
      },
    );
    expect(result.updated).toBe(1);
    expect(result.failed).toBe(0);
  });

  it("refreshes prepared links on repeated ingestion to recover missed updates", async () => {
    mocks.findOne.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue({
        _id: JOB_ID,
      }),
    });

    await JobIngestionService.saveJobs([job]);

    expect(mocks.applicationUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({ result: "prepared" }),
      expect.objectContaining({
        $set: {
          "jobSnapshot.applicationUrl": newApplicationUrl,
        },
      }),
    );
  });

  it("does not treat a provider-supplied application email as verified", async () => {
    await JobIngestionService.saveJobs([
      { ...job, applicationEmail: "careers@example.com" },
    ]);

    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        $set: expect.objectContaining({
          applicationEmail: "careers@example.com",
          verifiedApplicationEmail: null,
        }),
      }),
      expect.any(Object),
    );
  });

  it("preserves verification only while the exact application email is unchanged", async () => {
    mocks.findOne.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue({
        _id: JOB_ID,
        verifiedApplicationEmail: "careers@example.com",
      }),
    });

    await JobIngestionService.saveJobs([
      { ...job, applicationEmail: "careers@example.com" },
    ]);

    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        $set: expect.objectContaining({
          verifiedApplicationEmail: "careers@example.com",
        }),
      }),
      expect.any(Object),
    );
  });

  it("clears recipient verification when ingestion changes the email address", async () => {
    mocks.findOne.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue({
        _id: JOB_ID,
        verifiedApplicationEmail: "old@example.com",
      }),
    });

    await JobIngestionService.saveJobs([
      { ...job, applicationEmail: "new@example.com" },
    ]);

    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        $set: expect.objectContaining({
          verifiedApplicationEmail: null,
        }),
      }),
      expect.any(Object),
    );
  });

  it("normalizes tracking parameters and deduplicates cross-source jobs by canonicalUrl", async () => {
    expect(
      normalizeApplicationUrl(
        "https://boards.greenhouse.io/acme/jobs/123/?utm_source=jobvetta&gh_src=abc#apply",
      ),
    ).toBe("https://boards.greenhouse.io/acme/jobs/123");

    mocks.findOne
      .mockReturnValueOnce({
        select: vi.fn().mockResolvedValue(null),
      })
      .mockReturnValueOnce({
        select: vi.fn().mockResolvedValue({
          _id: JOB_ID,
          source: "greenhouse",
          externalId: "acme:123",
          verifiedApplicationEmail: null,
        }),
      });

    const result = await JobIngestionService.saveJobs([
      {
        ...job,
        source: "jobvetta",
        externalId: "jv-999",
        applicationUrl:
          "https://boards.greenhouse.io/acme/jobs/123/?utm_source=jobvetta",
      },
    ]);

    expect(result.updated).toBe(1);
    expect(result.inserted).toBe(0);
    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: JOB_ID },
      expect.objectContaining({
        $set: expect.objectContaining({
          source: "greenhouse",
          externalId: "acme:123",
          canonicalUrl: "https://boards.greenhouse.io/acme/jobs/123",
        }),
      }),
      expect.any(Object),
    );
  });

  it("deactivates stale jobs older than maxAgeDays", async () => {
    const expired = await JobIngestionService.expireStaleJobs(30);
    expect(expired).toBe(2);
    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ isActive: true }),
      { $set: { isActive: false } },
    );
  });
});
