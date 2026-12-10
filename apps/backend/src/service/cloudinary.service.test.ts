import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  privateDownloadUrl: vi.fn(),
  uploadStream: vi.fn(),
  destroy: vi.fn(),
}));

vi.mock("../config/cloudinary", () => ({
  default: {
    utils: { private_download_url: mocks.privateDownloadUrl },
    uploader: {
      upload_stream: mocks.uploadStream,
      destroy: mocks.destroy,
    },
  },
}));

import CloudinaryService from "./cloudinary.service.js";

const makePdf = () => {
  const content = "BT /F1 12 Tf 72 720 Td (Controlled resume) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
  ];
  let document = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(document));
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(document);
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    document += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(document, "binary");
};

const originalPdf = makePdf();
const originalSha256 = createHash("sha256").update(originalPdf).digest("hex");
const expected = {
  fileSize: originalPdf.length,
  mimeType: "application/pdf",
  sha256: originalSha256,
};

const responseFor = (
  body: Buffer,
  headers: Record<string, string> = {},
  status = 200,
) =>
  new Response(body, {
    status,
    headers: {
      "content-type": "application/pdf",
      "content-length": String(body.length),
      ...headers,
    },
  });

describe("CloudinaryService resume retrieval", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.privateDownloadUrl.mockReturnValue(
      "https://res.cloudinary.test/signed-resume",
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(responseFor(originalPdf)),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uploads the original bytes with a SHA-256 integrity digest", async () => {
    const stream = { end: vi.fn() };
    mocks.uploadStream.mockImplementation(
      (_options: unknown, callback: (error: Error | null, result?: object) => void) => {
        callback(null, {
          public_id: "resume/controlled",
          secure_url: "https://res.cloudinary.test/private",
          resource_type: "raw",
        });
        return stream;
      },
    );
    const file = {
      originalname: "resume.pdf",
      buffer: originalPdf,
      size: originalPdf.length,
      mimetype: "application/pdf",
    } as Express.Multer.File;

    const uploaded = await CloudinaryService.uploadResume(file, "user-1");

    expect(stream.end).toHaveBeenCalledWith(originalPdf);
    expect(uploaded).toMatchObject({
      fileSize: originalPdf.length,
      mimeType: "application/pdf",
      sha256: originalSha256,
    });
  });

  it("rejects non-PDF files and malformed PDF bytes on upload", async () => {
    const docxFile = {
      originalname: "resume.docx",
      buffer: Buffer.from("PK\u0003\u0004fake-docx"),
      size: 13,
      mimetype:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    } as Express.Multer.File;

    await expect(
      CloudinaryService.uploadResume(docxFile, "user-1"),
    ).rejects.toThrow("Only original PDF resumes are supported");

    const invalidPdf = {
      originalname: "resume.pdf",
      buffer: Buffer.from("not a pdf"),
      size: 9,
      mimetype: "application/pdf",
    } as Express.Multer.File;

    await expect(
      CloudinaryService.uploadResume(invalidPdf, "user-1"),
    ).rejects.toThrow("not a valid PDF");

    expect(mocks.uploadStream).not.toHaveBeenCalled();
  });

  it("downloads the authenticated raw PDF and verifies response metadata and exact bytes", async () => {
    const downloaded = await CloudinaryService.downloadResume(
      "resume/controlled",
      "resume.pdf",
      expected,
    );

    expect(downloaded).toEqual(originalPdf);
    expect(mocks.privateDownloadUrl).toHaveBeenCalledWith(
      "resume/controlled",
      "pdf",
      expect.objectContaining({
        resource_type: "raw",
        type: "authenticated",
        expires_at: expect.any(Number),
      }),
    );
    expect(fetch).toHaveBeenCalledWith(
      "https://res.cloudinary.test/signed-resume",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it.each([
    ["mismatched content type", { "content-type": "text/html" }],
    ["mismatched content length", { "content-length": "1" }],
  ])("rejects a response with %s", async (_case, headers) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(responseFor(originalPdf, headers)),
    );

    await expect(
      CloudinaryService.downloadResume(
        "resume/controlled",
        "resume.pdf",
        expected,
      ),
    ).rejects.toThrow();
  });

  it("rejects altered, truncated, or invalid PDF bytes", async () => {
    const alteredPdf = Buffer.from(originalPdf);
    alteredPdf[10] ^= 1;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(responseFor(alteredPdf)),
    );
    await expect(
      CloudinaryService.downloadResume(
        "resume/controlled",
        "resume.pdf",
        expected,
      ),
    ).rejects.toThrow("does not match the original");

    const invalidPdf = Buffer.from("not a pdf");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(responseFor(invalidPdf)),
    );
    await expect(
      CloudinaryService.downloadResume(
        "resume/controlled",
        "resume.pdf",
      ),
    ).rejects.toThrow("invalid PDF");
  });

  it("reports expired access, missing assets and request timeouts explicitly", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 403 })));
    await expect(
      CloudinaryService.downloadResume("resume/controlled", "resume.pdf"),
    ).rejects.toThrow("expired or access was denied");

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    await expect(
      CloudinaryService.downloadResume("resume/controlled", "resume.pdf"),
    ).rejects.toThrow("not found in Cloudinary");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new DOMException("timeout", "TimeoutError")),
    );
    await expect(
      CloudinaryService.downloadResume("resume/controlled", "resume.pdf"),
    ).rejects.toThrow("timed out");
  });
});
