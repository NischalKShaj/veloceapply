// file to create the service for the automation orchestration

// importing the required modules
import mongoose from "mongoose";

import CandidatePreferencesModel from "../models/candidatePreference.model.js";
import UserJobMatchModel from "../models/user-job-match.model.js";
import ApplicationModel from "../models/application.model.js";

import JobDiscoveryService from "./job-discovery.service.js";
import JobMatchingPipelineService from "./job-matching-pipeline.service.js";
import ApplicationSubmissionService from "./application-submission.service.js";
import JobModel from "../models/job.model.js";

class AutomationOrchestratorService {
  async runAutomation(userId: string) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error("Invalid user ID");
    }

    const preferences = await CandidatePreferencesModel.findOne({
      userId,
    });

    if (!preferences) {
      throw new Error("Candidate preferences not found");
    }

    if (!preferences.isActive) {
      throw new Error("Automation is not active");
    }

    // 1. Discover jobs.
    const discoveryResult = await JobDiscoveryService.discoverJobs(preferences);

    // 2. Match discovered jobs.
    const matchingResult =
      await JobMatchingPipelineService.matchJobsForUser(userId);

    if (matchingResult.failed > 0) {
      return {
        discovery: discoveryResult,
        matching: matchingResult,
        applications: {
          processed: 0,
          remainingLimit: 0,
          message:
            "Application processing skipped because some jobs failed during matching.",
        },
      };
    }

    // 3. Calculate today's application usage (IST).
    const now = new Date();

    const indiaDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);

    const startOfDay = new Date(`${indiaDate}T00:00:00+05:30`);

    const applicationsToday = await ApplicationModel.countDocuments({
      userId,
      createdAt: { $gte: startOfDay },
    });

    const remainingLimit = Math.max(
      0,
      preferences.dailyApplicationLimit - applicationsToday,
    );

    if (remainingLimit === 0) {
      return {
        discovery: discoveryResult,
        matching: matchingResult,
        applications: {
          processed: 0,
          remainingLimit: 0,
          message: "Daily application limit reached",
        },
      };
    }

    const existingJobIds = await ApplicationModel.distinct("jobId", {
      userId,
    });

    const activeJobIds = await JobModel.distinct("_id", {
      isActive: true,
    });

    // 4. Retrieve qualified matches above the user's minimum score.
    const qualifiedMatches = await UserJobMatchModel.find({
      userId,
      isQualified: true,
      overallScore: { $gte: preferences.minMatchScore },
      jobId: {
        $in: activeJobIds,
        $nin: existingJobIds,
      },
    })
      .sort({ overallScore: -1 })
      .limit(remainingLimit);

    // 5. Process each application.
    const results = [];

    for (const match of qualifiedMatches) {
      try {
        const result = await ApplicationSubmissionService.submitApplication(
          userId,
          match._id.toString(),
        );

        results.push(result);
      } catch (error) {
        results.push({
          success: false,
          matchId: match._id,
          message:
            error instanceof Error
              ? error.message
              : "Application processing failed",
        });
      }
    }

    return {
      discovery: discoveryResult,
      matching: matchingResult,
      applications: {
        processed: results.length,
        remainingLimit: Math.max(0, remainingLimit - results.length),
        results,
      },
    };
  }
}

export default new AutomationOrchestratorService();
