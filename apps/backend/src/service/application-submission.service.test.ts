import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

const mocks = vi.hoisted(() => ({
  applicationFindOne: vi.fn(),
  applicationCreate: vi.fn(),
  applicationFindOneAndUpdate: vi.fn(),
  applicationCountDocuments: vi.fn(),
  applicationDeleteOne: vi.fn(),
  prepareApplication: vi.fn(),
  downloadOriginalResume: vi.fn(),
  sendApplicationEmail: vi.fn(),
  enqueuePreparedApplication: vi.fn(),
  preferencesFindOne: vi.fn(),
  userFindById: vi.fn(),
  userFindOne: vi.fn(),
  reserveDailySlot: vi.fn(),
  releaseDailySlot: vi.fn(),
  getTodayDateKey: vi.fn(),
  approveCompanyEmail: vi.fn(),
  findOrDiscoverCompanyEmail: vi.fn(),
  markContactPendingVerification: vi.fn(),
  getOwnedCompanyContact: vi.fn(),
}));

vi.mock("../models/application.model.js", () => ({
  default: {
    findOne: mocks.applicationFindOne,
    create: mocks.applicationCreate,
    findOneAndUpdate: mocks.applicationFindOneAndUpdate,
    countDocuments: mocks.applicationCountDocuments,
    deleteOne: mocks.applicationDeleteOne,
  },
}));

