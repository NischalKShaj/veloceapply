import { Router } from "express";

import AuthMiddleware from "../middleware/auth.middleware.js";
import WorkspaceController from "../controller/workspace.controller.js";

const router = Router();

router.patch(
  "/:jobId/reject",
  AuthMiddleware.authenticate,
  WorkspaceController.rejectJob,
);
router.patch(
  "/:jobId/restore",
  AuthMiddleware.authenticate,
  WorkspaceController.restoreJob,
);
router.post(
  "/:jobId/prepare",
  AuthMiddleware.authenticate,
  WorkspaceController.prepareJobApplication,
);
router.get(
  "/:jobId",
  AuthMiddleware.authenticate,
  WorkspaceController.getJobDetails,
);
router.get("/", AuthMiddleware.authenticate, WorkspaceController.listJobs);

export default router;
