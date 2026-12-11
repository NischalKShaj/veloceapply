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

export const ResumeProfileSchema = z.object({
  personalInfo: z.object({
    name: z.string().nullable(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    location: z.string().nullable(),
    linkedIn: z.string().nullable(),
    github: z.string().nullable(),
    portfolio: z.string().nullable(),
  }),

  professionalSummary: z.string().nullable(),

  skills: z.array(z.string()),

  experience: z.array(
    z.object({
      company: z.string(),
      designation: z.string(),
      employmentType: z.string().nullable(),
      location: z.string().nullable(),
      startDate: z.string().nullable(),
      endDate: z.string().nullable(),
      responsibilities: z.array(z.string()),
    }),
  ),

  education: z.array(
    z.object({
      institution: z.string(),
      degree: z.string(),
      fieldOfStudy: z.string().nullable(),
      startDate: z.string().nullable(),
      endDate: z.string().nullable(),
      grade: z.string().nullable(),
    }),
  ),

  projects: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      technologies: z.array(z.string()),
      url: z.string().nullable(),
    }),
  ),

  certifications: z.array(
    z.object({
      name: z.string(),
      issuer: z.string().nullable(),
      issueDate: z.string().nullable(),
    }),
  ),

  languages: z.array(z.string()),
});

export type ValidatedResumeProfile = z.infer<typeof ResumeProfileSchema>;

export const UserProfileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
});

export type ValidatedUserProfileUpdate = z.infer<
  typeof UserProfileUpdateSchema
>;
