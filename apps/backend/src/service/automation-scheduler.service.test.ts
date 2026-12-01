import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findActivePreferences: vi.fn(),
  setGlobalConcurrency: vi.fn(),
  upsertJobScheduler: vi.fn(),
  removeJobScheduler: vi.fn(),
  closeQueue: vi.fn(),
}));

vi.mock("../models/candidatePreference.model.js", () => ({
  default: {
    find: mocks.findActivePreferences,
  },
}));

vi.mock("../queue/automation.queue.js", () => ({
  default: {
    setGlobalConcurrency: mocks.setGlobalConcurrency,
    upsertJobScheduler: mocks.upsertJobScheduler,
    removeJobScheduler: mocks.removeJobScheduler,
    close: mocks.closeQueue,
  },
}));

import AutomationSchedulerService from "./automation-scheduler.service.js";

const USER_ID = "6b0408afc847f51faec9a00e";

describe("AutomationSchedulerService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.setGlobalConcurrency.mockResolvedValue(undefined);
    mocks.upsertJobScheduler.mockResolvedValue({});
    mocks.removeJobScheduler.mockResolvedValue(true);
    mocks.closeQueue.mockResolvedValue(undefined);
  });

  it("schedules a daily run at 10:00 IST", async () => {
    await AutomationSchedulerService.scheduleDailyRun(USER_ID);

    expect(mocks.upsertJobScheduler).toHaveBeenCalledWith(
      `automation-daily-${USER_ID}`,
      { pattern: "30 4 * * *", tz: "UTC" },
      {
        name: "run-automation",
        data: { userId: USER_ID },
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
  });

  it("removes the daily scheduler when automation is paused", async () => {
    await AutomationSchedulerService.removeDailyRun(USER_ID);

    expect(mocks.removeJobScheduler).toHaveBeenCalledWith(
      `automation-daily-${USER_ID}`,
    );
  });

  it("restores schedules for active users when the worker starts", async () => {
    mocks.findActivePreferences.mockResolvedValue([
      { userId: { toString: () => USER_ID } },
      { userId: { toString: () => "another-user" } },
    ]);

    await AutomationSchedulerService.scheduleActiveUsers();

    expect(mocks.findActivePreferences).toHaveBeenCalledWith({
      isActive: true,
    });
    expect(mocks.setGlobalConcurrency).toHaveBeenCalledWith(1);
    expect(mocks.upsertJobScheduler).toHaveBeenCalledTimes(2);
    expect(mocks.upsertJobScheduler).toHaveBeenNthCalledWith(
      1,
      `automation-daily-${USER_ID}`,
      expect.any(Object),
      expect.any(Object),
    );
    expect(mocks.upsertJobScheduler).toHaveBeenNthCalledWith(
      2,
      "automation-daily-another-user",
      expect.any(Object),
      expect.any(Object),
    );
  });
});
