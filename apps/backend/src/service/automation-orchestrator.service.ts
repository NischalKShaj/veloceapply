// file to create the service for the automation orchestration

// importing the required modules
import mongoose from "mongoose";

import CandidatePreferencesModel from "../models/candidatePreference.model.js";

import JobDiscoveryService from "./job-discovery.service.js";
import JobMatchingPipelineService from "./job-matching-pipeline.service.js";

class AutomationOrchestratorService {
  async runAutomation(userId: string) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error("Invalid user ID");
    }

    // 1. Retrieve candidate preferences.
    const preferences = await CandidatePreferencesModel.findOne({
      userId,
    });

    if (!preferences) {
      throw new Error("Candidate preferences not found");
    }

    // 2. Check whether automation is enabled.
    if (!preferences.isActive) {
      throw new Error("Automation is not active");
    }

    // 3. Discover jobs using candidate preferences.
    const discoveryResult = await JobDiscoveryService.discoverJobs(preferences);

    // 4. Match discovered jobs against the candidate's resume.
    const matchingResult =
      await JobMatchingPipelineService.matchJobsForUser(userId);

    return {
      discovery: discoveryResult,
      matching: matchingResult,
    };
  }
}

export default new AutomationOrchestratorService();
