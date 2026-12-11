// file to create the pipeline to make the job matching prefect

// importing the required modules
import mongoose from "mongoose";

import CandidatePreferencesModel from "../models/candidatePreference.model.js";
import ResumeProfileModel from "../models/resume.model.js";
import JobModel from "../models/job.model.js";
import UserJobMatchModel from "../models/user-job-match.model.js";

import JobMatchingService from "./job-matching.service.js";

class JobMatchingPipelineService {
  async matchJobsForUser(userId: string) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error("Invalid user ID");
    }

    // 1. Fetch candidate preferences.
    const preferences = await CandidatePreferencesModel.findOne({
      userId,
    });

    if (!preferences) {
      throw new Error("Candidate preferences not found");
    }

    // 2. Fetch the candidate's extracted resume profile.
    const resumeProfile = await ResumeProfileModel.findOne({
      userId,
    });

    if (!resumeProfile) {
      throw new Error("Resume profile not found");
    }

    // 3. Fetch all active jobs.
    const jobs = await JobModel.find({
      isActive: true,
    });

    // 4. Calculate matching scores and save results.
    let qualified = 0;
    let rejected = 0;
    let failed = 0;
    const processedJobIds: string[] = [];

    for (const job of jobs) {
      try {
        const matchResult = JobMatchingService.calculateMatch(
          job,
          preferences,
          resumeProfile,
        );

        const updatedMatch = await UserJobMatchModel.findOneAndUpdate(
          {
            userId: new mongoose.Types.ObjectId(userId),
            jobId: job._id,
          },
          {
            $set: {
              overallScore: matchResult.overallScore,
              breakdown: matchResult.breakdown,
              missingCandidateMandatorySkills:
                matchResult.missingCandidateMandatorySkills,
              missingJobRequiredSkills: matchResult.missingJobRequiredSkills,
              missingJobPreferredSkills:
                matchResult.missingJobPreferredSkills,
              matchedJobRequiredSkills: matchResult.matchedJobRequiredSkills,
              matchedPreferredSkills: matchResult.matchedPreferredSkills,
              isQualified: matchResult.isQualified,
              classification: matchResult.classification,
              reasons: matchResult.reasons,
            },
            $setOnInsert: {
              userId: new mongoose.Types.ObjectId(userId),
              jobId: job._id,
              matchedAt: new Date(),
              isRejected: false,
              rejectedAt: null,
            },
          },
          {
            upsert: true,
            returnDocument: "after",
            runValidators: true,
          },
        );
        const isManuallyRejected = Boolean(updatedMatch?.isRejected);
        if (!isManuallyRejected) {
          processedJobIds.push(job._id.toString());
        }

        if (matchResult.isQualified && !isManuallyRejected) {
          qualified++;
        } else {
          rejected++;
        }
      } catch (error) {
        failed++;

        console.error(`Failed to match job ${job._id}:`, error);
      }
    }

    return {
      totalJobsProcessed: jobs.length,
      processedJobIds,
      qualified,
      rejected,
      failed,
    };
  }
}

export const jobMatchingPipelineService = new JobMatchingPipelineService();
export default jobMatchingPipelineService;
