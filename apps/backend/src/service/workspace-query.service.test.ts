import { beforeEach, describe, expect, it, vi } from "vitest";

const modelMocks = vi.hoisted(() => ({
  applicationAggregate: vi.fn(),
  getUsageToday: vi.fn(),
  preferencesFindOne: vi.fn(),
  matchAggregate: vi.fn(),
}));

vi.mock("../models/application.model.js", () => ({
  default: {
    aggregate: modelMocks.applicationAggregate,
    collection: { name: "applications" },
  },
}));

vi.mock("./application-quota.service.js", () => ({
  default: {
    getUsageToday: modelMocks.getUsageToday,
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
    collection: { name: "userjobmatches" },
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

  it("aggregates dashboard counts for the current user's state", async () => {
    modelMocks.matchAggregate.mockResolvedValueOnce([
      { discovered: 25, matching: 4 },
    ]);
    modelMocks.applicationAggregate.mockResolvedValueOnce([
      { _id: "submitted", count: 2 },
      { _id: "prepared", count: 1 },
      { _id: "failed", count: 1 },
    ]);
    modelMocks.getUsageToday.mockResolvedValueOnce(1);
    modelMocks.preferencesFindOne.mockResolvedValueOnce({
      dailyApplicationLimit: 5,
      isActive: true,
    });

    const result = await WorkspaceQueryService.getDashboard(USER_ID);

    expect(result).toEqual({
      jobs: { discovered: 25, matching: 4 },
      applications: {
        total: 4,
        inProgress: 0,
        submitted: 2,
        prepared: 1,
        failed: 1,
        today: 1,
        dailyLimit: 5,
      },
      automation: { isActive: true },
    });
    const jobCountsPipeline = modelMocks.matchAggregate.mock.calls[0][0];
    expect(jobCountsPipeline[0].$match.userId.toString()).toBe(USER_ID);
    expect(jobCountsPipeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ $match: { "job.isActive": true } }),
        expect.objectContaining({
          $group: expect.objectContaining({
            discovered: { $sum: 1 },
            matching: { $sum: { $cond: ["$isQualified", 1, 0] } },
          }),
        }),
      ]),
    );
    expect(modelMocks.applicationAggregate.mock.calls[0][0][0].$match.userId).toBeDefined();
  });
});
