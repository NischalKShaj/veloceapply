import mongoose, { Document, Schema } from "mongoose";

export type DiscoveryRunStatus = "running" | "completed" | "partial" | "failed";

export interface DiscoverySourceSummary {
  name: string;
  status: "succeeded" | "skipped" | "failed";
  found: number;
  inserted: number;
  updated: number;
  error: string | null;
}

export interface DiscoveryRunDocument extends Document {
  userId: mongoose.Types.ObjectId;
  startedAt: Date;
  finishedAt: Date | null;
  status: DiscoveryRunStatus;
  sources: DiscoverySourceSummary[];
  totalFound: number;
  totalInserted: number;
  totalUpdated: number;
  jobsMatched: number;
  applicationsPrepared: number;
  errorMessage: string | null;
}

const discoverySourceSummarySchema = new Schema<DiscoverySourceSummary>(
  {
    name: { type: String, required: true },
    status: {
      type: String,
      enum: ["succeeded", "skipped", "failed"],
      required: true,
    },
    found: { type: Number, default: 0, min: 0 },
    inserted: { type: Number, default: 0, min: 0 },
    updated: { type: Number, default: 0, min: 0 },
    error: { type: String, default: null },
  },
  { _id: false },
);

const discoveryRunSchema = new Schema<DiscoveryRunDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    startedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    finishedAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ["running", "completed", "partial", "failed"],
      required: true,
      default: "running",
    },
    sources: {
      type: [discoverySourceSummarySchema],
      default: [],
    },
    totalFound: { type: Number, default: 0, min: 0 },
    totalInserted: { type: Number, default: 0, min: 0 },
    totalUpdated: { type: Number, default: 0, min: 0 },
    jobsMatched: { type: Number, default: 0, min: 0 },
    applicationsPrepared: { type: Number, default: 0, min: 0 },
    errorMessage: { type: String, default: null },
  },
  { timestamps: true },
);

discoveryRunSchema.index({ userId: 1, startedAt: -1 });

const DiscoveryRunModel =
  mongoose.models.DiscoveryRun ??
  mongoose.model<DiscoveryRunDocument>("DiscoveryRun", discoveryRunSchema);

export default DiscoveryRunModel;
