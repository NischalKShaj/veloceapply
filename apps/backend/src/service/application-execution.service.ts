import mongoose from "mongoose";
import type { Queue } from "bullmq";

import ApplicationModel from "../models/application.model.js";
import type { ApplicationDocument } from "../models/application.model.js";
import CandidatePreferencesModel from "../models/candidatePreference.model.js";
import ApplicationExecutionQueue, {
  type ApplicationExecutionJobData,
} from "../queue/application-execution.queue.js";
import JobModel from "../models/job.model.js";
import ResumeProfileModel from "../models/resume.model.js";
import UserJobMatchModel from "../models/user-job-match.model.js";
import { User } from "../models/user.model.js";
import CloudinaryService, {
  type ResumeDownloadExpectation,
} from "./cloudinary.service.js";
import ApplicationQuotaService from "./application-quota.service.js";

export interface BrowserApplicationContext {
  applicationId: string;
  applicationUrl: string;
  candidate: {
    name: string | null;
    email: string | null;
    phone: string | null;
    linkedIn: string | null;
    portfolio: string | null;
    github: string | null;
  };
  resume: {
    fileName: string;
    mimeType: string;
    sha256: string;
    buffer: Buffer;
  };
  submissionAuthorized: boolean;
}

export interface BrowserExecutionOutcome {
  status: "awaiting_authorization" | "manual_review" | "submitted";
  message: string;
}

type ApplicationExecutionRecord = Pick<
  ApplicationDocument,
  | "_id"
  | "resumeProfileId"
  | "userId"
  | "jobId"
  | "externalSubmissionAuthorizedAt"
> & {
  jobSnapshot: Pick<ApplicationDocument["jobSnapshot"], "applicationUrl">;
};

const objectId = (id: string, label: string) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new Error(`Invalid ${label}`);
  }
  return new mongoose.Types.ObjectId(id);
};

export class ApplicationExecutionService {
  constructor(
    private readonly queue: Queue<ApplicationExecutionJobData> =
      ApplicationExecutionQueue,
    private readonly downloadResume: (
      publicId: string,
      fileName: string,
      expected?: ResumeDownloadExpectation,
    ) => Promise<Buffer> = (publicId, fileName, expected) =>
      CloudinaryService.downloadResume(publicId, fileName, expected),
  ) {}

  private async enqueue(applicationId: string, jobId: string) {
    try {
      await this.queue.add("execute-application", { applicationId }, { jobId });
    } catch (error) {
      await ApplicationModel.updateOne(
        {
          _id: new mongoose.Types.ObjectId(applicationId),
          browserExecutionStatus: "queued",
        },
        {
          $set: {
            browserExecutionStatus: "failed",
            browserExecutionMessage:
              "The browser execution queue could not accept this application.",
            browserExecutionFinishedAt: new Date(),
          },
        },
      );
      throw error;
    }
  }

  async enqueuePreparedApplication(applicationId: string) {
    const applicationObjectId = objectId(applicationId, "application ID");
    const application = await ApplicationModel.findOneAndUpdate(
      {
        _id: applicationObjectId,
        method: "external_portal",
        result: "prepared",
        browserExecutionStatus: { $in: ["not_queued", null] },
      },
      {
        $set: {
          browserExecutionStatus: "queued",
          browserExecutionMessage:
            "Queued for browser-assisted application preparation.",
        },
      },
      { returnDocument: "after" },
    );

    if (!application) return { status: "not_queued" as const };

    await this.enqueue(
      applicationId,
      `application-${applicationId}-prepare`,
    );

    return { status: "queued" as const };
  }

