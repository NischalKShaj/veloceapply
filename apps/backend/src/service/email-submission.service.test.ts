import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: mocks.createTransport,
  },
}));

import nodemailer from "nodemailer";
import EmailSubmissionService from "./email-submission.service.js";

const originalUser = process.env.GMAIL_USER;
const originalPassword = process.env.GMAIL_APP_PASSWORD;

describe("EmailSubmissionService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GMAIL_USER = "sender@example.com";
    process.env.GMAIL_APP_PASSWORD = "test-password";
    mocks.createTransport.mockReturnValue({
      sendMail: mocks.sendMail,
    });
    mocks.sendMail.mockResolvedValue({ messageId: "mail-123" });
  });

  afterEach(() => {
    if (originalUser === undefined) {
      delete process.env.GMAIL_USER;
    } else {
      process.env.GMAIL_USER = originalUser;
    }

    if (originalPassword === undefined) {
      delete process.env.GMAIL_APP_PASSWORD;
    } else {
      process.env.GMAIL_APP_PASSWORD = originalPassword;
    }
  });

  it("sends the original PDF as an attachment to the provided application email", async () => {
    const resumeBuffer = Buffer.from("original pdf bytes");

    const result = await EmailSubmissionService.sendApplicationEmail({
      recipientEmail: "careers@example.com",
      applicantName: "Candidate",
      applicantEmail: "candidate@example.com",
      jobTitle: "Backend Developer",
      company: "Example Corp",
      resume: {
        fileName: "original-resume.pdf",
        mimeType: "application/pdf",
        buffer: resumeBuffer,
      },
    });

    expect(vi.mocked(nodemailer.createTransport)).toHaveBeenCalled();
    expect(mocks.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "careers@example.com",
        attachments: [
          {
            filename: "original-resume.pdf",
            content: resumeBuffer,
            contentType: "application/pdf",
          },
        ],
      }),
    );
    expect(result).toEqual({ success: true, messageId: "mail-123" });
  });
});
