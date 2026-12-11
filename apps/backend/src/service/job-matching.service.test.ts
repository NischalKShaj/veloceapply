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
    salaryMin: 1_200_000,
    salaryCurrency: "INR",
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
    const jobWithLowSalary = createJob({
      salaryMin: 800_000,
      salaryCurrency: "INR",
    });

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

  it("compares INR annual salary in lakhs and ignores other currencies", () => {
    const matchingSalary = JobMatchingService.calculateMatch(
      createJob({ salaryMin: 1_200_000, salaryCurrency: "INR" }),
      preferences,
      resume,
    );
    const lowerSalary = JobMatchingService.calculateMatch(
      createJob({ salaryMin: 800_000, salaryCurrency: "INR" }),
      preferences,
      resume,
    );
    const foreignSalary = JobMatchingService.calculateMatch(
      createJob({ salaryMin: 100_000, salaryCurrency: "USD" }),
      preferences,
      resume,
    );

    expect(matchingSalary.breakdown.salaryScore).toBe(100);
    expect(lowerSalary.breakdown.salaryScore).toBe(0);
    expect(foreignSalary.breakdown.salaryScore).toBe(0);
    expect(matchingSalary.overallScore).toBeGreaterThan(
      lowerSalary.overallScore,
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

  it("should qualify when at least 75% of required job skills match the resume", () => {
    const result = JobMatchingService.calculateMatch(
      createJob({
        requiredSkills: ["Node.js", "Express.js", "MongoDB", "AWS"],
        preferredSkills: [],
      }),
      preferences,
      resume,
    );

    expect(result.breakdown.mandatorySkillsScore).toBe(75);
    expect(result.isQualified).toBe(true);
    expect(result.missingJobRequiredSkills).toEqual(["AWS"]);
  });

  it("should reject jobs below 75% required skill coverage", () => {
    const result = JobMatchingService.calculateMatch(
      createJob({
        requiredSkills: ["Node.js", "Express.js", "MongoDB", "AWS"],
        preferredSkills: [],
      }),
      { ...preferences, mandatorySkills: [] } as CandidatePreferences,
      { skills: ["Node.js", "Express.js"] } as ResumeProfile,
    );

    expect(result.breakdown.mandatorySkillsScore).toBe(50);
    expect(result.isQualified).toBe(false);
  });

  it("should allow up to 20% of preferred skills to be missing and retain the gaps", () => {
    const result = JobMatchingService.calculateMatch(
      createJob({
        requiredSkills: ["Node.js"],
        preferredSkills: ["Redis", "AWS", "Docker", "Kubernetes", "Terraform"],
      }),
      preferences,
      {
        skills: [
          "Node.js",
          "Express.js",
          "MongoDB",
          "Redis",
          "AWS",
          "Docker",
          "Kubernetes",
        ],
      } as ResumeProfile,
    );

    expect(result.isQualified).toBe(true);
    expect(result.missingJobPreferredSkills).toEqual(["Terraform"]);
  });

  it("should reject jobs with more than 20% of preferred skills missing", () => {
    const result = JobMatchingService.calculateMatch(
      createJob({
        requiredSkills: ["Node.js"],
        preferredSkills: ["Redis", "AWS", "Docker", "Kubernetes", "Terraform"],
      }),
      preferences,
      {
        skills: ["Node.js", "Express.js", "MongoDB", "Redis", "AWS", "Docker"],
      } as ResumeProfile,
    );

    expect(result.isQualified).toBe(false);
    expect(result.missingJobPreferredSkills).toEqual([
      "Kubernetes",
      "Terraform",
    ]);
  });

  it("can qualify when required skills are present despite missing optional data", () => {
    const jobWithCoreData = createJob({
      preferredSkills: [],
      experienceMin: null,
      location: [],
      workMode: [],
      salaryMin: null,
    });

    const result = JobMatchingService.calculateMatch(
      jobWithCoreData,
      {
        ...preferences,
        mandatorySkills: [],
      } as CandidatePreferences,
      resume,
    );

    expect(result.isQualified).toBe(true);
  });

  it("rejects jobs with less than 40% data coverage", () => {
    const incompleteJob = createJob({
      requiredSkills: [],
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
    expect(result.classification).toBe("needs_review");
    expect(result.reasons).toContain(
      "Limited job details provided (20% criteria coverage)",
    );
  });

  it("classifies qualified, needs_review, and not_qualified jobs with grounded reasons", () => {
    const qualified = JobMatchingService.calculateMatch(
      createJob(),
      preferences,
      resume,
    );
    expect(qualified.isQualified).toBe(true);
    expect(qualified.classification).toBe("qualified");
    expect(qualified.reasons).toContain("Job title aligns with your target roles");
    expect(qualified.reasons).toContain("Matches all of your mandatory skills");

    const notQualified = JobMatchingService.calculateMatch(
      createJob({ title: "iOS Engineer" }),
      preferences,
      { skills: ["Swift"] } as ResumeProfile,
    );
    expect(notQualified.isQualified).toBe(false);
    expect(notQualified.classification).toBe("not_qualified");
    expect(notQualified.reasons).toContain(
      "Missing your mandatory skills: Node.js, Express.js, MongoDB",
    );
  });
});
