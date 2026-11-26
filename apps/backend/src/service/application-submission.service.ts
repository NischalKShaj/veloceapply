// file to set up the application submission service

// importing the required modules
import ApplicationModel from "../models/application.model.js";

import ApplicationService from "./application.service.js";
import EmailSubmissionService from "./email-submission.service.js";

class ApplicationSubmissionService {
  async submitApplication(userId: string, matchId: string) {
    // Prepare application details
    const application = await ApplicationService.prepareApplication(
      userId,
      matchId,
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
      resumeProfileId: application.resume.profileId,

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
      result: method === "email" ? "in_progress" : "prepared",
      resultMessage:
        method === "email"
          ? "Application email submission is in progress."
          : "Application prepared for external portal submission.",
    });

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

    try {
      // Validate candidate details
      if (!application.applicant.name || !application.applicant.email) {
        throw new Error("Candidate name or email is missing from the resume");
      }

      // Download original resume
      const resume = await ApplicationService.downloadOriginalResume(userId);

      // Send application email
      const emailResult = await EmailSubmissionService.sendApplicationEmail({
        recipientEmail: application.job.applicationEmail!,
        applicantName: application.applicant.name,
        applicantEmail: application.applicant.email,
        jobTitle: application.job.title,
        company: application.job.company,
        resume,
      });

      // Update application record
      applicationRecord.result = "submitted";
      applicationRecord.resultMessage = `Email sent successfully. Message ID: ${emailResult.messageId}`;
      applicationRecord.submittedAt = new Date();

      await applicationRecord.save();

      return {
        success: true,
        result: "submitted" as const,
        applicationId: applicationRecord._id,
        company: application.job.company,
        jobTitle: application.job.title,
        messageId: emailResult.messageId,
      };
    } catch (error) {
      applicationRecord.result = "failed";
      applicationRecord.resultMessage =
        error instanceof Error ? error.message : "Email submission failed";

      await applicationRecord.save();

      throw error;
    }
  }
}

export default new ApplicationSubmissionService();
