// file to create the schema for the application model

// importing the required modules
import mongoose, { Document, Schema } from "mongoose";

export type ApplicationMethod = "direct" | "email" | "external_portal";

export type ApplicationResult =
  | "in_progress"
  | "submitted"
  | "prepared"
  | "failed";

export interface ApplicationDocument extends Document {
  userId: mongoose.Types.ObjectId;
  jobId: mongoose.Types.ObjectId;
  matchId: mongoose.Types.ObjectId;
  resumeProfileId: mongoose.Types.ObjectId | null;

  jobSnapshot: {
    title: string;
    company: string;
    description: string;
    applicationUrl: string;
    source: string;
    externalId: string;
    applicationEmail: string | null;
  };

  method: ApplicationMethod;
  result: ApplicationResult;
  resultMessage: string | null;
  submittedAt: Date | null;
}

const applicationSchema = new Schema<ApplicationDocument>(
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

    matchId: {
      type: Schema.Types.ObjectId,
      ref: "UserJobMatch",
      required: true,
    },

    resumeProfileId: {
      type: Schema.Types.ObjectId,
      ref: "ResumeProfile",
      default: null,
    },

    jobSnapshot: {
      title: { type: String, required: true },
      company: { type: String, required: true },
      description: { type: String, required: true },
      applicationUrl: { type: String, required: true },
      source: { type: String, required: true },
      externalId: { type: String, required: true },
      applicationEmail: {
        type: String,
        default: null,
      },
    },

    method: {
      type: String,
      enum: ["direct", "email", "external_portal"],
      required: true,
    },

    result: {
      type: String,
      enum: ["in_progress", "submitted", "prepared", "failed"],
      required: true,
    },

    resultMessage: {
      type: String,
      default: null,
    },

    submittedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

// Prevent duplicate application records for the same user and job.
applicationSchema.index({ userId: 1, jobId: 1 }, { unique: true });

const ApplicationModel = mongoose.model<ApplicationDocument>(
  "Application",
  applicationSchema,
);

export default ApplicationModel;
