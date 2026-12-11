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
router.patch(
  "/:applicationId/reject",
  AuthMiddleware.authenticate,
  WorkspaceController.rejectApplication,
);
router.patch(
  "/:applicationId/restore",
  AuthMiddleware.authenticate,
  WorkspaceController.restoreApplication,
);
router.patch(
  "/:applicationId/authorize-browser-submission",
  AuthMiddleware.authenticate,
  WorkspaceController.authorizeBrowserSubmission,
);
router.patch(
  "/:applicationId/send-email",
  AuthMiddleware.authenticate,
  WorkspaceController.sendPreparedEmail,
);
router.patch(
  "/:applicationId/approve-email-recipient",
  AuthMiddleware.authenticate,
  WorkspaceController.approveDiscoveredEmail,
);
router.get(
  "/",
  AuthMiddleware.authenticate,
  WorkspaceController.listApplications,
);

export default router;
