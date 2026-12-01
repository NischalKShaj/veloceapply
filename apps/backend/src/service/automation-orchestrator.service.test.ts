import { beforeEach, describe, expect, it, vi } from "vitest";

import CandidatePreferencesModel from "../models/candidatePreference.model.js";
import UserJobMatchModel from "../models/user-job-match.model.js";
import ApplicationModel from "../models/application.model.js";
import JobModel from "../models/job.model.js";

import JobDiscoveryService from "./job-discovery.service.js";
import JobMatchingPipelineService from "./job-matching-pipeline.service.js";
import ApplicationSubmissionService from "./application-submission.service.js";

import AutomationOrchestratorService from "./automation-orchestrator.service.js";

vi.mock("../models/candidatePreference.model.js", () => ({
  default: {
    findOne: vi.fn(),
  },
}));

vi.mock("../models/user-job-match.model.js", () => ({
  default: {
    find: vi.fn(),
  },
}));

vi.mock("../models/application.model.js", () => ({
  default: {
    countDocuments: vi.fn(),
    distinct: vi.fn(),
  },
}));

vi.mock("../models/job.model.js", () => ({
  default: {
    distinct: vi.fn(),
  },
}));

vi.mock("./job-discovery.service.js", () => ({
  default: {
    discoverJobs: vi.fn(),
  },
}));

vi.mock("./job-matching-pipeline.service.js", () => ({
  default: {
    matchJobsForUser: vi.fn(),
  },
}));

vi.mock("./application-submission.service.js", () => ({
  default: {
    submitApplication: vi.fn(),
  },
}));

const USER_ID = "6b0408afc847f51faec9a00e";

const preferences = {
  isActive: true,
  dailyApplicationLimit: 5,
  minMatchScore: 75,
};

const createMatch = (id: string) => ({
  _id: { toString: () => id },
});

const mockQualifiedMatches = (matches: ReturnType<typeof createMatch>[]) => {
  vi.mocked(UserJobMatchModel.find).mockReturnValue({
    sort: vi.fn().mockReturnValue({
      limit: vi.fn().mockImplementation(async (limit: number) => {
        return matches.slice(0, limit);
      }),
    }),
  } as never);
};

describe("AutomationOrchestratorService", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(CandidatePreferencesModel.findOne).mockResolvedValue(
      preferences as never,
    );

    vi.mocked(JobDiscoveryService.discoverJobs).mockResolvedValue({
      discovered: 10,
    } as never);

    vi.mocked(JobMatchingPipelineService.matchJobsForUser).mockResolvedValue({
      totalJobsProcessed: 10,
      processedJobIds: ["job-1", "job-2", "job-3", "job-4", "job-5"],
      qualified: 5,
      rejected: 5,
      failed: 0,
    } as never);

    vi.mocked(ApplicationModel.countDocuments).mockResolvedValue(0 as never);

    vi.mocked(ApplicationModel.distinct).mockResolvedValue([] as never);

    vi.mocked(JobModel.distinct).mockResolvedValue([
      "job-1",
      "job-2",
      "job-3",
      "job-4",
      "job-5",
    ] as never);

    vi.mocked(ApplicationSubmissionService.submitApplication).mockResolvedValue(
      {
        success: true,
        result: "prepared",
      } as never,
    );

    mockQualifiedMatches([]);
  });

  it("should process only the remaining daily application limit", async () => {
    vi.mocked(ApplicationModel.countDocuments).mockResolvedValue(3 as never);

    mockQualifiedMatches([
      createMatch("match-1"),
      createMatch("match-2"),
      createMatch("match-3"),
    ]);

    const result = await AutomationOrchestratorService.runAutomation(USER_ID);

    expect(UserJobMatchModel.find).toHaveBeenCalled();

    expect(
      ApplicationSubmissionService.submitApplication,
    ).toHaveBeenCalledTimes(2);

    expect(result.applications.processed).toBe(2);
    expect(result.applications.remainingLimit).toBe(0);
  });

  it("should skip applications when the daily limit is exhausted", async () => {
    vi.mocked(ApplicationModel.countDocuments).mockResolvedValue(5 as never);

    const result = await AutomationOrchestratorService.runAutomation(USER_ID);

    expect(
      ApplicationSubmissionService.submitApplication,
    ).not.toHaveBeenCalled();

    expect(result.applications.processed).toBe(0);
    expect(result.applications.message).toBe("Daily application limit reached");
  });

  it("processes successful matches when another job fails matching", async () => {
    vi.mocked(JobMatchingPipelineService.matchJobsForUser).mockResolvedValue({
      totalJobsProcessed: 10,
      processedJobIds: ["job-1"],
      qualified: 4,
      rejected: 5,
      failed: 1,
    } as never);

    mockQualifiedMatches([createMatch("match-1")]);

    const result = await AutomationOrchestratorService.runAutomation(USER_ID);

    expect(ApplicationModel.countDocuments).toHaveBeenCalled();
    expect(UserJobMatchModel.find).toHaveBeenCalledWith(
      expect.objectContaining({
        jobId: {
          $in: ["job-1"],
          $nin: [],
        },
      }),
    );
    expect(
      ApplicationSubmissionService.submitApplication,
    ).toHaveBeenCalledTimes(1);
    expect(result.matching.failed).toBe(1);
  });

  it("should exclude previously applied and inactive jobs", async () => {
    vi.mocked(ApplicationModel.distinct).mockResolvedValue(["job-1"] as never);

    vi.mocked(JobModel.distinct).mockResolvedValue([
      "job-1",
      "job-2",
      "job-3",
    ] as never);

    mockQualifiedMatches([createMatch("match-2")]);

    await AutomationOrchestratorService.runAutomation(USER_ID);

    const query = vi.mocked(UserJobMatchModel.find).mock.calls[0][0];

    expect(query).toMatchObject({
      userId: USER_ID,
      isQualified: true,
      jobId: {
        $in: ["job-1", "job-2", "job-3"],
        $nin: ["job-1"],
      },
    });

    expect(
      ApplicationSubmissionService.submitApplication,
    ).toHaveBeenCalledTimes(1);
  });
});
