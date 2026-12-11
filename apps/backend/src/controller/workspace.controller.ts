import mongoose from "mongoose";
import type { Request, Response } from "express";

import type {
  ApplicationListFilters,
  JobClassificationFilter,
  JobListFilters,
  PageOptions,
} from "../service/workspace-query.service.js";
import WorkspaceQueryService from "../service/workspace-query.service.js";
import type { ApplicationResult } from "../models/application.model.js";
import ApplicationSubmissionService from "../service/application-submission.service.js";
import ApplicationExecutionService from "../service/application-execution.service.js";

const applicationStatuses: ApplicationResult[] = [
  "in_progress",
  "submitted",
  "prepared",
  "rejected",
  "failed",
];

const parsePagination = (req: Request): PageOptions | null => {
  const readInteger = (value: unknown, fallback: number) => {
    if (value === undefined) return fallback;
    if (typeof value !== "string" || !/^\d+$/.test(value)) return null;

    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
  };

  const page = readInteger(req.query.page, 1);
  const limit = readInteger(req.query.limit, 20);

  if (
    page === null ||
    limit === null ||
    page < 1 ||
    limit < 1 ||
    limit > 100 ||
    (page - 1) * limit > Number.MAX_SAFE_INTEGER
  ) {
    return null;
  }

  return { page, limit };
};

const parseTextFilter = (value: unknown) => {
  if (value === undefined) return undefined;
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.trim().length > 100
  ) {
    return null;
  }

  return value.trim();
};

const parseJobStatus = (
  value: unknown,
): JobListFilters["status"] | null | undefined => {
  if (value === undefined) return undefined;
  if (value === "unapplied") return value;
  if (
    typeof value === "string" &&
    applicationStatuses.includes(value as ApplicationResult)
  ) {
    return value as ApplicationResult;
  }

  return null;
};

const parseJobSortBy = (
  value: unknown,
): JobListFilters["sortBy"] | null | undefined => {
  if (value === undefined) return undefined;
  if (value === "latest" || value === "match") return value;
  return null;
};

const classifications: JobClassificationFilter[] = [
  "qualified",
  "needs_review",
  "not_qualified",
  "rejected",
];

const parseMatchClassification = (
  value: unknown,
): JobClassificationFilter | null | undefined => {
  if (value === undefined) return undefined;
  if (
    typeof value === "string" &&
    classifications.includes(value as JobClassificationFilter)
  ) {
    return value as JobClassificationFilter;
  }
  return null;
};

const parseApplicationStatus = (
  value: unknown,
): ApplicationResult | null | undefined => {
  if (value === undefined) return undefined;
  if (
    typeof value === "string" &&
    applicationStatuses.includes(value as ApplicationResult)
  ) {
    return value as ApplicationResult;
  }

  return null;
};

const parseMinimumScore = (value: unknown): number | null | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !/^\d{1,3}$/.test(value)) return null;

  const parsed = Number(value);
  return parsed <= 100 ? parsed : null;
};

class WorkspaceController {
  async markApplicationSubmitted(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const applicationId = req.params.applicationId;
    if (
      typeof applicationId !== "string" ||
      !mongoose.Types.ObjectId.isValid(applicationId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid application ID",
      });
    }

