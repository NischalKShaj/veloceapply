import { describe, expect, it, vi } from "vitest";

const pdfParseMock = vi.hoisted(() => vi.fn());

vi.mock("pdf-parse", () => ({
  default: pdfParseMock,
}));

import ResumeParser from "./resume-parser.util.js";
import ResumeUploadMiddleware from "../../middleware/resume-upload.middleware.js";

describe("PDF-only resume validation", () => {
  it("extracts text from valid PDF buffers and rejects DOCX or malformed PDFs", async () => {
    pdfParseMock.mockResolvedValueOnce({ text: "Alex   Example\n\n\nNode.js" });
    await expect(
      ResumeParser.extractText(
        Buffer.from("%PDF-1.4\nbody\n%%EOF"),
        "application/pdf",
      ),
    ).resolves.toBe("Alex Example\n\nNode.js");

    await expect(
      ResumeParser.extractText(
        Buffer.from("PK\u0003\u0004fake-docx"),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ),
    ).rejects.toThrow("Only PDF resumes are supported");

    await expect(
      ResumeParser.extractText(Buffer.from("not a pdf"), "application/pdf"),
    ).rejects.toThrow("not a valid PDF");
  });

  it("rejects non-PDF files in ResumeUploadMiddleware fileFilter", () => {
    const middleware = ResumeUploadMiddleware as unknown as {
      fileFilter: (
        req: unknown,
        file: { mimetype: string; originalname: string },
        cb: (err: Error | null, accept?: boolean) => void,
      ) => void;
    };

    let rejectedError: Error | null = null;
    middleware.fileFilter(
      {},
      {
        mimetype:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        originalname: "resume.docx",
      },
      (err) => {
        rejectedError = err;
      },
    );
    expect(rejectedError?.message).toBe("Only PDF files are allowed");

    let acceptedError: Error | null = null;
    let accepted: boolean | undefined;
    middleware.fileFilter(
      {},
      { mimetype: "application/pdf", originalname: "resume.pdf" },
      (err, ok) => {
        acceptedError = err;
        accepted = ok;
      },
    );
    expect(acceptedError).toBeNull();
    expect(accepted).toBe(true);
  });
});
