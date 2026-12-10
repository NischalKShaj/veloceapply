import type {
  ExternalJob,
  IJobSource,
  JobSearchCriteria,
} from "../../types/job.interface.js";
import { matchesTargetCriteria, stripHtml } from "./provider-utils.js";

interface RemotiveJob {
  id: number;
  url: string;
  title: string;
  company_name: string;
  category?: string;
  tags?: string[];
  job_type?: string;
  publication_date?: string;
  candidate_required_location?: string;
  salary?: string;
  description?: string;
}

interface RemotiveResponse {
  jobs?: RemotiveJob[];
}

class RemotiveProvider implements IJobSource {
  readonly name = "remotive";
  private readonly endpoint =
    "https://remotive.com/api/remote-jobs?category=software-dev&limit=50";

  isApplicable(criteria: JobSearchCriteria): boolean {
    return (
      criteria.workMode.includes("remote") ||
      criteria.preferredLocations.some(
        (location) => location.trim().toLowerCase() === "remote",
      )
    );
  }

  async searchJobs(criteria: JobSearchCriteria): Promise<ExternalJob[]> {
    if (!criteria.targetRoles.length) {
      throw new Error("At least one target role is required");
    }

    if (!this.isApplicable(criteria)) {
      return [];
    }

    const response = await fetch(this.endpoint, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Remotive search failed: ${response.status} - ${errorBody}`);
    }

    const data = (await response.json()) as RemotiveResponse;
    const jobs = Array.isArray(data.jobs) ? data.jobs : [];

    return jobs
      .map((job): ExternalJob => {
        const description = stripHtml(job.description ?? "");
        const postedAt = job.publication_date
          ? new Date(job.publication_date)
          : null;

        return {
          title: job.title,
          company: job.company_name,
          description,
          location: job.candidate_required_location
            ? [job.candidate_required_location]
            : ["Remote"],
          workMode: ["remote"],
          employmentType: job.job_type ?? null,
          salaryMin: null,
          salaryMax: null,
          salaryCurrency: null,
          requiredSkills: Array.isArray(job.tags) ? job.tags : [],
          preferredSkills: [],
          experienceMin: null,
          experienceMax: null,
          source: this.name,
          externalId: String(job.id),
          applicationUrl: job.url,
          applicationEmail: null,
          postedAt: postedAt && !Number.isNaN(postedAt.getTime()) ? postedAt : null,
        };
      })
      .filter((job) => matchesTargetCriteria(job.title, job.description, criteria));
  }
}

export default new RemotiveProvider();
