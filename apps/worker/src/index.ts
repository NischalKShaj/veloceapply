// file to start the automation engine

// importing the required modules
import dotenv from "dotenv";
import path from "node:path";

import { connectDatabase } from "backend/database";
import AutomationWorkerService from "./workers/automation.worker.js";

dotenv.config({
  path: path.resolve(process.cwd(), "apps/worker/.env"),
});

const startWorker = async () => {
  try {
    await connectDatabase();

    AutomationWorkerService.start();
  } catch (error) {
    console.error("Failed to start automation worker:", error);
    process.exit(1);
  }
};

const shutdown = async () => {
  await AutomationWorkerService.stop();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

startWorker();
