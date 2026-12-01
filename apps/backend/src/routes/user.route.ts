// file to setup the routes for the user

// importing the required modules
import { Router } from "express";
import authMiddleware from "../middleware/auth.middleware";
import userController from "../controller/user.controller";

const router = Router();

router.get("/me", authMiddleware.authenticate, userController.getProfile);
router.patch("/me", authMiddleware.authenticate, userController.updateProfile);

export default router;
