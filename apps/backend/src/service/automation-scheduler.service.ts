import CandidatePreferencesModel from "../models/candidatePreference.model.js";
import AutomationQueue from "../queue/automation.queue.js";

export const DEFAULT_DISCOVERY_INTERVAL_MINUTES = 240;
export const MIN_DISCOVERY_INTERVAL_MINUTES = 30;
export const MAX_DISCOVERY_INTERVAL_MINUTES = 1440;

const normalizeIntervalMinutes = (intervalMinutes?: number): number => {
  if (
    typeof intervalMinutes !== "number" ||
    !Number.isFinite(intervalMinutes)
  ) {
    return DEFAULT_DISCOVERY_INTERVAL_MINUTES;
  }

  return Math.min(
    MAX_DISCOVERY_INTERVAL_MINUTES,
    Math.max(MIN_DISCOVERY_INTERVAL_MINUTES, Math.round(intervalMinutes)),
  );
};

const schedulerIdForUser = (userId: string) => `automation-daily-${userId}`;

class AutomationSchedulerService {
  async scheduleDiscoveryRun(
    userId: string,
    intervalMinutes: number = DEFAULT_DISCOVERY_INTERVAL_MINUTES,
  ) {
    const normalizedMinutes = normalizeIntervalMinutes(intervalMinutes);
    return AutomationQueue.upsertJobScheduler(
      schedulerIdForUser(userId),
      { every: normalizedMinutes * 60_000 },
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

  async scheduleDailyRun(userId: string, intervalMinutes?: number) {
    return this.scheduleDiscoveryRun(userId, intervalMinutes);
  }

  async removeDailyRun(userId: string) {
    return AutomationQueue.removeJobScheduler(schedulerIdForUser(userId));
  }

  async getNextRunAt(userId: string): Promise<Date | null> {
    const scheduler = await AutomationQueue.getJobScheduler(
      schedulerIdForUser(userId),
    );
    return typeof scheduler?.next === "number"
      ? new Date(scheduler.next)
      : null;
  }

  async scheduleActiveUsers() {
    await AutomationQueue.setGlobalConcurrency(1);

    const activePreferences = await CandidatePreferencesModel.find({
      isActive: true,
    });

    for (const preferences of activePreferences) {
      await this.scheduleDiscoveryRun(
        preferences.userId.toString(),
        preferences.discoveryIntervalMinutes,
      );
    }
  }

  async close() {
    await AutomationQueue.close();
  }
}

export const automationSchedulerService = new AutomationSchedulerService();

export default automationSchedulerService;
