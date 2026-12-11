// file to create the controller for the automation

// importing the required modules
import type { Request, Response } from "express";

import AutomationQueue from "../queue/automation.queue.js";
import CandidatePreferencesService from "../service/candidate.service.js";
import AutomationSchedulerService, {
  DEFAULT_DISCOVERY_INTERVAL_MINUTES,
} from "../service/automation-scheduler.service.js";

class AutomationController {
  async start(req: Request, res: Response) {
    try {
      const userId = req.userId;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
      }

      const preferences =
        await CandidatePreferencesService.setAutomationActive(userId, true);

      if (!preferences) {
        return res.status(404).json({
          success: false,
          message: "Save job preferences before starting automation",
        });
      }

      let jobId: string | undefined;

      try {
        await AutomationSchedulerService.scheduleDiscoveryRun(
          userId,
          preferences.discoveryIntervalMinutes,
        );

        const job = await AutomationQueue.add(
          "run-automation",
          {
            userId,
          },
          {
            deduplication: { id: `automation-${userId}` },
            attempts: 3,
            removeOnComplete: true,
            removeOnFail: { age: 604800 },
          },
        );
        jobId = job.id;
      } catch (error) {
        try {
          await AutomationSchedulerService.removeDailyRun(userId);
        } catch (rollbackError) {
          console.error(
            "Failed to remove automation schedule after queueing failed:",
            rollbackError,
          );
        }

        try {
          await CandidatePreferencesService.setAutomationActive(userId, false);
        } catch (rollbackError) {
          console.error(
            "Failed to deactivate automation after queueing failed:",
            rollbackError,
          );
        }

        throw error;
      }

      return res.status(202).json({
        success: true,
        message: "Continuous discovery queued and scheduled",
        data: {
          jobId,
          status: "queued",
          intervalMinutes:
            preferences.discoveryIntervalMinutes ??
            DEFAULT_DISCOVERY_INTERVAL_MINUTES,
        },
      });
    } catch (error) {
      console.error("Automation queue error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to start automation",
      });
    }
  }

  async pause(req: Request, res: Response) {
    try {
      const userId = req.userId;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
      }

      const preferences =
        await CandidatePreferencesService.setAutomationActive(userId, false);

      if (!preferences) {
        return res.status(404).json({
          success: false,
          message: "Candidate preferences not found",
        });
      }

      await AutomationSchedulerService.removeDailyRun(userId);

      return res.status(200).json({
        success: true,
        message: "Automation paused",
        data: {
          isActive: preferences.isActive,
        },
      });
    } catch (error) {
      console.error("Automation pause error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to pause automation",
      });
    }
  }
}

export default new AutomationController();
