// file to create the service for the application

// importing the required modules
import mongoose from "mongoose";

import ApplicationModel from "../models/application.model.js";
import JobModel from "../models/job.model.js";
import ResumeProfileModel from "../models/resume.model.js";
import UserJobMatchModel from "../models/user-job-match.model.js";

import CloudinaryService from "./cloudinary.service.js";

class ApplicationService {
  async prepareApplication(
    userId: string,
    matchId: string,
    options: { allowMissingResume?: boolean } = {},
  ) {
    // Validate IDs
    if (
      !mongoose.Types.ObjectId.isValid(userId) ||
      !mongoose.Types.ObjectId.isValid(matchId)
    ) {
      throw new Error("Invalid user or match ID");
    }

    // Find the user's job match
    const match = await UserJobMatchModel.findOne({
      _id: matchId,
      userId,
    });

    if (!match) {
      throw new Error("Job match not found");
    }

    // Verify qualification
    if (!match.isQualified) {
      throw new Error("You are not qualified for this job");
    }

    // Retrieve the original job
    const job = await JobModel.findById(match.jobId);

    if (!job || !job.isActive) {
      throw new Error("Job is unavailable");
    }

    // Check for an existing application
    // const existingApplication = await ApplicationModel.findOne({
    //   userId,
    //   jobId: job._id,
    // });

    // if (existingApplication) {
    //   throw new Error("You have already applied for this job");
    // }

    // Retrieve the user's resume
    const resume = await ResumeProfileModel.findOne({ userId });

    if (!resume && !options.allowMissingResume) {
      throw new Error("Please upload your resume before applying");
    }

    return {
      job: {
        id: job._id,
        title: job.title,
        company: job.company,
        description: job.description,
        applicationUrl: job.applicationUrl,
        applicationEmail: job.applicationEmail,
        source: job.source,
        externalId: job.externalId,
      },
      match: {
        id: match._id,
        overallScore: match.overallScore,
      },
      resume: resume
        ? {
            profileId: resume._id,
            fileName: resume.originalResume.fileName,
            mimeType: resume.originalResume.mimeType,
          }
        : null,
      applicant: resume
        ? {
            name: resume.personalInfo.name,
            email: resume.personalInfo.email,
          }
        : null,
    };
  }

  async downloadOriginalResume(userId: string) {
    const resume = await ResumeProfileModel.findOne({ userId });

    if (!resume) {
      throw new Error("Resume not found");
    }

    const buffer = await CloudinaryService.downloadResume(
      resume.originalResume.cloudinaryPublicId,
      resume.originalResume.fileName,
    );

    return {
      fileName: resume.originalResume.fileName,
      mimeType: resume.originalResume.mimeType,
      buffer,
    };
  }
}

export default new ApplicationService();
