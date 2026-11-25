// file to write controller for the job discover part

// importing the required modules

import type { Request, Response } from "express";

import JobDiscoveryService from "../service/job-discovery.service.js";
import CandidatePreferencesService from "../service/candidate.service.js";

class JobDiscoveryController {
  async discoverJobs(req: Request, res: Response) {
    try {
      const userId = req.userId;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
      }

      // Retrieve the user's saved preferences
      const preferences =
        await CandidatePreferencesService.getPreferences(userId);

      if (!preferences) {
        return res.status(404).json({
          success: false,
          message: "Candidate preferences not found",
        });
      }

      // Discover and save matching jobs
      const result = await JobDiscoveryService.discoverJobs({
        targetRoles: preferences.targetRoles,
        preferredLocations: preferences.preferredLocations,
        workMode: preferences.workMode,
        minSalaryLpa: preferences.minSalaryLpa,
        experienceYears: preferences.experienceYears,
        mandatorySkills: preferences.mandatorySkills,
        preferredSkills: preferences.preferredSkills,
      });

      return res.status(200).json({
        success: true,
        message: "Job discovery completed",
        data: result,
      });
    } catch (error) {
      console.error("[JobDiscoveryController]", error);

      return res.status(500).json({
        success: false,
        message: "Job discovery failed",
      });
    }
  }
}

export default new JobDiscoveryController();
