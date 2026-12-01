import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findOne: vi.fn(),
  findOneAndUpdate: vi.fn(),
  applicationUpdateMany: vi.fn(),
}));

vi.mock("../models/job.model.js", () => ({
  default: {
    findOne: mocks.findOne,
    findOneAndUpdate: mocks.findOneAndUpdate,
  },
}));

vi.mock("../models/application.model.js", () => ({
  default: {
    updateMany: mocks.applicationUpdateMany,
  },
}));

import JobIngestionService from "./job.service.js";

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
});
