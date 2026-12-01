// file to set up the application submission service

// importing the required modules
import mongoose from "mongoose";

import ApplicationModel from "../models/application.model.js";

import ApplicationService from "./application.service.js";
import EmailSubmissionService from "./email-submission.service.js";

class ApplicationSubmissionService {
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

    const application = await ApplicationModel.findOneAndUpdate(
      { ...filter, result: "prepared", method: "external_portal" },
      {
        $set: {
          result: "submitted",
          resultMessage: "Marked as submitted by the user.",
          submittedAt: new Date(),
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
      currentStatus: latestApplication.result,
    };
  }

  async submitApplication(userId: string, matchId: string) {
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

    // Create application record before submission
    const applicationRecord = await ApplicationModel.create({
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
      },

      method,
      result: application.resume
        ? method === "email"
          ? "in_progress"
          : "prepared"
        : "failed",
      resultMessage: application.resume
        ? method === "email"
          ? "Application email submission is in progress."
          : "Application prepared for external portal submission."
        : "Application could not be processed because no resume is available.",
    });

    if (!application.resume) {
      throw new Error(
        "Application could not be processed because no resume is available",
      );
    }

    // External portal fallback
    if (method === "external_portal") {
      return {
        success: true,
        result: "prepared" as const,
        applicationId: applicationRecord._id,
        applicationUrl: application.job.applicationUrl,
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
      const resume = await ApplicationService.downloadOriginalResume(userId);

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
}

export default new ApplicationSubmissionService();
