// file to create the route for the job discovery

// importing the required modules
import { Router } from "express";

import AuthMiddleware from "../middleware/auth.middleware.js";
import JobDiscoveryController from "../controller/job-discovery.controller.js";

const router = Router();

router.post(
  "/",
  AuthMiddleware.authenticate,
  JobDiscoveryController.discoverJobs,
);

export default router;
