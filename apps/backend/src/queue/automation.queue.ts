// file to setup the automation queue using bullMQ

// importing the required modules
import { Queue } from "bullmq";

import RedisConfig from "../config/redis.config.js";

export interface AutomationJobData {
  userId: string;
  requestedAt: string;
}

const AutomationQueue = new Queue<AutomationJobData>("automation", {
  connection: RedisConfig,

  defaultJobOptions: {
    attempts: 3,

    backoff: {
      type: "exponential",
      delay: 5000,
    },

    removeOnComplete: {
      age: 86400,
      count: 1000,
    },

    removeOnFail: {
      age: 604800,
    },
  },
});

export default AutomationQueue;
