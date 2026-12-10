import { describe, expect, it, vi } from "vitest";

let capturedProcessor: ((job: { data: { applicationId: string } }) => Promise<unknown>) | undefined;

vi.mock("bullmq", () => ({
  Worker: class MockWorker {
    constructor(
      _queueName: string,
      processor: (job: { data: { applicationId: string } }) => Promise<unknown>,
    ) {
      capturedProcessor = processor;
    }
    on() {}
    async close() {}
  },
}));

import { ApplicationExecutionWorkerService } from "./application-execution.worker.js";

describe("ApplicationExecutionWorkerService manual-only approval", () => {
  it("never calls automatic authorization after preparing a browser form", async () => {
    const executionService = {
      claimExecution: vi.fn().mockResolvedValue({ _id: "app-1" }),
      getBrowserContext: vi.fn().mockResolvedValue({
        applicationId: "app-1",
        resume: { sha256: "digest" },
      }),
      recordOutcome: vi.fn().mockResolvedValue({}),
      recordFailure: vi.fn().mockResolvedValue(undefined),
      authorizeAutomatically: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined),
    };
    const browserAutomation = {
      canSubmitApplications: true,
      execute: vi.fn().mockResolvedValue({
        status: "awaiting_authorization",
        message: "Ready for manual review.",
      }),
    };

    const worker = new ApplicationExecutionWorkerService(
      "application-execution-test",
      { host: "127.0.0.1", port: 6379 },
      executionService as never,
      browserAutomation as never,
    );

    worker.start();
    const outcome = await capturedProcessor!({ data: { applicationId: "app-1" } });

    expect(outcome).toEqual({
      status: "awaiting_authorization",
      message: "Ready for manual review.",
    });
    expect(executionService.recordOutcome).toHaveBeenCalledWith("app-1", {
      status: "awaiting_authorization",
      message: "Ready for manual review.",
    });
    expect(executionService.authorizeAutomatically).not.toHaveBeenCalled();
  });
});
