// file to set up the application submission service

// importing the required modules
import mongoose from "mongoose";

import CandidatePreferencesModel from "../models/candidatePreference.model.js";
import ApplicationModel from "../models/application.model.js";
import type {
  ApplicationDocument,
  AuthorizationPolicySnapshot,
} from "../models/application.model.js";
import { User } from "../models/user.model.js";

import ApplicationService from "./application.service.js";
import ApplicationExecutionService from "./application-execution.service.js";
import EmailSubmissionService from "./email-submission.service.js";
import ApplicationQuotaService from "./application-quota.service.js";

type SubmissionSource = "manual" | "automation";
type EmailAuthorizationSource = "manual" | "automatic";

export class ApplicationSubmissionService {
  constructor(
    private readonly applicationExecutionService =
      ApplicationExecutionService,
  ) {}

  async markPreparedAsSubmitted(userId: string, applicationId: string) {
    if (
      !mongoose.Types.ObjectId.isValid(userId) ||
      !mongoose.Types.ObjectId.isValid(applicationId)
    ) {
      throw new Error("Invalid user or application ID");
    }

    const filter = {
      _id: new mongoose.Types.ObjectId(applicationId),
      userId: new mongoose.Types.ObjectId(userId),
    };
    const existingApplication = await ApplicationModel.findOne(filter);

    if (!existingApplication) {
      return { status: "not_found" as const };
    }

    if (existingApplication.result === "submitted") {
      return {
        status: "submitted" as const,
        application: existingApplication,
      };
    }

    if (
      existingApplication.result !== "prepared" ||
      existingApplication.method !== "external_portal"
    ) {
      return {
        status: "conflict" as const,
        currentStatus: existingApplication.result,
      };
    }

    const manuallyCompletableStatuses = [
      "not_queued",
      "awaiting_authorization",
      "manual_review",
      "failed",
    ];
    if (
      !manuallyCompletableStatuses.includes(
        existingApplication.browserExecutionStatus,
      )
    ) {
      return {
        status: "conflict" as const,
        currentStatus: existingApplication.browserExecutionStatus,
      };
    }

    const application = await ApplicationModel.findOneAndUpdate(
      {
        ...filter,
        result: "prepared",
        method: "external_portal",
        browserExecutionStatus: existingApplication.browserExecutionStatus,
      },
      {
        $set: {
          result: "submitted",
          resultMessage: "Marked as submitted by the user.",
          submittedAt: new Date(),
          browserExecutionStatus: "manual_review",
          browserExecutionMessage:
            "The user marked this application submitted manually; browser submission was not used.",
        },
      },
      { returnDocument: "after" },
    );

    if (application) {
      return { status: "submitted" as const, application };
    }

    const latestApplication = await ApplicationModel.findOne(filter);

    if (latestApplication?.result === "submitted") {
      return {
        status: "submitted" as const,
        application: latestApplication,
      };
    }

    if (!latestApplication) {
      return { status: "not_found" as const };
    }

    return {
      status: "conflict" as const,
      currentStatus:
        latestApplication.result === "prepared"
          ? latestApplication.browserExecutionStatus
          : latestApplication.result,
    };
  }

