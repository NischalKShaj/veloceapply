// file to match the job for the users

// importing the required modules
import mongoose, { Document, Schema } from "mongoose";

import type {
  JobMatchBreakdown,
  MatchClassification,
} from "../types/job-matching.interface.js";

export interface UserJobMatch extends Document {
  userId: mongoose.Types.ObjectId;
  jobId: mongoose.Types.ObjectId;
  matchedAt: Date;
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
  isRejected: boolean;
  rejectedAt: Date | null;
}

const userJobMatchSchema = new Schema<UserJobMatch>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    jobId: {
      type: Schema.Types.ObjectId,
      ref: "Job",
      required: true,
    },

    matchedAt: {
      type: Date,
      default: Date.now,
    },

    overallScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },

    breakdown: {
      titleScore: { type: Number, required: true },
      mandatorySkillsScore: { type: Number, required: true },
      preferredSkillsScore: { type: Number, required: true },
      experienceScore: { type: Number, required: true },
      locationScore: { type: Number, required: true },
      workModeScore: { type: Number, required: true },
      salaryScore: { type: Number, required: true },
    },

    missingCandidateMandatorySkills: {
      type: [String],
      default: [],
    },

    missingJobRequiredSkills: {
      type: [String],
      default: [],
    },

    missingJobPreferredSkills: {
      type: [String],
      default: [],
    },

    matchedJobRequiredSkills: {
      type: [String],
      default: [],
    },

    matchedPreferredSkills: {
      type: [String],
      default: [],
    },

    isQualified: {
      type: Boolean,
      required: true,
    },

    classification: {
      type: String,
      enum: ["qualified", "needs_review", "not_qualified"],
      default: "not_qualified",
    },

    reasons: {
      type: [String],
      default: [],
    },

    isRejected: {
      type: Boolean,
      default: false,
    },

    rejectedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

userJobMatchSchema.index({ userId: 1, jobId: 1 }, { unique: true });

export default mongoose.model<UserJobMatch>("UserJobMatch", userJobMatchSchema);
