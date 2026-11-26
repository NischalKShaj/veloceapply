// file to create the controller for the automation

// importing the required modules
import type { Request, Response } from "express";

import AutomationQueue from "../queue/automation.queue.js";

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

      const job = await AutomationQueue.add(
        "run-automation",
        {
          userId,
          requestedAt: new Date().toISOString(),
        },
        {
          jobId: `automation-${userId}`,
          attempts: 1,
          removeOnComplete: true,
          removeOnFail: true,
        }, 
      );

      return res.status(202).json({
        success: true,
        message: "Automation job added to queue",
        data: {
          jobId: job.id,
          status: "queued",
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
}

export default new AutomationController();
