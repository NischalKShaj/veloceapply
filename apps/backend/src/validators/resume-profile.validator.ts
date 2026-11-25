// file to validate the resume profile

// importing the required modules
import { z } from "zod";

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
