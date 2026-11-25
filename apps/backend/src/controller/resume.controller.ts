// file to create the controller for uploading the resume

// importing the required modules
import { Request, Response } from "express";
import ResumeService from "../service/resume.service.js";
import AIService from "../ai/ai.service.js";

class ResumeController {
  uploadResume = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.file) {
        res.status(400).json({
          success: false,
          message: "Please upload a resume",
        });
        return;
      }

      if (!req.userId) {
        res.status(401).json({
          success: false,
          message: "Authentication required",
        });
        return;
      }

      // 1. Extract text from uploaded resume
      const extractedText = await ResumeService.processResume(req.file);

      // 2. Extract structured profile using AI
      const profile = await AIService.extractResumeProfile(extractedText);

      // 3. Save profile and original resume metadata
      const savedProfile = await ResumeService.saveResumeProfile(
        req.userId,
        profile,
        req.file,
      );

      // 4. Return saved profile
      res.status(200).json({
        success: true,
        message: "Resume uploaded and processed successfully",
        data: savedProfile,
      });
    } catch (error) {
      console.error("[ResumeController] Resume upload failed:", error);

      res.status(500).json({
        success: false,
        message: "Failed to upload and process resume",
      });
    }
  };

  async extractProfile(req: Request, res: Response): Promise<void> {
    try {
      const { resumeText } = req.body;

      if (!resumeText || typeof resumeText !== "string") {
        res.status(400).json({
          success: false,
          message: "Resume text is required",
        });
        return;
      }

      const profile = await AIService.extractResumeProfile(resumeText);

      res.status(200).json({
        success: true,
        message: "Resume profile extracted successfully",
        data: profile,
      });
    } catch (error) {
      console.error("[ResumeController] Profile extraction failed:", error);

      res.status(500).json({
        success: false,
        message: "Failed to extract resume profile",
      });
    }
  }

  getResumeProfile = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.userId) {
        res.status(401).json({
          success: false,
          message: "Authentication required",
        });
        return;
      }

      const profile = await ResumeService.getResumeProfile(req.userId);

      if (!profile) {
        res.status(404).json({
          success: false,
          message: "Resume profile not found",
        });
        return;
      }

      res.status(200).json({
        success: true,
        message: "Resume profile retrieved successfully",
        data: profile,
      });
    } catch (error) {
      console.error("[ResumeController] Profile retrieval failed:", error);

      res.status(500).json({
        success: false,
        message: "Failed to retrieve resume profile",
      });
    }
  };

  downloadOriginalResume = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    try {
      if (!req.userId) {
        res.status(401).json({
          success: false,
          message: "Authentication required",
        });
        return;
      }

      const { fileBuffer, fileName, mimeType } =
        await ResumeService.downloadOriginalResume(req.userId);

      res.setHeader("Content-Type", mimeType);
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${fileName.replace(/["\\\r\n]/g, "_")}"`,
      );
      res.setHeader("Content-Length", fileBuffer.length);

      res.status(200).send(fileBuffer);
    } catch (error) {
      console.error("[ResumeController] Resume download failed:", error);

      res.status(404).json({
        success: false,
        message: "Unable to retrieve your original resume",
      });
    }
  };
}

export default new ResumeController();
