// file to create the model for the user db

// importing the required modules
import mongoose, { Document, Schema } from "mongoose";

export interface OriginalResume {
  fileName: string;
  mimeType: string;
  fileSize: number;
  sha256?: string;
  storageProvider: "cloudinary";
  cloudinaryPublicId: string;
  resourceType: string;
}

export interface ResumeProfile {
  personalInfo: {
    name: string | null;
    email: string | null;
    phone: string | null;
    location: string | null;
    linkedIn: string | null;
    github: string | null;
    portfolio: string | null;
  };

  professionalSummary: string | null;

  skills: string[];

  experience: {
    company: string;
    designation: string;
    employmentType: string | null;
    location: string | null;
    startDate: string | null;
    endDate: string | null;
    responsibilities: string[];
  }[];

  education: {
    institution: string;
    degree: string;
    fieldOfStudy: string | null;
    startDate: string | null;
    endDate: string | null;
    grade: string | null;
  }[];

  projects: {
    name: string;
    description: string;
    technologies: string[];
    url: string | null;
  }[];

  certifications: {
    name: string;
    issuer: string | null;
    issueDate: string | null;
  }[];

  languages: string[];
}

export interface ResumeProfileDocument extends ResumeProfile, Document {
  userId: mongoose.Types.ObjectId;
  originalResume: OriginalResume;
}

const resumeProfileSchema = new Schema<ResumeProfileDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    originalResume: {
      fileName: {
        type: String,
        required: true,
      },
      mimeType: {
        type: String,
        required: true,
      },
      fileSize: {
        type: Number,
        required: true,
      },
      sha256: {
        type: String,
        match: /^[a-f0-9]{64}$/,
      },
      storageProvider: {
        type: String,
        enum: ["cloudinary"],
        required: true,
      },
      cloudinaryPublicId: {
        type: String,
        required: true,
      },
      resourceType: {
        type: String,
        required: true,
      },
    },
    personalInfo: {
      name: { type: String, default: null },
      email: { type: String, default: null },
      phone: { type: String, default: null },
      location: { type: String, default: null },
      linkedIn: { type: String, default: null },
      github: { type: String, default: null },
      portfolio: { type: String, default: null },
    },

    professionalSummary: {
      type: String,
      default: null,
    },

    skills: {
      type: [String],
      default: [],
    },

    experience: [
      {
        company: { type: String, required: true },
        designation: { type: String, required: true },
        employmentType: { type: String, default: null },
        location: { type: String, default: null },
        startDate: { type: String, default: null },
        endDate: { type: String, default: null },
        responsibilities: {
          type: [String],
          default: [],
        },
      },
    ],

    education: [
      {
        institution: { type: String, required: true },
        degree: { type: String, required: true },
        fieldOfStudy: { type: String, default: null },
        startDate: { type: String, default: null },
        endDate: { type: String, default: null },
        grade: { type: String, default: null },
      },
    ],

    projects: [
      {
        name: { type: String, required: true },
        description: { type: String, default: "" },
        technologies: {
          type: [String],
          default: [],
        },
        url: { type: String, default: null },
      },
    ],

    certifications: [
      {
        name: { type: String, required: true },
        issuer: { type: String, default: null },
        issueDate: { type: String, default: null },
      },
    ],

    languages: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
  },
);

const ResumeProfileModel = mongoose.model<ResumeProfileDocument>(
  "ResumeProfile",
  resumeProfileSchema,
);

export default ResumeProfileModel;
