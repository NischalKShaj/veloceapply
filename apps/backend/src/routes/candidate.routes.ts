// file to setup the routes

// importing the required modules
import { Router } from "express";

import AuthMiddleware from "../middleware/auth.middleware.js";
import CandidatePreferencesController from "../controller/candidate.controller.js";

const router = Router();

router.post(
  "/",
  AuthMiddleware.authenticate,
  CandidatePreferencesController.savePreferences,
);

router.get(
  "/",
  AuthMiddleware.authenticate,
  CandidatePreferencesController.getPreferences,
);

export default router;
