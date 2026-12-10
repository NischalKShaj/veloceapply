import JobvettaProvider from "./job-source/jobvetta.provider.js";
import RemotiveProvider from "./job-source/remotive.provider.js";
import AdzunaProvider from "./job-source/adzuna.provider.js";
import {
  ashbyBoardProvider,
  greenhouseBoardProvider,
  leverBoardProvider,
} from "./job-source/ats-boards.provider.js";
import JobIngestionService from "./job.service.js";

import type { DiscoverySourceSummary } from "../models/discovery-run.model.js";
import type { IJobSource, JobSearchCriteria } from "../types/job.interface.js";

interface DiscoverySourceEntry {
  provider: IJobSource;
  isEnabled: (criteria: JobSearchCriteria) => boolean;
}

export class JobDiscoveryService {
  constructor(
    private readonly entries: DiscoverySourceEntry[] = [
      {
        provider: JobvettaProvider,
        isEnabled: () => Boolean(process.env.JOBVETTA_API_KEY),
      },
      {
        provider: AdzunaProvider,
        isEnabled: () => AdzunaProvider.isConfigured(),
      },
      {
        provider: RemotiveProvider,
        isEnabled: (criteria) => RemotiveProvider.isApplicable(criteria),
      },
      {
        provider: greenhouseBoardProvider,
        isEnabled: () => greenhouseBoardProvider.getSlugs().length > 0,
      },
      {
        provider: leverBoardProvider,
        isEnabled: () => leverBoardProvider.getSlugs().length > 0,
      },
      {
        provider: ashbyBoardProvider,
        isEnabled: () => ashbyBoardProvider.getSlugs().length > 0,
      },
    ],
  ) {}

  async discoverJobs(criteria: JobSearchCriteria) {
    const sources: DiscoverySourceSummary[] = [];
    const activeEntries: DiscoverySourceEntry[] = [];

    for (const entry of this.entries) {
      if (entry.isEnabled(criteria)) {
        activeEntries.push(entry);
      } else {
        sources.push({
          name: entry.provider.name,
          status: "skipped",
          found: 0,
          inserted: 0,
          updated: 0,
          error: null,
        });
      }
    }

    const totalIngestion = {
      totalReceived: 0,
      inserted: 0,
      updated: 0,
      failed: 0,
    };

    if (activeEntries.length === 0) {
      return {
        provider: "none",
        jobsFound: 0,
        ingestion: totalIngestion,
        sources,
      };
    }

    const settled = await Promise.allSettled(
      activeEntries.map(async ({ provider }) => {
        const jobs = await provider.searchJobs(criteria);
        const ingestion = await JobIngestionService.saveJobs(jobs);
        return { name: provider.name, jobsFound: jobs.length, ingestion };
      }),
    );

    const succeededProviders: string[] = [];
    const errors: unknown[] = [];

    for (let index = 0; index < settled.length; index++) {
      const result = settled[index];
      const providerName = activeEntries[index].provider.name;

      if (result.status === "fulfilled") {
        const { jobsFound, ingestion } = result.value;
        succeededProviders.push(providerName);
        totalIngestion.totalReceived += ingestion.totalReceived;
        totalIngestion.inserted += ingestion.inserted;
        totalIngestion.updated += ingestion.updated;
        totalIngestion.failed += ingestion.failed;

        sources.push({
          name: providerName,
          status: "succeeded",
          found: jobsFound,
          inserted: ingestion.inserted,
          updated: ingestion.updated,
          error: null,
        });
      } else {
        const message =
          result.reason instanceof Error
            ? result.reason.message
            : "Discovery failed";
        errors.push(result.reason);
        console.error(`[JobDiscoveryService] ${providerName} failed:`, message);

        sources.push({
          name: providerName,
          status: "failed",
          found: 0,
          inserted: 0,
          updated: 0,
          error: message,
        });
      }
    }

    if (succeededProviders.length === 0 && errors.length > 0) {
      throw errors[0];
    }

    return {
      provider: succeededProviders.join(","),
      jobsFound: totalIngestion.totalReceived,
      ingestion: totalIngestion,
      sources,
    };
  }
}

export default new JobDiscoveryService();
