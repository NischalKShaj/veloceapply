// file to create the service for matching the job

// importing the required modules
import type { CandidatePreferences } from "../models/candidatePreference.model.js";
import type { JobDocument } from "../models/job.model.js";
import type { ResumeProfile } from "../models/resume.model.js";
import type {
  JobMatchBreakdown,
  JobMatchResult,
  MatchClassification,
} from "../types/job-matching.interface.js";

const REQUIRED_SKILL_COVERAGE_THRESHOLD = 75;
const PREFERRED_SKILL_COVERAGE_THRESHOLD = 80;
const MINIMUM_DATA_COVERAGE = 40;

interface SkillScoreResult {
  score: number;
  matched: string[];
  missing: string[];
}

class JobMatchingService {
  private normalizeLocation(value: string): string {
    return this.normalize(value)
      .replace(/\bbangalore\b/g, "bengaluru")
      .replace(/\bhydrabad\b/g, "hyderabad")
      .replace(/\s+/g, " ")
      .trim();
  }

  private normalizeSkill(skill: string): string {
    const normalized = this.normalize(skill);

    const aliases: Record<string, string> = {
      express: "express.js",
      react: "react.js",
      "rest api": "rest apis",
      "restful api": "rest apis",
      "restful apis": "rest apis",
    };

    return aliases[normalized] ?? normalized;
  }

  private readonly weights = {
    title: 20,
    mandatorySkills: 30,
    preferredSkills: 15,
    experience: 15,
    location: 10,
    workMode: 5,
    salary: 5,
  };

  private normalize(value: string): string {
    return value.trim().toLowerCase();
  }

