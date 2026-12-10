// file to create the interface for the job source

// importing the required modules
import type { CandidatePreferences } from "../models/candidatePreference.model.js";
import type { Job } from "../models/job.model.js";

export type JobSearchCriteria = Pick<
  CandidatePreferences,
  | "targetRoles"
  | "preferredLocations"
  | "workMode"
  | "minSalaryLpa"
  | "experienceYears"
  | "mandatorySkills"
  | "preferredSkills"
>;

export type ExternalJob = Omit<
  Job,
  | "discoveredAt"
  | "isActive"
  | "verifiedApplicationEmail"
  | "canonicalUrl"
  | "lastSeenAt"
>;

export interface IJobSource {
  readonly name: string;

  searchJobs(criteria: JobSearchCriteria): Promise<ExternalJob[]>;
}
