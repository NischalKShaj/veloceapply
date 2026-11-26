import { describe, it, expect } from "vitest";

import JobMatchingService from "./job-matching.service.js";

import type { CandidatePreferences } from "../models/candidatePreference.model.js";
import type { JobDocument } from "../models/job.model.js";
import type { ResumeProfile } from "../models/resume.model.js";

const preferences = {
  targetRoles: ["Backend Developer"],
  mandatorySkills: ["Node.js", "Express.js", "MongoDB"],
  preferredSkills: ["Redis", "AWS"],
  experienceYears: 2,
  preferredLocations: ["Bengaluru"],
  workMode: ["remote"],
  minSalaryLpa: 12,
  minMatchScore: 60,
} as CandidatePreferences;

const resume = {
  skills: ["Node.js", "Express.js", "MongoDB", "Redis"],
} as ResumeProfile;

const createJob = (overrides = {}) =>
  ({
    _id: { toString: () => "job-123" },
    title: "Backend Developer",
    requiredSkills: ["Node.js", "Express.js", "MongoDB"],
    preferredSkills: ["Redis"],
    experienceMin: 2,
    location: ["Bengaluru, India"],
    workMode: ["remote"],
    salaryMin: 12,
    ...overrides,
  }) as unknown as JobDocument;

describe("JobMatchingService", () => {
  it("should match Bangalore with Bengaluru", () => {
    const result = JobMatchingService.calculateMatch(
      createJob({ location: ["Bangalore, India"] }),
      preferences,
      resume,
    );

    expect(result.breakdown.locationScore).toBe(100);
  });

  it("should not penalize missing salary information", () => {
    const jobWithoutSalary = createJob({ salaryMin: null });
    const jobWithLowSalary = createJob({ salaryMin: 8 });

    const resultWithoutSalary = JobMatchingService.calculateMatch(
      jobWithoutSalary,
      preferences,
      resume,
    );

    const resultWithLowSalary = JobMatchingService.calculateMatch(
      jobWithLowSalary,
      preferences,
      resume,
    );

    expect(resultWithoutSalary.overallScore).toBeGreaterThan(
      resultWithLowSalary.overallScore,
    );
  });

  it("should not award preferred skill points when none are provided", () => {
    const result = JobMatchingService.calculateMatch(
      createJob({ preferredSkills: [] }),
      preferences,
      resume,
    );

    expect(result.breakdown.preferredSkillsScore).toBe(0);
    expect(result.matchedPreferredSkills).toEqual([]);
  });

  it("should reject jobs missing candidate mandatory skills", () => {
    const incompleteResume = {
      skills: ["Node.js", "Express.js"],
    } as ResumeProfile;

    const result = JobMatchingService.calculateMatch(
      createJob(),
      preferences,
      incompleteResume,
    );

    expect(result.isQualified).toBe(false);
    expect(result.missingCandidateMandatorySkills).toContain("MongoDB");
  });

  it("should reject jobs with less than 60% data coverage", () => {
    const incompleteJob = createJob({
      preferredSkills: [],
      experienceMin: null,
      location: [],
      workMode: [],
      salaryMin: null,
    });

    const result = JobMatchingService.calculateMatch(
      incompleteJob,
      {
        ...preferences,
        mandatorySkills: [],
      } as CandidatePreferences,
      resume,
    );

    expect(result.isQualified).toBe(false);
  });
});
