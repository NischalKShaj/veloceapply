// file to create the controller for the job matching

// importing the required modules
import type { Request, Response } from "express";

import JobMatchingPipelineService from "../service/job-matching-pipeline.service.js";

class JobMatchingController {
  async matchJobs(req: Request, res: Response) {
    try {
      const userId = req.userId;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
      }

      const result = await JobMatchingPipelineService.matchJobsForUser(userId);

      return res.status(200).json({
        success: true,
        message: "Job matching completed successfully",
        data: result,
      });
    } catch (error) {
      console.error("Job matching error:", error);

      return res.status(500).json({
        success: false,
        message:
          error instanceof Error ? error.message : "Failed to match jobs",
      });
    }
  }
}

export default new JobMatchingController();
