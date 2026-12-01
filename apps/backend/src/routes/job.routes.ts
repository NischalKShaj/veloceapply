import { Router } from "express";

import AuthMiddleware from "../middleware/auth.middleware.js";
import WorkspaceController from "../controller/workspace.controller.js";

const router = Router();

router.get(
  "/:jobId",
  AuthMiddleware.authenticate,
  WorkspaceController.getJobDetails,
);
router.get("/", AuthMiddleware.authenticate, WorkspaceController.listJobs);

export default router;
