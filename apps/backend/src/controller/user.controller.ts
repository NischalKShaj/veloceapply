// creating the user related controller

// importing the required modules
import { Request, Response } from "express";

class UserController {
  async getProfile(req: Request, res: Response): Promise<void> {
    res.status(200).json({
      success: true,
      message: "Authenticated successfully",
      data: {
        userId: req.userId,
      },
    });
  }
}

export default new UserController();