  async submitApplication(
    userId: string,
    matchId: string,
    options: { source?: SubmissionSource } = {},
  ) {
    const source = options.source ?? "manual";
    // Prepare application details
    const application = await ApplicationService.prepareApplication(
      userId,
      matchId,
      { allowMissingResume: true },
    );

    // Check for an existing application
    const existingApplication = await ApplicationModel.findOne({
      userId,
      jobId: application.job.id,
    });

    if (existingApplication) {
      throw new Error(
        `Application already exists with status: ${existingApplication.result}`,
      );
    }

    // Determine submission method
    const method = application.job.applicationEmail
      ? "email"
      : "external_portal";
    const emailRecipientVerified =
      method === "email" && application.job.applicationEmailVerified;

    let autoSubmitEnabled = false;
    let reservation: Awaited<
      ReturnType<typeof ApplicationQuotaService.reserveDailySlot>
    > = null;

    if (source === "automation") {
      const preferences = await CandidatePreferencesModel.findOne({ userId });
      if (!preferences) {
        throw new Error("Candidate preferences not found");
      }
      if (
        !application.match.isQualified ||
        application.match.overallScore < preferences.minMatchScore
      ) {
        throw new Error("Persisted qualification does not meet preferences");
      }

      const user = await User.findById(userId);
      autoSubmitEnabled = user?.autoSubmitEnabled === true;

      if (application.resume) {
        reservation = await ApplicationQuotaService.reserveDailySlot(
          userId,
          preferences.dailyApplicationLimit,
        );
        if (!reservation) {
          throw new Error("Daily application limit reached");
        }
      }
    }

    const manualEmailSubmission =
      source === "manual" &&
      method === "email" &&
      emailRecipientVerified &&
      Boolean(application.resume);
    const deferEmailSubmission =
      method === "email" &&
      (!emailRecipientVerified ||
        (source === "automation" && !autoSubmitEnabled));

    // Create application record before submission
    let applicationRecord: ApplicationDocument;
    try {
      applicationRecord = await ApplicationModel.create({
        userId,
        jobId: application.job.id,
        matchId: application.match.id,
        resumeProfileId: application.resume?.profileId ?? null,

        jobSnapshot: {
          title: application.job.title,
          company: application.job.company,
          description: application.job.description,
          applicationUrl: application.job.applicationUrl,
          source: application.job.source,
          externalId: application.job.externalId,
          applicationEmail: application.job.applicationEmail,
          applicationEmailVerified: emailRecipientVerified,
        },

        method,
        result: application.resume
          ? manualEmailSubmission
            ? "in_progress"
            : "prepared"
          : source === "automation"
            ? "prepared"
            : "failed",
        resultMessage: application.resume
          ? manualEmailSubmission
            ? "Application email submission is in progress."
            : deferEmailSubmission
              ? emailRecipientVerified
                ? "Application email prepared for manual sending."
                : "Application email recipient is unverified; manual review is required."
              : "Application prepared for submission."
          : "Application could not be processed because no resume is available.",
        ...(manualEmailSubmission
          ? {
              externalSubmissionAuthorizedAt: new Date(),
              authorizationSource: "manual",
            }
          : {}),
        ...(reservation
          ? { dailyLimitReservationDate: reservation.dateKey }
          : {}),
      });
    } catch (error) {
      if (reservation) {
        await ApplicationQuotaService.releaseDailySlot(userId, reservation);
      }
      throw error;
    }

    if (!application.resume) {
      if (source === "automation") {
        return {
          success: false,
          result: "prepared" as const,
          applicationId: applicationRecord._id,
          message: "A resume is required before this application can proceed.",
        };
      }
      throw new Error(
        "Application could not be processed because no resume is available",
      );
    }

    // External portal fallback
    if (method === "external_portal") {
      await this.applicationExecutionService.enqueuePreparedApplication(
        applicationRecord._id.toString(),
      );

      return {
        success: true,
        result: "prepared" as const,
        applicationId: applicationRecord._id,
        applicationUrl: application.job.applicationUrl,
        company: application.job.company,
        jobTitle: application.job.title,
      };
    }

    if (deferEmailSubmission) {
      return {
        success: true,
        result: "prepared" as const,
        applicationId: applicationRecord._id,
        company: application.job.company,
        jobTitle: application.job.title,
        message: emailRecipientVerified
          ? "Email application prepared for manual sending."
          : "Email recipient is unverified; review it before manual sending.",
      };
    }

    if (source === "automation" && method === "email") {
      const result = await this.sendPreparedEmail(
        userId,
        applicationRecord._id.toString(),
        "automatic",
      );
      return {
        success: result.status === "submitted",
        result: result.status === "submitted" ? "submitted" : "prepared",
        applicationId: applicationRecord._id,
        company: application.job.company,
        jobTitle: application.job.title,
        ...(result.status === "submitted"
          ? { messageId: result.messageId }
          : { message: result.message }),
      };
    }

    if (!manualEmailSubmission) {
      return {
        success: true,
        result: "prepared" as const,
        applicationId: applicationRecord._id,
        company: application.job.company,
        jobTitle: application.job.title,
      };
    }

    let emailResult: Awaited<
      ReturnType<typeof EmailSubmissionService.sendApplicationEmail>
    >;

    try {
      // Validate candidate details
      if (!application.applicant?.name || !application.applicant.email) {
        throw new Error("Candidate name or email is missing from the resume");
      }

      // Download original resume
      const resume = await ApplicationService.downloadOriginalResume(
        userId,
        application.resume?.profileId.toString(),
      );

      // Send application email
      emailResult = await EmailSubmissionService.sendApplicationEmail({
        recipientEmail: application.job.applicationEmail!,
        applicantName: application.applicant.name,
        applicantEmail: application.applicant.email,
        jobTitle: application.job.title,
        company: application.job.company,
        resume,
      });
    } catch (error) {
      applicationRecord.result = "failed";
      applicationRecord.resultMessage =
        error instanceof Error ? error.message : "Email submission failed";

      await applicationRecord.save();

      throw error;
    }

    if (!emailResult) {
      applicationRecord.result = "failed";
      applicationRecord.resultMessage =
        "Email service returned no delivery confirmation.";
      await applicationRecord.save();
      throw new Error("Email service returned no delivery confirmation");
    }

    applicationRecord.result = "submitted";
    applicationRecord.resultMessage = `Email sent successfully. Message ID: ${emailResult.messageId}`;
    applicationRecord.submittedAt = new Date();

    try {
      await applicationRecord.save();
    } catch (error) {
      console.error(
        "Email was sent, but the submitted status could not be saved:",
        error,
      );
      throw new Error(
        "Email was sent, but its submitted status could not be saved. Verify the sent mail before retrying.",
      );
    }

    return {
      success: true,
      result: "submitted" as const,
      applicationId: applicationRecord._id,
      company: application.job.company,
      jobTitle: application.job.title,
      messageId: emailResult.messageId,
    };
  }

