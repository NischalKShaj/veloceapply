import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  countDocuments: vi.fn(),
  findById: vi.fn(),
  findOneAndUpdate: vi.fn(),
  updateOne: vi.fn(),
}));

vi.mock("../models/application.model.js", () => ({
  default: { countDocuments: mocks.countDocuments },
}));
vi.mock("../models/user.model.js", () => ({
  User: {
    findById: mocks.findById,
    findOneAndUpdate: mocks.findOneAndUpdate,
    updateOne: mocks.updateOne,
  },
}));

import ApplicationQuotaService from "./application-quota.service.js";

const USER_ID = "6b0408afc847f51faec9a00e";
const APPLICATION_ID = "6b0408afc847f51faec9a010";
type UsageFilter = {
  $or: [
    { dailyApplicationUsageDate: { $ne: string } },
    {
      dailyApplicationUsageDate: string;
      dailyApplicationUsageCount: { $lt: number };
    },
  ];
};

describe("ApplicationQuotaService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.countDocuments.mockResolvedValue(0);
    mocks.findById.mockResolvedValue(null);
    mocks.findOneAndUpdate.mockResolvedValue({});
  });

  it("uses an atomic per-user daily counter to cap concurrent reservations", async () => {
    let usageDate: string | null = null;
    let usageCount = 0;
    mocks.findOneAndUpdate.mockImplementation(
      async (filter: UsageFilter) => {
        const sameDayCondition = filter.$or[1];
        const limit = sameDayCondition.dailyApplicationUsageCount.$lt;
        const dateKey = filter.$or[0].dailyApplicationUsageDate.$ne;

        if (usageDate === dateKey && usageCount >= limit) return null;

        usageCount = usageDate === dateKey ? usageCount + 1 : 1;
        usageDate = dateKey;
        return {
          dailyApplicationUsageDate: usageDate,
          dailyApplicationUsageCount: usageCount,
        };
      },
    );

    const reservations = await Promise.all(
      Array.from({ length: 8 }, () =>
        ApplicationQuotaService.reserveDailySlot(USER_ID, 3),
      ),
    );

    expect(reservations.filter(Boolean)).toHaveLength(3);
    expect(usageCount).toBe(3);
    expect(mocks.findOneAndUpdate).toHaveBeenCalledTimes(8);
    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: expect.anything(),
        $or: expect.arrayContaining([
          expect.objectContaining({
            dailyApplicationUsageDate: expect.any(Object),
          }),
          expect.objectContaining({
            dailyApplicationUsageCount: { $lt: 3 },
          }),
        ]),
      }),
      expect.arrayContaining([
        expect.objectContaining({
          $set: expect.objectContaining({
            dailyApplicationUsageCount: expect.objectContaining({
              $cond: expect.any(Array),
            }),
          }),
        }),
      ]),
      { returnDocument: "after", updatePipeline: true },
    );
  });

  it("blocks reservations once existing same-day applications have used the limit", async () => {
    mocks.countDocuments.mockResolvedValue(2);

    await expect(
      ApplicationQuotaService.reserveDailySlot(USER_ID, 2),
    ).resolves.toBeNull();
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("does not count the prepared application twice when reserving at authorization time", async () => {
    const reservation = await ApplicationQuotaService.reserveDailySlot(
      USER_ID,
      5,
      APPLICATION_ID,
    );

    expect(reservation).not.toBeNull();
    expect(mocks.countDocuments).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: { $ne: expect.anything() },
      }),
    );
  });

  it("releases a slot when application creation fails", async () => {
    const reservation = await ApplicationQuotaService.reserveDailySlot(
      USER_ID,
      1,
    );
    if (!reservation) throw new Error("Expected a daily slot reservation");

    await ApplicationQuotaService.releaseDailySlot(USER_ID, reservation);

    expect(mocks.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        dailyApplicationUsageDate: reservation.dateKey,
        dailyApplicationUsageCount: { $gt: 0 },
      }),
      { $inc: { dailyApplicationUsageCount: -1 } },
    );
  });

  it("excludes failed and rejected applications when counting existing daily usage", async () => {
    await ApplicationQuotaService.reserveDailySlot(USER_ID, 5);

    expect(mocks.countDocuments).toHaveBeenCalledWith(
      expect.objectContaining({
        result: { $nin: ["failed", "rejected"] },
      }),
    );
  });

  it("reconciles carried-over user usage with applications created today", async () => {
    const today = ApplicationQuotaService.getTodayDateKey();
    mocks.countDocuments.mockResolvedValueOnce(1);
    mocks.findById.mockResolvedValueOnce({
      dailyApplicationUsageDate: today,
      dailyApplicationUsageCount: 3,
    });

    await expect(ApplicationQuotaService.getUsageToday(USER_ID)).resolves.toBe(
      3,
    );
  });
});
