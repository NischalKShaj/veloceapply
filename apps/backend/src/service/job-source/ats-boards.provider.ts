import type {
  ExternalJob,
  IJobSource,
  JobSearchCriteria,
} from "../../types/job.interface.js";
import {
  inferWorkMode,
  matchesPreferredLocationOrRemote,
  matchesTargetCriteria,
  parseSlugList,
  stripHtml,
} from "./provider-utils.js";

interface GreenhouseBoardJob {
  id: number;
  title: string;
  absolute_url: string;
  location?: { name?: string };
  updated_at?: string;
  content?: string;
}

interface LeverPosting {
  id: string;
  text: string;
  hostedUrl: string;
  applyUrl?: string;
  workplaceType?: string;
  createdAt?: number;
  descriptionPlain?: string;
  description?: string;
  categories?: {
    location?: string;
    commitment?: string;
  };
}

interface AshbyJob {
  id?: string;
  jobUrl: string;
  title: string;
  location?: string;
  isRemote?: boolean;
  employmentType?: string;
  publishedAt?: string;
  descriptionPlain?: string;
  descriptionHtml?: string;
  compensation?: {
    compensationTierSummary?: string;
    scrapeableCompensationSalarySummary?: string;
    summaryComponents?: {
      minValue?: number;
      maxValue?: number;
      currencyCode?: string;
      interval?: string;
    }[];
  };
}

const formatBoardName = (slug: string) =>
  slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

const fetchBoardJson = async <T>(url: string, label: string): Promise<T> => {
  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`${label} fetch failed: ${response.status}`);
  }

  return (await response.json()) as T;
};

const runBoardQueries = async (
  slugs: string[],
  fetcher: (slug: string) => Promise<ExternalJob[]>,
): Promise<ExternalJob[]> => {
  if (slugs.length === 0) return [];

  const results = await Promise.allSettled(slugs.map((slug) => fetcher(slug)));
  const jobs: ExternalJob[] = [];
  const errors: unknown[] = [];

  for (let index = 0; index < results.length; index++) {
    const result = results[index];
    if (result.status === "fulfilled") {
      jobs.push(...result.value);
    } else {
      errors.push(result.reason);
      console.error(
        `[ATSBoardProvider] Failed board ${slugs[index]}:`,
        result.reason,
      );
    }
  }

  if (jobs.length === 0 && errors.length === slugs.length) {
    throw errors[0];
  }

  return jobs;
};

export class GreenhouseBoardProvider implements IJobSource {
  readonly name = "greenhouse";

  getSlugs(): string[] {
    return parseSlugList(process.env.GREENHOUSE_BOARDS);
  }

  async searchJobs(criteria: JobSearchCriteria): Promise<ExternalJob[]> {
    const slugs = this.getSlugs();
    return runBoardQueries(slugs, async (slug) => {
      const data = await fetchBoardJson<{ jobs?: GreenhouseBoardJob[] }>(
        `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`,
        `Greenhouse(${slug})`,
      );
      const company = formatBoardName(slug);

      return (data.jobs ?? [])
        .map((job): ExternalJob => {
          const locationName = job.location?.name?.trim();
          const description = stripHtml(job.content ?? "");
          const workMode = inferWorkMode(locationName, job.title, description);
          const postedAt = job.updated_at ? new Date(job.updated_at) : null;

          return {
            title: job.title,
            company,
            description,
            location: locationName ? [locationName] : [],
            workMode,
            employmentType: null,
            salaryMin: null,
            salaryMax: null,
            salaryCurrency: null,
            requiredSkills: [],
            preferredSkills: [],
            experienceMin: null,
            experienceMax: null,
            source: this.name,
            externalId: `${slug}:${job.id}`,
            applicationUrl: job.absolute_url,
            applicationEmail: null,
            postedAt:
              postedAt && !Number.isNaN(postedAt.getTime()) ? postedAt : null,
          };
        })
        .filter(
          (job) =>
            matchesTargetCriteria(job.title, job.description, criteria) &&
            matchesPreferredLocationOrRemote(job.location, job.workMode, criteria),
        );
    });
  }
}