    try {
      const result =
        await ApplicationSubmissionService.markPreparedAsSubmitted(
          userId,
          applicationId,
        );

      if (result.status === "not_found") {
        return res.status(404).json({
          success: false,
          message: "Prepared application not found",
        });
      }

      if (result.status === "conflict") {
        return res.status(409).json({
          success: false,
          message: `Cannot mark an application with status ${result.currentStatus} as submitted`,
        });
      }

      return res.status(200).json({
        success: true,
        message: "Application marked as submitted",
        data: {
          id: result.application._id,
          status: result.application.result,
          submittedAt: result.application.submittedAt,
        },
      });
    } catch (error) {
      console.error("[WorkspaceController] Application update failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to update application status",
      });
    }
  }

  async rejectApplication(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const applicationId = req.params.applicationId;
    if (
      typeof applicationId !== "string" ||
      !mongoose.Types.ObjectId.isValid(applicationId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid application ID",
      });
    }

    try {
      const result = await WorkspaceQueryService.rejectApplication(
        userId,
        applicationId,
      );

      if (result.status === "not_found") {
        return res.status(404).json({
          success: false,
          message: "Application not found",
        });
      }

      if (result.status === "conflict") {
        return res.status(409).json({
          success: false,
          message: `Cannot reject an application with status ${result.currentStatus}`,
        });
      }

      return res.status(200).json({
        success: true,
        message: "Application marked as rejected",
        data: {
          id: result.applicationId,
          jobId: result.jobId,
          status: "rejected" as ApplicationResult,
        },
      });
    } catch (error) {
      console.error("[WorkspaceController] Application rejection failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to reject application",
      });
    }
  }

  async restoreApplication(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const applicationId = req.params.applicationId;
    if (
      typeof applicationId !== "string" ||
      !mongoose.Types.ObjectId.isValid(applicationId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid application ID",
      });
    }

    try {
      const result = await WorkspaceQueryService.restoreApplication(
        userId,
        applicationId,
      );

      if (result.status === "not_found") {
        return res.status(404).json({
          success: false,
          message: "Application not found",
        });
      }

      if (result.status === "conflict") {
        return res.status(409).json({
          success: false,
          message: result.message,
        });
      }

      return res.status(200).json({
        success: true,
        message: "Application restored to awaiting approval",
        data: {
          id: result.applicationId,
          jobId: result.jobId,
          status: result.applicationStatus,
        },
      });
    } catch (error) {
      console.error(
        "[WorkspaceController] Application restore failed:",
        error,
      );
      return res.status(500).json({
        success: false,
        message: "Failed to restore application",
      });
    }
  }

  async authorizeBrowserSubmission(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const applicationId = req.params.applicationId;
    if (
      typeof applicationId !== "string" ||
      !mongoose.Types.ObjectId.isValid(applicationId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid application ID",
      });
    }

    try {
      const result = await ApplicationExecutionService.authorizeAndQueue(
        userId,
        applicationId,
      );

      if (result.status === "disabled") {
        return res.status(409).json({
          success: false,
          message:
            "Real browser submission is disabled. Enable GREENHOUSE_SUBMISSION_ENABLED in both backend and worker environments only when ready to authorize real submissions.",
        });
      }

      if (result.status === "not_found") {
        return res.status(404).json({
          success: false,
          message: "Application not found",
        });
      }

      if (result.status === "conflict") {
        return res.status(409).json({
          success: false,
          message: `Application is not awaiting authorization (current execution status: ${result.currentStatus}).`,
        });
      }

      return res.status(202).json({
        success: true,
        message: "Submission authorized and queued",
        data: {
          id: result.applicationId,
          browserExecutionStatus: result.browserExecutionStatus,
        },
      });
    } catch (error) {
      console.error(
        "[WorkspaceController] Browser submission authorization failed:",
        error,
      );
      return res.status(500).json({
        success: false,
        message: "Failed to authorize browser submission",
      });
    }
  }

  async sendPreparedEmail(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const applicationId = req.params.applicationId;
    if (
      typeof applicationId !== "string" ||
      !mongoose.Types.ObjectId.isValid(applicationId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid application ID",
      });
    }

    try {
      const result = await ApplicationSubmissionService.sendPreparedEmail(
        userId,
        applicationId,
        "manual",
      );

      if (result.status === "submitted") {
        return res.status(200).json({
          success: true,
          message:
            "Application email accepted by the SMTP server; delivery is not confirmed",
          data: { id: applicationId, messageId: result.messageId },
        });
      }

      if (result.status === "not_found_or_conflict") {
        return res.status(404).json({
          success: false,
          message: "Prepared email application not found",
        });
      }

      return res.status(409).json({
        success: false,
        message: result.message,
      });
    } catch (error) {
      console.error("[WorkspaceController] Email submission failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to send prepared application email",
      });
    }
  }

  async approveDiscoveredEmail(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const applicationId = req.params.applicationId;
    if (
      typeof applicationId !== "string" ||
      !mongoose.Types.ObjectId.isValid(applicationId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid application ID",
      });
    }

    try {
      const result =
        await ApplicationSubmissionService.approveDiscoveredEmail(
          userId,
          applicationId,
        );
      if (result.status === "approved") {
        return res.status(200).json({
          success: true,
          message: "Company email recipient approved",
          data: { id: applicationId, verificationStatus: "verified" },
        });
      }
      if (result.status === "rejected") {
        return res.status(409).json({
          success: false,
          message: result.message,
        });
      }
      return res.status(409).json({
        success: false,
        message: "Application is not awaiting recipient approval.",
      });
    } catch (error) {
      console.error(
        "[WorkspaceController] Company email approval failed:",
        error,
      );
      return res.status(500).json({
        success: false,
        message: "Failed to approve company email recipient",
      });
    }
  }

  async listJobs(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const pagination = parsePagination(req);
    const role = parseTextFilter(req.query.role);
    const location = parseTextFilter(req.query.location);
    const status = parseJobStatus(req.query.status);
    const classification = parseMatchClassification(req.query.classification);
    const minMatchScore = parseMinimumScore(req.query.minMatchScore);
    const sortBy = parseJobSortBy(req.query.sortBy);

    if (
      !pagination ||
      role === null ||
      location === null ||
      status === null ||
      classification === null ||
      minMatchScore === null ||
      sortBy === null
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid job list filters or pagination",
      });
    }

    try {
      const filters: JobListFilters = {
        ...pagination,
        ...(role ? { role } : {}),
        ...(location ? { location } : {}),
        ...(status ? { status } : {}),
        ...(classification ? { classification } : {}),
        ...(minMatchScore !== undefined ? { minMatchScore } : {}),
        ...(sortBy ? { sortBy } : {}),
      };

      const data = await WorkspaceQueryService.listJobs(userId, filters);

      return res.status(200).json({
        success: true,
        message: "Jobs retrieved successfully",
        data,
      });
    } catch (error) {
      console.error("[WorkspaceController] Job listing failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to retrieve jobs",
      });
    }
  }

  async getJobDetails(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const jobId = req.params.jobId;
    if (
      typeof jobId !== "string" ||
      !mongoose.Types.ObjectId.isValid(jobId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid job ID",
      });
    }

    try {
      const job = await WorkspaceQueryService.getJobDetails(userId, jobId);

      if (!job) {
        return res.status(404).json({
          success: false,
          message: "Job match not found",
        });
      }

      return res.status(200).json({
        success: true,
        message: "Job details retrieved successfully",
        data: job,
      });
    } catch (error) {
      console.error("[WorkspaceController] Job details retrieval failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to retrieve job details",
      });
    }
  }

  async rejectJob(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const jobId = req.params.jobId;
    if (
      typeof jobId !== "string" ||
      !mongoose.Types.ObjectId.isValid(jobId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid job ID",
      });
    }

    try {
      const result = await WorkspaceQueryService.rejectJob(userId, jobId);

      if (result.status === "not_found") {
        return res.status(404).json({
          success: false,
          message: "Job match not found",
        });
      }

      if (result.status === "conflict") {
        return res.status(409).json({
          success: false,
          message: `Cannot reject a job with application status ${result.currentStatus}`,
        });
      }

      return res.status(200).json({
        success: true,
        message: "Job marked as rejected",
        data: {
          jobId: result.jobId,
          isRejected: true,
          rejectedAt: result.rejectedAt,
        },
      });
    } catch (error) {
      console.error("[WorkspaceController] Job rejection failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to reject job",
      });
    }
  }

  async restoreJob(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const jobId = req.params.jobId;
    if (
      typeof jobId !== "string" ||
      !mongoose.Types.ObjectId.isValid(jobId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid job ID",
      });
    }

    try {
      const result = await WorkspaceQueryService.restoreJob(userId, jobId);

      if (result.status === "not_found") {
        return res.status(404).json({
          success: false,
          message: "Job match not found",
        });
      }

      return res.status(200).json({
        success: true,
        message: "Job restored",
        data: {
          jobId: result.jobId,
          isRejected: false,
          rejectedAt: null,
        },
      });
    } catch (error) {
      console.error("[WorkspaceController] Job restore failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to restore job",
      });
    }
  }

  async prepareJobApplication(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const jobId = req.params.jobId;
    if (
      typeof jobId !== "string" ||
      !mongoose.Types.ObjectId.isValid(jobId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid job ID",
      });
    }

    try {
      const result = await WorkspaceQueryService.prepareJobApplication(
        userId,
        jobId,
      );

      if (result.status === "not_found") {
        return res.status(404).json({
          success: false,
          message: "Job match not found",
        });
      }

      if (result.status === "conflict") {
        return res.status(409).json({
          success: false,
          message: result.message,
          data: result.applicationId
            ? { applicationId: result.applicationId }
            : undefined,
        });
      }

      return res.status(201).json({
        success: true,
        message: "Application prepared for manual approval",
        data: {
          jobId: result.jobId,
          applicationId: result.applicationId,
        },
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to prepare application";
      const statusCode =
        message.includes("resume") || message.includes("Daily application limit")
          ? 400
          : 500;
      console.error("[WorkspaceController] Job prepare failed:", error);
      return res.status(statusCode).json({
        success: false,
        message,
      });
    }
  }

  async listApplications(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const pagination = parsePagination(req);
    const status = parseApplicationStatus(req.query.status);
    const search = parseTextFilter(req.query.search);

    if (!pagination || status === null || search === null) {
      return res.status(400).json({
        success: false,
        message: "Invalid application filters or pagination",
      });
    }

    try {
      const filters: ApplicationListFilters = {
        ...pagination,
        ...(status ? { status } : {}),
        ...(search ? { search } : {}),
      };
      const data = await WorkspaceQueryService.listApplications(userId, filters);

      return res.status(200).json({
        success: true,
        message: "Applications retrieved successfully",
        data,
      });
    } catch (error) {
      console.error("[WorkspaceController] Application listing failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to retrieve applications",
      });
    }
  }

  async getApplicationDetails(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const applicationId = req.params.applicationId;
    if (
      typeof applicationId !== "string" ||
      !mongoose.Types.ObjectId.isValid(applicationId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid application ID",
      });
    }

    try {
      const application = await WorkspaceQueryService.getApplicationDetails(
        userId,
        applicationId,
      );

      if (!application) {
        return res.status(404).json({
          success: false,
          message: "Application not found",
        });
      }

      return res.status(200).json({
        success: true,
        message: "Application details retrieved successfully",
        data: application,
      });
    } catch (error) {
      console.error(
        "[WorkspaceController] Application details retrieval failed:",
        error,
      );
      return res.status(500).json({
        success: false,
        message: "Failed to retrieve application details",
      });
    }
  }

  async getDashboard(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    try {
      const data = await WorkspaceQueryService.getDashboard(userId);

      return res.status(200).json({
        success: true,
        message: "Dashboard summary retrieved successfully",
        data,
      });
    } catch (error) {
      console.error("[WorkspaceController] Dashboard retrieval failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to retrieve dashboard summary",
      });
    }
  }
}

export default new WorkspaceController();
