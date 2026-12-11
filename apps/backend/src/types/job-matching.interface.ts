import type { JobMatchBreakdown, MatchClassification } from "shared-types";

export type { JobMatchBreakdown, MatchClassification };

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
  classification: MatchClassification;
  reasons: string[];
}
