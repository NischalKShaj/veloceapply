import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  matchFindOne: vi.fn(),
  jobFindById: vi.fn(),
  resumeFindOne: vi.fn(),
}));

vi.mock("../models/user-job-match.model.js", () => ({
  default: { findOne: mocks.matchFindOne },
}));

vi.mock("../models/job.model.js", () => ({
  default: { findById: mocks.jobFindById },
}));

vi.mock("../models/resume.model.js", () => ({
  default: { findOne: mocks.resumeFindOne },
}));

vi.mock("./cloudinary.service.js", () => ({
  default: { downloadResume: vi.fn() },
}));

import ApplicationService from "./application.service.js";

const USER_ID = "6b0408afc847f51faec9a00e";
const MATCH_ID = "6b0408afc847f51faec9a011";

describe("ApplicationService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.matchFindOne.mockResolvedValue({
      _id: MATCH_ID,
      jobId: "6b0408afc847f51faec9a012",
      userId: USER_ID,
      isQualified: true,
      overallScore: 82,
    });
    mocks.jobFindById.mockResolvedValue({
      _id: "6b0408afc847f51faec9a012",
      isActive: true,
      title: "Backend Developer",
      company: "Example Corp",
      description: "Backend role",
      applicationUrl: "https://careers.example.com/backend",
      applicationEmail: "careers@example.com",
      source: "jobvetta",
      externalId: "job-1",
    });
    mocks.resumeFindOne.mockResolvedValue(null);
  });

  it("allows submission processing to record an attempt without a resume", async () => {
    const application = await ApplicationService.prepareApplication(
      USER_ID,
      MATCH_ID,
      { allowMissingResume: true },
    );

    expect(application.resume).toBeNull();
    expect(application.applicant).toBeNull();
  });

  it("continues to reject missing resumes for callers requiring a resume", async () => {
    await expect(
      ApplicationService.prepareApplication(USER_ID, MATCH_ID),
    ).rejects.toThrow("Please upload your resume before applying");
  });
});
