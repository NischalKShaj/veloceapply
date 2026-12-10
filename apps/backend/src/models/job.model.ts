// file to create the model for the job preference

// importing the required modules

import mongoose, { Document, Schema } from "mongoose";

export interface Job {
  title: string;
  company: string;
  description: string;

  location: string[];
  workMode: ("remote" | "hybrid" | "onsite")[];

  employmentType: string | null;

  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;

  requiredSkills: string[];
  preferredSkills: string[];

  experienceMin: number | null;
  experienceMax: number | null;

  source: string;
  externalId: string;
  applicationUrl: string;
  canonicalUrl?: string | null;

  applicationEmail: string | null;
  verifiedApplicationEmail: string | null;

  postedAt: Date | null;
  discoveredAt: Date;
  lastSeenAt?: Date;

  isActive: boolean;
}

export interface JobDocument extends Job, Document {}

const jobSchema = new Schema<JobDocument>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },

    company: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      required: true,
    },

    location: {
      type: [String],
      default: [],
    },

    workMode: {
      type: [String],
      enum: ["remote", "hybrid", "onsite"],
      default: [],
    },

    employmentType: {
      type: String,
      default: null,
    },

    salaryMin: {
      type: Number,
      default: null,
    },

    salaryMax: {
      type: Number,
      default: null,
    },

    salaryCurrency: {
      type: String,
      default: null,
    },

    requiredSkills: {
      type: [String],
      default: [],
    },

    preferredSkills: {
      type: [String],
      default: [],
    },

    experienceMin: {
      type: Number,
      default: null,
    },

    experienceMax: {
      type: Number,
      default: null,
    },

    source: {
      type: String,
      required: true,
    },

    externalId: {
      type: String,
      required: true,
    },

    applicationUrl: {
      type: String,
      required: true,
    },

    canonicalUrl: {
      type: String,
      default: null,
    },

    applicationEmail: {
      type: String,
      default: null,
      lowercase: true,
      trim: true,
    },

    verifiedApplicationEmail: {
      type: String,
      default: null,
      lowercase: true,
      trim: true,
    },

    postedAt: {
      type: Date,
      default: null,
    },

    discoveredAt: {
      type: Date,
      default: Date.now,
    },

    lastSeenAt: {
      type: Date,
      default: Date.now,
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

// Prevent duplicate jobs from the same source.
jobSchema.index({ source: 1, externalId: 1 }, { unique: true });
jobSchema.index({ canonicalUrl: 1 });
jobSchema.index({ isActive: 1, lastSeenAt: 1 });

const JobModel = mongoose.model<JobDocument>("Job", jobSchema);

export default JobModel;
