// file to create the provider for the job sources

// importing the required modules
import type {
  IJobSource,
  JobSearchCriteria,
  ExternalJob,
} from "../../types/job.interface.js";
import { UnrecoverableError } from "bullmq";
import JobModel from "../../models/job.model.js";
import JobvettaQuotaService from "./jobvetta-quota.service.js";

interface JobvettaJobSummary {
  job_id: string;
  title: string;
  company: string;
  location: string;
  work_model?: string;
  employment_type?: string;
  salary?: string;
  url: string;
}

interface JobvettaSearchResponse {
  total: number;
  jobs: JobvettaJobSummary[];
}

interface JobvettaJobDetails extends JobvettaJobSummary {
  apply_url?: string | null;
  description?: string;
  skills_required?: string[];
  preferred_qualifications?: string[];
  minimum_qualifications?: string[];
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string | null;
  years_experience_numeric?: number | string | null;
  created_at?: number | string;
  experience_level?: string;
}

const normalizeExperience = (value: number | string | null | undefined) => {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0
      ? { experienceMin: value, experienceMax: null }
      : { experienceMin: null, experienceMax: null };
  }

  if (typeof value !== "string") {
    return { experienceMin: null, experienceMax: null };
  }

  const normalized = value
    .trim()
    .replace(/\s*(?:years?|yrs?)(?:\s+of)?(?:\s+experience)?\s*$/i, "")
    .trim();
  const parsed = normalized.match(
    /^(\d+(?:\.\d+)?)\s*(?:(?:-|–|—|to)\s*(\d+(?:\.\d+)?)|(\+))?$/i,
  );

  if (!parsed) {
    return { experienceMin: null, experienceMax: null };
  }

  const minimum = Number(parsed[1]);
  const maximum = parsed[2] === undefined ? null : Number(parsed[2]);

  if (
    !Number.isFinite(minimum) ||
    (maximum !== null &&
      (!Number.isFinite(maximum) || maximum < minimum))
  ) {
    return { experienceMin: null, experienceMax: null };
  }

  return { experienceMin: minimum, experienceMax: maximum };
};

const normalizePostedAt = (value: number | string | undefined) => {
  if (value === undefined || value === null) return null;

  let date: Date;
  if (typeof value === "number" || /^\d+(?:\.\d+)?$/.test(value.trim())) {
    const timestamp = Number(value);
    date = new Date(timestamp < 1_000_000_000_000 ? timestamp * 1000 : timestamp);
  } else {
    date = new Date(value);
  }

  return Number.isNaN(date.getTime()) ? null : date;
};

class JobvettaProvider implements IJobSource {
  readonly name = "jobvetta";

  private readonly baseUrl = "https://api.jobvetta.com/v1";

  private getHeaders() {
    const apiKey = process.env.JOBVETTA_API_KEY;

    if (!apiKey) {
      throw new Error("JOBVETTA_API_KEY is missing");
    }

    return {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };
  }

  private async fetchJobDetails(jobId: string): Promise<JobvettaJobDetails> {
    await JobvettaQuotaService.consumeRequest();

    const response = await fetch(
      `${this.baseUrl}/jobs/${encodeURIComponent(jobId)}`,
      {
        method: "GET",
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(15000),
      },
    );

    if (!response.ok) {
      const errorBody = await response.text();

      const errorMessage = `Jobvetta details fetch failed: ${response.status} - ${errorBody}`;

      if ([401, 403, 429].includes(response.status)) {
        throw new UnrecoverableError(errorMessage);
      }

      throw new Error(errorMessage);
    }

    return (await response.json()) as JobvettaJobDetails;
  }

  private normalizeWorkMode(
    workModel?: string,
  ): ("remote" | "hybrid" | "onsite")[] {
    if (!workModel) return [];

    const normalized = workModel.toLowerCase();

    if (normalized.includes("remote")) return ["remote"];
    if (normalized.includes("hybrid")) return ["hybrid"];
    if (normalized.includes("on-site") || normalized.includes("onsite")) {
      return ["onsite"];
    }

    return [];
  }

  private mapJob(job: JobvettaJobDetails): ExternalJob {
    const experience = normalizeExperience(job.years_experience_numeric);

    return {
      title: job.title,
      company: job.company,
      description: job.description ?? "",
      location: job.location ? [job.location] : [],
      workMode: this.normalizeWorkMode(job.work_model),
      employmentType: job.employment_type ?? null,
      salaryMin: job.salary_min ?? null,
      salaryMax: job.salary_max ?? null,
      salaryCurrency: job.salary_currency ?? null,
      requiredSkills: job.skills_required ?? [],
      preferredSkills: job.preferred_qualifications ?? [],
      experienceMin: experience.experienceMin,
      experienceMax: experience.experienceMax,
      source: this.name,
      externalId: job.job_id,
      applicationUrl: job.apply_url || job.url,
      applicationEmail: null,
      postedAt: normalizePostedAt(job.created_at),
    };
  }

  async searchJobs(criteria: JobSearchCriteria): Promise<ExternalJob[]> {
    if (!criteria.targetRoles.length) {
      throw new Error("At least one target role is required");
    }

    const remainingRequests =
      await JobvettaQuotaService.getRemainingRequests();

    if (remainingRequests < 2) {
      throw new UnrecoverableError(
        "Jobvetta daily request budget is too low to search and retrieve job details.",
      );
    }

    const params = new URLSearchParams({
      q: criteria.targetRoles.join(" OR "),
      days: "14",
      limit: "10",
    });

    const cityLocations = criteria.preferredLocations.filter(
      (location) => location.trim().toLowerCase() !== "remote",
    );
    if (cityLocations.length > 0) {
      params.set("location", cityLocations[0]);
    }

    await JobvettaQuotaService.consumeRequest();

    const response = await fetch(`${this.baseUrl}/jobs?${params.toString()}`, {
      method: "GET",
      headers: this.getHeaders(),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      const errorBody = await response.text();

      const errorMessage = `Jobvetta search failed: ${response.status} - ${errorBody}`;

      if ([401, 403, 429].includes(response.status)) {
        throw new UnrecoverableError(errorMessage);
      }

      throw new Error(errorMessage);
    }

    const data = (await response.json()) as JobvettaSearchResponse;
    const candidateIds = data.jobs.map((job) => job.job_id);
    const existingJobs = candidateIds.length
      ? await JobModel.find({
          source: this.name,
          externalId: { $in: candidateIds },
        }).select("externalId")
      : [];
    const existingIds = new Set(existingJobs.map((job) => job.externalId));
    const unseenJobs = data.jobs.filter((job) => !existingIds.has(job.job_id));

    if (unseenJobs.length === 0) {
      return [];
    }

    const detailRequestLimit = remainingRequests - 1;
    const jobsToProcess = unseenJobs.slice(0, detailRequestLimit);

    const results = await Promise.allSettled(
      jobsToProcess.map(async (job) => {
        const details = await this.fetchJobDetails(job.job_id);

        return this.mapJob(details);
      }),
    );

    const failedResults = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );

    for (let index = 0; index < results.length; index++) {
      const result = results[index];
      if (result.status === "rejected") {
        console.error(
          `[JobvettaProvider] Failed to fetch details for ${jobsToProcess[index].job_id}:`,
          result.reason,
        );
      }
    }

    const successfulResults = results.filter(
      (result): result is PromiseFulfilledResult<ExternalJob> =>
        result.status === "fulfilled",
    );

    if (successfulResults.length === 0 && failedResults.length > 0) {
      throw failedResults[0].reason;
    }

    return successfulResults.map((result) => result.value);
  }
}

export default new JobvettaProvider();
