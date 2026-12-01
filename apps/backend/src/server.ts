// file to setup the server and start the server

// importing the required modules
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import dotenv from "dotenv";
import authRoutes from "./routes/auth.routes";
import userRoutes from "./routes/user.route";
import resumeRoutes from "./routes/resume.routes";
import candidateRoutes from "./routes/candidate.routes";
import automationRoute from "./routes/automation.routes";
import jobRoutes from "./routes/job.routes.js";
import applicationRoutes from "./routes/application.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";

// setting up the db
import { connectDatabase } from "./config/database";

dotenv.config();

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(morgan("dev"));

// test api
app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "VeloceApply backend is running",
    timestamp: new Date().toISOString(),
  });
});

// main api's
app.use("/auth", authRoutes);
app.use("/automation", automationRoute);
app.use("/jobs", jobRoutes);
app.use("/applications", applicationRoutes);
app.use("/dashboard", dashboardRoutes);
app.use("/preferences", candidateRoutes);
app.use("/resumes", resumeRoutes);
app.use("/users", userRoutes);

const port = process.env.PORT || 5000;

const startServer = async () => {
  await connectDatabase();

  app.listen(port, () => {
    console.log(`Backend running on http://localhost:${port}`);
  });
};

startServer();
