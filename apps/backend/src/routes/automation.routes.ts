// file to create the routes for the automation

// importing the required modules
import { Router } from "express";

import AuthMiddleware from "../middleware/auth.middleware.js";
import AutomationController from "../controller/automation.controller.js";

const router = Router();

router.post("/start", AuthMiddleware.authenticate, AutomationController.start);

export default router;
