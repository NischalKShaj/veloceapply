// file to create the job ingestion

// importing the required modules
import ApplicationModel from "../models/application.model.js";
import JobModel from "../models/job.model.js";
import type { ExternalJob } from "../types/job.interface.js";

const trackingParamPattern = /^(?:utm_.*|gh_src|ref|source|trk|referral)$/i;

export const normalizeApplicationUrl = (rawUrl: string): string | null => {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    for (const key of Array.from(parsed.searchParams.keys())) {
      if (trackingParamPattern.test(key)) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.hash = "";
    parsed.hostname = parsed.hostname.toLowerCase();
    const pathname =
      parsed.pathname.length > 1
        ? parsed.pathname.replace(/\/+$/, "")
        : parsed.pathname;
    parsed.pathname = pathname;

    return parsed.toString();
  } catch {
    return null;
  }
};

class JobIngestionService {
  async saveJobs(jobs: ExternalJob[]) {
    const results = {
      totalReceived: jobs.length,
      inserted: 0,
      updated: 0,
      failed: 0,
    };
    const seenAt = new Date();

    for (const job of jobs) {
      try {
        const canonicalUrl = normalizeApplicationUrl(job.applicationUrl);
        let existingJob = await JobModel.findOne({
          source: job.source,
          externalId: job.externalId,
        }).select("_id verifiedApplicationEmail source externalId");

        let matchFilter: Record<string, unknown> = {
          source: job.source,
          externalId: job.externalId,
        };

        if (!existingJob && canonicalUrl) {
          existingJob = await JobModel.findOne({
            source: { $ne: job.source },
            canonicalUrl,
            isActive: true,
          })?.select?.("_id verifiedApplicationEmail source externalId");

          if (existingJob) {
            matchFilter = { _id: existingJob._id };
          }
        }

        const verifiedApplicationEmail =
          existingJob?.verifiedApplicationEmail === job.applicationEmail
            ? existingJob.verifiedApplicationEmail
            : null;

        const updateFields =
          existingJob && matchFilter._id
            ? {
                ...job,
                source: existingJob.source ?? job.source,
                externalId: existingJob.externalId ?? job.externalId,
                canonicalUrl,
                verifiedApplicationEmail,
                lastSeenAt: seenAt,
                isActive: true,
              }
            : {
                ...job,
                canonicalUrl,
                verifiedApplicationEmail,
                lastSeenAt: seenAt,
                isActive: true,
              };

        await JobModel.findOneAndUpdate(
          matchFilter,
          {
            $set: updateFields,
            $setOnInsert: {
              discoveredAt: seenAt,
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

  async expireStaleJobs(maxAgeDays = 30): Promise<number> {
    const cutoff = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000);
    const result = await JobModel.updateMany(
      {
        isActive: true,
        $or: [
          { lastSeenAt: { $lt: cutoff } },
          { lastSeenAt: { $exists: false }, discoveredAt: { $lt: cutoff } },
        ],
      },
      { $set: { isActive: false } },
    );

    return result.modifiedCount ?? 0;
  }
}

export const jobIngestionService = new JobIngestionService();
export default jobIngestionService;
