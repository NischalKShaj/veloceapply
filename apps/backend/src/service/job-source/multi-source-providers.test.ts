import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import RemotiveProvider from "./remotive.provider.js";
import AdzunaProvider from "./adzuna.provider.js";
import {
  AshbyBoardProvider,
  GreenhouseBoardProvider,
  LeverBoardProvider,
} from "./ats-boards.provider.js";
import { JobDiscoveryService } from "../job-discovery.service.js";
import JobIngestionService from "../job.service.js";
import type { JobSearchCriteria } from "../../types/job.interface.js";

const criteria: JobSearchCriteria = {
  targetRoles: ["Backend Developer", "Node.js Developer"],
  preferredLocations: ["Bengaluru", "Remote"],
  workMode: ["remote", "hybrid"],
  minSalaryLpa: 12,
  experienceYears: 2,
  mandatorySkills: ["Node.js", "Express.js", "MongoDB"],
  preferredSkills: ["PostgreSQL", "Redis", "AWS"],
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("Multi-source job discovery providers", () => {
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("RemotiveProvider fetches and filters remote software jobs", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        jobs: [
          {
            id: 101,
            url: "https://remotive.com/remote-jobs/software-dev/backend-101",
            title: "Senior Node.js Backend Developer",
            company_name: "RemoteCo",
            tags: ["Node.js", "MongoDB", "Redis"],
            job_type: "full_time",
            publication_date: "2026-12-09T10:00:00Z",
            candidate_required_location: "Anywhere",
            description: "<p>Build APIs with Node.js and Express.js</p>",
          },
          {
            id: 102,
            url: "https://remotive.com/remote-jobs/design/102",
            title: "Product Designer",
            company_name: "DesignCo",
            description: "<p>Figma and UI design</p>",
          },
        ],
      }),
    );

    const jobs = await RemotiveProvider.searchJobs(criteria);

    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      source: "remotive",
      externalId: "101",
      company: "RemoteCo",
      workMode: ["remote"],
      requiredSkills: ["Node.js", "MongoDB", "Redis"],
    });
    expect(jobs[0].description).toBe("Build APIs with Node.js and Express.js");
  });

  it("AdzunaProvider queries India endpoint with city and INR salary floor", async () => {
    vi.stubEnv("ADZUNA_APP_ID", "app-id");
    vi.stubEnv("ADZUNA_APP_KEY", "app-key");
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        results: [
          {
            id: "az-1",
            title: "Node.js Backend Developer",
            description: "Bengaluru hybrid backend role",
            redirect_url: "https://www.adzuna.in/jobs/details/az-1",
            created: "2026-12-09T08:00:00Z",
            company: { display_name: "FinTech India" },
            location: { display_name: "Bengaluru, Karnataka" },
            salary_min: 1400000,
            salary_max: 2000000,
            contract_time: "full_time",
          },
        ],
      }),
    );

    const jobs = await AdzunaProvider.searchJobs(criteria);

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/v1/api/jobs/in/search/1?"),
      expect.any(Object),
    );
    const requestedUrl = String(fetchMock.mock.calls[0][0]);
    expect(requestedUrl).toContain("where=Bengaluru");
    expect(requestedUrl).toContain("salary_min=1200000");
    expect(jobs[0]).toMatchObject({
      source: "adzuna",
      externalId: "az-1",
      salaryCurrency: "INR",
      workMode: ["hybrid"],
    });
  });

  it("ATS board providers query Greenhouse, Lever, and Ashby public feeds", async () => {
    vi.stubEnv("GREENHOUSE_BOARDS", "acme");
    vi.stubEnv("LEVER_BOARDS", "beta");
    vi.stubEnv("ASHBY_BOARDS", "gamma");

    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          jobs: [
            {
              id: 55,
              title: "Backend Developer",
              absolute_url: "https://boards.greenhouse.io/acme/jobs/55",
              location: { name: "Bengaluru" },
              content: "<p>Node.js and MongoDB</p>",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: "lv-1",
            text: "Node.js Developer",
            hostedUrl: "https://jobs.lever.co/beta/lv-1",
            workplaceType: "remote",
            categories: { location: "Remote", commitment: "Full-time" },
            descriptionPlain: "Node.js, Redis, AWS",
          },
        ]),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          jobs: [
            {
              id: "ab-1",
              title: "Backend Engineer (Node.js)",
              jobUrl: "https://jobs.ashbyhq.com/gamma/ab-1",
              location: "Bengaluru, India",
              isRemote: false,
              descriptionPlain: "Node.js, Express.js, PostgreSQL",
            },
          ],
        }),
      );

    const ghJobs = await new GreenhouseBoardProvider().searchJobs(criteria);
    const leverJobs = await new LeverBoardProvider().searchJobs(criteria);
    const ashbyJobs = await new AshbyBoardProvider().searchJobs(criteria);

    expect(ghJobs).toHaveLength(1);
    expect(ghJobs[0].source).toBe("greenhouse");
    expect(leverJobs).toHaveLength(1);
    expect(leverJobs[0].source).toBe("lever");
    expect(ashbyJobs).toHaveLength(1);
    expect(ashbyJobs[0].source).toBe("ashby");
  });

  it("JobDiscoveryService isolates provider failures so healthy sources still ingest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const saveSpy = vi.spyOn(JobIngestionService, "saveJobs").mockResolvedValue({
      totalReceived: 1,
      inserted: 1,
      updated: 0,
      failed: 0,
    });

    const discovery = new JobDiscoveryService([
      {
        provider: {
          name: "broken-source",
          searchJobs: vi.fn().mockRejectedValue(new Error("Quota exhausted")),
        },
        isEnabled: () => true,
      },
      {
        provider: {
          name: "healthy-source",
          searchJobs: vi.fn().mockResolvedValue([
            {
              title: "Backend Developer",
              company: "GoodCo",
              description: "Node.js",
              location: ["Bengaluru"],
              workMode: ["remote"],
              employmentType: null,
              salaryMin: null,
              salaryMax: null,
              salaryCurrency: null,
              requiredSkills: [],
              preferredSkills: [],
              experienceMin: null,
              experienceMax: null,
              source: "healthy-source",
              externalId: "1",
              applicationUrl: "https://example.com/1",
              applicationEmail: null,
              postedAt: null,
            },
          ]),
        },
        isEnabled: () => true,
      },
      {
        provider: {
          name: "unconfigured-source",
          searchJobs: vi.fn(),
        },
        isEnabled: () => false,
      },
    ]);

    const summary = await discovery.discoverJobs(criteria);

    expect(summary.provider).toBe("healthy-source");
    expect(summary.ingestion.inserted).toBe(1);
    expect(saveSpy).toHaveBeenCalledOnce();
    expect(summary.sources).toEqual([
      {
        name: "unconfigured-source",
        status: "skipped",
        found: 0,
        inserted: 0,
        updated: 0,
        error: null,
      },
      {
        name: "broken-source",
        status: "failed",
        found: 0,
        inserted: 0,
        updated: 0,
        error: "Quota exhausted",
      },
      {
        name: "healthy-source",
        status: "succeeded",
        found: 1,
        inserted: 1,
        updated: 0,
        error: null,
      },
    ]);
  });
});
