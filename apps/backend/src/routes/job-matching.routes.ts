// file to create the routes for the job matching

// importing the required modules
import { Router } from "express";

import AuthMiddleware from "../middleware/auth.middleware.js";
import JobMatchingController from "../controller/job-matching.controller.js";

const router = Router();

router.post("/", AuthMiddleware.authenticate, JobMatchingController.matchJobs);

export default router;