  async enqueuePendingPreparedApplications() {
    const pending = await ApplicationModel.find({
      method: "external_portal",
      result: "prepared",
      browserExecutionStatus: { $in: ["not_queued", null, "queued"] },
    })
      .select("_id browserExecutionStatus externalSubmissionAuthorizedAt")
      .lean();

    const results = await Promise.all(
      pending.map(async (application) => {
        const applicationId = application._id.toString();
        if (application.browserExecutionStatus !== "queued") {
          return this.enqueuePreparedApplication(applicationId);
        }

        const originalJobId = application.externalSubmissionAuthorizedAt
          ? `application-${applicationId}-submit-${application.externalSubmissionAuthorizedAt.getTime()}`
          : `application-${applicationId}-prepare`;
        const existingJob = await this.queue.getJob(originalJobId);
        if (existingJob) {
          const state = await existingJob.getState();
          if (
            ["waiting", "active", "delayed", "waiting-children", "paused"].includes(
              state,
            )
          ) {
            return { status: "already_queued" as const };
          }
        }

        const recoveryJobId = existingJob
          ? `${originalJobId}-recovery-${new mongoose.Types.ObjectId().toString()}`
          : originalJobId;
        await this.enqueue(applicationId, recoveryJobId);
        return { status: "queued" as const };
      }),
    );

    return results.filter((result) => result.status === "queued").length;
  }

  async authorizeAndQueue(userId: string, applicationId: string) {
    const applicationObjectId = objectId(applicationId, "application ID");
    const userObjectId = objectId(userId, "user ID");
    if (process.env.GREENHOUSE_SUBMISSION_ENABLED !== "true") {
      return { status: "disabled" as const };
    }

    const authorizedAt = new Date();
    const application = await ApplicationModel.findOneAndUpdate(
      {
        _id: applicationObjectId,
        userId: userObjectId,
        method: "external_portal",
        result: "prepared",
        browserExecutionStatus: "awaiting_authorization",
        externalSubmissionAuthorizedAt: null,
        authorizationSource: null,
      },
      {
        $set: {
          externalSubmissionAuthorizedAt: authorizedAt,
          authorizationSource: "manual",
          browserExecutionStatus: "queued",
          browserExecutionMessage:
            "Submission authorized. Queued for the Greenhouse browser worker.",
          browserExecutionFinishedAt: null,
        },
      },
      { returnDocument: "after" },
    );

    if (!application) {
      const current = await ApplicationModel.findOne({
        _id: applicationObjectId,
        userId: userObjectId,
      });

      if (!current) return { status: "not_found" as const };
      return {
        status: "conflict" as const,
        currentStatus: current.browserExecutionStatus,
      };
    }

    await this.enqueue(
      applicationId,
      `application-${applicationId}-submit-${authorizedAt.getTime()}`,
    );

    return {
      status: "queued" as const,
      applicationId: application._id.toString(),
      browserExecutionStatus: application.browserExecutionStatus,
    };
  }

