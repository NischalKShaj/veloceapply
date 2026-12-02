import { beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

const modelMocks = vi.hoisted(() => ({
  preferencesFindOne: vi.fn(),
  resumeFindOne: vi.fn(),
  jobFind: vi.fn(),
  matchFindOneAndUpdate: vi.fn(),
  calculateMatch: vi.fn(),
}));

vi.mock("../models/candidatePreference.model.js", () => ({
  default: { findOne: modelMocks.preferencesFindOne },
}));

vi.mock("../models/resume.model.js", () => ({
  default: { findOne: modelMocks.resumeFindOne },
}));

vi.mock("../models/job.model.js", () => ({
  default: { find: modelMocks.jobFind },
}));

vi.mock("../models/user-job-match.model.js", () => ({
  default: { findOneAndUpdate: modelMocks.matchFindOneAndUpdate },
}));

vi.mock("./job-matching.service.js", () => ({
  default: { calculateMatch: modelMocks.calculateMatch },
}));

import JobMatchingPipelineService from "./job-matching-pipeline.service.js";

const USER_ID = "6b0408afc847f51faec9a00e";
const jobId = new mongoose.Types.ObjectId();

describe("JobMatchingPipelineService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    modelMocks.preferencesFindOne.mockResolvedValue({});
    modelMocks.resumeFindOne.mockResolvedValue({});
    modelMocks.jobFind.mockResolvedValue([{ _id: jobId }]);
    modelMocks.matchFindOneAndUpdate.mockResolvedValue({});
    modelMocks.calculateMatch.mockReturnValue({
      jobId: jobId.toString(),
      overallScore: 80,
      breakdown: {
        titleScore: 100,
        mandatorySkillsScore: 75,
        preferredSkillsScore: 80,
        experienceScore: 100,
        locationScore: 100,
        workModeScore: 100,
        salaryScore: 100,
      },
      missingCandidateMandatorySkills: [],
      missingJobRequiredSkills: ["AWS"],
      missingJobPreferredSkills: ["Terraform"],
      matchedJobRequiredSkills: ["Node.js"],
      matchedPreferredSkills: ["Redis"],
      isQualified: true,
    });
  });

  it("persists missing preferred skills with the user's job match", async () => {
    await JobMatchingPipelineService.matchJobsForUser(USER_ID);

    expect(modelMocks.matchFindOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: expect.objectContaining({ _bsontype: "ObjectId" }),
        jobId,
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          missingJobRequiredSkills: ["AWS"],
          missingJobPreferredSkills: ["Terraform"],
        }),
        $setOnInsert: expect.objectContaining({
          matchedAt: expect.any(Date),
        }),
      }),
      expect.objectContaining({ upsert: true }),
    );
  });

  it("returns IDs only for jobs whose matches were persisted", async () => {
    const result = await JobMatchingPipelineService.matchJobsForUser(USER_ID);

    expect(result.processedJobIds).toEqual([jobId.toString()]);
  });
});
