import ApplicationExecutionService from "backend/application-execution";
import { Worker } from "bullmq";

import RedisConfig from "../config/redis.config.js";
import BrowserAutomationService from "../application-automation/browser-automation.service.js";

interface ApplicationExecutionJobData {
  applicationId: string;
}

export class ApplicationExecutionWorkerService {
  private worker: Worker<ApplicationExecutionJobData> | null = null;

  constructor(
    private readonly queueName = "application-execution",
    private readonly connection = RedisConfig,
    private readonly executionService = ApplicationExecutionService,
    private readonly browserAutomation = BrowserAutomationService,
  ) {}

  start() {
    this.worker = new Worker<ApplicationExecutionJobData>(
      this.queueName,
      async (job) => {
        const application = await this.executionService.claimExecution(
          job.data.applicationId,
        );
        if (!application) {
          return { skipped: true, reason: "Application is no longer queued." };
        }

        try {
          const context =
            await this.executionService.getBrowserContext(application);
          const outcome = await this.browserAutomation.execute(context);
          await this.executionService.recordOutcome(
            job.data.applicationId,
            outcome,
          );
          if (
            outcome.status === "awaiting_authorization" &&
            this.browserAutomation.canSubmitApplications
          ) {
            const authorization =
              await this.executionService.authorizeAutomatically(
                job.data.applicationId,
                context.resume.sha256,
              );
            return { ...outcome, automaticAuthorization: authorization.status };
          }

          return outcome;
        } catch (error) {
          await this.executionService.recordFailure(
            job.data.applicationId,
            error,
          );
          throw error;
        }
      },
      {
        connection: this.connection,
        concurrency: 1,
        lockDuration: 180_000,
        stalledInterval: 30_000,
        maxStalledCount: 2,
      },
    );

    this.worker.on("completed", (job) => {
      console.log(`Application execution job ${job.id} completed`);
    });

    this.worker.on("failed", (job, error) => {
      console.error(
        `Application execution job ${job?.id} failed:`,
        error.message,
      );
      if (job) {
        void this.executionService.recordFailure(
          job.data.applicationId,
          error,
        ).catch((persistenceError: unknown) => {
          console.error(
            `Failed to persist application execution failure for ${job.data.applicationId}:`,
            persistenceError,
          );
        });
      }
    });

    this.worker.on("error", (error) => {
      console.error("Application execution worker error:", error);
    });

    console.log("VeloceApply Application Execution Worker started");
  }

  async stop() {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
      await this.executionService.close();
      console.log("Application Execution Worker stopped");
    }
  }
}

export const applicationExecutionWorkerService =
  new ApplicationExecutionWorkerService();