  async authorizeAutomatically(
    applicationId: string,
    verifiedResumeSha256: string,
  ) {
    const applicationObjectId = objectId(applicationId, "application ID");
    if (process.env.GREENHOUSE_SUBMISSION_ENABLED !== "true") {
      return { status: "disabled" as const };
    }

    const application = await ApplicationModel.findOne({
      _id: applicationObjectId,
      method: "external_portal",
      result: "prepared",
      browserExecutionStatus: "awaiting_authorization",
      externalSubmissionAuthorizedAt: null,
      authorizationSource: null,
    });
    if (!application) return { status: "not_eligible" as const };

    const [user, preferences, match, resume, duplicateCount] =
      await Promise.all([
        User.findOne({
          _id: application.userId,
          autoSubmitEnabled: true,
        }),
        CandidatePreferencesModel.findOne({ userId: application.userId }),
        UserJobMatchModel.findOne({
          _id: application.matchId,
          userId: application.userId,
          jobId: application.jobId,
        }),
        application.resumeProfileId
          ? ResumeProfileModel.findOne({
              _id: application.resumeProfileId,
              userId: application.userId,
            })
          : Promise.resolve(null),
        ApplicationModel.countDocuments({
          userId: application.userId,
          jobId: application.jobId,
          _id: { $ne: application._id },
        }),
      ]);

    if (
      !user ||
      !preferences ||
      !match?.isQualified ||
      match.overallScore < preferences.minMatchScore ||
      duplicateCount > 0 ||
      !resume ||
      resume.originalResume.mimeType !== "application/pdf" ||
      !resume.originalResume.sha256 ||
      resume.originalResume.sha256 !== verifiedResumeSha256
    ) {
      return { status: "not_eligible" as const };
    }

    const today = ApplicationQuotaService.getTodayDateKey();
    let reservationDate = application.dailyLimitReservationDate;
    let reservation:
      | Awaited<
          ReturnType<typeof ApplicationQuotaService.reserveDailySlot>
        >
      | null = null;

    if (
      reservationDate !== today ||
      user.dailyApplicationUsageDate !== today ||
      user.dailyApplicationUsageCount > preferences.dailyApplicationLimit
    ) {
      reservation = await ApplicationQuotaService.reserveDailySlot(
        user._id.toString(),
        preferences.dailyApplicationLimit,
        application._id.toString(),
      );
      if (!reservation) return { status: "daily_limit_reached" as const };
      reservationDate = reservation.dateKey;
    }

    const authorizedAt = new Date();
    const authorized = await ApplicationModel.findOneAndUpdate(
      {
        _id: applicationObjectId,
        userId: application.userId,
        method: "external_portal",
        result: "prepared",
        browserExecutionStatus: "awaiting_authorization",
        externalSubmissionAuthorizedAt: null,
        authorizationSource: null,
      },
      {
        $set: {
          externalSubmissionAuthorizedAt: authorizedAt,
          authorizationSource: "automatic",
          authorizationPolicySnapshot: {
            autoSubmitEnabled: true,
            matchScore: match.overallScore,
            minimumMatchScore: preferences.minMatchScore,
            dailyApplicationLimit: preferences.dailyApplicationLimit,
          },
          dailyLimitReservationDate: reservationDate,
          browserExecutionStatus: "queued",
          browserExecutionMessage:
            "Automatically authorized by the user's current submission policy.",
          browserExecutionFinishedAt: null,
        },
      },
      { returnDocument: "after" },
    );

    if (!authorized) {
      if (reservation) {
        await ApplicationQuotaService.releaseDailySlot(
          user._id.toString(),
          reservation,
        );
      }
      return { status: "not_eligible" as const };
    }

    await this.enqueue(
      applicationId,
      `application-${applicationId}-submit-${authorizedAt.getTime()}`,
    );

    return {
      status: "queued" as const,
      applicationId: authorized._id.toString(),
    };
  }

