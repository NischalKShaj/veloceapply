import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  queueAdd: vi.fn(),
  setAutomationActive: vi.fn(),
  scheduleDiscoveryRun: vi.fn(),
  removeDailyRun: vi.fn(),
}));

vi.mock("../queue/automation.queue.js", () => ({
  default: {
    add: mocks.queueAdd,
  },
}));

vi.mock("../service/candidate.service.js", () => ({
  default: {
    setAutomationActive: mocks.setAutomationActive,
  },
}));

vi.mock("../service/automation-scheduler.service.js", () => ({
  default: {
    scheduleDiscoveryRun: mocks.scheduleDiscoveryRun,
    removeDailyRun: mocks.removeDailyRun,
  },
}));

import AutomationController from "./automation.controller.js";

const USER_ID = "6b0408afc847f51faec9a00e";

const createResponse = () => {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
};

describe("AutomationController", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.setAutomationActive.mockResolvedValue({
      isActive: true,
      discoveryIntervalMinutes: 30,
    });
    mocks.scheduleDiscoveryRun.mockResolvedValue({});
    mocks.removeDailyRun.mockResolvedValue(true);
    mocks.queueAdd.mockResolvedValue({ id: "42" });
  });

  it("enqueues immediate runs using BullMQ deduplication instead of a static jobId so failed jobs can be retried", async () => {
    const req = { userId: USER_ID } as unknown as Request;
    const res = createResponse();

    await AutomationController.start(req, res as unknown as Response);

    expect(res.statusCode).toBe(202);
    expect(mocks.scheduleDiscoveryRun).toHaveBeenCalledWith(USER_ID, 30);
    expect(mocks.queueAdd).toHaveBeenCalledWith(
      "run-automation",
      { userId: USER_ID },
      {
        deduplication: { id: `automation-${USER_ID}` },
        attempts: 3,
        removeOnComplete: true,
        removeOnFail: { age: 604800 },
      },
    );
    const options = mocks.queueAdd.mock.calls[0][2] as Record<string, unknown>;
    expect(options).not.toHaveProperty("jobId");
  });

  it("rolls back daily schedule and active state when queue insertion fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.queueAdd.mockRejectedValueOnce(new Error("Redis down"));
    const req = { userId: USER_ID } as unknown as Request;
    const res = createResponse();

    await AutomationController.start(req, res as unknown as Response);

    expect(res.statusCode).toBe(500);
    expect(mocks.removeDailyRun).toHaveBeenCalledWith(USER_ID);
    expect(mocks.setAutomationActive).toHaveBeenLastCalledWith(USER_ID, false);
  });
});
