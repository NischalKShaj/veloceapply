import { beforeEach, describe, expect, it, vi } from "vitest";

const modelMocks = vi.hoisted(() => ({
  applicationAggregate: vi.fn(),
  applicationFindOne: vi.fn(),
  applicationFindOneAndUpdate: vi.fn(),
  applicationDeleteOne: vi.fn(),
  getUsageToday: vi.fn(),
  reserveDailySlot: vi.fn(),
  releaseDailySlot: vi.fn(),
  preferencesFindOne: vi.fn(),
  matchAggregate: vi.fn(),
  matchFindOne: vi.fn(),
  matchFindOneAndUpdate: vi.fn(),
  matchUpdateOne: vi.fn(),
  discoveryRunFindOne: vi.fn(),
  getNextRunAt: vi.fn(),
  submitApplication: vi.fn(),
}));

vi.mock("../models/application.model.js", () => ({
  default: {
    aggregate: modelMocks.applicationAggregate,
    findOne: modelMocks.applicationFindOne,
    findOneAndUpdate: modelMocks.applicationFindOneAndUpdate,
    deleteOne: modelMocks.applicationDeleteOne,
    collection: { name: "applications" },
  },
}));

vi.mock("./application-quota.service.js", () => ({
  default: {
    getUsageToday: modelMocks.getUsageToday,
    reserveDailySlot: modelMocks.reserveDailySlot,
    releaseDailySlot: modelMocks.releaseDailySlot,
  },
}));

vi.mock("./application-submission.service.js", () => ({
  default: {
    submitApplication: modelMocks.submitApplication,
  },
}));

vi.mock("../models/company-email-contact.model.js", () => ({
  default: {
    collection: { name: "companyemailcontacts" },
  },
}));

vi.mock("../models/candidatePreference.model.js", () => ({
  default: {
    findOne: modelMocks.preferencesFindOne,
  },
}));

vi.mock("../models/job.model.js", () => ({
  default: {
    collection: { name: "jobs" },
  },
}));

vi.mock("../models/user-job-match.model.js", () => ({
  default: {
    aggregate: modelMocks.matchAggregate,
    findOne: modelMocks.matchFindOne,
    findOneAndUpdate: modelMocks.matchFindOneAndUpdate,
    updateOne: modelMocks.matchUpdateOne,
    collection: { name: "userjobmatches" },
  },
}));

vi.mock("../models/discovery-run.model.js", () => ({
  default: {
    findOne: modelMocks.discoveryRunFindOne,
  },
}));

vi.mock("./automation-scheduler.service.js", () => ({
  DEFAULT_DISCOVERY_INTERVAL_MINUTES: 240,
  default: {
    getNextRunAt: modelMocks.getNextRunAt,
  },
}));

import WorkspaceQueryService from "./workspace-query.service.js";

const USER_ID = "6b0408afc847f51faec9a00e";
const JOB_ID = "6b0408afc847f51faec9a00f";

