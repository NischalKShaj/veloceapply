// file to setup the jobvetta quota

// importing the required modules
import Redis from "ioredis";
import { UnrecoverableError } from "bullmq";

import RedisConfig from "../../config/redis.config.js";

class JobvettaQuotaService {
  private readonly redis = new Redis(RedisConfig);

  private readonly dailyLimit = Number(
    process.env.JOBVETTA_DAILY_REQUEST_LIMIT || 8,
  );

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

    const dateKey = now.toISOString().slice(0, 10);

    const nextMidnightUTC = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
    );

    const millisecondsUntilReset = nextMidnightUTC - now.getTime();

    const redisKey = `jobvetta:requests:${dateKey}`;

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
}

export default new JobvettaQuotaService();
