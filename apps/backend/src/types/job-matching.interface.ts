// file to crate the interface for matching the job

export interface JobMatchBreakdown {
  titleScore: number;
  mandatorySkillsScore: number;
  preferredSkillsScore: number;
  experienceScore: number;
  locationScore: number;
  workModeScore: number;
  salaryScore: number;
}

export interface JobMatchResult {
  jobId: string;
  overallScore: number;
  breakdown: JobMatchBreakdown;

  missingCandidateMandatorySkills: string[];

  missingJobRequiredSkills: string[];
  missingJobPreferredSkills: string[];
  matchedJobRequiredSkills: string[];
  matchedPreferredSkills: string[];

  isQualified: boolean;
}