  async claimExecution(applicationId: string) {
    const staleExecutionBefore = new Date(Date.now() - 150_000);
    const filter: Pick<ApplicationDocument, "method" | "result"> & {
      _id: mongoose.Types.ObjectId;
    } = {
      _id: objectId(applicationId, "application ID"),
      method: "external_portal",
      result: "prepared",
    };
    const queuedApplication = await ApplicationModel.findOneAndUpdate(
      {
        ...filter,
        browserExecutionStatus: "queued",
      },
      {
        $inc: { browserExecutionAttempts: 1 },
        $set: {
          browserExecutionStatus: "running",
          browserExecutionMessage: "Browser worker is processing the form.",
          browserExecutionStartedAt: new Date(),
          browserExecutionFinishedAt: null,
        },
      },
      { returnDocument: "after" },
    );
    if (queuedApplication) return queuedApplication;

    const uncertainSubmission = await ApplicationModel.findOneAndUpdate(
      {
        ...filter,
        browserExecutionStatus: "running",
        browserExecutionStartedAt: { $lt: staleExecutionBefore },
        externalSubmissionAuthorizedAt: { $ne: null },
      },
      {
        $set: {
          browserExecutionStatus: "manual_review",
          browserExecutionMessage:
            "The worker stopped after submission was authorized. The portal outcome is uncertain; verify it manually. No retry was attempted.",
          browserExecutionFinishedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );
    if (uncertainSubmission) return null;

    return ApplicationModel.findOneAndUpdate(
      {
        ...filter,
        browserExecutionStatus: "running",
        browserExecutionStartedAt: { $lt: staleExecutionBefore },
        externalSubmissionAuthorizedAt: null,
      },
      {
        $inc: { browserExecutionAttempts: 1 },
        $set: {
          browserExecutionMessage:
            "Recovering an interrupted form-preparation attempt.",
          browserExecutionStartedAt: new Date(),
          browserExecutionFinishedAt: null,
        },
      },
      { returnDocument: "after" },
    );
  }

  async getBrowserContext(application: ApplicationExecutionRecord) {
    if (!application.resumeProfileId) {
      throw new Error("The application has no linked resume profile.");
    }

    const [resumeProfile, job] = await Promise.all([
      ResumeProfileModel.findOne({
        _id: application.resumeProfileId,
        userId: application.userId,
      }),
      JobModel.findById(application.jobId),
    ]);

    if (!resumeProfile) {
      throw new Error("The original resume profile is unavailable.");
    }
    if (resumeProfile.originalResume.mimeType !== "application/pdf") {
      throw new Error("The linked original resume is not a PDF.");
    }
    if (!resumeProfile.originalResume.sha256) {
      throw new Error(
        "Resume integrity metadata is missing. Re-upload the original PDF before browser execution.",
      );
    }

    const applicationUrl =
      job?.applicationUrl || application.jobSnapshot.applicationUrl;
    if (!applicationUrl) {
      throw new Error("The job does not have an application URL.");
    }

    const buffer = await this.downloadResume(
      resumeProfile.originalResume.cloudinaryPublicId,
      resumeProfile.originalResume.fileName,
      resumeProfile.originalResume,
    );

    return {
      applicationId: application._id.toString(),
      applicationUrl,
      candidate: {
        name: resumeProfile.personalInfo.name,
        email: resumeProfile.personalInfo.email,
        phone: resumeProfile.personalInfo.phone,
        linkedIn: resumeProfile.personalInfo.linkedIn,
        portfolio: resumeProfile.personalInfo.portfolio,
        github: resumeProfile.personalInfo.github,
      },
      resume: {
        fileName: resumeProfile.originalResume.fileName,
        mimeType: resumeProfile.originalResume.mimeType,
        sha256: resumeProfile.originalResume.sha256,
        buffer,
      },
      submissionAuthorized: Boolean(application.externalSubmissionAuthorizedAt),
    } satisfies BrowserApplicationContext;
  }

  async recordOutcome(
    applicationId: string,
    outcome: BrowserExecutionOutcome,
  ) {
    const set: Record<string, unknown> = {
      browserExecutionStatus: outcome.status,
      browserExecutionMessage: outcome.message,
      browserExecutionFinishedAt: new Date(),
      resultMessage: outcome.message,
    };

    if (outcome.status === "submitted") {
      set.result = "submitted";
      set.submittedAt = new Date();
    }

    const filter: Record<string, unknown> = {
      _id: objectId(applicationId, "application ID"),
      method: "external_portal",
      result: "prepared",
      browserExecutionStatus: "running",
    };

    if (outcome.status === "submitted") {
      filter.externalSubmissionAuthorizedAt = { $ne: null };
    }

    const application = await ApplicationModel.findOneAndUpdate(
      filter,
      { $set: set },
      { returnDocument: "after" },
    );

    if (!application) {
      throw new Error(
        "Application state changed while browser execution was running.",
      );
    }

    return application;
  }

  async recordFailure(applicationId: string, error: unknown) {
    const message =
      error instanceof Error ? error.message : "Browser execution failed.";

    const filter: Pick<
      ApplicationDocument,
      "result" | "browserExecutionStatus"
    > & { _id: mongoose.Types.ObjectId } = {
      _id: objectId(applicationId, "application ID"),
      result: "prepared",
      browserExecutionStatus: "running",
    };
    const failed = await ApplicationModel.updateOne(
      {
        ...filter,
        externalSubmissionAuthorizedAt: null,
      },
      {
        $set: {
          browserExecutionStatus: "failed",
          browserExecutionMessage: message,
          browserExecutionFinishedAt: new Date(),
          resultMessage: message,
        },
      },
    );

    if (failed.matchedCount > 0) return;

    await ApplicationModel.updateOne(
      {
        ...filter,
        externalSubmissionAuthorizedAt: { $ne: null },
      },
      {
        $set: {
          browserExecutionStatus: "manual_review",
          browserExecutionMessage:
            "Execution failed after submission was authorized. The portal outcome is uncertain; verify it manually before taking further action.",
          browserExecutionFinishedAt: new Date(),
          resultMessage: message,
        },
      },
    );
  }

  async close() {
    await this.queue.close();
  }
}

export const applicationExecutionService = new ApplicationExecutionService();
export default applicationExecutionService;
