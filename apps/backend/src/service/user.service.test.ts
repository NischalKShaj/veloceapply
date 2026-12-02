import { beforeEach, describe, expect, it, vi } from "vitest";

const userMocks = vi.hoisted(() => ({
  findById: vi.fn(),
  findByIdAndUpdate: vi.fn(),
}));

vi.mock("../models/user.model.js", () => ({
  User: {
    findById: userMocks.findById,
    findByIdAndUpdate: userMocks.findByIdAndUpdate,
  },
}));

import UserService from "./user.service.js";

const USER_ID = "6b0408afc847f51faec9a00e";
const profile = {
  _id: { toString: () => USER_ID },
  name: "Candidate",
  email: "candidate@example.com",
  autoSubmitEnabled: false,
};

describe("UserService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns only public profile fields", async () => {
    userMocks.findById.mockResolvedValueOnce({
      ...profile,
      password: "must-not-be-returned",
    });

    await expect(UserService.getProfile(USER_ID)).resolves.toEqual({
      id: USER_ID,
      name: "Candidate",
      email: "candidate@example.com",
      autoSubmitEnabled: false,
    });
    expect(userMocks.findById).toHaveBeenCalledWith(USER_ID);
  });

  it("updates only the validated profile fields", async () => {
    userMocks.findByIdAndUpdate.mockResolvedValueOnce({
      ...profile,
      name: "Updated Candidate",
      email: "updated@example.com",
      autoSubmitEnabled: false,
    });

    await expect(
      UserService.updateProfile(USER_ID, {
        name: "Updated Candidate",
        email: "updated@example.com",
      }),
    ).resolves.toEqual({
      id: USER_ID,
      name: "Updated Candidate",
      email: "updated@example.com",
      autoSubmitEnabled: false,
    });
    expect(userMocks.findByIdAndUpdate).toHaveBeenCalledWith(
      USER_ID,
      {
        $set: {
          name: "Updated Candidate",
          email: "updated@example.com",
        },
      },
      { returnDocument: "after", runValidators: true },
    );
  });

  it("updates only the authenticated user's automatic submission setting", async () => {
    userMocks.findByIdAndUpdate.mockResolvedValueOnce({
      ...profile,
      autoSubmitEnabled: true,
    });

    await expect(
      UserService.setAutoSubmitEnabled(USER_ID, true),
    ).resolves.toMatchObject({
      id: USER_ID,
      autoSubmitEnabled: true,
    });
    expect(userMocks.findByIdAndUpdate).toHaveBeenCalledWith(
      USER_ID,
      { $set: { autoSubmitEnabled: true } },
      { returnDocument: "after", runValidators: true },
    );
  });
});
