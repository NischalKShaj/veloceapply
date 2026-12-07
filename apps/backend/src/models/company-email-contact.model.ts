import mongoose, { Document, Schema } from "mongoose";

export type CompanyEmailType =
  | "HR"
  | "Recruitment"
  | "Careers"
  | "Talent acquisition"
  | "General";

export type CompanyEmailVerificationStatus =
  | "discovered"
  | "pending_verification"
  | "verified"
  | "rejected"
  | "not_found"
  | "discovery_unavailable";

export interface CompanyEmailContactDocument extends Document {
  userId: mongoose.Types.ObjectId;
  companyName: string;
  normalizedCompanyName: string;
  jobLocation: string;
  normalizedJobLocation: string;
  officialWebsite: string | null;
  email: string | null;
  emailType: CompanyEmailType | null;
  source: string | null;
  confidence: "High" | "Medium" | "Low" | null;
  verificationStatus: CompanyEmailVerificationStatus;
  discoveryMessage: string | null;
  discoveredAt: Date;
  approvedAt: Date | null;
}

const companyEmailContactSchema =
  new Schema<CompanyEmailContactDocument>(
    {
      userId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
      companyName: { type: String, required: true, trim: true },
      normalizedCompanyName: { type: String, required: true },
      jobLocation: { type: String, default: "" },
      normalizedJobLocation: { type: String, default: "" },
      officialWebsite: { type: String, default: null },
      email: { type: String, default: null, lowercase: true, trim: true },
      emailType: {
        type: String,
        enum: ["HR", "Recruitment", "Careers", "Talent acquisition", "General"],
        default: null,
      },
      source: { type: String, default: null },
      confidence: {
        type: String,
        enum: ["High", "Medium", "Low"],
        default: null,
      },
      verificationStatus: {
        type: String,
        enum: [
          "discovered",
          "pending_verification",
          "verified",
          "rejected",
          "not_found",
          "discovery_unavailable",
        ],
        required: true,
      },
      discoveryMessage: { type: String, default: null },
      discoveredAt: { type: Date, required: true, default: Date.now },
      approvedAt: { type: Date, default: null },
    },
    { timestamps: true },
  );

companyEmailContactSchema.index(
  {
    userId: 1,
    normalizedCompanyName: 1,
    normalizedJobLocation: 1,
  },
  { unique: true },
);

const CompanyEmailContactModel =
  mongoose.models.CompanyEmailContact ??
  mongoose.model<CompanyEmailContactDocument>(
    "CompanyEmailContact",
    companyEmailContactSchema,
  );

export default CompanyEmailContactModel;