  private calculateTitleScore(jobTitle: string, targetRoles: string[]): number {
    if (!targetRoles.length) return 0;

    const normalizeTitle = (value: string) =>
      this.normalize(value)
        .replace(/[^\w\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const normalizedTitle = normalizeTitle(jobTitle);

    const matched = targetRoles.some((role) => {
      const normalizedRole = normalizeTitle(role);

      return (
        normalizedTitle === normalizedRole ||
        normalizedTitle.includes(normalizedRole) ||
        normalizedRole.includes(normalizedTitle)
      );
    });

    return matched ? 100 : 0;
  }

  private calculateSkillScore(
    candidateSkills: string[],
    requiredSkills: string[],
  ): SkillScoreResult {
    if (!requiredSkills.length) {
      return { score: 0, matched: [], missing: [] };
    }

    const candidateSkillSet = new Set(
      candidateSkills.map((skill) => this.normalizeSkill(skill)),
    );

    const matched = requiredSkills.filter((skill) =>
      candidateSkillSet.has(this.normalizeSkill(skill)),
    );

    const missing = requiredSkills.filter(
      (skill) => !candidateSkillSet.has(this.normalizeSkill(skill)),
    );

    return {
      score: (matched.length / requiredSkills.length) * 100,
      matched,
      missing,
    };
  }

  private calculateExperienceScore(
    candidateExperience: number,
    jobMinimumExperience: number | null,
  ): number {
    if (jobMinimumExperience === null) return 0;

    const gap = jobMinimumExperience - candidateExperience;

    if (gap <= 0) return 100;
    if (gap <= 1) return 80;
    if (gap <= 2) return 50;

    return 0;
  }

  private calculateLocationScore(
    preferredLocations: string[],
    jobLocations: string[],
  ): number {
    if (!jobLocations.length || !preferredLocations.length) return 0;

    const matched = preferredLocations.some((preferred) =>
      jobLocations.some((jobLocation) =>
        this.normalizeLocation(jobLocation).includes(
          this.normalizeLocation(preferred),
        ),
      ),
    );

    return matched ? 100 : 0;
  }

  private calculateWorkModeScore(
    preferredModes: string[],
    jobModes: string[],
  ): number {
    if (!jobModes.length || !preferredModes.length) return 0;

    return preferredModes.some((mode) =>
      jobModes.includes(mode as "remote" | "hybrid" | "onsite"),
    )
      ? 100
      : 0;
  }

  private calculateSalaryScore(
    minimumSalaryLpa: number,
    jobSalaryMinLpa: number | null,
  ): number {
    if (jobSalaryMinLpa === null) return 0;

    return jobSalaryMinLpa >= minimumSalaryLpa ? 100 : 0;
  }

  private convertSalaryToLpa(
    salary: number | null,
    currency: string | null,
  ): number | null {
    if (
      salary === null ||
      !Number.isFinite(salary) ||
      currency?.trim().toUpperCase() !== "INR"
    ) {
      return null;
    }

    return salary / 100_000;
  }

  calculateMatch(
    job: JobDocument,
    preferences: CandidatePreferences,
    resumeProfile: ResumeProfile,
  ): JobMatchResult {
    const candidateSkills = resumeProfile.skills ?? [];

    // Candidate's own mandatory skills: hard eligibility check.
    const candidateMandatorySkills = this.calculateSkillScore(
      candidateSkills,
      preferences.mandatorySkills,
    );

    // Employer's required skills compared against the candidate's resume.
    const jobRequiredSkills = this.calculateSkillScore(
      candidateSkills,
      job.requiredSkills,
    );

    // Employer's preferred skills compared against the candidate's resume.
    const jobPreferredSkills = job.preferredSkills?.length
      ? this.calculateSkillScore(candidateSkills, job.preferredSkills)
      : { score: 0, matched: [], missing: [] };
    const jobSalaryMinLpa = this.convertSalaryToLpa(
      job.salaryMin,
      job.salaryCurrency,
    );

    const breakdown: JobMatchBreakdown = {
      titleScore: this.calculateTitleScore(job.title, preferences.targetRoles),

      mandatorySkillsScore: jobRequiredSkills.score,

      preferredSkillsScore: jobPreferredSkills.score,

      experienceScore: this.calculateExperienceScore(
        preferences.experienceYears,
        job.experienceMin,
      ),

      locationScore: this.calculateLocationScore(
        preferences.preferredLocations,
        job.location,
      ),

      workModeScore: this.calculateWorkModeScore(
        preferences.workMode,
        job.workMode,
      ),

      salaryScore: this.calculateSalaryScore(
        preferences.minSalaryLpa,
        jobSalaryMinLpa,
      ),
    };

    const scoringCriteria = [
      {
        score: breakdown.titleScore,
        weight: this.weights.title,
        available: preferences.targetRoles.length > 0,
      },
      {
        score: breakdown.mandatorySkillsScore,
        weight: this.weights.mandatorySkills,
        available: job.requiredSkills.length > 0,
      },
      {
        score: breakdown.preferredSkillsScore,
        weight: this.weights.preferredSkills,
        available: job.preferredSkills.length > 0,
      },
      {
        score: breakdown.experienceScore,
        weight: this.weights.experience,
        available: job.experienceMin !== null,
      },
      {
        score: breakdown.locationScore,
        weight: this.weights.location,
        available:
          job.location.length > 0 && preferences.preferredLocations.length > 0,
      },
      {
        score: breakdown.workModeScore,
        weight: this.weights.workMode,
        available: job.workMode.length > 0 && preferences.workMode.length > 0,
      },
      {
        score: breakdown.salaryScore,
        weight: this.weights.salary,
        available: jobSalaryMinLpa !== null,
      },
    ];

    const availableCriteria = scoringCriteria.filter(
      (criteria) => criteria.available,
    );

    const totalAvailableWeight = availableCriteria.reduce(
      (total, criteria) => total + criteria.weight,
      0,
    );

    const dataCoverage =
      (totalAvailableWeight /
        Object.values(this.weights).reduce(
          (total, weight) => total + weight,
          0,
        )) *
      100;

    const overallScore =
      totalAvailableWeight === 0
        ? 0
        : availableCriteria.reduce(
            (total, criteria) => total + criteria.score * criteria.weight,
            0,
          ) / totalAvailableWeight;

    const roundedScore = Math.round(overallScore);
    const missingCandidateMandatorySkills = candidateMandatorySkills.missing;

    const isQualified =
      overallScore >= preferences.minMatchScore &&
      dataCoverage >= MINIMUM_DATA_COVERAGE &&
      missingCandidateMandatorySkills.length === 0 &&
      (job.requiredSkills.length === 0 ||
        jobRequiredSkills.score >= REQUIRED_SKILL_COVERAGE_THRESHOLD) &&
      (job.preferredSkills.length === 0 ||
        jobPreferredSkills.score >= PREFERRED_SKILL_COVERAGE_THRESHOLD);

    const hasSevereSkillGap =
      missingCandidateMandatorySkills.length > 0 ||
      (job.requiredSkills.length > 0 && jobRequiredSkills.score < 50);

    const classification: MatchClassification = isQualified
      ? "qualified"
      : !hasSevereSkillGap &&
          ((roundedScore >= preferences.minMatchScore &&
            dataCoverage < MINIMUM_DATA_COVERAGE) ||
            roundedScore >= Math.max(50, preferences.minMatchScore - 10))
        ? "needs_review"
        : "not_qualified";

    const reasons: string[] = [];

    if (preferences.targetRoles.length > 0) {
      reasons.push(
        breakdown.titleScore === 100
          ? "Job title aligns with your target roles"
          : "Job title does not match your target roles",
      );
    }

    if (missingCandidateMandatorySkills.length > 0) {
      reasons.push(
        `Missing your mandatory skills: ${missingCandidateMandatorySkills.join(", ")}`,
      );
    } else if (preferences.mandatorySkills.length > 0) {
      reasons.push("Matches all of your mandatory skills");
    }

    if (job.requiredSkills.length === 0) {
      reasons.push("Job did not list required skills");
    } else if (jobRequiredSkills.missing.length > 0) {
      reasons.push(
        `Missing job-required skills: ${jobRequiredSkills.missing.join(", ")}`,
      );
    } else {
      reasons.push("Meets all listed required skills");
    }

    if (
      job.preferredSkills.length > 0 &&
      jobPreferredSkills.score < PREFERRED_SKILL_COVERAGE_THRESHOLD &&
      jobPreferredSkills.missing.length > 0
    ) {
      reasons.push(
        `Preferred skills coverage is ${Math.round(jobPreferredSkills.score)}% (missing: ${jobPreferredSkills.missing.join(", ")})`,
      );
    }

    if (job.experienceMin === null) {
      reasons.push("Minimum experience not specified in posting");
    } else if (breakdown.experienceScore === 100) {
      reasons.push(
        `Meets minimum experience requirement (${job.experienceMin}+ yrs)`,
      );
    } else {
      reasons.push(
        `Requires ${job.experienceMin}+ yrs experience (above your ${preferences.experienceYears} yrs)`,
      );
    }

    if (job.location.length > 0 && preferences.preferredLocations.length > 0) {
      reasons.push(
        breakdown.locationScore === 100
          ? "Location matches your preferred locations"
          : "Location is outside your preferred locations",
      );
    }

    if (job.workMode.length > 0 && preferences.workMode.length > 0) {
      reasons.push(
        breakdown.workModeScore === 100
          ? "Work mode matches your preferences"
          : "Work mode does not match your preferences",
      );
    }

    if (jobSalaryMinLpa === null) {
      reasons.push("Salary not disclosed in INR");
    } else if (breakdown.salaryScore === 100) {
      reasons.push(`Meets minimum salary (${preferences.minSalaryLpa} LPA)`);
    } else {
      reasons.push(
        `Listed minimum salary (${jobSalaryMinLpa} LPA) is below your ${preferences.minSalaryLpa} LPA target`,
      );
    }

    if (dataCoverage < MINIMUM_DATA_COVERAGE) {
      reasons.push(
        `Limited job details provided (${Math.round(dataCoverage)}% criteria coverage)`,
      );
    }

    if (roundedScore < preferences.minMatchScore) {
      reasons.push(
        `Overall score (${roundedScore}%) is below your ${preferences.minMatchScore}% threshold`,
      );
    }

    return {
      jobId: job._id.toString(),
      overallScore: roundedScore,
      breakdown,
      missingCandidateMandatorySkills,
      missingJobRequiredSkills: jobRequiredSkills.missing,
      missingJobPreferredSkills: jobPreferredSkills.missing,
      matchedJobRequiredSkills: jobRequiredSkills.matched,
      matchedPreferredSkills: jobPreferredSkills.matched,
      isQualified,
      classification,
      reasons,
    };
  }
}

export default new JobMatchingService();
