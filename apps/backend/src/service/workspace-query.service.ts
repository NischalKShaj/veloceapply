import mongoose, { type PipelineStage } from "mongoose";

import ApplicationModel from "../models/application.model.js";
import CandidatePreferencesModel from "../models/candidatePreference.model.js";
import JobModel from "../models/job.model.js";
import UserJobMatchModel from "../models/user-job-match.model.js";
import type {
  ApplicationResult,
  BrowserExecutionStatus,
} from "../models/application.model.js";
import type { JobMatchBreakdown } from "../types/job-matching.interface.js";

export interface PageOptions {
  page: number;
  limit: number;
}

export type JobSortBy = "latest" | "match";

export interface JobListFilters extends PageOptions {
  role?: string;
  location?: string;
  minMatchScore?: number;
  status?: ApplicationResult | "unapplied";
  sortBy?: JobSortBy;
}

export interface ApplicationListFilters extends PageOptions {
  status?: ApplicationResult;
  search?: string;
}

export interface ApplicationDetails {
  id: mongoose.Types.ObjectId;
  company: string;
  jobTitle: string;
  jobDescription: string;
  source: string;
  externalId: string;
  applicationUrl: string;
  applicationEmail: string | null;
  applicationEmailType: string | null;
  applicationEmailSource: string | null;
  applicationEmailVerificationStatus: string | null;
  applicationEmailDiscoveredAt: Date | null;
  applicationEmailApprovedAt: Date | null;
  applicationEmailVerified: boolean;
  hasDiscoveredEmailContact: boolean;
  addedAt: Date | null;
  matchScore: number | null;
  method: string;
  status: ApplicationResult;
  browserExecutionStatus: BrowserExecutionStatus;
  browserExecutionMessage: string | null;
  resultMessage: string | null;
  submittedAt: Date | null;
}

export interface JobDetails {
  jobId: mongoose.Types.ObjectId;
  title: string;
  company: string;
  description: string;
  location: string[];
  workMode: ("remote" | "hybrid" | "onsite")[];
  employmentType: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  experienceMin: number | null;
  experienceMax: number | null;
  requiredSkills: string[];
  preferredSkills: string[];
  applicationUrl: string;
  addedAt: Date | null;
  postedAt: Date | null;
  matchScore: number;
  isQualified: boolean;
  breakdown: JobMatchBreakdown;
  matchedRequiredSkills: string[];
  missingRequiredSkills: string[];
  missingPreferredSkills: string[];
  missingCandidateMandatorySkills: string[];
  matchedPreferredSkills: string[];
  application: {
    id: mongoose.Types.ObjectId;
    status: ApplicationResult;
    method: string;
    resultMessage: string | null;
    createdAt: Date;
  } | null;
}

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getIndiaStartOfDay = (date: Date) => {
  const indiaDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

  return new Date(`${indiaDate}T00:00:00+05:30`);
};

