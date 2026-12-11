import mongoose, { type PipelineStage } from "mongoose";

import ApplicationModel, {
  type ApplicationDocument,
  type ApplicationResult,
  type BrowserExecutionStatus,
} from "../models/application.model.js";
import CandidatePreferencesModel from "../models/candidatePreference.model.js";
import CompanyEmailContactModel from "../models/company-email-contact.model.js";
import DiscoveryRunModel, {
  type DiscoverySourceSummary,
} from "../models/discovery-run.model.js";
import JobModel from "../models/job.model.js";
import UserJobMatchModel from "../models/user-job-match.model.js";
import ApplicationQuotaService from "./application-quota.service.js";
import ApplicationSubmissionService from "./application-submission.service.js";
import AutomationSchedulerService, {
  DEFAULT_DISCOVERY_INTERVAL_MINUTES,
} from "./automation-scheduler.service.js";
import type {
  JobMatchBreakdown,
  MatchClassification,
} from "../types/job-matching.interface.js";

export interface PageOptions {
  page: number;
  limit: number;
}

export type JobSortBy = "latest" | "match";

export type JobClassificationFilter = MatchClassification | "rejected";

export interface JobListFilters extends PageOptions {
  role?: string;
  location?: string;
  minMatchScore?: number;
  status?: ApplicationResult | "unapplied";
  classification?: JobClassificationFilter;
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
  officialWebsite: string | null;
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
  source: string;
  addedAt: Date | null;
  postedAt: Date | null;
  matchScore: number;
  isQualified: boolean;
  classification: MatchClassification;
  reasons: string[];
  isRejected: boolean;
  rejectedAt: Date | null;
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

const getIndiaDayStart = (date: Date = new Date()) => {
  const dateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

  return new Date(`${dateKey}T00:00:00+05:30`);
};

const classificationExpression = {
  $ifNull: [
    "$classification",
    { $cond: ["$isQualified", "qualified", "not_qualified"] },
  ],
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
    if (filters.classification === "rejected") {
      match.isRejected = true;
    } else {
      match.isRejected = { $ne: true };
      if (filters.classification === "qualified") {
        match.$or = [
          { classification: "qualified" },
          { classification: { $exists: false }, isQualified: true },
        ];
      } else if (filters.classification === "needs_review") {
        match.classification = "needs_review";
      } else if (filters.classification === "not_qualified") {
        match.$or = [
          { classification: "not_qualified" },
          { classification: { $exists: false }, isQualified: false },
        ];
      }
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
                source: "$job.source",
                addedAt: { $ifNull: ["$matchedAt", "$createdAt"] },
                postedAt: "$job.postedAt",
                matchScore: "$overallScore",
                isQualified: "$isQualified",
                classification: classificationExpression,
                reasons: { $ifNull: ["$reasons", []] },
                isRejected: { $ifNull: ["$isRejected", false] },
                rejectedAt: { $ifNull: ["$rejectedAt", null] },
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
          source: "$job.source",
          addedAt: { $ifNull: ["$matchedAt", "$createdAt"] },
          postedAt: "$job.postedAt",
          matchScore: "$overallScore",
          isQualified: "$isQualified",
          classification: classificationExpression,
          reasons: { $ifNull: ["$reasons", []] },
          isRejected: { $ifNull: ["$isRejected", false] },
          rejectedAt: { $ifNull: ["$rejectedAt", null] },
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

  private async markApplicationAsRejected(
    application: ApplicationDocument,
  ) {
    const updated = await ApplicationModel.findOneAndUpdate(
      {
        _id: application._id,
        userId: application.userId,
        result: { $in: ["prepared", "failed"] },
        browserExecutionStatus: { $nin: ["queued", "running", "submitted"] },
      },
      {
        $set: {
          result: "rejected",
          resultMessage: "Rejected manually by the user.",
          dailyLimitReservationDate: null,
        },
      },
      { returnDocument: "after" },
    );

    if (updated && application.dailyLimitReservationDate) {
      await ApplicationQuotaService.releaseDailySlot(
        application.userId.toString(),
        { dateKey: application.dailyLimitReservationDate },
      ).catch(() => {});
    }

    return updated;
  }

  async rejectJob(userId: string, jobId: string) {
    const userObjectId = this.getUserObjectId(userId);
    if (!mongoose.Types.ObjectId.isValid(jobId)) {
      throw new Error("Invalid job ID");
    }

    const jobObjectId = new mongoose.Types.ObjectId(jobId);
    const existingApplication = await ApplicationModel.findOne({
      userId: userObjectId,
      jobId: jobObjectId,
    });

    if (
      existingApplication &&
      (existingApplication.result === "submitted" ||
        existingApplication.result === "in_progress" ||
        existingApplication.browserExecutionStatus === "queued" ||
        existingApplication.browserExecutionStatus === "running" ||
        existingApplication.browserExecutionStatus === "submitted")
    ) {
      return {
        status: "conflict" as const,
        currentStatus: existingApplication.result,
      };
    }

    const rejectedAt = new Date();
    const match = await UserJobMatchModel.findOneAndUpdate(
      {
        userId: userObjectId,
        jobId: jobObjectId,
      },
      {
        $set: {
          isRejected: true,
          rejectedAt,
        },
      },
      { returnDocument: "after" },
    );

    if (!match) {
      return { status: "not_found" as const };
    }

    if (
      existingApplication &&
      (existingApplication.result === "prepared" ||
        existingApplication.result === "failed")
    ) {
      await this.markApplicationAsRejected(existingApplication);
    }

    return {
      status: "rejected" as const,
      jobId,
      rejectedAt: match.rejectedAt,
    };
  }

  async rejectApplication(userId: string, applicationId: string) {
    const userObjectId = this.getUserObjectId(userId);
    if (!mongoose.Types.ObjectId.isValid(applicationId)) {
      throw new Error("Invalid application ID");
    }

    const applicationObjectId = new mongoose.Types.ObjectId(applicationId);
    const existingApplication = await ApplicationModel.findOne({
      _id: applicationObjectId,
      userId: userObjectId,
    });

    if (!existingApplication) {
      return { status: "not_found" as const };
    }

    if (existingApplication.result === "rejected") {
      return {
        status: "rejected" as const,
        applicationId,
        jobId: existingApplication.jobId.toString(),
      };
    }

    if (
      existingApplication.result === "submitted" ||
      existingApplication.result === "in_progress" ||
      existingApplication.browserExecutionStatus === "queued" ||
      existingApplication.browserExecutionStatus === "running" ||
      existingApplication.browserExecutionStatus === "submitted"
    ) {
      return {
        status: "conflict" as const,
        currentStatus: existingApplication.result,
      };
    }

    const updatedApplication =
      await this.markApplicationAsRejected(existingApplication);
    if (!updatedApplication) {
      return {
        status: "conflict" as const,
        currentStatus: existingApplication.result,
      };
    }

    await UserJobMatchModel.updateOne(
      {
        userId: userObjectId,
        jobId: updatedApplication.jobId,
      },
      {
        $set: {
          isRejected: true,
          rejectedAt: new Date(),
        },
      },
    );

    return {
      status: "rejected" as const,
      applicationId,
      jobId: updatedApplication.jobId.toString(),
    };
  }

  async restoreJob(userId: string, jobId: string) {
    const userObjectId = this.getUserObjectId(userId);
    if (!mongoose.Types.ObjectId.isValid(jobId)) {
      throw new Error("Invalid job ID");
    }

    const jobObjectId = new mongoose.Types.ObjectId(jobId);
    const match = await UserJobMatchModel.findOneAndUpdate(
      {
        userId: userObjectId,
        jobId: jobObjectId,
      },
      {
        $set: {
          isRejected: false,
          rejectedAt: null,
        },
      },
      { returnDocument: "after" },
    );

    if (!match) {
      return { status: "not_found" as const };
    }

    await ApplicationModel.deleteOne({
      userId: userObjectId,
      jobId: jobObjectId,
      result: "rejected",
    });

    return {
      status: "restored" as const,
      jobId,
    };
  }

  async prepareJobApplication(userId: string, jobId: string) {
    const userObjectId = this.getUserObjectId(userId);
    if (!mongoose.Types.ObjectId.isValid(jobId)) {
      throw new Error("Invalid job ID");
    }

    const jobObjectId = new mongoose.Types.ObjectId(jobId);
    const [match, existingApplication] = await Promise.all([
      UserJobMatchModel.findOne({
        userId: userObjectId,
        jobId: jobObjectId,
      }),
      ApplicationModel.findOne({
        userId: userObjectId,
        jobId: jobObjectId,
      }),
    ]);

    if (!match) {
      return { status: "not_found" as const };
    }

    if (match.isRejected) {
      return {
        status: "conflict" as const,
        message: "Restore this rejected job before preparing an application.",
      };
    }

    if (existingApplication) {
      return {
        status: "conflict" as const,
        message:
          existingApplication.result === "rejected"
            ? "This application was rejected. Restore it before preparing again."
            : `An application already exists with status ${existingApplication.result}.`,
        applicationId: existingApplication._id.toString(),
      };
    }

    const result = await ApplicationSubmissionService.submitApplication(
      userId,
      match._id.toString(),
      {
        source: "manual",
        allowUnqualified: true,
        prepareOnly: true,
      },
    );

    return {
      status: "prepared" as const,
      jobId,
      applicationId: result.applicationId?.toString() ?? null,
    };
  }

  async restoreApplication(userId: string, applicationId: string) {
    const userObjectId = this.getUserObjectId(userId);
    if (!mongoose.Types.ObjectId.isValid(applicationId)) {
      throw new Error("Invalid application ID");
    }

    const applicationObjectId = new mongoose.Types.ObjectId(applicationId);
    const existingApplication = await ApplicationModel.findOne({
      _id: applicationObjectId,
      userId: userObjectId,
    });

    if (!existingApplication) {
      return { status: "not_found" as const };
    }

    if (existingApplication.result !== "rejected") {
      return {
        status: "conflict" as const,
        message: `Cannot restore an application with status ${existingApplication.result}.`,
      };
    }

    const preferences = await CandidatePreferencesModel.findOne({
      userId: userObjectId,
    });

    const reservation = preferences
      ? await ApplicationQuotaService.reserveDailySlot(
          userId,
          preferences.dailyApplicationLimit,
          applicationId,
        )
      : null;

    if (preferences && !reservation) {
      return {
        status: "conflict" as const,
        message: "Daily application limit reached.",
      };
    }

    const updatedApplication = await ApplicationModel.findOneAndUpdate(
      {
        _id: applicationObjectId,
        userId: userObjectId,
        result: "rejected",
      },
      {
        $set: {
          result: "prepared",
          resultMessage: "Restored to prepared by the user.",
          ...(reservation
            ? { dailyLimitReservationDate: reservation.dateKey }
            : {}),
        },
      },
      { returnDocument: "after" },
    );

    if (!updatedApplication) {
      if (reservation) {
        await ApplicationQuotaService.releaseDailySlot(
          userId,
          reservation,
        ).catch(() => {});
      }
      return {
        status: "conflict" as const,
        message: "Application status changed before it could be restored.",
      };
    }

    await UserJobMatchModel.updateOne(
      {
        userId: userObjectId,
        jobId: updatedApplication.jobId,
      },
      {
        $set: {
          isRejected: false,
          rejectedAt: null,
        },
      },
    );

    return {
      status: "restored" as const,
      applicationId,
      jobId: updatedApplication.jobId.toString(),
      applicationStatus: updatedApplication.result,
    };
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
        $lookup: {
          from: CompanyEmailContactModel.collection.name,
          localField: "companyEmailContactId",
          foreignField: "_id",
          as: "emailContact",
        },
      },
      {
        $unwind: {
          path: "$emailContact",
          preserveNullAndEmptyArrays: true,
        },
      },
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
          officialWebsite: {
            $ifNull: ["$emailContact.officialWebsite", null],
          },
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
    const todayStart = getIndiaDayStart();

    const [
      jobCountsResult,
      applicationCounts,
      applicationsToday,
      preferences,
      lastRun,
      nextRunAt,
    ] = await Promise.all([
      UserJobMatchModel.aggregate<{
        discovered: number;
        discoveredToday: number;
        matching: number;
        needsReview: number;
        notQualified: number;
        rejected: number;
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
            discoveredToday: {
              $sum: {
                $cond: [
                  {
                    $gte: [
                      { $ifNull: ["$job.discoveredAt", "$matchedAt"] },
                      todayStart,
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            matching: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      "$isQualified",
                      { $ne: [{ $ifNull: ["$isRejected", false] }, true] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            needsReview: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: [classificationExpression, "needs_review"] },
                      { $ne: [{ $ifNull: ["$isRejected", false] }, true] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            notQualified: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: [classificationExpression, "not_qualified"] },
                      { $ne: [{ $ifNull: ["$isRejected", false] }, true] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            rejected: {
              $sum: {
                $cond: [{ $ifNull: ["$isRejected", false] }, 1, 0],
              },
            },
          },
        },
      ]),
      ApplicationModel.aggregate<{ _id: ApplicationResult; count: number }>([
        { $match: { userId: userObjectId } },
        { $group: { _id: "$result", count: { $sum: 1 } } },
      ]),
      ApplicationQuotaService.getUsageToday(userId),
      CandidatePreferencesModel.findOne({ userId: userObjectId }),
      DiscoveryRunModel.findOne({ userId: userObjectId })
        .sort({ startedAt: -1 })
        .catch(() => null),
      AutomationSchedulerService.getNextRunAt(userId).catch(() => null),
    ]);

    const countByStatus = new Map(
      applicationCounts.map(({ _id, count }) => [_id, count]),
    );
    const isAutomationActive = preferences?.isActive ?? false;
    const preparedCount = countByStatus.get("prepared") ?? 0;

    return {
      jobs: {
        discovered: jobCountsResult[0]?.discovered ?? 0,
        discoveredToday: jobCountsResult[0]?.discoveredToday ?? 0,
        matching: jobCountsResult[0]?.matching ?? 0,
        needsReview: jobCountsResult[0]?.needsReview ?? 0,
        notQualified: jobCountsResult[0]?.notQualified ?? 0,
        rejected: jobCountsResult[0]?.rejected ?? 0,
      },
      applications: {
        total: applicationCounts.reduce((sum, item) => sum + item.count, 0),
        inProgress: countByStatus.get("in_progress") ?? 0,
        submitted: countByStatus.get("submitted") ?? 0,
        prepared: preparedCount,
        awaitingApproval: preparedCount,
        rejected: countByStatus.get("rejected") ?? 0,
        failed: countByStatus.get("failed") ?? 0,
        today: applicationsToday,
        dailyLimit: preferences?.dailyApplicationLimit ?? 0,
      },
      automation: {
        isActive: isAutomationActive,
        intervalMinutes:
          preferences?.discoveryIntervalMinutes ??
          DEFAULT_DISCOVERY_INTERVAL_MINUTES,
        nextRunAt:
          isAutomationActive && nextRunAt ? nextRunAt.toISOString() : null,
        lastRun: lastRun
          ? {
              status: lastRun.status,
              startedAt: lastRun.startedAt,
              finishedAt: lastRun.finishedAt ?? null,
              totalFound: lastRun.totalFound ?? 0,
              totalInserted: lastRun.totalInserted ?? 0,
              totalUpdated: lastRun.totalUpdated ?? 0,
              jobsMatched: lastRun.jobsMatched ?? 0,
              applicationsPrepared: lastRun.applicationsPrepared ?? 0,
              errorMessage: lastRun.errorMessage ?? null,
              sources: (lastRun.sources ?? []).map(
                (source: DiscoverySourceSummary) => ({
                name: source.name,
                status: source.status,
                found: source.found,
                inserted: source.inserted,
                updated: source.updated,
                error: source.error ?? null,
              })),
            }
          : null,
      },
    };
  }
}

export default new WorkspaceQueryService();
