// file to create the service for the automation orchestration

// importing the required modules
import mongoose from "mongoose";
import { UnrecoverableError } from "bullmq";

import CandidatePreferencesModel from "../models/candidatePreference.model.js";
import DiscoveryRunModel from "../models/discovery-run.model.js";
import UserJobMatchModel from "../models/user-job-match.model.js";
import ApplicationModel from "../models/application.model.js";
import { User } from "../models/user.model.js";

import ApplicationQuotaService from "./application-quota.service.js";
import { DEFAULT_DISCOVERY_INTERVAL_MINUTES } from "./automation-scheduler.service.js";
import EmailSubmissionService from "./email-submission.service.js";
import JobDiscoveryService from "./job-discovery.service.js";
import JobIngestionService from "./job.service.js";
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
      throw new UnrecoverableError("Automation is not active");
    }

    const discoveryRun = await DiscoveryRunModel.create({
      userId: new mongoose.Types.ObjectId(userId),
      startedAt: new Date(),
      status: "running",
    }).catch(() => null);

    try {
      // 1. Expire stale jobs and discover jobs across configured sources.
      await JobIngestionService.expireStaleJobs().catch((error) => {
        console.error("[AutomationOrchestrator] Stale job expiry failed:", error);
      });

      const discoveryResult = await JobDiscoveryService.discoverJobs(preferences);

      // 2. Match discovered jobs.
      const matchingResult =
        await JobMatchingPipelineService.matchJobsForUser(userId);

      // 3. Calculate today's application usage (IST).
      const applicationsToday =
        await ApplicationQuotaService.getUsageToday(userId);

      const remainingLimit = Math.max(
        0,
        preferences.dailyApplicationLimit - applicationsToday,
      );

      let processedCount = 0;
      const results = [];
      let limitReachedMessage: string | undefined;

      if (remainingLimit === 0) {
        limitReachedMessage = "Daily application limit reached";
      } else {
        const existingJobIds = await ApplicationModel.distinct("jobId", {
          userId,
        });

        const activeJobIds = await JobModel.distinct("_id", {
          isActive: true,
        });
        const successfullyMatchedJobIds = new Set(
          matchingResult.processedJobIds,
        );
        const eligibleJobIds = activeJobIds
          .filter((jobId) => successfullyMatchedJobIds.has(jobId.toString()))
          .map((jobId) => jobId.toString());

        // 4. Retrieve qualified, non-rejected matches above the user's minimum score.
        const qualifiedMatches = await UserJobMatchModel.find({
          userId,
          isQualified: true,
          isRejected: { $ne: true },
          overallScore: { $gte: preferences.minMatchScore },
          jobId: {
            $in: eligibleJobIds,
            $nin: existingJobIds,
          },
        })
          .sort({ overallScore: -1 })
          .limit(remainingLimit);

        // 5. Prepare each eligible application (manual approval required before sending).
        for (const match of qualifiedMatches) {
          const latestPreferences = await CandidatePreferencesModel.findOne({
            userId,
          });
          if (!latestPreferences?.isActive) {
            break;
          }

          try {
            const result = await ApplicationSubmissionService.submitApplication(
              userId,
              match._id.toString(),
              { source: "automation" },
            );

            results.push(result);
            if (result.success) {
              processedCount++;
            }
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
      }

      const completedAt = new Date();
      if (discoveryRun?._id) {
        const hasSourceFailures = (discoveryResult.sources ?? []).some(
          (source) => source.status === "failed",
        );
        await DiscoveryRunModel.updateOne(
          { _id: discoveryRun._id },
          {
            $set: {
              finishedAt: completedAt,
              status: hasSourceFailures ? "partial" : "completed",
              sources: discoveryResult.sources ?? [],
              totalFound: discoveryResult.jobsFound ?? 0,
              totalInserted: discoveryResult.ingestion?.inserted ?? 0,
              totalUpdated: discoveryResult.ingestion?.updated ?? 0,
              jobsMatched: matchingResult.qualified ?? 0,
              applicationsPrepared: processedCount,
            },
          },
        ).catch(() => {});
      }

      const user = await User.findById(userId)
        .select("name email")
        .catch(() => null);
      if (user?.email) {
        await EmailSubmissionService.sendDiscoverySummaryEmail({
          recipientEmail: user.email,
          recipientName: user.name,
          jobsFound: discoveryResult.jobsFound ?? 0,
          jobsInserted: discoveryResult.ingestion?.inserted ?? 0,
          jobsUpdated: discoveryResult.ingestion?.updated ?? 0,
          qualifiedCount: matchingResult.qualified ?? 0,
          applicationsPrepared: processedCount,
          intervalMinutes:
            preferences.discoveryIntervalMinutes ??
            DEFAULT_DISCOVERY_INTERVAL_MINUTES,
          sources: (discoveryResult.sources ?? []).map((source) => ({
            name: source.name,
            status: source.status,
            found: source.found,
            error: source.error ?? null,
          })),
          runAt: completedAt,
        }).catch((emailError) => {
          console.error(
            "[AutomationOrchestrator] Discovery summary email failed:",
            emailError,
          );
        });
      }

      return {
        discovery: discoveryResult,
        matching: matchingResult,
        applications: limitReachedMessage
          ? {
              processed: 0,
              remainingLimit: 0,
              message: limitReachedMessage,
            }
          : {
              processed: processedCount,
              remainingLimit: Math.max(0, remainingLimit - processedCount),
              results,
            },
      };
    } catch (error) {
      if (discoveryRun?._id) {
        await DiscoveryRunModel.updateOne(
          { _id: discoveryRun._id },
          {
            $set: {
              finishedAt: new Date(),
              status: "failed",
              errorMessage:
                error instanceof Error ? error.message : "Discovery run failed",
            },
          },
        ).catch(() => {});
      }
      throw error;
    }
  }
}

export default new AutomationOrchestratorService();
