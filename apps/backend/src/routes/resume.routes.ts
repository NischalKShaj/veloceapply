import { Router } from "express";

import AuthMiddleware from "../middleware/auth.middleware.js";
import ResumeUploadMiddleware from "../middleware/resume-upload.middleware.js";
import ResumeController from "../controller/resume.controller.js";

const router = Router();

// router for downloading the resume
router.get(
  "/download",
  AuthMiddleware.authenticate,
  ResumeController.downloadOriginalResume,
);

// for extracting the profile
router.post(
  "/extract-profile",
  AuthMiddleware.authenticate,
  ResumeController.extractProfile,
);

// retrieve the authenticated user's resume profile
router.get(
  "/profile",
  AuthMiddleware.authenticate,
  ResumeController.getResumeProfile,
);

// for uploading the resume
router.post(
  "/upload",
  AuthMiddleware.authenticate,
  ResumeUploadMiddleware.uploadResume(),
  ResumeController.uploadResume,
);

export default router;
