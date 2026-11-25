// file to setup the redis configuration

// importing the required modules
import "dotenv/config";

import type { ConnectionOptions } from "bullmq";

const redisUrl = process.env.REDIS_URL;

if (!redisUrl) {
  throw new Error("REDIS_URL is missing");
}

const parsedUrl = new URL(redisUrl);

const RedisConfig: ConnectionOptions = {
  host: parsedUrl.hostname,
  port: Number(parsedUrl.port || 6379),
  ...(parsedUrl.username
    ? { username: decodeURIComponent(parsedUrl.username) }
    : {}),
  ...(parsedUrl.password
    ? { password: decodeURIComponent(parsedUrl.password) }
    : {}),
  maxRetriesPerRequest: null,
};

export default RedisConfig;