class WorkspaceQueryService {
  private getUserObjectId(userId: string) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error("Invalid user ID");
    }

    return new mongoose.Types.ObjectId(userId);
  }

  async listJobs(userId: string, filters: JobListFilters) {
    const userObjectId = this.getUserObjectId(userId);
    const match: Record<string, unknown> = { userId: userObjectId };

    if (filters.minMatchScore !== undefined) {
      match.overallScore = { $gte: filters.minMatchScore };
    }

    const pipeline: PipelineStage[] = [
      { $match: match },
      {
        $lookup: {
          from: JobModel.collection.name,
          localField: "jobId",
          foreignField: "_id",
          as: "job",
        },
      },
      { $unwind: "$job" },
      { $match: { "job.isActive": true } },
    ];

    if (filters.role) {
      pipeline.push({
        $match: {
          "job.title": { $regex: escapeRegex(filters.role), $options: "i" },
        },
      });
    }

    if (filters.location) {
      pipeline.push({
        $match: {
          "job.location": {
            $regex: escapeRegex(filters.location),
            $options: "i",
          },
        },
      });
    }

    pipeline.push({
      $lookup: {
        from: ApplicationModel.collection.name,
        let: { jobId: "$jobId" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$userId", userObjectId] },
                  { $eq: ["$jobId", "$$jobId"] },
                ],
              },
            },
          },
        ],
        as: "application",
      },
    });

    if (filters.status === "unapplied") {
      pipeline.push({ $match: { application: { $eq: [] } } });
    } else if (filters.status) {
      pipeline.push({
        $match: { "application.result": filters.status },
      });
    }

    pipeline.push(
      { $unwind: { path: "$application", preserveNullAndEmptyArrays: true } },
    );

    const sort: Record<string, 1 | -1> = {
      ...(filters.sortBy === "match" ? { overallScore: -1 } : {}),
      matchedAt: -1,
      createdAt: -1,
      "job.discoveredAt": -1,
      "job.postedAt": -1,
      "job._id": -1,
    };

    pipeline.push(
      { $sort: sort },
      {
        $facet: {
          items: [
            { $skip: (filters.page - 1) * filters.limit },
            { $limit: filters.limit },
            {
              $project: {
                _id: 0,
                matchId: "$_id",
                jobId: "$job._id",
                title: "$job.title",
                company: "$job.company",
                description: "$job.description",
                location: "$job.location",
                workMode: "$job.workMode",
                employmentType: "$job.employmentType",
                salaryMin: "$job.salaryMin",
                salaryMax: "$job.salaryMax",
                salaryCurrency: "$job.salaryCurrency",
                requiredSkills: "$job.requiredSkills",
                preferredSkills: "$job.preferredSkills",
                applicationUrl: "$job.applicationUrl",
                addedAt: { $ifNull: ["$matchedAt", "$createdAt"] },
                postedAt: "$job.postedAt",
                matchScore: "$overallScore",
                isQualified: "$isQualified",
                matchedRequiredSkills: "$matchedJobRequiredSkills",
                missingRequiredSkills: "$missingJobRequiredSkills",
                missingPreferredSkills: {
                  $ifNull: ["$missingJobPreferredSkills", []],
                },
                missingCandidateMandatorySkills:
                  "$missingCandidateMandatorySkills",
                matchedPreferredSkills: "$matchedPreferredSkills",
                application: {
                  $cond: [
                    {
                      $ne: [
                        { $ifNull: ["$application._id", null] },
                        null,
                      ],
                    },
                    {
                      id: "$application._id",
                      status: "$application.result",
                      method: "$application.method",
                      resultMessage: "$application.resultMessage",
                      createdAt: "$application.createdAt",
                    },
                    null,
                  ],
                },
              },
            },
          ],
          total: [{ $count: "count" }],
        },
      },
    );

    const [result] = await UserJobMatchModel.aggregate<{
      items: Record<string, unknown>[];
      total: { count: number }[];
    }>(pipeline);

    const total = result?.total[0]?.count ?? 0;

    return {
      items: result?.items ?? [],
      pagination: {
        page: filters.page,
        limit: filters.limit,
        total,
        totalPages: Math.ceil(total / filters.limit),
      },
    };
  }

  async getJobDetails(userId: string, jobId: string) {
    const userObjectId = this.getUserObjectId(userId);
    if (!mongoose.Types.ObjectId.isValid(jobId)) {
      throw new Error("Invalid job ID");
    }

    const jobObjectId = new mongoose.Types.ObjectId(jobId);
    const [job] = await UserJobMatchModel.aggregate<JobDetails>([
      {
        $match: {
          userId: userObjectId,
          jobId: jobObjectId,
        },
      },
      {
        $lookup: {
          from: JobModel.collection.name,
          localField: "jobId",
          foreignField: "_id",
          as: "job",
        },
      },
      { $unwind: "$job" },
      { $match: { "job.isActive": true } },
      {
        $lookup: {
          from: ApplicationModel.collection.name,
          let: { jobId: "$jobId" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$userId", userObjectId] },
                    { $eq: ["$jobId", "$$jobId"] },
                  ],
                },
              },
            },
          ],
          as: "application",
        },
      },
      { $unwind: { path: "$application", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          jobId: "$job._id",
          title: "$job.title",
          company: "$job.company",
          description: "$job.description",
          location: "$job.location",
          workMode: "$job.workMode",
          employmentType: "$job.employmentType",
          salaryMin: "$job.salaryMin",
          salaryMax: "$job.salaryMax",
          salaryCurrency: "$job.salaryCurrency",
          experienceMin: "$job.experienceMin",
          experienceMax: "$job.experienceMax",
          requiredSkills: "$job.requiredSkills",
          preferredSkills: "$job.preferredSkills",
          applicationUrl: "$job.applicationUrl",
          addedAt: { $ifNull: ["$matchedAt", "$createdAt"] },
          postedAt: "$job.postedAt",
          matchScore: "$overallScore",
          isQualified: "$isQualified",
          breakdown: "$breakdown",
          matchedRequiredSkills: "$matchedJobRequiredSkills",
          missingRequiredSkills: "$missingJobRequiredSkills",
          missingPreferredSkills: {
            $ifNull: ["$missingJobPreferredSkills", []],
          },
          missingCandidateMandatorySkills:
            "$missingCandidateMandatorySkills",
          matchedPreferredSkills: "$matchedPreferredSkills",
          application: {
            $cond: [
              {
                $ne: [{ $ifNull: ["$application._id", null] }, null],
              },
              {
                id: "$application._id",
                status: "$application.result",
                method: "$application.method",
                resultMessage: "$application.resultMessage",
                createdAt: "$application.createdAt",
              },
              null,
            ],
          },
        },
      },
    ]);

    return job ?? null;
  }

  async listApplications(userId: string, filters: ApplicationListFilters) {
    const userObjectId = this.getUserObjectId(userId);
    const match: Record<string, unknown> = { userId: userObjectId };

    if (filters.status) {
      match.result = filters.status;
    }
    if (filters.search) {
      const search = { $regex: escapeRegex(filters.search), $options: "i" };
      match.$or = [
        { "jobSnapshot.company": search },
        { "jobSnapshot.title": search },
      ];
    }

    const pipeline: PipelineStage[] = [
      { $match: match },
      {
        $lookup: {
          from: UserJobMatchModel.collection.name,
          localField: "matchId",
          foreignField: "_id",
          as: "match",
        },
      },
      { $unwind: { path: "$match", preserveNullAndEmptyArrays: true } },
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          items: [
            { $skip: (filters.page - 1) * filters.limit },
            { $limit: filters.limit },
            {
              $project: {
                _id: 0,
                id: "$_id",
                company: "$jobSnapshot.company",
                jobTitle: "$jobSnapshot.title",
                addedAt: { $ifNull: ["$createdAt", null] },
                matchScore: { $ifNull: ["$match.overallScore", null] },
                method: 1,
                status: "$result",
                browserExecutionStatus: {
                  $ifNull: ["$browserExecutionStatus", "not_queued"],
                },
                browserExecutionMessage: {
                  $ifNull: ["$browserExecutionMessage", null],
                },
                applicationUrl: "$jobSnapshot.applicationUrl",
                resultMessage: 1,
                submittedAt: 1,
              },
            },
          ],
          total: [{ $count: "count" }],
        },
      },
    ];

    const [result] = await ApplicationModel.aggregate<{
      items: Record<string, unknown>[];
      total: { count: number }[];
    }>(pipeline);

    const total = result?.total[0]?.count ?? 0;

    return {
      items: result?.items ?? [],
      pagination: {
        page: filters.page,
        limit: filters.limit,
        total,
        totalPages: Math.ceil(total / filters.limit),
      },
    };
  }

  async getApplicationDetails(userId: string, applicationId: string) {
    const userObjectId = this.getUserObjectId(userId);
    if (!mongoose.Types.ObjectId.isValid(applicationId)) {
      throw new Error("Invalid application ID");
    }

    const [application] = await ApplicationModel.aggregate<ApplicationDetails>([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(applicationId),
          userId: userObjectId,
        },
      },
      {
        $lookup: {
          from: UserJobMatchModel.collection.name,
          localField: "matchId",
          foreignField: "_id",
          as: "match",
        },
      },
      { $unwind: { path: "$match", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          id: "$_id",
          company: "$jobSnapshot.company",
          jobTitle: "$jobSnapshot.title",
          jobDescription: "$jobSnapshot.description",
          source: "$jobSnapshot.source",
          externalId: "$jobSnapshot.externalId",
          applicationUrl: "$jobSnapshot.applicationUrl",
          applicationEmail: {
            $ifNull: ["$jobSnapshot.applicationEmail", null],
          },
          applicationEmailType: {
            $ifNull: ["$jobSnapshot.applicationEmailType", null],
          },
          applicationEmailSource: {
            $ifNull: ["$jobSnapshot.applicationEmailSource", null],
          },
          applicationEmailVerificationStatus: {
            $ifNull: [
              "$jobSnapshot.applicationEmailVerificationStatus",
              null,
            ],
          },
          applicationEmailDiscoveredAt: {
            $ifNull: ["$jobSnapshot.applicationEmailDiscoveredAt", null],
          },
          applicationEmailApprovedAt: {
            $ifNull: ["$jobSnapshot.applicationEmailApprovedAt", null],
          },
          applicationEmailVerified: {
            $ifNull: ["$jobSnapshot.applicationEmailVerified", false],
          },
          hasDiscoveredEmailContact: {
            $ne: [
              { $ifNull: ["$companyEmailContactId", null] },
              null,
            ],
          },
          addedAt: { $ifNull: ["$createdAt", null] },
          matchScore: { $ifNull: ["$match.overallScore", null] },
          method: 1,
          status: "$result",
          browserExecutionStatus: {
            $ifNull: ["$browserExecutionStatus", "not_queued"],
          },
          browserExecutionMessage: {
            $ifNull: ["$browserExecutionMessage", null],
          },
          resultMessage: 1,
          submittedAt: 1,
        },
      },
    ]);

    return application ?? null;
  }

  async getDashboard(userId: string) {
    const userObjectId = this.getUserObjectId(userId);
    const startOfDay = getIndiaStartOfDay(new Date());

    const [
      jobCountsResult,
      applicationCounts,
      applicationsToday,
      preferences,
    ] = await Promise.all([
      UserJobMatchModel.aggregate<{
        discovered: number;
        matching: number;
      }>([
        { $match: { userId: userObjectId } },
        {
          $lookup: {
            from: JobModel.collection.name,
            localField: "jobId",
            foreignField: "_id",
            as: "job",
          },
        },
        { $unwind: "$job" },
        { $match: { "job.isActive": true } },
        {
          $group: {
            _id: null,
            discovered: { $sum: 1 },
            matching: {
              $sum: { $cond: ["$isQualified", 1, 0] },
            },
          },
        },
      ]),
      ApplicationModel.aggregate<{ _id: ApplicationResult; count: number }>([
        { $match: { userId: userObjectId } },
        { $group: { _id: "$result", count: { $sum: 1 } } },
      ]),
      ApplicationModel.countDocuments({
        userId: userObjectId,
        createdAt: { $gte: startOfDay },
      }),
      CandidatePreferencesModel.findOne({ userId: userObjectId }),
    ]);

    const countByStatus = new Map(
      applicationCounts.map(({ _id, count }) => [_id, count]),
    );

    return {
      jobs: {
        discovered: jobCountsResult[0]?.discovered ?? 0,
        matching: jobCountsResult[0]?.matching ?? 0,
      },
      applications: {
        total: applicationCounts.reduce((sum, item) => sum + item.count, 0),
        inProgress: countByStatus.get("in_progress") ?? 0,
        submitted: countByStatus.get("submitted") ?? 0,
        prepared: countByStatus.get("prepared") ?? 0,
        failed: countByStatus.get("failed") ?? 0,
        today: applicationsToday,
        dailyLimit: preferences?.dailyApplicationLimit ?? 0,
      },
      automation: {
        isActive: preferences?.isActive ?? false,
      },
    };
  }
}

export default new WorkspaceQueryService();
