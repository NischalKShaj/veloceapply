// file to configure redis

// importing the required modules
import "dotenv/config";

const redisUrl = process.env.REDIS_URL;

if (!redisUrl) {
  throw new Error("REDIS_URL is missing from environment variables");
}

const parsedUrl = new URL(redisUrl);

const RedisConfig = {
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
