import { Router } from "express";

import AuthMiddleware from "../middleware/auth.middleware.js";
import ResumeUploadMiddleware from "../middleware/resume-upload.middleware.js";
import ResumeController from "../controller/resume.controller.js";

const router = Router();

router.post(
  "/upload",
  AuthMiddleware.authenticate,
  ResumeUploadMiddleware.uploadResume(),
  ResumeController.uploadResume,
);

export default router;