  async sendPreparedEmail(
    userId: string,
    applicationId: string,
    authorizationSource: EmailAuthorizationSource = "manual",
  ) {
    if (
      !mongoose.Types.ObjectId.isValid(userId) ||
      !mongoose.Types.ObjectId.isValid(applicationId)
    ) {
      throw new Error("Invalid user or application ID");
    }

    const applicationObjectId = new mongoose.Types.ObjectId(applicationId);
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const application = await ApplicationModel.findOne({
      _id: applicationObjectId,
      userId: userObjectId,
      method: "email",
      result: "prepared",
      externalSubmissionAuthorizedAt: null,
      authorizationSource: null,
    });
    if (!application) return { status: "not_found_or_conflict" as const };

    const prepared = await ApplicationService.prepareApplication(
      userId,
      application.matchId.toString(),
    );
    if (
      !prepared.resume ||
      !prepared.resume.sha256 ||
      prepared.resume.mimeType !== "application/pdf" ||
      prepared.resume.profileId.toString() !==
        application.resumeProfileId?.toString() ||
      !prepared.applicant?.name ||
      !prepared.applicant.email ||
      !application.jobSnapshot.applicationEmail
    ) {
      return {
        status: "ineligible" as const,
        message: "Required candidate or original resume information is missing.",
      };
    }

    const preferences = await CandidatePreferencesModel.findOne({
      userId: userObjectId,
    });
    if (!preferences) {
      return {
        status: "ineligible" as const,
        message: "Candidate preferences are unavailable.",
      };
    }
    const today = ApplicationQuotaService.getTodayDateKey();
    const user =
      authorizationSource === "automatic"
        ? await User.findOne({
            _id: userObjectId,
            autoSubmitEnabled: true,
          })
        : await User.findById(userObjectId);
    if (!user) {
      return {
        status: "ineligible" as const,
        message: "Application owner is unavailable.",
      };
    }

    const duplicateCount = await ApplicationModel.countDocuments({
      userId: userObjectId,
      jobId: application.jobId,
      _id: { $ne: application._id },
    });
    if (duplicateCount > 0) {
      return {
        status: "ineligible" as const,
        message: "A duplicate application exists for this job.",
      };
    }

    let policySnapshot: AuthorizationPolicySnapshot | null = null;
    if (authorizationSource === "automatic") {
      if (
        !prepared.job.applicationEmailVerified ||
        prepared.job.applicationEmail !== application.jobSnapshot.applicationEmail
      ) {
        return {
          status: "ineligible" as const,
          message: "Application email recipient is not verified.",
        };
      }

      if (
        !prepared.match.isQualified ||
        prepared.match.overallScore < preferences.minMatchScore ||
        (user.dailyApplicationUsageDate === today &&
          user.dailyApplicationUsageCount > preferences.dailyApplicationLimit)
      ) {
        return {
          status: "ineligible" as const,
          message: "Automatic submission policy no longer permits this application.",
        };
      }

      policySnapshot = {
        autoSubmitEnabled: true as const,
        matchScore: prepared.match.overallScore,
        minimumMatchScore: preferences.minMatchScore,
        dailyApplicationLimit: preferences.dailyApplicationLimit,
      };
    }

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
        userId,
        preferences.dailyApplicationLimit,
        application._id.toString(),
      );
      if (!reservation) {
        return {
          status: "daily_limit_reached" as const,
          message: "Daily application limit reached.",
        };
      }
      reservationDate = reservation.dateKey;
    }

    const authorizedAt = new Date();
    const claimedApplication = await ApplicationModel.findOneAndUpdate(
      {
        _id: applicationObjectId,
        userId: userObjectId,
        method: "email",
        result: "prepared",
        externalSubmissionAuthorizedAt: null,
        authorizationSource: null,
      },
      {
        $set: {
          result: "in_progress",
          resultMessage: "Application email submission is in progress.",
          externalSubmissionAuthorizedAt: authorizedAt,
          authorizationSource,
          authorizationPolicySnapshot: policySnapshot,
          dailyLimitReservationDate: reservationDate,
        },
      },
      { returnDocument: "after" },
    );

    if (!claimedApplication) {
      if (reservation) {
        await ApplicationQuotaService.releaseDailySlot(userId, reservation);
      }
      return { status: "not_found_or_conflict" as const };
    }

    try {
      const resume = await ApplicationService.downloadOriginalResume(
        userId,
        application.resumeProfileId?.toString(),
      );
      const emailResult = await EmailSubmissionService.sendApplicationEmail({
        recipientEmail: application.jobSnapshot.applicationEmail,
        applicantName: prepared.applicant.name,
        applicantEmail: prepared.applicant.email,
        jobTitle: application.jobSnapshot.title,
        company: application.jobSnapshot.company,
        resume,
      });
      if (!emailResult) {
        throw new Error("Email service returned no delivery confirmation.");
      }

      claimedApplication.result = "submitted";
      claimedApplication.resultMessage = `Email sent successfully. Message ID: ${emailResult.messageId}`;
      claimedApplication.submittedAt = new Date();
      try {
        await claimedApplication.save();
      } catch (error) {
        console.error(
          "Email was sent, but the submitted status could not be saved:",
          error,
        );
        throw new Error(
          "Email was sent, but its submitted status could not be saved. Verify the sent mail before retrying.",
        );
      }

      return {
        status: "submitted" as const,
        messageId: emailResult.messageId,
      };
    } catch (error) {
      if (claimedApplication.result !== "submitted") {
        claimedApplication.result = "failed";
        claimedApplication.resultMessage =
          error instanceof Error ? error.message : "Email submission failed.";
        await claimedApplication.save();
      }
      throw error;
    }
  }
}

export const applicationSubmissionService = new ApplicationSubmissionService();
export default applicationSubmissionService;
