import { Router } from "express";

import AuthMiddleware from "../middleware/auth.middleware.js";
import WorkspaceController from "../controller/workspace.controller.js";

const router = Router();

router.get(
  "/:applicationId",
  AuthMiddleware.authenticate,
  WorkspaceController.getApplicationDetails,
);
router.patch(
  "/:applicationId/submit",
  AuthMiddleware.authenticate,
  WorkspaceController.markApplicationSubmitted,
);
router.get(
  "/",
  AuthMiddleware.authenticate,
  WorkspaceController.listApplications,
);

export default router;
