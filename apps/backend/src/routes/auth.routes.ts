// file to set up the routers

// importing the required modules
import { Router } from "express";
import authController from "../controller/auth.controller";

const router = Router();

// router for register
router.post("/register", authController.registerUser);

// router for login
router.post("/login", authController.login);

export default router;
