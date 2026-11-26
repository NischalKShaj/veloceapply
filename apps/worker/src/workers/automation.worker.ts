// file to create the automation worker for the job search and sending

// importing the required modules
import AutomationOrchestratorService from "backend/automation";
import { Worker } from "bullmq";

import RedisConfig from "../config/redis.config.js";

interface AutomationJobData {
  userId: string;
  requestedAt: string;
}

class AutomationWorkerService {
  private worker: Worker<AutomationJobData> | null = null;

  start() {
    this.worker = new Worker<AutomationJobData>(
      "automation",
      async (job) => {
        console.log(`Processing automation for user: ${job.data.userId}`);

        console.log(`Job ID: ${job.id}`);
        console.log(`Requested at: ${job.data.requestedAt}`);

        // Automation orchestrator will be connected here.

        const result = await AutomationOrchestratorService.runAutomation(
          job.data.userId,
        );

        console.log("Automation execution result:");
        console.log(JSON.stringify(result, null, 2));

        return result;
      },
      {
        connection: RedisConfig,
        concurrency: 1,
      },
    );

    this.worker.on("completed", (job) => {
      console.log(`Automation job ${job.id} completed`);
    });

    this.worker.on("failed", (job, error) => {
      console.error(`Automation job ${job?.id} failed:`, error.message);
    });

    this.worker.on("error", (error) => {
      console.error("Worker error:", error);
    });

    console.log("VeloceApply Automation Worker started");
  }

  async stop() {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
      console.log("Automation Worker stopped");
    }
  }
}

export const automationWorkerService = new AutomationWorkerService();
