// file to create the job ingestion

// importing the required modules
import JobModel from "../models/job.model.js";
import type { ExternalJob } from "../types/job.interface.js";

class JobIngestionService {
  async saveJobs(jobs: ExternalJob[]) {
    const results = {
      totalReceived: jobs.length,
      inserted: 0,
      updated: 0,
      failed: 0,
    };

    for (const job of jobs) {
      try {
        const existingJob = await JobModel.findOne({
          source: job.source,
          externalId: job.externalId,
        }).select("_id");

        await JobModel.findOneAndUpdate(
          {
            source: job.source,
            externalId: job.externalId,
          },
          {
            $set: {
              ...job,
              isActive: true,
            },
            $setOnInsert: {
              discoveredAt: new Date(),
            },
          },
          {
            upsert: true,
            returnDocument: "after",
            runValidators: true,
            setDefaultsOnInsert: true,
          },
        );

        if (existingJob) {
          results.updated++;
        } else {
          results.inserted++;
        }
      } catch (error) {
        results.failed++;

        console.error(
          `[JobIngestionService] Failed to save job ${job.externalId}:`,
          error,
        );
      }
    }

    return results;
  }
}

export default new JobIngestionService();
