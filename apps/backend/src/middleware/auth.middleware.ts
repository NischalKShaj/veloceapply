// file to set up the middleware for the auth

// importing the required modules
import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

interface JwtPayload {
  userId: string;
}

class AuthMiddleware {
  authenticate(req: Request, res: Response, next: NextFunction): void {
    try {
      const authHeader = req.headers.authorization;

      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        res.status(401).json({
          success: false,
          message: "Authentication token is required",
        });
        return;
      }

      const token = authHeader.split(" ")[1];

      if (!token) {
        res.status(401).json({
          success: false,
          message: "Invalid authentication token",
        });
        return;
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET!) as JwtPayload;

      req.userId = decoded.userId;

      next();
    } catch (error) {
      res.status(401).json({
        success: false,
        message: "Invalid or expired authentication token",
      });
    }
  }
}

export default new AuthMiddleware();
