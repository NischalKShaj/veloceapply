import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

const mocks = vi.hoisted(() => ({
  findOneAndUpdate: vi.fn(),
  findOne: vi.fn(),
  find: vi.fn(),
  countDocuments: vi.fn(),
  updateOne: vi.fn(),
  queueAdd: vi.fn(),
  queueGetJob: vi.fn(),
  jobFindById: vi.fn(),
  resumeFindOne: vi.fn(),
  downloadResume: vi.fn(),
  userFindOne: vi.fn(),
  preferencesFindOne: vi.fn(),
  matchFindOne: vi.fn(),
  reserveDailySlot: vi.fn(),
  releaseDailySlot: vi.fn(),
  getTodayDateKey: vi.fn(),
}));

vi.mock("../models/application.model.js", () => ({
  default: {
    findOneAndUpdate: mocks.findOneAndUpdate,
    findOne: mocks.findOne,
    find: mocks.find,
    countDocuments: mocks.countDocuments,
    updateOne: mocks.updateOne,
  },
}));

vi.mock("../models/user.model.js", () => ({
  User: { findOne: mocks.userFindOne },
}));
vi.mock("../models/candidatePreference.model.js", () => ({
  default: { findOne: mocks.preferencesFindOne },
}));
vi.mock("../models/user-job-match.model.js", () => ({
  default: { findOne: mocks.matchFindOne },
}));
vi.mock("./application-quota.service.js", () => ({
  default: {
    reserveDailySlot: mocks.reserveDailySlot,
    releaseDailySlot: mocks.releaseDailySlot,
    getTodayDateKey: mocks.getTodayDateKey,
  },
}));

vi.mock("../queue/application-execution.queue.js", () => ({
  default: { add: mocks.queueAdd, getJob: mocks.queueGetJob },
}));

vi.mock("../models/job.model.js", () => ({
  default: { findById: mocks.jobFindById },
}));
vi.mock("../models/resume.model.js", () => ({
  default: { findOne: mocks.resumeFindOne },
}));
vi.mock("./cloudinary.service.js", () => ({
  default: { downloadResume: mocks.downloadResume },
}));

import ApplicationExecutionService from "./application-execution.service.js";

const USER_ID = "6b0408afc847f51faec9a00e";
const APPLICATION_ID = "6b0408afc847f51faec9a010";

const setupEligibleAutomaticAuthorization = (options: {
  reservationDate?: string;
  usageDate?: string;
  usageCount?: number;
  score?: number;
  qualified?: boolean;
  resumeSha256?: string;
} = {}) => {
  const application = {
    _id: new mongoose.Types.ObjectId(APPLICATION_ID),
    userId: new mongoose.Types.ObjectId(USER_ID),
    jobId: new mongoose.Types.ObjectId(),
    matchId: new mongoose.Types.ObjectId(),
    resumeProfileId: new mongoose.Types.ObjectId(),
    dailyLimitReservationDate: options.reservationDate ?? "2026-12-02",
  };
  mocks.findOne.mockResolvedValue(application);
  mocks.userFindOne.mockResolvedValue({
    _id: application.userId,
    autoSubmitEnabled: true,
    dailyApplicationUsageDate: options.usageDate ?? "2026-12-02",
    dailyApplicationUsageCount: options.usageCount ?? 1,
  });
  mocks.preferencesFindOne.mockResolvedValue({
    minMatchScore: 75,
    dailyApplicationLimit: 5,
  });
  mocks.matchFindOne.mockResolvedValue({
    isQualified: options.qualified ?? true,
    overallScore: options.score ?? 90,
  });
  mocks.resumeFindOne.mockResolvedValue({
    originalResume: {
      mimeType: "application/pdf",
      sha256: options.resumeSha256 ?? "verified-resume-digest",
    },
  });
  mocks.countDocuments.mockResolvedValue(0);
  return application;
};

