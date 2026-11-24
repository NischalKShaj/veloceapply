// file to create the controller for uploading the resume

// importing the required modules
import { Request, Response } from "express";
import ResumeService from "../service/resume.service.js";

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

      const extractedText = await ResumeService.processResume(req.file);

      res.status(200).json({
        success: true,
        message: "Resume processed successfully",
        data: {
          fileName: req.file.originalname,
          fileSize: req.file.size,
          extractedText,
        },
      });
    } catch (error) {
      res.status(422).json({
        success: false,
        message:
          error instanceof Error ? error.message : "Resume processing failed",
      });
    }
  };
}

export default new ResumeController();
