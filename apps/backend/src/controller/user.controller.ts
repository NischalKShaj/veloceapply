// creating the user related controller

// importing the required modules
import { Request, Response } from "express";
import { z } from "zod";

import UserService from "../service/user.service.js";

const profileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
});
const autoSubmitSchema = z
  .object({ autoSubmitEnabled: z.boolean() })
  .strict();

class UserController {
  getProfile = async (req: Request, res: Response): Promise<void> => {
    if (!req.userId) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    try {
      const profile = await UserService.getProfile(req.userId);

      if (!profile) {
        res.status(404).json({ success: false, message: "User not found" });
        return;
      }

      res.status(200).json({
        success: true,
        message: "Profile retrieved successfully",
        data: profile,
      });
    } catch (error) {
      console.error("[UserController] Profile retrieval failed:", error);
      res.status(500).json({
        success: false,
        message: "Failed to retrieve profile",
      });
    }
  };

  updateProfile = async (req: Request, res: Response): Promise<void> => {
    if (!req.userId) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const validation = profileSchema.safeParse(req.body);
    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid profile details",
        errors: validation.error.flatten(),
      });
      return;
    }

    try {
      const profile = await UserService.updateProfile(
        req.userId,
        validation.data,
      );

      if (!profile) {
        res.status(404).json({ success: false, message: "User not found" });
        return;
      }

      res.status(200).json({
        success: true,
        message: "Profile updated successfully",
        data: profile,
      });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000
      ) {
        res.status(409).json({
          success: false,
          message: "That email address is already in use",
        });
        return;
      }

      console.error("[UserController] Profile update failed:", error);
      res.status(500).json({
        success: false,
        message: "Failed to update profile",
      });
    }
  };

  setAutoSubmitEnabled = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    if (!req.userId) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const validation = autoSubmitSchema.safeParse(req.body);
    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "autoSubmitEnabled must be a boolean",
        errors: validation.error.flatten(),
      });
      return;
    }

    try {
      const profile = await UserService.setAutoSubmitEnabled(
        req.userId,
        validation.data.autoSubmitEnabled,
      );
      if (!profile) {
        res.status(404).json({ success: false, message: "User not found" });
        return;
      }

      res.status(200).json({
        success: true,
        message: "Automatic submission preference updated",
        data: profile,
      });
    } catch (error) {
      console.error(
        "[UserController] Automatic submission preference update failed:",
        error,
      );
      res.status(500).json({
        success: false,
        message: "Failed to update automatic submission preference",
      });
    }
  };
}

export default new UserController();
