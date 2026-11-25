import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UnrecoverableError } from "bullmq";

const redisMocks = vi.hoisted(() => ({
  eval: vi.fn(),
}));

vi.mock("ioredis", () => ({
  default: class MockRedis {
    eval = redisMocks.eval;

    constructor() {}
  },
}));

import JobvettaQuotaService from "./jobvetta-quota.service.js";

describe("JobvettaQuotaService", () => {
  beforeEach(() => {
    redisMocks.eval.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should allow a request within the daily budget", async () => {
    redisMocks.eval.mockResolvedValueOnce(1);

    const result = await JobvettaQuotaService.consumeRequest();

    expect(result).toBe(1);
    expect(redisMocks.eval).toHaveBeenCalledTimes(1);
  });

  it("should block requests when the daily budget is exhausted", async () => {
    for (let count = 1; count <= 8; count++) {
      redisMocks.eval.mockResolvedValueOnce(count);
    }

    redisMocks.eval.mockResolvedValueOnce(0);

    for (let count = 1; count <= 8; count++) {
      await expect(JobvettaQuotaService.consumeRequest()).resolves.toBe(count);
    }

    await expect(JobvettaQuotaService.consumeRequest()).rejects.toBeInstanceOf(
      UnrecoverableError,
    );

    expect(redisMocks.eval).toHaveBeenCalledTimes(9);
  });

  it("should use a UTC-based Redis key", async () => {
    redisMocks.eval.mockResolvedValueOnce(1);

    await JobvettaQuotaService.consumeRequest();

    const redisKey = redisMocks.eval.mock.calls[0][2];

    expect(redisKey).toMatch(/^jobvetta:requests:\d{4}-\d{2}-\d{2}$/);
  });

  it("should pass the configured daily limit to Redis", async () => {
    redisMocks.eval.mockResolvedValueOnce(1);

    await JobvettaQuotaService.consumeRequest();

    const dailyLimit = redisMocks.eval.mock.calls[0][3];

    expect(dailyLimit).toBe(8);
  });
});