export class LeverBoardProvider implements IJobSource {
  readonly name = "lever";

  getSlugs(): string[] {
    return parseSlugList(process.env.LEVER_BOARDS);
  }

  async searchJobs(criteria: JobSearchCriteria): Promise<ExternalJob[]> {
    const slugs = this.getSlugs();
    return runBoardQueries(slugs, async (slug) => {
      const postings = await fetchBoardJson<LeverPosting[]>(
        `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
        `Lever(${slug})`,
      );
      const company = formatBoardName(slug);

      return (Array.isArray(postings) ? postings : [])
        .map((posting): ExternalJob => {
          const locationName = posting.categories?.location?.trim();
          const description =
            posting.descriptionPlain?.trim() ||
            stripHtml(posting.description ?? "");
          const workMode = inferWorkMode(
            posting.workplaceType,
            locationName,
            posting.text,
          );
          const postedAt =
            typeof posting.createdAt === "number"
              ? new Date(posting.createdAt)
              : null;

          return {
            title: posting.text,
            company,
            description,
            location: locationName ? [locationName] : [],
            workMode,
            employmentType: posting.categories?.commitment ?? null,
            salaryMin: null,
            salaryMax: null,
            salaryCurrency: null,
            requiredSkills: [],
            preferredSkills: [],
            experienceMin: null,
            experienceMax: null,
            source: this.name,
            externalId: `${slug}:${posting.id}`,
            applicationUrl: posting.applyUrl || posting.hostedUrl,
            applicationEmail: null,
            postedAt:
              postedAt && !Number.isNaN(postedAt.getTime()) ? postedAt : null,
          };
        })
        .filter(
          (job) =>
            matchesTargetCriteria(job.title, job.description, criteria) &&
            matchesPreferredLocationOrRemote(job.location, job.workMode, criteria),
        );
    });
  }
}

export class AshbyBoardProvider implements IJobSource {
  readonly name = "ashby";

  getSlugs(): string[] {
    return parseSlugList(process.env.ASHBY_BOARDS);
  }

  async searchJobs(criteria: JobSearchCriteria): Promise<ExternalJob[]> {
    const slugs = this.getSlugs();
    return runBoardQueries(slugs, async (slug) => {
      const data = await fetchBoardJson<{ jobs?: AshbyJob[] }>(
        `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`,
        `Ashby(${slug})`,
      );
      const company = formatBoardName(slug);

      return (data.jobs ?? [])
        .map((job): ExternalJob => {
          const locationName = job.location?.trim();
          const description =
            job.descriptionPlain?.trim() ||
            stripHtml(job.descriptionHtml ?? "");
          const workMode = job.isRemote
            ? (["remote"] as ("remote" | "hybrid" | "onsite")[])
            : inferWorkMode(locationName, job.title);
          const salaryComponent = job.compensation?.summaryComponents?.find(
            (component) =>
              typeof component.minValue === "number" ||
              typeof component.maxValue === "number",
          );
          const postedAt = job.publishedAt ? new Date(job.publishedAt) : null;

          return {
            title: job.title,
            company,
            description,
            location: locationName ? [locationName] : [],
            workMode,
            employmentType: job.employmentType ?? null,
            salaryMin: salaryComponent?.minValue ?? null,
            salaryMax: salaryComponent?.maxValue ?? null,
            salaryCurrency: salaryComponent?.currencyCode ?? null,
            requiredSkills: [],
            preferredSkills: [],
            experienceMin: null,
            experienceMax: null,
            source: this.name,
            externalId: `${slug}:${job.id ?? job.jobUrl}`,
            applicationUrl: job.jobUrl,
            applicationEmail: null,
            postedAt:
              postedAt && !Number.isNaN(postedAt.getTime()) ? postedAt : null,
          };
        })
        .filter(
          (job) =>
            matchesTargetCriteria(job.title, job.description, criteria) &&
            matchesPreferredLocationOrRemote(job.location, job.workMode, criteria),
        );
    });
  }
}

export const greenhouseBoardProvider = new GreenhouseBoardProvider();
export const leverBoardProvider = new LeverBoardProvider();
export const ashbyBoardProvider = new AshbyBoardProvider();
