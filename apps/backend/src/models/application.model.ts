// file to create the schema for the application model

// importing the required modules
import mongoose, { Document, Schema } from "mongoose";

export type ApplicationMethod = "direct" | "email" | "external_portal";

export type ApplicationResult =
  | "in_progress"
  | "submitted"
  | "prepared"
  | "failed";

export type BrowserExecutionStatus =
  | "not_queued"
  | "queued"
  | "running"
  | "awaiting_authorization"
  | "manual_review"
  | "submitted"
  | "failed";

export type AuthorizationSource = "manual" | "automatic";

export interface AuthorizationPolicySnapshot {
  autoSubmitEnabled: true;
  matchScore: number;
  minimumMatchScore: number;
  dailyApplicationLimit: number;
}

export interface ApplicationDocument extends Document {
  userId: mongoose.Types.ObjectId;
  jobId: mongoose.Types.ObjectId;
  matchId: mongoose.Types.ObjectId;
  resumeProfileId: mongoose.Types.ObjectId | null;
  companyEmailContactId: mongoose.Types.ObjectId | null;

  jobSnapshot: {
    title: string;
    company: string;
    description: string;
    applicationUrl: string;
    source: string;
    externalId: string;
    applicationEmail: string | null;
    applicationEmailVerified: boolean;
    applicationEmailType: string | null;
    applicationEmailSource: string | null;
    applicationEmailVerificationStatus: string | null;
    applicationEmailDiscoveredAt: Date | null;
    applicationEmailApprovedAt: Date | null;
  };

  method: ApplicationMethod;
  result: ApplicationResult;
  resultMessage: string | null;
  submittedAt: Date | null;
  browserExecutionStatus: BrowserExecutionStatus;
  browserExecutionMessage: string | null;
  browserExecutionStartedAt: Date | null;
  browserExecutionFinishedAt: Date | null;
  externalSubmissionAuthorizedAt: Date | null;
  authorizationSource: AuthorizationSource | null;
  authorizationPolicySnapshot: AuthorizationPolicySnapshot | null;
  dailyLimitReservationDate: string | null;
  browserExecutionAttempts: number;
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

    companyEmailContactId: {
      type: Schema.Types.ObjectId,
      ref: "CompanyEmailContact",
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
      applicationEmailVerified: {
        type: Boolean,
        default: false,
      },
      applicationEmailType: { type: String, default: null },
      applicationEmailSource: { type: String, default: null },
      applicationEmailVerificationStatus: { type: String, default: null },
      applicationEmailDiscoveredAt: { type: Date, default: null },
      applicationEmailApprovedAt: { type: Date, default: null },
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

    browserExecutionStatus: {
      type: String,
      enum: [
        "not_queued",
        "queued",
        "running",
        "awaiting_authorization",
        "manual_review",
        "submitted",
        "failed",
      ],
      default: "not_queued",
    },

    browserExecutionMessage: {
      type: String,
      default: null,
    },

    browserExecutionStartedAt: {
      type: Date,
      default: null,
    },

    browserExecutionFinishedAt: {
      type: Date,
      default: null,
    },

    externalSubmissionAuthorizedAt: {
      type: Date,
      default: null,
    },

    authorizationSource: {
      type: String,
      enum: ["manual", "automatic"],
      default: null,
    },

    authorizationPolicySnapshot: {
      type: new Schema<AuthorizationPolicySnapshot>(
        {
          autoSubmitEnabled: { type: Boolean, required: true },
          matchScore: { type: Number, required: true, min: 0, max: 100 },
          minimumMatchScore: {
            type: Number,
            required: true,
            min: 0,
            max: 100,
          },
          dailyApplicationLimit: {
            type: Number,
            required: true,
            min: 1,
            max: 50,
          },
        },
        { _id: false },
      ),
      default: null,
    },

    dailyLimitReservationDate: {
      type: String,
      default: null,
    },

    browserExecutionAttempts: {
      type: Number,
      default: 0,
      min: 0,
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