describe("WorkspaceQueryService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns paginated, filtered jobs scoped to the requesting user", async () => {
    modelMocks.matchAggregate.mockResolvedValueOnce([
      {
        items: [{ jobId: "job-1", matchScore: 82 }],
        total: [{ count: 1 }],
      },
    ]);

    const result = await WorkspaceQueryService.listJobs(USER_ID, {
      page: 2,
      limit: 10,
      role: "Backend Developer",
      location: "Bengaluru",
      minMatchScore: 70,
      status: "unapplied",
    });

    const pipeline = modelMocks.matchAggregate.mock.calls[0][0];
    expect(pipeline[0].$match.userId.toString()).toBe(USER_ID);
    expect(pipeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          $sort: {
            matchedAt: -1,
            createdAt: -1,
            "job.discoveredAt": -1,
            "job.postedAt": -1,
            "job._id": -1,
          },
        }),
        expect.objectContaining({
          $match: { application: { $eq: [] } },
        }),
        expect.objectContaining({
          $facet: expect.objectContaining({
            items: expect.arrayContaining([
              { $skip: 10 },
              { $limit: 10 },
              expect.objectContaining({
                $project: expect.objectContaining({
                  addedAt: { $ifNull: ["$matchedAt", "$createdAt"] },
                  missingPreferredSkills: {
                    $ifNull: ["$missingJobPreferredSkills", []],
                  },
                }),
              }),
            ]),
          }),
        }),
      ]),
    );
    expect(result).toMatchObject({
      items: [{ jobId: "job-1", matchScore: 82 }],
      pagination: { page: 2, limit: 10, total: 1, totalPages: 1 },
    });
  });

  it("sorts jobs by match score when requested", async () => {
    modelMocks.matchAggregate.mockResolvedValueOnce([
      { items: [], total: [] },
    ]);

    await WorkspaceQueryService.listJobs(USER_ID, {
      page: 1,
      limit: 20,
      sortBy: "match",
    });

    const pipeline = modelMocks.matchAggregate.mock.calls[0][0];
    expect(pipeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          $sort: {
            overallScore: -1,
            matchedAt: -1,
            createdAt: -1,
            "job.discoveredAt": -1,
            "job.postedAt": -1,
            "job._id": -1,
          },
        }),
      ]),
    );
  });

  it("returns one user's full job details and match breakdown", async () => {
    modelMocks.matchAggregate.mockResolvedValueOnce([
      {
        jobId: JOB_ID,
        title: "Backend Developer",
        description: "Full job description",
        isQualified: true,
        breakdown: { titleScore: 90, mandatorySkillsScore: 100 },
        applicationUrl: "https://careers.example.com/backend",
      },
    ]);

    const result = await WorkspaceQueryService.getJobDetails(USER_ID, JOB_ID);

    const pipeline = modelMocks.matchAggregate.mock.calls[0][0];
    expect(pipeline[0].$match).toMatchObject({
      userId: expect.objectContaining({ _bsontype: "ObjectId" }),
      jobId: expect.objectContaining({ _bsontype: "ObjectId" }),
    });
    expect(pipeline[0].$match.userId.toString()).toBe(USER_ID);
    expect(pipeline[0].$match.jobId.toString()).toBe(JOB_ID);
    expect(pipeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          $project: expect.objectContaining({
            description: "$job.description",
            addedAt: { $ifNull: ["$matchedAt", "$createdAt"] },
            breakdown: "$breakdown",
            applicationUrl: "$job.applicationUrl",
          }),
        }),
      ]),
    );
    expect(result).toMatchObject({
      title: "Backend Developer",
      description: "Full job description",
      isQualified: true,
      applicationUrl: "https://careers.example.com/backend",
    });
  });

  it("returns only the current user's applications with a requested status", async () => {
    modelMocks.applicationAggregate.mockResolvedValueOnce([
      {
        items: [{ id: "application-1", status: "prepared" }],
        total: [{ count: 1 }],
      },
    ]);

    const result = await WorkspaceQueryService.listApplications(USER_ID, {
      page: 1,
      limit: 20,
      status: "prepared",
      search: "Example.Corp",
    });

    const pipeline = modelMocks.applicationAggregate.mock.calls[0][0];
    expect(pipeline[0].$match).toMatchObject({
      userId: expect.objectContaining({ _bsontype: "ObjectId" }),
      result: "prepared",
      $or: [
        {
          "jobSnapshot.company": {
            $regex: "Example\\.Corp",
            $options: "i",
          },
        },
        {
          "jobSnapshot.title": {
            $regex: "Example\\.Corp",
            $options: "i",
          },
        },
      ],
    });
    expect(pipeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          $facet: expect.objectContaining({
            items: expect.arrayContaining([
              expect.objectContaining({
                $project: expect.objectContaining({
                  addedAt: { $ifNull: ["$createdAt", null] },
                  browserExecutionStatus: {
                    $ifNull: ["$browserExecutionStatus", "not_queued"],
                  },
                  browserExecutionMessage: {
                    $ifNull: ["$browserExecutionMessage", null],
                  },
                }),
              }),
            ]),
          }),
        }),
      ]),
    );
    expect(result.items).toEqual([
      { id: "application-1", status: "prepared" },
    ]);
  });

  it("returns owner-scoped application details with saved job and match data", async () => {
    const applicationId = "6b0408afc847f51faec9a010";
    modelMocks.applicationAggregate.mockResolvedValueOnce([
      {
        id: applicationId,
        jobTitle: "Backend Developer",
        status: "prepared",
      },
    ]);

    const details = await WorkspaceQueryService.getApplicationDetails(
      USER_ID,
      applicationId,
    );

    const pipeline = modelMocks.applicationAggregate.mock.calls[0][0];
    expect(pipeline[0].$match.userId.toString()).toBe(USER_ID);
    expect(pipeline[0].$match._id.toString()).toBe(applicationId);
    expect(pipeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          $project: expect.objectContaining({
            jobDescription: "$jobSnapshot.description",
            addedAt: { $ifNull: ["$createdAt", null] },
            matchScore: { $ifNull: ["$match.overallScore", null] },
            browserExecutionStatus: {
              $ifNull: ["$browserExecutionStatus", "not_queued"],
            },
            browserExecutionMessage: {
              $ifNull: ["$browserExecutionMessage", null],
            },
          }),
        }),
      ]),
    );
    expect(details).toMatchObject({
      jobTitle: "Backend Developer",
      status: "prepared",
    });
  });

  it("aggregates dashboard counts, discovery run status, and next schedule for the current user", async () => {
    const startedAt = new Date("2026-12-11T04:00:00.000Z");
    const finishedAt = new Date("2026-12-11T04:01:30.000Z");
    const nextRunAt = new Date("2026-12-11T04:45:00.000Z");

    modelMocks.matchAggregate.mockResolvedValueOnce([
      {
        discovered: 25,
        discoveredToday: 6,
        matching: 4,
        needsReview: 7,
        notQualified: 12,
        rejected: 2,
      },
    ]);
    modelMocks.applicationAggregate.mockResolvedValueOnce([
      { _id: "submitted", count: 2 },
      { _id: "prepared", count: 1 },
      { _id: "failed", count: 1 },
    ]);
    modelMocks.getUsageToday.mockResolvedValueOnce(1);
    modelMocks.preferencesFindOne.mockResolvedValueOnce({
      dailyApplicationLimit: 5,
      discoveryIntervalMinutes: 240,
      isActive: true,
    });
    modelMocks.discoveryRunFindOne.mockReturnValueOnce({
      sort: vi.fn().mockResolvedValueOnce({
        status: "completed",
        startedAt,
        finishedAt,
        totalFound: 15,
        totalInserted: 6,
        totalUpdated: 9,
        jobsMatched: 4,
        applicationsPrepared: 1,
        errorMessage: null,
        sources: [
          {
            name: "adzuna",
            status: "succeeded",
            found: 10,
            inserted: 4,
            updated: 6,
            error: null,
          },
        ],
      }),
    });
    modelMocks.getNextRunAt.mockResolvedValueOnce(nextRunAt);

    const result = await WorkspaceQueryService.getDashboard(USER_ID);

    expect(result).toEqual({
      jobs: {
        discovered: 25,
        discoveredToday: 6,
        matching: 4,
        needsReview: 7,
        notQualified: 12,
        rejected: 2,
      },
      applications: {
        total: 4,
        inProgress: 0,
        submitted: 2,
        prepared: 1,
        awaitingApproval: 1,
        rejected: 0,
        failed: 1,
        today: 1,
        dailyLimit: 5,
      },
      automation: {
        isActive: true,
        intervalMinutes: 240,
        nextRunAt: nextRunAt.toISOString(),
        lastRun: {
          status: "completed",
          startedAt,
          finishedAt,
          totalFound: 15,
          totalInserted: 6,
          totalUpdated: 9,
          jobsMatched: 4,
          applicationsPrepared: 1,
          errorMessage: null,
          sources: [
            {
              name: "adzuna",
              status: "succeeded",
              found: 10,
              inserted: 4,
              updated: 6,
              error: null,
            },
          ],
        },
      },
    });
    const jobCountsPipeline = modelMocks.matchAggregate.mock.calls[0][0];
    expect(jobCountsPipeline[0].$match.userId.toString()).toBe(USER_ID);
    expect(jobCountsPipeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ $match: { "job.isActive": true } }),
        expect.objectContaining({
          $group: expect.objectContaining({
            discovered: { $sum: 1 },
          }),
        }),
      ]),
    );
    expect(modelMocks.applicationAggregate.mock.calls[0][0][0].$match.userId).toBeDefined();
  });

  it("filters jobs by match classification including rejected when requested", async () => {
    modelMocks.matchAggregate.mockResolvedValueOnce([
      { items: [], total: [] },
    ]);

    await WorkspaceQueryService.listJobs(USER_ID, {
      page: 1,
      limit: 20,
      classification: "needs_review",
    });

    const pipeline = modelMocks.matchAggregate.mock.calls[0][0];
    expect(pipeline[0].$match.classification).toBe("needs_review");
    expect(pipeline[0].$match.isRejected).toEqual({ $ne: true });

    modelMocks.matchAggregate.mockResolvedValueOnce([
      { items: [], total: [] },
    ]);

    await WorkspaceQueryService.listJobs(USER_ID, {
      page: 1,
      limit: 20,
      classification: "rejected",
    });

    const rejectedPipeline = modelMocks.matchAggregate.mock.calls[1][0];
    expect(rejectedPipeline[0].$match.isRejected).toBe(true);
  });

  it("rejects a found job manually unless an application is already submitted or in progress", async () => {
    const rejectedAt = new Date("2026-12-11T05:30:00.000Z");
    modelMocks.applicationFindOne.mockResolvedValueOnce(null);
    modelMocks.matchFindOneAndUpdate.mockResolvedValueOnce({ rejectedAt });

    await expect(
      WorkspaceQueryService.rejectJob(USER_ID, JOB_ID),
    ).resolves.toEqual({
      status: "rejected",
      jobId: JOB_ID,
      rejectedAt,
    });

    modelMocks.applicationFindOne.mockResolvedValueOnce({
      result: "submitted",
    });

    await expect(
      WorkspaceQueryService.rejectJob(USER_ID, JOB_ID),
    ).resolves.toEqual({
      status: "conflict",
      currentStatus: "submitted",
    });
  });

  it("rejects a prepared application, releases its daily quota slot, and marks the job match rejected", async () => {
    const applicationId = "6b0408afc847f51faec9a010";
    modelMocks.applicationFindOne.mockResolvedValueOnce({
      _id: applicationId,
      userId: USER_ID,
      jobId: JOB_ID,
      result: "prepared",
      browserExecutionStatus: "not_queued",
      dailyLimitReservationDate: "2026-12-11",
    });
    modelMocks.applicationFindOneAndUpdate.mockResolvedValueOnce({
      _id: applicationId,
      jobId: JOB_ID,
      result: "rejected",
    });
    modelMocks.releaseDailySlot.mockResolvedValueOnce(undefined);
    modelMocks.matchUpdateOne.mockResolvedValueOnce({ modifiedCount: 1 });

    await expect(
      WorkspaceQueryService.rejectApplication(USER_ID, applicationId),
    ).resolves.toEqual({
      status: "rejected",
      applicationId,
      jobId: JOB_ID,
    });

    expect(modelMocks.releaseDailySlot).toHaveBeenCalledWith(USER_ID, {
      dateKey: "2026-12-11",
    });
    expect(modelMocks.matchUpdateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: expect.anything(),
        jobId: JOB_ID,
      }),
      {
        $set: {
          isRejected: true,
          rejectedAt: expect.any(Date),
        },
      },
    );
  });

  it("prepares an application manually for a non-rejected job (including needs_review)", async () => {
    const matchId = "6b0408afc847f51faec9a020";
    const applicationId = "6b0408afc847f51faec9a021";
    modelMocks.matchFindOne.mockResolvedValueOnce({
      _id: matchId,
      isRejected: false,
    });
    modelMocks.applicationFindOne.mockResolvedValueOnce(null);
    modelMocks.submitApplication.mockResolvedValueOnce({
      success: true,
      result: "prepared",
      applicationId,
    });

    await expect(
      WorkspaceQueryService.prepareJobApplication(USER_ID, JOB_ID),
    ).resolves.toEqual({
      status: "prepared",
      jobId: JOB_ID,
      applicationId,
    });

    expect(modelMocks.submitApplication).toHaveBeenCalledWith(
      USER_ID,
      matchId,
      {
        source: "manual",
        allowUnqualified: true,
        prepareOnly: true,
      },
    );
  });

  it("restores a rejected job and cleans up an unsent rejected application", async () => {
    modelMocks.matchFindOneAndUpdate.mockResolvedValueOnce({
      _id: "match-1",
      isRejected: false,
    });
    modelMocks.applicationDeleteOne.mockResolvedValueOnce({ deletedCount: 1 });

    await expect(
      WorkspaceQueryService.restoreJob(USER_ID, JOB_ID),
    ).resolves.toEqual({
      status: "restored",
      jobId: JOB_ID,
    });

    expect(modelMocks.applicationDeleteOne).toHaveBeenCalledWith(
      expect.objectContaining({
        result: "rejected",
      }),
    );
  });

  it("restores a rejected application after reserving a daily slot", async () => {
    const applicationId = "6b0408afc847f51faec9a010";
    modelMocks.applicationFindOne.mockResolvedValueOnce({
      _id: applicationId,
      jobId: JOB_ID,
      result: "rejected",
    });
    modelMocks.preferencesFindOne.mockResolvedValueOnce({
      dailyApplicationLimit: 5,
    });
    modelMocks.reserveDailySlot.mockResolvedValueOnce({
      dateKey: "2026-12-11",
    });
    modelMocks.applicationFindOneAndUpdate.mockResolvedValueOnce({
      _id: applicationId,
      jobId: JOB_ID,
      result: "prepared",
    });
    modelMocks.matchUpdateOne.mockResolvedValueOnce({ modifiedCount: 1 });

    await expect(
      WorkspaceQueryService.restoreApplication(USER_ID, applicationId),
    ).resolves.toEqual({
      status: "restored",
      applicationId,
      jobId: JOB_ID,
      applicationStatus: "prepared",
    });
  });
});
