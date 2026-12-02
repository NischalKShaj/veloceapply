// file to create the job ingestion

// importing the required modules
import ApplicationModel from "../models/application.model.js";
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
        }).select("_id verifiedApplicationEmail");

        const verifiedApplicationEmail =
          existingJob?.verifiedApplicationEmail === job.applicationEmail
            ? existingJob.verifiedApplicationEmail
            : null;

        await JobModel.findOneAndUpdate(
          {
            source: job.source,
            externalId: job.externalId,
          },
          {
            $set: {
              ...job,
              verifiedApplicationEmail,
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
          await ApplicationModel.updateMany(
            {
              jobId: existingJob._id,
              method: "external_portal",
              result: "prepared",
            },
            {
              $set: {
                "jobSnapshot.applicationUrl": job.applicationUrl,
              },
            },
          );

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

export const jobIngestionService = new JobIngestionService();
export default jobIngestionService;
