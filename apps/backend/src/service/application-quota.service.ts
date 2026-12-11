import mongoose from "mongoose";

import ApplicationModel from "../models/application.model.js";
import { User } from "../models/user.model.js";

export interface DailyApplicationReservation {
  dateKey: string;
}

const getIndiaDay = (date: Date) => {
  const dateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

  return {
    dateKey,
    start: new Date(`${dateKey}T00:00:00+05:30`),
  };
};

class ApplicationQuotaService {
  async reserveDailySlot(
    userId: string,
    dailyLimit: number,
    excludeApplicationId?: string,
  ): Promise<DailyApplicationReservation | null> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error("Invalid user ID");
    }
    if (
      excludeApplicationId &&
      !mongoose.Types.ObjectId.isValid(excludeApplicationId)
    ) {
      throw new Error("Invalid application ID");
    }

    const userObjectId = new mongoose.Types.ObjectId(userId);
    const { dateKey, start } = getIndiaDay(new Date());
    const existingApplications = await ApplicationModel.countDocuments({
      userId: userObjectId,
      createdAt: { $gte: start },
      result: { $nin: ["failed", "rejected"] },
      ...(excludeApplicationId
        ? { _id: { $ne: new mongoose.Types.ObjectId(excludeApplicationId) } }
        : {}),
    });

    if (existingApplications >= dailyLimit) return null;

    const user = await User.findOneAndUpdate(
      {
        _id: userObjectId,
        $or: [
          { dailyApplicationUsageDate: { $ne: dateKey } },
          {
            dailyApplicationUsageDate: dateKey,
            dailyApplicationUsageCount: { $lt: dailyLimit },
          },
        ],
      },
      [
        {
          $set: {
            dailyApplicationUsageDate: dateKey,
            dailyApplicationUsageCount: {
              $cond: [
                { $eq: ["$dailyApplicationUsageDate", dateKey] },
                {
                  $add: [
                    {
                      $max: [
                        { $ifNull: ["$dailyApplicationUsageCount", 0] },
                        existingApplications,
                      ],
                    },
                    1,
                  ],
                },
                existingApplications + 1,
              ],
            },
          },
        },
      ],
      { returnDocument: "after", updatePipeline: true },
    );

    return user ? { dateKey } : null;
  }

  async getUsageToday(userId: string): Promise<number> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error("Invalid user ID");
    }

    const userObjectId = new mongoose.Types.ObjectId(userId);
    const { dateKey, start } = getIndiaDay(new Date());
    const [existingApplications, user] = await Promise.all([
      ApplicationModel.countDocuments({
        userId: userObjectId,
        createdAt: { $gte: start },
        result: { $nin: ["failed", "rejected"] },
      }),
      User.findById(userObjectId),
    ]);

    const userUsage =
      user?.dailyApplicationUsageDate === dateKey
        ? Math.max(0, user.dailyApplicationUsageCount ?? 0)
        : 0;

    return Math.max(existingApplications, userUsage);
  }

  async releaseDailySlot(
    userId: string,
    reservation: DailyApplicationReservation,
  ) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error("Invalid user ID");
    }

    await User.updateOne(
      {
        _id: new mongoose.Types.ObjectId(userId),
        dailyApplicationUsageDate: reservation.dateKey,
        dailyApplicationUsageCount: { $gt: 0 },
      },
      { $inc: { dailyApplicationUsageCount: -1 } },
    );
  }

  getTodayDateKey() {
    return getIndiaDay(new Date()).dateKey;
  }
}

export const applicationQuotaService = new ApplicationQuotaService();
export default applicationQuotaService;
