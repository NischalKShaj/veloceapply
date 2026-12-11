export type WorkMode = "remote" | "hybrid" | "onsite";

export type MatchClassification =
  | "qualified"
  | "needs_review"
  | "not_qualified";

export type JobClassificationFilter = MatchClassification | "rejected";

export interface JobMatchBreakdown {
  titleScore: number;
  mandatorySkillsScore: number;
  preferredSkillsScore: number;
  experienceScore: number;
  locationScore: number;
  workModeScore: number;
  salaryScore: number;
}

export type ApplicationMethod = "direct" | "email" | "external_portal";

export type ApplicationResult =
  | "in_progress"
  | "submitted"
  | "prepared"
  | "rejected"
  | "failed";

export type BrowserExecutionStatus =
  | "not_queued"
  | "queued"
  | "running"
  | "awaiting_authorization"
  | "manual_review"
  | "submitted"
  | "failed";

export type DiscoveryRunStatus = "running" | "completed" | "partial" | "failed";

export interface DiscoverySourceSummary {
  name: string;
  status: "succeeded" | "skipped" | "failed";
  found: number;
  inserted: number;
  updated: number;
  error: string | null;
}

export interface UserSummary {
  id: string;
  name: string;
  email: string;
}

export interface CandidatePreferencesData {
  targetRoles: string[];
  preferredLocations: string[];
  workMode: WorkMode[];
  minSalaryLpa: number;
  experienceYears: number;
  mandatorySkills: string[];
  preferredSkills: string[];
  minMatchScore: number;
  dailyApplicationLimit: number;
  discoveryIntervalMinutes?: number;
  isActive: boolean;
}
