import type {
  ExternalJob,
  IJobSource,
  JobSearchCriteria,
} from "../../types/job.interface.js";
import { inferWorkMode, stripHtml } from "./provider-utils.js";

interface AdzunaJob {
  id: string | number;
  title: string;
  description?: string;
  redirect_url: string;
  created?: string;
  company?: { display_name?: string };
  location?: { display_name?: string; area?: string[] };
  salary_min?: number;
  salary_max?: number;
  contract_time?: string;
  contract_type?: string;
}

interface AdzunaResponse {
  results?: AdzunaJob[];
}

class AdzunaProvider implements IJobSource {
  readonly name = "adzuna";

  isConfigured(): boolean {
    return Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY);
  }

  async searchJobs(criteria: JobSearchCriteria): Promise<ExternalJob[]> {
    if (!criteria.targetRoles.length) {
      throw new Error("At least one target role is required");
    }

    const appId = process.env.ADZUNA_APP_ID;
    const appKey = process.env.ADZUNA_APP_KEY;
    if (!appId || !appKey) {
      throw new Error("ADZUNA_APP_ID or ADZUNA_APP_KEY is missing");
    }

    const country = (process.env.ADZUNA_COUNTRY || "in").trim().toLowerCase();
    const params = new URLSearchParams({
      app_id: appId,
      app_key: appKey,
      results_per_page: "20",
      max_days_old: "14",
      what_or: criteria.targetRoles.join(" "),
    });

    const cityLocations = criteria.preferredLocations.filter(
      (location) => location.trim().toLowerCase() !== "remote",
    );
    if (cityLocations.length > 0) {
      params.set("where", cityLocations[0]);
    }

    if (criteria.minSalaryLpa > 0 && country === "in") {
      params.set("salary_min", String(Math.round(criteria.minSalaryLpa * 100_000)));
    }

    const response = await fetch(
      `https://api.adzuna.com/v1/api/jobs/${encodeURIComponent(country)}/search/1?${params.toString()}`,
      {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(15000),
      },
    );

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Adzuna search failed: ${response.status} - ${errorBody}`);
    }

    const data = (await response.json()) as AdzunaResponse;
    const results = Array.isArray(data.results) ? data.results : [];

    return results.map((job): ExternalJob => {
      const description = stripHtml(job.description ?? "");
      const locationName = job.location?.display_name?.trim();
      const postedAt = job.created ? new Date(job.created) : null;

      return {
        title: job.title,
        company: job.company?.display_name?.trim() || "Unknown company",
        description,
        location: locationName ? [locationName] : [],
        workMode: inferWorkMode(job.title, locationName, description),
        employmentType: job.contract_time ?? job.contract_type ?? null,
        salaryMin: typeof job.salary_min === "number" ? job.salary_min : null,
        salaryMax: typeof job.salary_max === "number" ? job.salary_max : null,
        salaryCurrency: country === "in" ? "INR" : null,
        requiredSkills: [],
        preferredSkills: [],
        experienceMin: null,
        experienceMax: null,
        source: this.name,
        externalId: String(job.id),
        applicationUrl: job.redirect_url,
        applicationEmail: null,
        postedAt: postedAt && !Number.isNaN(postedAt.getTime()) ? postedAt : null,
      };
    });
  }
}

export default new AdzunaProvider();
