// file to validate the candidate preference schema

// importing the required modules
import { z } from "zod";

export const CandidatePreferencesSchema = z.object({
  targetRoles: z
    .array(z.string().trim().min(1))
    .min(1, "At least one target role is required"),

  preferredLocations: z.array(z.string().trim().min(1)),

  workMode: z
    .array(z.enum(["remote", "hybrid", "onsite"]))
    .min(1, "Select at least one work mode"),

  minSalaryLpa: z.number().min(0),

  experienceYears: z.number().min(0),

  mandatorySkills: z.array(z.string().trim().min(1)),

  preferredSkills: z.array(z.string().trim().min(1)),

  minMatchScore: z.number().min(0).max(100),

  dailyApplicationLimit: z.number().int().min(1).max(50),

  discoveryIntervalMinutes: z.number().int().min(30).max(1440).optional(),

  isActive: z.boolean(),
});

export type ValidatedCandidatePreferences = z.infer<
  typeof CandidatePreferencesSchema
>;
