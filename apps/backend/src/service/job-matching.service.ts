// file to create the service for matching the job

// importing the required modules
import type { CandidatePreferences } from "../models/candidatePreference.model.js";
import type { JobDocument } from "../models/job.model.js";
import type { ResumeProfile } from "../models/resume.model.js";
import type {
  JobMatchBreakdown,
  JobMatchResult,
} from "../types/job-matching.interface.js";

interface SkillScoreResult {
  score: number;
  matched: string[];
  missing: string[];
}

class JobMatchingService {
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

    const normalizedTitle = this.normalize(jobTitle);

    const matched = targetRoles.some((role) => {
      const normalizedRole = this.normalize(role);

      return (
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
      return { score: 100, matched: [], missing: [] };
    }

    const candidateSkillSet = new Set(
      candidateSkills.map((skill) => this.normalize(skill)),
    );

    const matched = requiredSkills.filter((skill) =>
      candidateSkillSet.has(this.normalize(skill)),
    );

    const missing = requiredSkills.filter(
      (skill) => !candidateSkillSet.has(this.normalize(skill)),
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
    if (jobMinimumExperience === null) return 100;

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
    if (!jobLocations.length || !preferredLocations.length) return 100;

    const matched = preferredLocations.some((preferred) =>
      jobLocations.some((jobLocation) =>
        this.normalize(jobLocation).includes(this.normalize(preferred)),
      ),
    );

    return matched ? 100 : 0;
  }

  private calculateWorkModeScore(
    preferredModes: string[],
    jobModes: string[],
  ): number {
    if (!jobModes.length || !preferredModes.length) return 100;

    return preferredModes.some((mode) =>
      jobModes.includes(mode as "remote" | "hybrid" | "onsite"),
    )
      ? 100
      : 0;
  }

  private calculateSalaryScore(
    minimumSalaryLpa: number,
    jobSalaryMin: number | null,
  ): number {
    if (jobSalaryMin === null) return 100;

    return jobSalaryMin >= minimumSalaryLpa ? 100 : 0;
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
    const jobPreferredSkills = this.calculateSkillScore(
      candidateSkills,
      job.preferredSkills,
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
        job.salaryMin,
      ),
    };

    const overallScore =
      (breakdown.titleScore * this.weights.title +
        breakdown.mandatorySkillsScore * this.weights.mandatorySkills +
        breakdown.preferredSkillsScore * this.weights.preferredSkills +
        breakdown.experienceScore * this.weights.experience +
        breakdown.locationScore * this.weights.location +
        breakdown.workModeScore * this.weights.workMode +
        breakdown.salaryScore * this.weights.salary) /
      100;

    const missingCandidateMandatorySkills = candidateMandatorySkills.missing;

    const isQualified =
      overallScore >= preferences.minMatchScore &&
      missingCandidateMandatorySkills.length === 0;

    return {
      jobId: job._id.toString(),
      overallScore: Math.round(overallScore),
      breakdown,
      missingCandidateMandatorySkills,
      missingJobRequiredSkills: jobRequiredSkills.missing,
      matchedJobRequiredSkills: jobRequiredSkills.matched,
      matchedPreferredSkills: jobPreferredSkills.matched,
      isQualified,
    };
  }
}

export default new JobMatchingService();
