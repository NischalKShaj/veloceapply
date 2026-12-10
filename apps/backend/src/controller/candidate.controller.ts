// file for the controller for the candidate

// importing the required modules
import type { Request, Response } from "express";

import CandidatePreferencesService from "../service/candidate.service";
import AutomationSchedulerService from "../service/automation-scheduler.service.js";
import { CandidatePreferencesSchema } from "../validators/candidate-preference.validator";

class CandidatePreferencesController {
  savePreferences = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.userId) {
        res.status(401).json({
          success: false,
          message: "Authentication required",
        });
        return;
      }

      const validationResult = CandidatePreferencesSchema.safeParse(req.body);

      if (!validationResult.success) {
        res.status(400).json({
          success: false,
          message: "Invalid candidate preferences",
          errors: validationResult.error.flatten(),
        });
        return;
      }

      const preferences = await CandidatePreferencesService.savePreferences(
        req.userId,
        validationResult.data,
      );

      if (preferences.isActive) {
        await AutomationSchedulerService.scheduleDiscoveryRun(
          req.userId,
          preferences.discoveryIntervalMinutes,
        );
      } else {
        await AutomationSchedulerService.removeDailyRun(req.userId);
      }

      res.status(200).json({
        success: true,
        message: "Candidate preferences saved successfully",
        data: preferences,
      });
    } catch (error) {
      console.error("[CandidatePreferencesController] Save failed:", error);

      res.status(500).json({
        success: false,
        message: "Failed to save candidate preferences",
      });
    }
  };

  getPreferences = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.userId) {
        res.status(401).json({
          success: false,
          message: "Authentication required",
        });
        return;
      }

      const preferences = await CandidatePreferencesService.getPreferences(
        req.userId,
      );

      if (!preferences) {
        res.status(404).json({
          success: false,
          message: "Candidate preferences not found",
        });
        return;
      }

      res.status(200).json({
        success: true,
        message: "Candidate preferences retrieved successfully",
        data: preferences,
      });
    } catch (error) {
      console.error(
        "[CandidatePreferencesController] Retrieval failed:",
        error,
      );

      res.status(500).json({
        success: false,
        message: "Failed to retrieve candidate preferences",
      });
    }
  };
}

export default new CandidatePreferencesController();