describe("ApplicationExecutionService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("GREENHOUSE_SUBMISSION_ENABLED", "false");
    mocks.queueAdd.mockResolvedValue(undefined);
    mocks.queueGetJob.mockResolvedValue(null);
    mocks.countDocuments.mockResolvedValue(0);
    mocks.getTodayDateKey.mockReturnValue("2026-12-02");
    mocks.reserveDailySlot.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("atomically authorizes only the owner and queues one submission job", async () => {
    vi.stubEnv("GREENHOUSE_SUBMISSION_ENABLED", "true");
    const application = {
      _id: new mongoose.Types.ObjectId(APPLICATION_ID),
      browserExecutionStatus: "queued",
    };
    mocks.findOneAndUpdate.mockResolvedValueOnce(application);

    const result = await ApplicationExecutionService.authorizeAndQueue(
      USER_ID,
      APPLICATION_ID,
    );

    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: new mongoose.Types.ObjectId(APPLICATION_ID),
        userId: new mongoose.Types.ObjectId(USER_ID),
        method: "external_portal",
        result: "prepared",
        browserExecutionStatus: "awaiting_authorization",
        externalSubmissionAuthorizedAt: null,
        authorizationSource: null,
      },
      {
        $set: expect.objectContaining({
          authorizationSource: "manual",
          browserExecutionStatus: "queued",
          browserExecutionMessage:
            "Submission authorized. Queued for the Greenhouse browser worker.",
        }),
      },
      { returnDocument: "after" },
    );
    expect(mocks.queueAdd).toHaveBeenCalledOnce();
    expect(mocks.queueAdd).toHaveBeenCalledWith(
      "execute-application",
      { applicationId: APPLICATION_ID },
      {
        jobId: expect.stringMatching(
          new RegExp(`^application-${APPLICATION_ID}-submit-\\d+$`),
        ),
      },
    );
    expect(result).toMatchObject({
      status: "queued",
      applicationId: APPLICATION_ID,
      browserExecutionStatus: "queued",
    });
  });

  it("requeues prepared records left behind before browser queueing was enabled", async () => {
    const lean = vi.fn().mockResolvedValue([
      { _id: new mongoose.Types.ObjectId(APPLICATION_ID) },
    ]);
    const select = vi.fn().mockReturnValue({ lean });
    mocks.find.mockReturnValueOnce({ select });
    mocks.findOneAndUpdate.mockResolvedValueOnce({});

    await expect(
      ApplicationExecutionService.enqueuePendingPreparedApplications(),
    ).resolves.toBe(1);

    expect(mocks.find).toHaveBeenCalledWith({
      method: "external_portal",
      result: "prepared",
      browserExecutionStatus: { $in: ["not_queued", null, "queued"] },
    });
    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        browserExecutionStatus: { $in: ["not_queued", null] },
      }),
      expect.any(Object),
      { returnDocument: "after" },
    );
    expect(mocks.queueAdd).toHaveBeenCalledOnce();
  });

  it("recreates a queued application job lost between database update and queue insertion", async () => {
    const lean = vi.fn().mockResolvedValue([
      {
        _id: new mongoose.Types.ObjectId(APPLICATION_ID),
        browserExecutionStatus: "queued",
        externalSubmissionAuthorizedAt: null,
      },
    ]);
    const select = vi.fn().mockReturnValue({ lean });
    mocks.find.mockReturnValueOnce({ select });

    await expect(
      ApplicationExecutionService.enqueuePendingPreparedApplications(),
    ).resolves.toBe(1);

    expect(mocks.queueGetJob).toHaveBeenCalledWith(
      `application-${APPLICATION_ID}-prepare`,
    );
    expect(mocks.queueAdd).toHaveBeenCalledWith(
      "execute-application",
      { applicationId: APPLICATION_ID },
      { jobId: `application-${APPLICATION_ID}-prepare` },
    );
  });

  it("does not enqueue again if authorization was already consumed", async () => {
    vi.stubEnv("GREENHOUSE_SUBMISSION_ENABLED", "true");
    mocks.findOneAndUpdate.mockResolvedValueOnce(null);
    mocks.findOne.mockResolvedValueOnce({
      browserExecutionStatus: "queued",
    });

    const result = await ApplicationExecutionService.authorizeAndQueue(
      USER_ID,
      APPLICATION_ID,
    );

    expect(result).toEqual({
      status: "conflict",
      currentStatus: "queued",
    });
    expect(mocks.queueAdd).not.toHaveBeenCalled();
  });

  it("does not queue authorization while the backend submission gate is disabled", async () => {
    const result = await ApplicationExecutionService.authorizeAndQueue(
      USER_ID,
      APPLICATION_ID,
    );

    expect(result).toEqual({ status: "disabled" });
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.queueAdd).not.toHaveBeenCalled();
  });

  it("automatically authorizes an eligible application once and records the policy snapshot", async () => {
    vi.stubEnv("GREENHOUSE_SUBMISSION_ENABLED", "true");
    const application = {
      _id: new mongoose.Types.ObjectId(APPLICATION_ID),
      userId: new mongoose.Types.ObjectId(USER_ID),
      jobId: new mongoose.Types.ObjectId(),
      matchId: new mongoose.Types.ObjectId(),
      resumeProfileId: new mongoose.Types.ObjectId(),
      dailyLimitReservationDate: "2026-12-02",
    };
    const authorized = {
      _id: application._id,
      browserExecutionStatus: "queued",
    };
    mocks.findOne.mockResolvedValueOnce(application);
    mocks.userFindOne.mockResolvedValue({
      _id: application.userId,
      dailyApplicationUsageDate: "2026-12-02",
      dailyApplicationUsageCount: 1,
    });
    mocks.preferencesFindOne.mockResolvedValue({
      minMatchScore: 75,
      dailyApplicationLimit: 5,
    });
    mocks.matchFindOne.mockResolvedValue({
      isQualified: true,
      overallScore: 90,
    });
    mocks.resumeFindOne.mockResolvedValue({
      originalResume: {
        mimeType: "application/pdf",
        sha256: "verified-resume-digest",
      },
    });
    mocks.findOneAndUpdate.mockResolvedValueOnce(authorized);

    await expect(
      ApplicationExecutionService.authorizeAutomatically(
        APPLICATION_ID,
        "verified-resume-digest",
      ),
    ).resolves.toMatchObject({ status: "queued" });

    expect(mocks.findOneAndUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        authorizationSource: null,
        externalSubmissionAuthorizedAt: null,
      }),
      {
        $set: expect.objectContaining({
          authorizationSource: "automatic",
          authorizationPolicySnapshot: {
            autoSubmitEnabled: true,
            matchScore: 90,
            minimumMatchScore: 75,
            dailyApplicationLimit: 5,
          },
        }),
      },
      { returnDocument: "after" },
    );
    expect(mocks.queueAdd).toHaveBeenCalledOnce();
  });

  it.each([
    {
      label: "unqualified matches",
      match: { isQualified: false, overallScore: 99 },
    },
    {
      label: "matches below the user's threshold",
      match: { isQualified: true, overallScore: 74 },
    },
  ])("does not automatically authorize $label", async ({ match }) => {
    vi.stubEnv("GREENHOUSE_SUBMISSION_ENABLED", "true");
    const application = {
      _id: new mongoose.Types.ObjectId(APPLICATION_ID),
      userId: new mongoose.Types.ObjectId(USER_ID),
      jobId: new mongoose.Types.ObjectId(),
      matchId: new mongoose.Types.ObjectId(),
      resumeProfileId: new mongoose.Types.ObjectId(),
      dailyLimitReservationDate: "2026-12-02",
    };
    mocks.findOne.mockResolvedValueOnce(application);
    mocks.userFindOne.mockResolvedValue({
      _id: application.userId,
      dailyApplicationUsageDate: "2026-12-02",
      dailyApplicationUsageCount: 1,
    });
    mocks.preferencesFindOne.mockResolvedValue({
      minMatchScore: 75,
      dailyApplicationLimit: 5,
    });
    mocks.matchFindOne.mockResolvedValue(match);
    mocks.resumeFindOne.mockResolvedValue({
      originalResume: {
        mimeType: "application/pdf",
        sha256: "verified-resume-digest",
      },
    });

    await expect(
      ApplicationExecutionService.authorizeAutomatically(
        APPLICATION_ID,
        "verified-resume-digest",
      ),
    ).resolves.toEqual({ status: "not_eligible" });
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.queueAdd).not.toHaveBeenCalled();
  });

  it("does not automatically authorize while the backend submission gate is disabled", async () => {
    await expect(
      ApplicationExecutionService.authorizeAutomatically(
        APPLICATION_ID,
        "verified-resume-digest",
      ),
    ).resolves.toEqual({ status: "disabled" });
    expect(mocks.findOne).not.toHaveBeenCalled();
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("respects the daily limit before automatically authorizing", async () => {
    vi.stubEnv("GREENHOUSE_SUBMISSION_ENABLED", "true");
    setupEligibleAutomaticAuthorization({
      reservationDate: "2026-12-01",
      usageCount: 5,
    });

    await expect(
      ApplicationExecutionService.authorizeAutomatically(
        APPLICATION_ID,
        "verified-resume-digest",
      ),
    ).resolves.toEqual({ status: "daily_limit_reached" });
    expect(mocks.reserveDailySlot).toHaveBeenCalledOnce();
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("does not authorize after the user disables automatic submission", async () => {
    vi.stubEnv("GREENHOUSE_SUBMISSION_ENABLED", "true");
    setupEligibleAutomaticAuthorization();
    mocks.userFindOne.mockResolvedValueOnce(null);

    await expect(
      ApplicationExecutionService.authorizeAutomatically(
        APPLICATION_ID,
        "verified-resume-digest",
      ),
    ).resolves.toEqual({ status: "not_eligible" });
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("does not auto-authorize if the verified original resume digest differs", async () => {
    vi.stubEnv("GREENHOUSE_SUBMISSION_ENABLED", "true");
    setupEligibleAutomaticAuthorization({
      resumeSha256: "stored-digest-does-not-match",
    });

    await expect(
      ApplicationExecutionService.authorizeAutomatically(
        APPLICATION_ID,
        "verified-resume-digest",
      ),
    ).resolves.toEqual({ status: "not_eligible" });
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("does not automatically authorize if another application exists for the job", async () => {
    vi.stubEnv("GREENHOUSE_SUBMISSION_ENABLED", "true");
    setupEligibleAutomaticAuthorization();
    mocks.countDocuments.mockResolvedValueOnce(1);

    await expect(
      ApplicationExecutionService.authorizeAutomatically(
        APPLICATION_ID,
        "verified-resume-digest",
      ),
    ).resolves.toEqual({ status: "not_eligible" });
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("uses the atomic application claim to prevent concurrent authorization", async () => {
    vi.stubEnv("GREENHOUSE_SUBMISSION_ENABLED", "true");
    const application = setupEligibleAutomaticAuthorization();
    mocks.findOne.mockImplementation(async () => application);
    mocks.findOneAndUpdate
      .mockResolvedValueOnce({
        _id: application._id,
        browserExecutionStatus: "queued",
      })
      .mockResolvedValueOnce(null);

    const results = await Promise.all([
      ApplicationExecutionService.authorizeAutomatically(
        APPLICATION_ID,
        "verified-resume-digest",
      ),
      ApplicationExecutionService.authorizeAutomatically(
        APPLICATION_ID,
        "verified-resume-digest",
      ),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([
      "not_eligible",
      "queued",
    ]);
    expect(mocks.queueAdd).toHaveBeenCalledOnce();
  });

  it("requires a resume integrity digest before browser execution", async () => {
    const application = {
      resumeProfileId: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(USER_ID),
      jobId: new mongoose.Types.ObjectId(),
      jobSnapshot: { applicationUrl: "https://boards.greenhouse.io/test" },
      _id: new mongoose.Types.ObjectId(APPLICATION_ID),
      externalSubmissionAuthorizedAt: null,
    };
    mocks.resumeFindOne.mockResolvedValue({
      _id: application.resumeProfileId,
      originalResume: {
        fileName: "resume.pdf",
        mimeType: "application/pdf",
        fileSize: 1024,
        cloudinaryPublicId: "resume/legacy",
      },
      personalInfo: {},
    });
    mocks.jobFindById.mockResolvedValue({
      applicationUrl: "https://boards.greenhouse.io/test",
    });

    await expect(
      ApplicationExecutionService.getBrowserContext(application),
    ).rejects.toThrow("Re-upload the original PDF");
    expect(mocks.downloadResume).not.toHaveBeenCalled();
  });

  it("recovers interrupted preparation but sends authorized interruptions to review", async () => {
    const recovered = { _id: new mongoose.Types.ObjectId(APPLICATION_ID) };
    mocks.findOneAndUpdate
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(recovered);

    await expect(
      ApplicationExecutionService.claimExecution(APPLICATION_ID),
    ).resolves.toBe(recovered);

    expect(mocks.findOneAndUpdate).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        browserExecutionStatus: "running",
        externalSubmissionAuthorizedAt: { $ne: null },
      }),
      expect.objectContaining({
        $set: expect.objectContaining({ browserExecutionStatus: "manual_review" }),
      }),
      { returnDocument: "after" },
    );
    expect(mocks.findOneAndUpdate).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        browserExecutionStatus: "running",
        externalSubmissionAuthorizedAt: null,
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          browserExecutionMessage:
            "Recovering an interrupted form-preparation attempt.",
        }),
      }),
      { returnDocument: "after" },
    );
  });

  it("does not report an authorized but uncertain portal attempt as failed", async () => {
    mocks.updateOne
      .mockResolvedValueOnce({ matchedCount: 0 })
      .mockResolvedValueOnce({ matchedCount: 1 });

    await ApplicationExecutionService.recordFailure(
      APPLICATION_ID,
      new Error("Navigation timed out"),
    );

    expect(mocks.updateOne).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        externalSubmissionAuthorizedAt: { $ne: null },
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          browserExecutionStatus: "manual_review",
          browserExecutionMessage: expect.stringContaining(
            "portal outcome is uncertain",
          ),
        }),
      }),
    );
  });
});
