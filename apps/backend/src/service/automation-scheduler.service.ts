import CandidatePreferencesModel from "../models/candidatePreference.model.js";
import AutomationQueue from "../queue/automation.queue.js";

const DAILY_SCHEDULE = {
  pattern: "30 4 * * *",
  tz: "UTC",
} as const;

const schedulerIdForUser = (userId: string) => `automation-daily-${userId}`;

class AutomationSchedulerService {
  async scheduleDailyRun(userId: string) {
    return AutomationQueue.upsertJobScheduler(
      schedulerIdForUser(userId),
      DAILY_SCHEDULE,
      {
        name: "run-automation",
        data: { userId },
        opts: {
          attempts: 3,
          backoff: {
            type: "exponential",
            delay: 5000,
          },
          removeOnComplete: true,
          removeOnFail: { age: 604800 },
        },
      },
    );
  }

  async removeDailyRun(userId: string) {
    return AutomationQueue.removeJobScheduler(schedulerIdForUser(userId));
  }

  async scheduleActiveUsers() {
    await AutomationQueue.setGlobalConcurrency(1);

    const activePreferences = await CandidatePreferencesModel.find({
      isActive: true,
    });

    for (const preferences of activePreferences) {
      await this.scheduleDailyRun(preferences.userId.toString());
    }
  }

  async close() {
    await AutomationQueue.close();
  }
}

export const automationSchedulerService = new AutomationSchedulerService();

export default automationSchedulerService;
