import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnrecoverableError } from "bullmq";

import CandidatePreferencesModel from "../models/candidatePreference.model.js";
import DiscoveryRunModel from "../models/discovery-run.model.js";
import UserJobMatchModel from "../models/user-job-match.model.js";
import ApplicationModel from "../models/application.model.js";
import JobModel from "../models/job.model.js";
import { User } from "../models/user.model.js";

import ApplicationQuotaService from "./application-quota.service.js";
import EmailSubmissionService from "./email-submission.service.js";
import JobDiscoveryService from "./job-discovery.service.js";
import JobIngestionService from "./job.service.js";
import JobMatchingPipelineService from "./job-matching-pipeline.service.js";
import ApplicationSubmissionService from "./application-submission.service.js";

import AutomationOrchestratorService from "./automation-orchestrator.service.js";

vi.mock("../models/candidatePreference.model.js", () => ({
  default: {
    findOne: vi.fn(),
  },
}));

vi.mock("../models/discovery-run.model.js", () => ({
  default: {
    create: vi.fn(),
    updateOne: vi.fn(),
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

vi.mock("../models/user.model.js", () => ({
  User: {
    findById: vi.fn(),
  },
}));

vi.mock("./email-submission.service.js", () => ({
  default: {
    sendDiscoverySummaryEmail: vi.fn(),
  },
}));

vi.mock("./application-quota.service.js", () => ({
  default: {
    getUsageToday: vi.fn(),
  },
}));

vi.mock("./job-discovery.service.js", () => ({
  default: {
    discoverJobs: vi.fn(),
  },
}));

vi.mock("./job.service.js", () => ({
  default: {
    expireStaleJobs: vi.fn(),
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

    vi.mocked(DiscoveryRunModel.create).mockResolvedValue({
      _id: "run-1",
    } as never);
    vi.mocked(DiscoveryRunModel.updateOne).mockResolvedValue({} as never);
    vi.mocked(JobIngestionService.expireStaleJobs).mockResolvedValue(0);

    vi.mocked(JobDiscoveryService.discoverJobs).mockResolvedValue({
      provider: "jobvetta",
      jobsFound: 10,
      ingestion: { totalReceived: 10, inserted: 4, updated: 6, failed: 0 },
      sources: [
        {
          name: "jobvetta",
          status: "succeeded",
          found: 10,
          inserted: 4,
          updated: 6,
          error: null,
        },
      ],
    } as never);

    vi.mocked(JobMatchingPipelineService.matchJobsForUser).mockResolvedValue({
      totalJobsProcessed: 10,
      processedJobIds: ["job-1", "job-2", "job-3", "job-4", "job-5"],
      qualified: 5,
      rejected: 5,
      failed: 0,
    } as never);

    vi.mocked(ApplicationQuotaService.getUsageToday).mockResolvedValue(0);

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

    vi.mocked(User.findById).mockReturnValue({
      select: vi.fn().mockResolvedValue({
        name: "Nischal",
        email: "nischal@example.com",
      }),
    } as never);
    vi.mocked(
      EmailSubmissionService.sendDiscoverySummaryEmail,
    ).mockResolvedValue({ success: true, messageId: "summary-1" } as never);

    mockQualifiedMatches([]);
  });

  it("should process only the remaining daily application limit", async () => {
    vi.mocked(ApplicationQuotaService.getUsageToday).mockResolvedValue(3);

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
    vi.mocked(ApplicationQuotaService.getUsageToday).mockResolvedValue(5);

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

    expect(ApplicationQuotaService.getUsageToday).toHaveBeenCalledWith(USER_ID);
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
      isRejected: { $ne: true },
      jobId: {
        $in: ["job-1", "job-2", "job-3"],
        $nin: ["job-1"],
      },
    });

    expect(
      ApplicationSubmissionService.submitApplication,
    ).toHaveBeenCalledTimes(1);
  });

  it("throws UnrecoverableError immediately when automation is paused", async () => {
    vi.mocked(CandidatePreferencesModel.findOne).mockResolvedValueOnce({
      ...preferences,
      isActive: false,
    } as never);

    await expect(
      AutomationOrchestratorService.runAutomation(USER_ID),
    ).rejects.toBeInstanceOf(UnrecoverableError);

    expect(JobDiscoveryService.discoverJobs).not.toHaveBeenCalled();
  });

  it("stops processing applications if automation is paused mid-run", async () => {
    vi.mocked(CandidatePreferencesModel.findOne)
      .mockResolvedValueOnce(preferences as never)
      .mockResolvedValueOnce(preferences as never)
      .mockResolvedValueOnce({ ...preferences, isActive: false } as never);

    mockQualifiedMatches([createMatch("match-1"), createMatch("match-2")]);

    const result = await AutomationOrchestratorService.runAutomation(USER_ID);

    expect(
      ApplicationSubmissionService.submitApplication,
    ).toHaveBeenCalledTimes(1);
    expect(result.applications.processed).toBe(1);
  });

  it("does not count failed application submissions as processed", async () => {
    vi.mocked(ApplicationSubmissionService.submitApplication).mockRejectedValue(
      new Error("Daily application limit reached"),
    );

    mockQualifiedMatches([createMatch("match-1"), createMatch("match-2")]);

    const result = await AutomationOrchestratorService.runAutomation(USER_ID);

    expect(result.applications.processed).toBe(0);
    expect(result.applications.remainingLimit).toBe(5);
    expect(result.applications.results).toHaveLength(2);
  });

  it("records discovery run telemetry as partial when a source fails", async () => {
    vi.mocked(JobDiscoveryService.discoverJobs).mockResolvedValueOnce({
      provider: "remotive",
      jobsFound: 3,
      ingestion: { totalReceived: 3, inserted: 2, updated: 1, failed: 0 },
      sources: [
        {
          name: "jobvetta",
          status: "failed",
          found: 0,
          inserted: 0,
          updated: 0,
          error: "Quota exhausted",
        },
        {
          name: "remotive",
          status: "succeeded",
          found: 3,
          inserted: 2,
          updated: 1,
          error: null,
        },
      ],
    } as never);

    await AutomationOrchestratorService.runAutomation(USER_ID);

    expect(DiscoveryRunModel.updateOne).toHaveBeenCalledWith(
      { _id: "run-1" },
      {
        $set: expect.objectContaining({
          status: "partial",
          totalFound: 3,
          totalInserted: 2,
          totalUpdated: 1,
          jobsMatched: 5,
        }),
      },
    );
  });

  it("sends a discovery summary email after completing a run and ignores email failures", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(
      EmailSubmissionService.sendDiscoverySummaryEmail,
    ).mockRejectedValueOnce(new Error("SMTP unavailable"));

    const result = await AutomationOrchestratorService.runAutomation(USER_ID);

    expect(
      EmailSubmissionService.sendDiscoverySummaryEmail,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientEmail: "nischal@example.com",
        jobsFound: 10,
        qualifiedCount: 5,
        applicationsPrepared: 0,
      }),
    );
    expect(result.discovery.jobsFound).toBe(10);
  });
});
