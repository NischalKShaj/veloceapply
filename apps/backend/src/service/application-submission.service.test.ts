import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

const mocks = vi.hoisted(() => ({
  applicationFindOne: vi.fn(),
  applicationCreate: vi.fn(),
  applicationFindOneAndUpdate: vi.fn(),
  prepareApplication: vi.fn(),
  downloadOriginalResume: vi.fn(),
  sendApplicationEmail: vi.fn(),
}));

vi.mock("../models/application.model.js", () => ({
  default: {
    findOne: mocks.applicationFindOne,
    create: mocks.applicationCreate,
    findOneAndUpdate: mocks.applicationFindOneAndUpdate,
  },
}));

vi.mock("./application.service.js", () => ({
  default: {
    prepareApplication: mocks.prepareApplication,
    downloadOriginalResume: mocks.downloadOriginalResume,
  },
}));

vi.mock("./email-submission.service.js", () => ({
  default: {
    sendApplicationEmail: mocks.sendApplicationEmail,
  },
}));

import ApplicationSubmissionService from "./application-submission.service.js";

const USER_ID = "6b0408afc847f51faec9a00e";
const APPLICATION_ID = "6b0408afc847f51faec9a010";
const MATCH_ID = "6b0408afc847f51faec9a011";
const JOB_ID = "6b0408afc847f51faec9a012";
const PROFILE_ID = "6b0408afc847f51faec9a013";
const resume = {
  fileName: "original-resume.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from("original pdf bytes"),
};

const createRecord = (data: Record<string, unknown>) => ({
  ...data,
  _id: APPLICATION_ID,
  submittedAt: null,
  save: vi.fn().mockResolvedValue(undefined),
});

