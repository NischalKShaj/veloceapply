import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findActivePreferences: vi.fn(),
  setGlobalConcurrency: vi.fn(),
  upsertJobScheduler: vi.fn(),
  removeJobScheduler: vi.fn(),
  getJobScheduler: vi.fn(),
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
    getJobScheduler: mocks.getJobScheduler,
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
    mocks.getJobScheduler.mockResolvedValue(undefined);
    mocks.closeQueue.mockResolvedValue(undefined);
  });

  it("schedules continuous discovery every 4 hours (240 minutes) by default", async () => {
    await AutomationSchedulerService.scheduleDiscoveryRun(USER_ID);

    expect(mocks.upsertJobScheduler).toHaveBeenCalledWith(
      `automation-daily-${USER_ID}`,
      { every: 240 * 60_000 },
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

  it("clamps discovery interval between 30 and 1440 minutes", async () => {
    await AutomationSchedulerService.scheduleDiscoveryRun(USER_ID, 10);
    expect(mocks.upsertJobScheduler).toHaveBeenLastCalledWith(
      `automation-daily-${USER_ID}`,
      { every: 30 * 60_000 },
      expect.any(Object),
    );

    await AutomationSchedulerService.scheduleDiscoveryRun(USER_ID, 2000);
    expect(mocks.upsertJobScheduler).toHaveBeenLastCalledWith(
      `automation-daily-${USER_ID}`,
      { every: 1440 * 60_000 },
      expect.any(Object),
    );
  });

  it("removes the scheduler when automation is paused", async () => {
    await AutomationSchedulerService.removeDailyRun(USER_ID);

    expect(mocks.removeJobScheduler).toHaveBeenCalledWith(
      `automation-daily-${USER_ID}`,
    );
  });

  it("returns the next scheduled discovery timestamp when active", async () => {
    const nextMs = Date.now() + 30 * 60_000;
    mocks.getJobScheduler.mockResolvedValueOnce({ next: nextMs });

    const nextRun = await AutomationSchedulerService.getNextRunAt(USER_ID);
    expect(nextRun?.getTime()).toBe(nextMs);
  });

  it("restores schedules with saved intervals for active users on worker startup", async () => {
    mocks.findActivePreferences.mockResolvedValue([
      { userId: { toString: () => USER_ID }, discoveryIntervalMinutes: 30 },
      { userId: { toString: () => "another-user" }, discoveryIntervalMinutes: 60 },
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
      { every: 30 * 60_000 },
      expect.any(Object),
    );
    expect(mocks.upsertJobScheduler).toHaveBeenNthCalledWith(
      2,
      "automation-daily-another-user",
      { every: 60 * 60_000 },
      expect.any(Object),
    );
  });
});
