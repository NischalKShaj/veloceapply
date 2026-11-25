// file to create the service for discovering the job

// importing the required modules
import JobvettaProvider from "./job-source/jobvetta.provider.js";
import JobIngestionService from "./job.service.js";

import type { JobSearchCriteria } from "../types/job.interface.js";

class JobDiscoveryService {
  async discoverJobs(criteria: JobSearchCriteria) {
    // 1. Fetch jobs from Jobvetta
    const jobs = await JobvettaProvider.searchJobs(criteria);

    // 2. Save retrieved jobs into MongoDB
    const ingestionResult = await JobIngestionService.saveJobs(jobs);

    // 3. Return discovery summary
    return {
      provider: JobvettaProvider.name,
      jobsFound: jobs.length,
      ingestion: ingestionResult,
    };
  }
}

export default new JobDiscoveryService();