describe("ApplicationSubmissionService", () => {
  let createdRecord: ReturnType<typeof createRecord> | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    createdRecord = undefined;
    mocks.applicationFindOne.mockResolvedValue(null);
    mocks.applicationCreate.mockImplementation(async (data) => {
      createdRecord = createRecord(data);
      return createdRecord;
    });
    mocks.applicationFindOneAndUpdate.mockResolvedValue(null);
    mocks.prepareApplication.mockResolvedValue({
      job: {
        id: JOB_ID,
        title: "Backend Developer",
        company: "Example Corp",
        description: "Backend role",
        applicationUrl: "https://careers.example.com/backend",
        applicationEmail: "careers@example.com",
        source: "jobvetta",
        externalId: "job-1",
      },
      match: { id: MATCH_ID },
      resume: { profileId: PROFILE_ID },
      applicant: { name: "Candidate", email: "candidate@example.com" },
    });
    mocks.downloadOriginalResume.mockResolvedValue(resume);
    mocks.sendApplicationEmail.mockResolvedValue({
      messageId: "mail-123",
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends the original resume and marks email applications submitted", async () => {
    const result = await ApplicationSubmissionService.submitApplication(
      USER_ID,
      MATCH_ID,
    );

    expect(mocks.applicationCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "email",
        result: "in_progress",
      }),
    );
    expect(mocks.sendApplicationEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientEmail: "careers@example.com",
        resume,
      }),
    );
    expect(result).toMatchObject({
      success: true,
      result: "submitted",
      messageId: "mail-123",
    });
  });

  it("prepares portal applications without claiming they were submitted", async () => {
    mocks.prepareApplication.mockResolvedValueOnce({
      job: {
        id: JOB_ID,
        title: "Backend Developer",
        company: "Example Corp",
        description: "Backend role",
        applicationUrl: "https://careers.example.com/backend",
        applicationEmail: null,
        source: "jobvetta",
        externalId: "job-1",
      },
      match: { id: MATCH_ID },
      resume: { profileId: PROFILE_ID },
      applicant: { name: "Candidate", email: "candidate@example.com" },
    });

    const result = await ApplicationSubmissionService.submitApplication(
      USER_ID,
      MATCH_ID,
    );

    expect(mocks.applicationCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "external_portal",
        result: "prepared",
      }),
    );
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      success: true,
      result: "prepared",
      applicationUrl: "https://careers.example.com/backend",
    });
  });

  it("does not submit a duplicate application for the same user and job", async () => {
    mocks.applicationFindOne.mockResolvedValueOnce({ result: "submitted" });

    await expect(
      ApplicationSubmissionService.submitApplication(USER_ID, MATCH_ID),
    ).rejects.toThrow("Application already exists with status: submitted");

    expect(mocks.applicationCreate).not.toHaveBeenCalled();
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
  });

  it("marks a delivery error failed without resending", async () => {
    mocks.sendApplicationEmail.mockRejectedValueOnce(new Error("SMTP failed"));

    await expect(
      ApplicationSubmissionService.submitApplication(USER_ID, MATCH_ID),
    ).rejects.toThrow("SMTP failed");

    expect(createdRecord?.result).toBe("failed");
    expect(createdRecord?.save).toHaveBeenCalledOnce();
    expect(mocks.sendApplicationEmail).toHaveBeenCalledOnce();
  });

  it("records a failed attempt when its resume is missing", async () => {
    mocks.prepareApplication.mockResolvedValueOnce({
      job: {
        id: JOB_ID,
        title: "Backend Developer",
        company: "Example Corp",
        description: "Backend role",
        applicationUrl: "https://careers.example.com/backend",
        applicationEmail: "careers@example.com",
        source: "jobvetta",
        externalId: "job-1",
      },
      match: { id: MATCH_ID },
      resume: null,
      applicant: null,
    });

    await expect(
      ApplicationSubmissionService.submitApplication(USER_ID, MATCH_ID),
    ).rejects.toThrow("no resume is available");

    expect(mocks.prepareApplication).toHaveBeenCalledWith(
      USER_ID,
      MATCH_ID,
      { allowMissingResume: true },
    );
    expect(mocks.applicationCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        resumeProfileId: null,
        result: "failed",
      }),
    );
    expect(createdRecord?.resultMessage).toContain(
      "no resume is available",
    );
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
  });

  it("does not mark an accepted email failed when status persistence fails", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.applicationCreate.mockImplementationOnce(async (data) => {
      createdRecord = createRecord(data);
      createdRecord.save.mockRejectedValueOnce(new Error("Mongo unavailable"));
      return createdRecord;
    });

    await expect(
      ApplicationSubmissionService.submitApplication(USER_ID, MATCH_ID),
    ).rejects.toThrow("Verify the sent mail before retrying");

    expect(createdRecord?.result).toBe("submitted");
    expect(createdRecord?.save).toHaveBeenCalledOnce();
    expect(logError).toHaveBeenCalled();
  });

  it("marks a prepared external application submitted idempotently", async () => {
    const preparedApplication = {
      result: "prepared",
      method: "external_portal",
    };
    const submittedApplication = {
      _id: APPLICATION_ID,
      result: "submitted",
      submittedAt: new Date(),
    };
    mocks.applicationFindOne.mockResolvedValueOnce(preparedApplication);
    mocks.applicationFindOneAndUpdate.mockResolvedValueOnce(
      submittedApplication,
    );

    const result =
      await ApplicationSubmissionService.markPreparedAsSubmitted(
        USER_ID,
        APPLICATION_ID,
      );

    expect(mocks.applicationFindOne).toHaveBeenCalledWith({
      _id: new mongoose.Types.ObjectId(APPLICATION_ID),
      userId: new mongoose.Types.ObjectId(USER_ID),
    });
    expect(mocks.applicationFindOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        result: "prepared",
        method: "external_portal",
      }),
      expect.objectContaining({
        $set: expect.objectContaining({ result: "submitted" }),
      }),
      { returnDocument: "after" },
    );
    expect(result).toMatchObject({
      status: "submitted",
      application: submittedApplication,
    });
  });
});
