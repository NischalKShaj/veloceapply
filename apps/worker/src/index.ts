// file to start the automation engine

// importing the required modules
import dotenv from "dotenv";
import path from "node:path";

// Load environment variables first
dotenv.config({
  path: path.resolve(process.cwd(), "apps/worker/.env"),
});

let stopWorker: (() => Promise<void>) | undefined;

const startWorker = async () => {
  try {
    const [{ connectDatabase }, workerModule] = await Promise.all([
      import("backend/database"),
      import("./workers/automation.worker.js"),
    ]);

    await connectDatabase();

    workerModule.automationWorkerService.start();

    stopWorker = () => workerModule.automationWorkerService.stop();
  } catch (error) {
    console.error("Failed to start automation worker:", error);
    process.exit(1);
  }
};

const shutdown = async () => {
  await stopWorker?.();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

startWorker();
