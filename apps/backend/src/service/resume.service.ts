// file to upload the resume

// importing the required modules
import mongoose from "mongoose";
import ResumeParser from "../utils/resume/resume-parser.util.js";
import ResumeProfileModel from "../models/resume.model.js";
import CloudinaryService from "./cloudinary.service.js";

import type { OriginalResume, ResumeProfile } from "../models/resume.model.js";

class ResumeService {
  async processResume(file: Express.Multer.File): Promise<string> {
    const extractedText = await ResumeParser.extractText(
      file.buffer,
      file.mimetype,
    );

    return extractedText;
  }

  async saveResumeProfile(
    userId: string,
    profile: ResumeProfile,
    file: Express.Multer.File,
  ) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error("Invalid user ID");
    }

    const existingProfile = await ResumeProfileModel.findOne({
      userId: new mongoose.Types.ObjectId(userId),
    });

    const previousResumeId =
      existingProfile?.originalResume?.cloudinaryPublicId;

    const uploadedResume = await CloudinaryService.uploadResume(file, userId);

    const originalResume: OriginalResume = {
      fileName: uploadedResume.fileName,
      mimeType: uploadedResume.mimeType,
      fileSize: uploadedResume.fileSize,
      sha256: uploadedResume.sha256,
      storageProvider: "cloudinary",
      cloudinaryPublicId: uploadedResume.publicId,
      resourceType: uploadedResume.resourceType,
    };

    try {
      const savedProfile = await ResumeProfileModel.findOneAndUpdate(
        { userId: new mongoose.Types.ObjectId(userId) },
        {
          $set: {
            ...profile,
            originalResume,
          },
          $setOnInsert: {
            userId: new mongoose.Types.ObjectId(userId),
          },
        },
        {
          returnDocument: "after",
          upsert: true,
          runValidators: true,
          setDefaultsOnInsert: true,
        },
      );

      if (previousResumeId) {
        try {
          await CloudinaryService.deleteResume(previousResumeId);

          console.log("[ResumeService] Previous resume deleted");
        } catch (error) {
          console.error(
            "[ResumeService] Failed to delete previous resume:",
            error,
          );
        }
      }

      return savedProfile;
    } catch (error) {
      console.error("[ResumeService] MongoDB save failed:", error);

      try {
        await CloudinaryService.deleteResume(uploadedResume.publicId);
        console.log("[ResumeService] Uploaded resume rolled back");
      } catch (cleanupError) {
        console.error(
          "[ResumeService] Cloudinary cleanup failed:",
          cleanupError,
        );
      }

      throw error;
    }
  }

  async getResumeProfile(userId: string) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error("Invalid user ID");
    }

    const profile = await ResumeProfileModel.findOne({
      userId: new mongoose.Types.ObjectId(userId),
    });

    return profile;
  }

  async downloadOriginalResume(userId: string) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error("Invalid user ID");
    }

    const resumeProfile = await ResumeProfileModel.findOne({
      userId: new mongoose.Types.ObjectId(userId),
    });

    if (!resumeProfile?.originalResume) {
      throw new Error("No uploaded resume found");
    }

    const { cloudinaryPublicId, fileName, mimeType } =
      resumeProfile.originalResume;

    const fileBuffer = await CloudinaryService.downloadResume(
      cloudinaryPublicId,
      fileName,
      resumeProfile.originalResume,
    );

    return {
      fileBuffer,
      fileName,
      mimeType,
    };
  }
}

export default new ResumeService();