vi.mock("../models/candidatePreference.model.js", () => ({
  default: { findOne: mocks.preferencesFindOne },
}));
vi.mock("../models/user.model.js", () => ({
  User: {
    findById: mocks.userFindById,
    findOne: mocks.userFindOne,
  },
}));
vi.mock("./application-quota.service.js", () => ({
  default: {
    reserveDailySlot: mocks.reserveDailySlot,
    releaseDailySlot: mocks.releaseDailySlot,
    getTodayDateKey: mocks.getTodayDateKey,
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

vi.mock("./application-execution.service.js", () => ({
  default: {
    enqueuePreparedApplication: mocks.enqueuePreparedApplication,
  },
}));
vi.mock("./company-email-discovery.service.js", () => ({
  default: {
    approve: mocks.approveCompanyEmail,
    findOrDiscover: mocks.findOrDiscoverCompanyEmail,
    markPendingVerification: mocks.markContactPendingVerification,
    getOwnedContact: mocks.getOwnedCompanyContact,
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
    vi.resetAllMocks();
    createdRecord = undefined;
    mocks.applicationFindOne.mockResolvedValue(null);
    mocks.applicationCreate.mockImplementation(async (data) => {
      createdRecord = createRecord(data);
      return createdRecord;
    });
    mocks.applicationFindOneAndUpdate.mockResolvedValue(null);
    mocks.applicationCountDocuments.mockResolvedValue(0);
    mocks.applicationDeleteOne.mockResolvedValue({ deletedCount: 1 });
    mocks.prepareApplication.mockResolvedValue({
      job: {
        id: JOB_ID,
        title: "Backend Developer",
        company: "Example Corp",
        description: "Backend role",
        applicationUrl: "https://careers.example.com/backend",
        applicationEmail: "careers@example.com",
        applicationEmailVerified: true,
        source: "jobvetta",
        externalId: "job-1",
      },
      match: { id: MATCH_ID, isQualified: true, overallScore: 90 },
      resume: {
        profileId: PROFILE_ID,
        sha256: "resume-digest",
        mimeType: "application/pdf",
      },
      applicant: { name: "Candidate", email: "candidate@example.com" },
    });
    mocks.downloadOriginalResume.mockResolvedValue(resume);
    mocks.sendApplicationEmail.mockResolvedValue({
      messageId: "mail-123",
    });
    mocks.enqueuePreparedApplication.mockResolvedValue({ status: "queued" });
    mocks.preferencesFindOne.mockResolvedValue({
      minMatchScore: 75,
      dailyApplicationLimit: 5,
    });
    mocks.userFindById.mockResolvedValue({ autoSubmitEnabled: false });
    mocks.userFindOne.mockResolvedValue({
      autoSubmitEnabled: false,
      dailyApplicationUsageDate: "2026-12-02",
      dailyApplicationUsageCount: 1,
    });
    mocks.reserveDailySlot.mockResolvedValue({ dateKey: "2026-12-02" });
    mocks.getTodayDateKey.mockReturnValue("2026-12-02");
    mocks.approveCompanyEmail.mockResolvedValue({
      _id: new mongoose.Types.ObjectId("6b0408afc847f51faec9a014"),
      email: "careers@example.com",
      verificationStatus: "verified",
      approvedAt: new Date(),
    });
    mocks.findOrDiscoverCompanyEmail.mockResolvedValue(null);
    mocks.markContactPendingVerification.mockResolvedValue(null);
    mocks.getOwnedCompanyContact.mockResolvedValue(null);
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
      resume: {
        profileId: PROFILE_ID,
        mimeType: "application/pdf",
        sha256: "resume-digest",
      },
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
    expect(mocks.enqueuePreparedApplication).toHaveBeenCalledWith(
      APPLICATION_ID,
    );
    expect(result).toMatchObject({
      success: true,
      result: "prepared",
      applicationUrl: "https://careers.example.com/backend",
    });
  });

  it("prepares email applications for manual sending when automatic submission is disabled", async () => {
    const result = await ApplicationSubmissionService.submitApplication(
      USER_ID,
      MATCH_ID,
      { source: "automation" },
    );

    expect(mocks.applicationCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "email",
        result: "prepared",
        dailyLimitReservationDate: "2026-12-02",
      }),
    );
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      success: true,
      result: "prepared",
      message: "Email application prepared for manual sending.",
    });
  });

  it("keeps an unverified email application prepared without sending it automatically", async () => {
    mocks.prepareApplication.mockResolvedValueOnce({
      job: {
        id: JOB_ID,
        title: "Backend Developer",
        company: "Example Corp",
        description: "Backend role",
        applicationUrl: "https://careers.example.com/backend",
        applicationEmail: "careers@example.com",
        applicationEmailVerified: false,
        source: "jobvetta",
        externalId: "job-1",
      },
      match: { id: MATCH_ID, isQualified: true, overallScore: 90 },
      resume: {
        profileId: PROFILE_ID,
        sha256: "resume-digest",
        mimeType: "application/pdf",
      },
      applicant: { name: "Candidate", email: "candidate@example.com" },
    });
    mocks.userFindById.mockResolvedValueOnce({ autoSubmitEnabled: true });

    await expect(
      ApplicationSubmissionService.submitApplication(USER_ID, MATCH_ID, {
        source: "automation",
      }),
    ).resolves.toMatchObject({
      result: "prepared",
      message: "Email recipient is unverified; review it before manual sending.",
    });

    expect(mocks.applicationCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "email",
        result: "prepared",
        jobSnapshot: expect.objectContaining({
          applicationEmailVerified: false,
        }),
      }),
    );
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
  });

  it("discovers an email after creating an application and leaves it pending", async () => {
    const contactId = new mongoose.Types.ObjectId(
      "6b0408afc847f51faec9a014",
    );
    const discoveredContact = {
      _id: contactId,
      email: "careers@example.com",
      emailType: "Careers",
      source: "https://example.com/careers",
      verificationStatus: "discovered",
      discoveredAt: new Date("2026-12-07T00:00:00Z"),
      approvedAt: null,
      discoveryMessage: "Review before approval.",
    };
    const pendingContact = {
      ...discoveredContact,
      verificationStatus: "pending_verification",
    };
    const updatedApplication = createRecord({
      method: "email",
      result: "prepared",
      companyEmailContactId: contactId,
      jobSnapshot: {
        applicationEmail: "careers@example.com",
        applicationEmailVerified: false,
        applicationEmailVerificationStatus: "pending_verification",
      },
    });
    mocks.prepareApplication.mockResolvedValueOnce({
      job: {
        id: JOB_ID,
        title: "Backend Developer",
        company: "Example Corp",
        description: "Backend role",
        location: ["Toronto"],
        applicationUrl: "https://careers.example.com/backend",
        applicationEmail: null,
        applicationEmailVerified: false,
        source: "jobvetta",
        externalId: "job-1",
      },
      match: { id: MATCH_ID, isQualified: true, overallScore: 90 },
      resume: {
        profileId: PROFILE_ID,
        sha256: "resume-digest",
        mimeType: "application/pdf",
      },
      applicant: { name: "Candidate", email: "candidate@example.com" },
    });
    mocks.userFindById.mockResolvedValueOnce({ autoSubmitEnabled: true });
    mocks.findOrDiscoverCompanyEmail.mockResolvedValueOnce(discoveredContact);
    mocks.markContactPendingVerification.mockResolvedValueOnce(pendingContact);
    mocks.applicationFindOneAndUpdate.mockResolvedValueOnce(updatedApplication);

    const result = await ApplicationSubmissionService.submitApplication(
      USER_ID,
      MATCH_ID,
      { source: "automation" },
    );

    expect(mocks.applicationCreate).toHaveBeenCalledWith(
      expect.objectContaining({ method: "external_portal" }),
    );
    expect(mocks.applicationCreate.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.findOrDiscoverCompanyEmail.mock.invocationCallOrder[0],
    );
    expect(mocks.findOrDiscoverCompanyEmail).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        companyName: "Example Corp",
        jobLocation: "Toronto",
      }),
    );
    expect(mocks.applicationFindOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: APPLICATION_ID,
        method: "external_portal",
      }),
      {
        $set: expect.objectContaining({
          method: "email",
          "jobSnapshot.applicationEmail": "careers@example.com",
          "jobSnapshot.applicationEmailVerified": false,
          "jobSnapshot.applicationEmailVerificationStatus":
            "pending_verification",
        }),
      },
      { returnDocument: "after" },
    );
    expect(result).toMatchObject({ result: "prepared" });
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
  });

  it("continues application creation when company email discovery fails", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.prepareApplication.mockResolvedValueOnce({
      job: {
        id: JOB_ID,
        title: "Backend Developer",
        company: "Example Corp",
        description: "Backend role",
        location: ["Toronto"],
        applicationUrl: "https://careers.example.com/backend",
        applicationEmail: null,
        applicationEmailVerified: false,
        source: "jobvetta",
        externalId: "job-1",
      },
      match: { id: MATCH_ID, isQualified: true, overallScore: 90 },
      resume: {
        profileId: PROFILE_ID,
        sha256: "resume-digest",
        mimeType: "application/pdf",
      },
      applicant: { name: "Candidate", email: "candidate@example.com" },
    });
    mocks.findOrDiscoverCompanyEmail.mockRejectedValueOnce(
      new Error("Research provider unavailable"),
    );
    mocks.applicationFindOneAndUpdate.mockResolvedValueOnce(null);

    const result = await ApplicationSubmissionService.submitApplication(
      USER_ID,
      MATCH_ID,
      { source: "automation" },
    );

    expect(mocks.applicationCreate).toHaveBeenCalledOnce();
    expect(mocks.enqueuePreparedApplication).toHaveBeenCalledWith(
      APPLICATION_ID,
    );
    expect(result).toMatchObject({ result: "prepared" });
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalled();
  });

  it("does not prepare an automatic application below the persisted score threshold", async () => {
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
      match: { id: MATCH_ID, isQualified: true, overallScore: 74 },
      resume: {
        profileId: PROFILE_ID,
        sha256: "resume-digest",
        mimeType: "application/pdf",
      },
      applicant: { name: "Candidate", email: "candidate@example.com" },
    });

    await expect(
      ApplicationSubmissionService.submitApplication(USER_ID, MATCH_ID, {
        source: "automation",
      }),
    ).rejects.toThrow("Persisted qualification does not meet preferences");

    expect(mocks.applicationCreate).not.toHaveBeenCalled();
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
  });

  it("never sends an email automatically during automation even when autoSubmitEnabled is true and recipient is verified", async () => {
    mocks.userFindById.mockResolvedValueOnce({ autoSubmitEnabled: true });

    await expect(
      ApplicationSubmissionService.submitApplication(USER_ID, MATCH_ID, {
        source: "automation",
      }),
    ).resolves.toMatchObject({
      result: "prepared",
      message: "Email application prepared for manual sending.",
    });

    expect(mocks.applicationCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "email",
        result: "prepared",
        dailyLimitReservationDate: "2026-12-02",
      }),
    );
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
  });

  it("rejects automatic authorization calls on sendPreparedEmail", async () => {
    await expect(
      ApplicationSubmissionService.sendPreparedEmail(
        USER_ID,
        APPLICATION_ID,
        "automatic",
      ),
    ).resolves.toMatchObject({
      status: "ineligible",
      message: expect.stringContaining("Explicit user approval is required"),
    });

    expect(mocks.applicationFindOne).not.toHaveBeenCalled();
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
  });

  it("sends a prepared email only after an authenticated manual authorization claim", async () => {
    const contactId = new mongoose.Types.ObjectId(
      "6b0408afc847f51faec9a014",
    );
    const preparedRecord = {
      _id: new mongoose.Types.ObjectId(APPLICATION_ID),
      userId: new mongoose.Types.ObjectId(USER_ID),
      jobId: new mongoose.Types.ObjectId(JOB_ID),
      matchId: new mongoose.Types.ObjectId(MATCH_ID),
      resumeProfileId: new mongoose.Types.ObjectId(PROFILE_ID),
      companyEmailContactId: contactId,
      method: "email",
      result: "prepared",
      dailyLimitReservationDate: null,
      jobSnapshot: {
        title: "Backend Developer",
        company: "Example Corp",
        applicationEmail: "careers@example.com",
        applicationEmailVerified: true,
      },
    };
    mocks.prepareApplication.mockResolvedValueOnce({
      job: {
        id: JOB_ID,
        title: "Backend Developer",
        company: "Example Corp",
        description: "Backend role",
        applicationUrl: "https://careers.example.com/backend",
        applicationEmail: null,
        applicationEmailVerified: false,
        source: "jobvetta",
        externalId: "job-1",
      },
      match: { id: MATCH_ID, isQualified: true, overallScore: 90 },
      resume: {
        profileId: PROFILE_ID,
        sha256: "resume-digest",
        mimeType: "application/pdf",
      },
      applicant: { name: "Candidate", email: "candidate@example.com" },
    });
    mocks.getOwnedCompanyContact.mockResolvedValueOnce({
      email: "careers@example.com",
      verificationStatus: "verified",
    });

    const claimedRecord = {
      ...preparedRecord,
      result: "in_progress",
      save: vi.fn().mockResolvedValue(undefined),
    };
    mocks.applicationFindOne.mockResolvedValueOnce(preparedRecord);
    mocks.applicationFindOneAndUpdate.mockResolvedValueOnce(claimedRecord);

    await expect(
      ApplicationSubmissionService.sendPreparedEmail(
        USER_ID,
        APPLICATION_ID,
        "manual",
      ),
    ).resolves.toMatchObject({ status: "submitted", messageId: "mail-123" });

    expect(mocks.applicationFindOne).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: new mongoose.Types.ObjectId(APPLICATION_ID),
        userId: new mongoose.Types.ObjectId(USER_ID),
        result: "prepared",
        method: "email",
      }),
    );
    expect(mocks.applicationFindOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: new mongoose.Types.ObjectId(USER_ID),
        result: "prepared",
      }),
      {
        $set: expect.objectContaining({
          authorizationSource: "manual",
          authorizationPolicySnapshot: null,
          result: "in_progress",
        }),
      },
      { returnDocument: "after" },
    );
    expect(mocks.sendApplicationEmail).toHaveBeenCalledOnce();
  });

  it("approves a discovered recipient only for its owning prepared application", async () => {
    const contactId = "6b0408afc847f51faec9a014";
    const application = {
      _id: new mongoose.Types.ObjectId(APPLICATION_ID),
      userId: new mongoose.Types.ObjectId(USER_ID),
      companyEmailContactId: new mongoose.Types.ObjectId(contactId),
      jobSnapshot: { applicationEmail: "careers@example.com" },
    };
    const updated = { ...application, result: "prepared" };
    mocks.applicationFindOne.mockResolvedValueOnce(application);
    mocks.applicationFindOneAndUpdate.mockResolvedValueOnce(updated);

    await expect(
      ApplicationSubmissionService.approveDiscoveredEmail(
        USER_ID,
        APPLICATION_ID,
      ),
    ).resolves.toMatchObject({ status: "approved" });

    expect(mocks.approveCompanyEmail).toHaveBeenCalledWith(
      USER_ID,
      contactId,
      "careers@example.com",
    );
    expect(mocks.applicationFindOne).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: new mongoose.Types.ObjectId(USER_ID),
        result: "prepared",
      }),
    );
    expect(mocks.applicationFindOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: new mongoose.Types.ObjectId(USER_ID),
        companyEmailContactId: new mongoose.Types.ObjectId(contactId),
      }),
      {
        $set: expect.objectContaining({
          "jobSnapshot.applicationEmailVerified": true,
        }),
      },
      { returnDocument: "after" },
    );
  });

  it("refuses to send a prepared email until the recipient is verified", async () => {
    const preparedRecord = {
      _id: new mongoose.Types.ObjectId(APPLICATION_ID),
      userId: new mongoose.Types.ObjectId(USER_ID),
      jobId: new mongoose.Types.ObjectId(JOB_ID),
      matchId: new mongoose.Types.ObjectId(MATCH_ID),
      resumeProfileId: new mongoose.Types.ObjectId(PROFILE_ID),
      method: "email",
      result: "prepared",
      jobSnapshot: {
        title: "Backend Developer",
        company: "Example Corp",
        applicationEmail: "careers@example.com",
      },
    };
    mocks.applicationFindOne.mockResolvedValueOnce(preparedRecord);
    mocks.prepareApplication.mockResolvedValueOnce({
      job: {
        id: JOB_ID,
        title: "Backend Developer",
        company: "Example Corp",
        description: "Backend role",
        applicationUrl: "https://careers.example.com/backend",
        applicationEmail: "careers@example.com",
        applicationEmailVerified: false,
        source: "jobvetta",
        externalId: "job-1",
      },
      match: { id: MATCH_ID, isQualified: true, overallScore: 90 },
      resume: {
        profileId: PROFILE_ID,
        sha256: "resume-digest",
        mimeType: "application/pdf",
      },
      applicant: { name: "Candidate", email: "candidate@example.com" },
    });

    await expect(
      ApplicationSubmissionService.sendPreparedEmail(
        USER_ID,
        APPLICATION_ID,
        "manual",
      ),
    ).resolves.toMatchObject({ status: "ineligible" });

    expect(mocks.applicationFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
  });

  it("does not submit a duplicate application for the same user and job", async () => {
    mocks.applicationFindOne.mockResolvedValueOnce({ result: "submitted" });

    await expect(
      ApplicationSubmissionService.submitApplication(USER_ID, MATCH_ID),
    ).rejects.toThrow("Application already exists with status: submitted");

    expect(mocks.applicationCreate).not.toHaveBeenCalled();
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
  });

  it("releases the reserved daily quota slot when email delivery fails before acceptance", async () => {
    mocks.sendApplicationEmail.mockRejectedValueOnce(new Error("SMTP failed"));

    await expect(
      ApplicationSubmissionService.submitApplication(USER_ID, MATCH_ID),
    ).rejects.toThrow("SMTP failed");

    expect(createdRecord?.result).toBe("failed");
    expect(createdRecord?.dailyLimitReservationDate).toBeNull();
    expect(createdRecord?.save).toHaveBeenCalledOnce();
    expect(mocks.releaseDailySlot).toHaveBeenCalledWith(USER_ID, {
      dateKey: "2026-12-02",
    });
    expect(mocks.sendApplicationEmail).toHaveBeenCalledOnce();
  });

  it("rolls back the unqueued application and releases quota if portal queueing fails", async () => {
    mocks.prepareApplication.mockResolvedValueOnce({
      job: {
        id: JOB_ID,
        title: "Backend Developer",
        company: "Example Corp",
        description: "Backend role",
        applicationUrl: "https://boards.greenhouse.io/example/jobs/1",
        applicationEmail: null,
        source: "jobvetta",
        externalId: "job-1",
      },
      match: { id: MATCH_ID, isQualified: true, overallScore: 90 },
      resume: {
        profileId: PROFILE_ID,
        mimeType: "application/pdf",
        sha256: "resume-digest",
      },
      applicant: { name: "Candidate", email: "candidate@example.com" },
    });
    mocks.enqueuePreparedApplication.mockRejectedValueOnce(
      new Error("Redis unavailable"),
    );

    await expect(
      ApplicationSubmissionService.submitApplication(USER_ID, MATCH_ID, {
        source: "automation",
      }),
    ).rejects.toThrow("Redis unavailable");

    expect(mocks.applicationDeleteOne).toHaveBeenCalledWith({
      _id: APPLICATION_ID,
    });
    expect(mocks.releaseDailySlot).toHaveBeenCalledWith(USER_ID, {
      dateKey: "2026-12-02",
    });
  });

  it("releases a newly reserved daily quota slot if sendPreparedEmail fails before SMTP acceptance", async () => {
    const preparedRecord = {
      _id: new mongoose.Types.ObjectId(APPLICATION_ID),
      userId: new mongoose.Types.ObjectId(USER_ID),
      jobId: new mongoose.Types.ObjectId(JOB_ID),
      matchId: new mongoose.Types.ObjectId(MATCH_ID),
      resumeProfileId: new mongoose.Types.ObjectId(PROFILE_ID),
      method: "email",
      result: "prepared",
      dailyLimitReservationDate: "2026-12-01",
      jobSnapshot: {
        title: "Backend Developer",
        company: "Example Corp",
        applicationEmail: "careers@example.com",
        applicationEmailVerified: true,
      },
    };
    const claimedRecord = {
      ...preparedRecord,
      result: "in_progress",
      dailyLimitReservationDate: "2026-12-02",
      save: vi.fn().mockResolvedValue(undefined),
    };
    mocks.applicationFindOne.mockResolvedValueOnce(preparedRecord);
    mocks.applicationFindOneAndUpdate.mockResolvedValueOnce(claimedRecord);
    mocks.sendApplicationEmail.mockRejectedValueOnce(new Error("SMTP down"));

    await expect(
      ApplicationSubmissionService.sendPreparedEmail(
        USER_ID,
        APPLICATION_ID,
        "manual",
      ),
    ).rejects.toThrow("SMTP down");

    expect(claimedRecord.result).toBe("failed");
    expect(claimedRecord.dailyLimitReservationDate).toBeNull();
    expect(mocks.releaseDailySlot).toHaveBeenCalledWith(USER_ID, {
      dateKey: "2026-12-02",
    });
  });

  it("refuses to prepare an application or reserve quota when a valid original PDF resume is missing", async () => {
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
      match: { id: MATCH_ID, isQualified: true, overallScore: 90 },
      resume: null,
      applicant: null,
    });

    await expect(
      ApplicationSubmissionService.submitApplication(USER_ID, MATCH_ID, {
        source: "automation",
      }),
    ).rejects.toThrow("valid original PDF resume is required");

    expect(mocks.prepareApplication).toHaveBeenCalledWith(USER_ID, MATCH_ID);
    expect(mocks.reserveDailySlot).not.toHaveBeenCalled();
    expect(mocks.applicationCreate).not.toHaveBeenCalled();
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
  });

  it("rejects non-PDF resumes before preparing an application", async () => {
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
      match: { id: MATCH_ID, isQualified: true, overallScore: 90 },
      resume: {
        profileId: PROFILE_ID,
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        sha256: "resume-digest",
      },
      applicant: { name: "Candidate", email: "candidate@example.com" },
    });

    await expect(
      ApplicationSubmissionService.submitApplication(USER_ID, MATCH_ID),
    ).rejects.toThrow("valid original PDF resume is required");

    expect(mocks.reserveDailySlot).not.toHaveBeenCalled();
    expect(mocks.applicationCreate).not.toHaveBeenCalled();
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
      browserExecutionStatus: "awaiting_authorization",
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
        $set: expect.objectContaining({
          result: "submitted",
          browserExecutionStatus: "manual_review",
        }),
      }),
      { returnDocument: "after" },
    );
    expect(result).toMatchObject({
      status: "submitted",
      application: submittedApplication,
    });
  });

  it("does not allow manual completion while browser execution is queued or running", async () => {
    mocks.applicationFindOne.mockResolvedValueOnce({
      result: "prepared",
      method: "external_portal",
      browserExecutionStatus: "running",
    });

    await expect(
      ApplicationSubmissionService.markPreparedAsSubmitted(
        USER_ID,
        APPLICATION_ID,
      ),
    ).resolves.toMatchObject({
      status: "conflict",
      currentStatus: "running",
    });

    expect(mocks.applicationFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("prepares a manual application with prepareOnly without sending email automatically", async () => {
    mocks.prepareApplication.mockResolvedValueOnce({
      job: {
        id: JOB_ID,
        title: "Backend Developer",
        company: "Example Corp",
        description: "Backend role",
        applicationUrl: "https://careers.example.com/backend",
        applicationEmail: "careers@example.com",
        applicationEmailVerified: true,
        source: "adzuna",
        externalId: "ext-1",
        location: ["Bengaluru"],
      },
      match: {
        id: MATCH_ID,
        overallScore: 68,
        isQualified: false,
      },
      resume: {
        profileId: PROFILE_ID,
        fileName: "resume.pdf",
        mimeType: "application/pdf",
        fileSize: 1024,
        sha256: "abc123",
      },
      applicant: {
        name: "Candidate",
        email: "candidate@example.com",
      },
    });
    mocks.applicationFindOne.mockResolvedValueOnce(null);
    mocks.preferencesFindOne.mockResolvedValueOnce({
      dailyApplicationLimit: 5,
      minMatchScore: 75,
    });
    mocks.reserveDailySlot.mockResolvedValueOnce({ dateKey: "2026-12-11" });
    mocks.applicationCreate.mockResolvedValueOnce({
      _id: APPLICATION_ID,
      result: "prepared",
    });

    const result = await ApplicationSubmissionService.submitApplication(
      USER_ID,
      MATCH_ID,
      {
        source: "manual",
        allowUnqualified: true,
        prepareOnly: true,
      },
    );

    expect(mocks.prepareApplication).toHaveBeenCalledWith(USER_ID, MATCH_ID, {
      allowUnqualified: true,
    });
    expect(mocks.sendApplicationEmail).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      success: true,
      result: "prepared",
      applicationId: APPLICATION_ID,
    });
  });
});
