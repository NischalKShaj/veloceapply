// file to setup the candidate preference

// importing the required modules
import mongoose, { Document, Schema } from "mongoose";

export interface CandidatePreferences {
  targetRoles: string[];
  preferredLocations: string[];
  workMode: ("remote" | "hybrid" | "onsite")[];

  minSalaryLpa: number;
  experienceYears: number;

  mandatorySkills: string[];
  preferredSkills: string[];

  minMatchScore: number;
  dailyApplicationLimit: number;
  discoveryIntervalMinutes?: number;
  isActive: boolean;
}

export interface CandidatePreferencesDocument
  extends CandidatePreferences, Document {
  userId: mongoose.Types.ObjectId;
}

const candidatePreferencesSchema = new Schema<CandidatePreferencesDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },

    targetRoles: {
      type: [String],
      required: true,
      default: [],
    },

    preferredLocations: {
      type: [String],
      default: [],
    },

    workMode: {
      type: [String],
      enum: ["remote", "hybrid", "onsite"],
      default: ["remote", "hybrid", "onsite"],
    },

    minSalaryLpa: {
      type: Number,
      min: 0,
      default: 0,
    },

    experienceYears: {
      type: Number,
      min: 0,
      default: 0,
    },

    mandatorySkills: {
      type: [String],
      default: [],
    },

    preferredSkills: {
      type: [String],
      default: [],
    },

    minMatchScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 75,
    },

    dailyApplicationLimit: {
      type: Number,
      min: 1,
      max: 50,
      default: 5,
    },

    discoveryIntervalMinutes: {
      type: Number,
      min: 30,
      max: 1440,
      default: 240,
    },

    isActive: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  },
);

const CandidatePreferencesModel = mongoose.model<CandidatePreferencesDocument>(
  "CandidatePreferences",
  candidatePreferencesSchema,
);

export default CandidatePreferencesModel;
