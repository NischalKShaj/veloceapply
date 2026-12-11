import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getDashboard,
  getJobs,
  prepareJobApplication,
  rejectApplication,
  rejectJob,
  restoreApplication,
  restoreJob,
  savePreferences,
} from "./api";

const stubFetch = (data: unknown) => {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      success: true,
      data,
    }),
  });
  vi.stubGlobal("window", {
    sessionStorage: { getItem: () => "session-token" },
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

describe("workspace API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads continuous discovery status and counts from /dashboard", async () => {
    const fetchMock = stubFetch({
      jobs: {
        discovered: 10,
        discoveredToday: 4,
        matching: 3,
        needsReview: 2,
        notQualified: 5,
      },
      applications: {
        total: 2,
        inProgress: 0,
        submitted: 1,
        prepared: 1,
        awaitingApproval: 1,
        failed: 0,
        today: 1,
        dailyLimit: 5,
      },
      automation: {
        isActive: true,
        intervalMinutes: 45,
        nextRunAt: "2026-12-11T05:30:00.000Z",
        lastRun: null,
      },
    });

    const summary = await getDashboard();

    expect(summary.jobs.discoveredToday).toBe(4);
    expect(summary.automation.intervalMinutes).toBe(45);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/dashboard$/);
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer session-token",
    );
  });

  it("passes classification filters to /jobs", async () => {
    const fetchMock = stubFetch({
      items: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });

    await getJobs(
      new URLSearchParams({ page: "1", classification: "needs_review" }),
    );

    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/jobs\?page=1&classification=needs_review$/);
  });

  it("persists discoveryIntervalMinutes when saving preferences", async () => {
    const payload = {
      targetRoles: ["Backend Developer"],
      preferredLocations: ["Bengaluru", "Remote"],
      workMode: ["remote" as const],
      minSalaryLpa: 12,
      experienceYears: 2,
      mandatorySkills: ["Node.js", "Express.js", "MongoDB"],
      preferredSkills: ["PostgreSQL", "Redis", "AWS"],
      minMatchScore: 75,
      dailyApplicationLimit: 5,
      discoveryIntervalMinutes: 30,
      isActive: false,
    };
    const fetchMock = stubFetch(payload);

    await expect(savePreferences(payload)).resolves.toMatchObject({
      discoveryIntervalMinutes: 30,
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/preferences$/);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toMatchObject({
      discoveryIntervalMinutes: 30,
    });
  });

  it("rejects a found job via PATCH /jobs/:jobId/reject", async () => {
    const fetchMock = stubFetch({
      jobId: "job-1",
      isRejected: true,
      rejectedAt: "2026-12-11T05:30:00.000Z",
    });

    await expect(rejectJob("job-1")).resolves.toMatchObject({
      jobId: "job-1",
      isRejected: true,
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/jobs\/job-1\/reject$/);
    expect(init.method).toBe("PATCH");
  });

  it("rejects an application via PATCH /applications/:applicationId/reject", async () => {
    const fetchMock = stubFetch({
      id: "app-1",
      jobId: "job-1",
      status: "rejected",
    });

    await expect(rejectApplication("app-1")).resolves.toMatchObject({
      id: "app-1",
      status: "rejected",
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/applications\/app-1\/reject$/);
    expect(init.method).toBe("PATCH");
  });

  it("prepares a job manually and supports restoring rejected jobs and applications", async () => {
    const prepareMock = stubFetch({ jobId: "job-1", applicationId: "app-1" });
    await expect(prepareJobApplication("job-1")).resolves.toMatchObject({
      applicationId: "app-1",
    });
    expect(prepareMock.mock.calls[0][0]).toMatch(/\/jobs\/job-1\/prepare$/);
    expect(prepareMock.mock.calls[0][1].method).toBe("POST");

    const restoreJobMock = stubFetch({
      jobId: "job-1",
      isRejected: false,
      rejectedAt: null,
    });
    await expect(restoreJob("job-1")).resolves.toMatchObject({
      isRejected: false,
    });
    expect(restoreJobMock.mock.calls[0][0]).toMatch(/\/jobs\/job-1\/restore$/);
    expect(restoreJobMock.mock.calls[0][1].method).toBe("PATCH");

    const restoreAppMock = stubFetch({
      id: "app-1",
      jobId: "job-1",
      status: "prepared",
    });
    await expect(restoreApplication("app-1")).resolves.toMatchObject({
      status: "prepared",
    });
    expect(restoreAppMock.mock.calls[0][0]).toMatch(
      /\/applications\/app-1\/restore$/,
    );
    expect(restoreAppMock.mock.calls[0][1].method).toBe("PATCH");
  });
});
