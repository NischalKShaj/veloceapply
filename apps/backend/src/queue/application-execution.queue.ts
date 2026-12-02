import { Queue } from "bullmq";

import RedisConfig from "../config/redis.config.js";

export interface ApplicationExecutionJobData {
  applicationId: string;
}

const ApplicationExecutionQueue = new Queue<ApplicationExecutionJobData>(
  "application-execution",
  {
    connection: RedisConfig,
    defaultJobOptions: {
      attempts: 1,
      removeOnComplete: { age: 604800, count: 1000 },
      removeOnFail: { age: 604800 },
    },
  },
);

export default ApplicationExecutionQueue;
