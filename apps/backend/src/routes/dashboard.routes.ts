import { Router } from "express";

import AuthMiddleware from "../middleware/auth.middleware.js";
import WorkspaceController from "../controller/workspace.controller.js";

const router = Router();

router.get("/", AuthMiddleware.authenticate, WorkspaceController.getDashboard);

export default router;
