import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getUserProfile,
  updateAutoSubmitEnabled,
} from "./api";
import { updateAutoSubmitWithConfirmation } from "./auto-submit";

const stubApi = (autoSubmitEnabled: boolean) => {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      success: true,
      data: {
        id: "user-1",
        name: "Candidate",
        email: "candidate@example.com",
        autoSubmitEnabled,
      },
    }),
  });
  vi.stubGlobal("window", {
    sessionStorage: { getItem: () => "session-token" },
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

describe("automatic submission setting", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads the persisted setting from the authenticated profile endpoint", async () => {
    const fetchMock = stubApi(true);

    await expect(getUserProfile()).resolves.toMatchObject({
      autoSubmitEnabled: true,
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/users\/me$/);
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer session-token",
    );
  });

  it("updates the backend setting and returns its persisted value", async () => {
    const fetchMock = stubApi(false);

    await expect(updateAutoSubmitEnabled(false)).resolves.toMatchObject({
      autoSubmitEnabled: false,
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/users\/me\/auto-submit$/);
    expect(init.method).toBe("PATCH");
    expect(init.body).toBe(JSON.stringify({ autoSubmitEnabled: false }));
  });

  it("requires confirmation before enabling and skips the update when declined", async () => {
    const confirmEnable = vi.fn().mockResolvedValue(false);
    const persist = vi.fn().mockResolvedValue({ autoSubmitEnabled: true });

    await expect(
      updateAutoSubmitWithConfirmation(true, confirmEnable, persist),
    ).resolves.toBeNull();

    expect(confirmEnable).toHaveBeenCalledOnce();
    expect(persist).not.toHaveBeenCalled();
  });

  it("persists an enabled value only after confirmation and does not confirm disabling", async () => {
    const confirmEnable = vi.fn().mockResolvedValue(true);
    const persist = vi.fn().mockResolvedValue({ autoSubmitEnabled: true });

    await expect(
      updateAutoSubmitWithConfirmation(true, confirmEnable, persist),
    ).resolves.toEqual({ autoSubmitEnabled: true });
    expect(persist).toHaveBeenCalledWith(true);

    persist.mockResolvedValueOnce({ autoSubmitEnabled: false });
    await expect(
      updateAutoSubmitWithConfirmation(false, confirmEnable, persist),
    ).resolves.toEqual({ autoSubmitEnabled: false });
    expect(confirmEnable).toHaveBeenCalledOnce();
    expect(persist).toHaveBeenLastCalledWith(false);
  });
});
