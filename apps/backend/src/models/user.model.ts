// file to create the model for the user db

// importing the required modules
import mongoose, { Document, Schema } from "mongoose";

export interface IUser extends Document {
  name: string;
  email: string;
  password: string;
  isEmailVerified: boolean;
  autoSubmitEnabled: boolean;
  dailyApplicationUsageDate: string | null;
  dailyApplicationUsageCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      required: true,
      minlength: 8,
      select: false,
    },

    isEmailVerified: {
      type: Boolean,
      default: false,
    },

    autoSubmitEnabled: {
      type: Boolean,
      default: false,
    },

    dailyApplicationUsageDate: {
      type: String,
      default: null,
    },

    dailyApplicationUsageCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  },
);

export const User = mongoose.model<IUser>("User", userSchema);
