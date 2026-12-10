// file to setup the jobvetta quota

// importing the required modules
import Redis from "ioredis";
import { UnrecoverableError } from "bullmq";

import RedisConfig from "../../config/redis.config.js";

const DEFAULT_DAILY_REQUEST_LIMIT = 8;
const MAX_DAILY_REQUEST_LIMIT = 50;

class JobvettaQuotaService {
  private readonly redis = new Redis(RedisConfig);

  private readonly dailyLimit = this.getDailyLimit();

  private getDailyLimit() {
    const configuredLimit = process.env.JOBVETTA_DAILY_REQUEST_LIMIT;
    if (configuredLimit === undefined) return DEFAULT_DAILY_REQUEST_LIMIT;

    const parsedLimit = Number(configuredLimit);
    if (!Number.isSafeInteger(parsedLimit) || parsedLimit < 1) {
      throw new Error(
        "JOBVETTA_DAILY_REQUEST_LIMIT must be a positive integer",
      );
    }

    return Math.min(parsedLimit, MAX_DAILY_REQUEST_LIMIT);
  }

  private getRedisKey(now: Date) {
    return `jobvetta:requests:${now.toISOString().slice(0, 10)}`;
  }

  private readonly consumeRequestScript = `
    local current = tonumber(redis.call("GET", KEYS[1]) or "0")
    local limit = tonumber(ARGV[1])

    if current >= limit then
      return 0
    end

    local count = redis.call("INCR", KEYS[1])

    if count == 1 then
      redis.call("PEXPIRE", KEYS[1], ARGV[2])
    end

    return count
  `;

  async consumeRequest(): Promise<number> {
    const now = new Date();

    const nextMidnightUTC = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
    );

    const millisecondsUntilReset = nextMidnightUTC - now.getTime();

    const redisKey = this.getRedisKey(now);

    const count = (await this.redis.eval(
      this.consumeRequestScript,
      1,
      redisKey,
      this.dailyLimit,
      millisecondsUntilReset,
    )) as number;

    if (count === 0) {
      throw new UnrecoverableError(
        `Jobvetta daily request budget exhausted. Limit: ${this.dailyLimit}. Resets at midnight UTC.`,
      );
    }

    console.log(`Jobvetta API usage: ${count}/${this.dailyLimit}`);

    return count;
  }

  async getRemainingRequests(): Promise<number> {
    const currentCount = Number(
      (await this.redis.get(this.getRedisKey(new Date()))) ?? "0",
    );

    if (!Number.isSafeInteger(currentCount) || currentCount < 0) {
      throw new Error("Jobvetta daily request counter is invalid");
    }

    return Math.max(0, this.dailyLimit - currentCount);
  }
}

export default new JobvettaQuotaService();
