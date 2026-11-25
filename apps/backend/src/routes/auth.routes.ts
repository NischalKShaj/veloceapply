// file to set up the routers

// importing the required modules
import { Router } from "express";
import authController from "../controller/auth.controller";

const router = Router();

// router for login
router.post("/login", authController.login);

// router for register
router.post("/register", authController.registerUser);

export default router;
