// file to create the controller for the auth purpose

// importing the required modules
import { Request, Response } from "express";
import { z } from "zod";
import authService from "../service/auth.service";

// for validation
const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8),
});

class AuthController {
  registerUser = async (req: Request, res: Response) => {
    try {
      const validation = registerSchema.safeParse(req.body);

      if (!validation.success) {
        return res.status(400).json({
          success: false,
          error: validation.error.flatten(),
        });
      }

      const { name, email, password } = validation.data;

      const user = await authService.registerUser(name, email, password);

      return res.status(201).json({
        success: true,
        message: "Account created successfully",
        data: user,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Registration failed";

      return res.status(400).json({
        success: false,
        message,
      });
    }
  };

  login = async (req: Request, res: Response) => {
    try {
      const validation = loginSchema.safeParse(req.body);

      if (!validation.success) {
        return res.status(400).json({
          success: false,
          errors: validation.error.flatten(),
        });
      }

      const { email, password } = validation.data;

      const result = await authService.loginUser(email, password);

      return res.status(200).json({
        success: true,
        message: "Login successful",
        data: result,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Login failed";

      return res.status(401).json({
        success: false,
        message,
      });
    }
  };
}

export default new AuthController();
