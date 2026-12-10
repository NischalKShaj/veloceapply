// file to setup the cloudinary for the uploaded resume

// importing the required modules
import { createHash, randomUUID } from "crypto";
import cloudinary from "../config/cloudinary";

export interface ResumeDownloadExpectation {
  fileSize?: number;
  mimeType?: string;
  sha256?: string;
}

const MAX_RESUME_SIZE = 20 * 1024 * 1024;
const resumeFormats: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

class CloudinaryService {
  async uploadResume(
    file: Express.Multer.File,
    userId: string,
  ): Promise<{
    publicId: string;
    secureUrl: string;
    resourceType: string;
    fileName: string;
    fileSize: number;
    mimeType: string;
    sha256: string;
  }> {
    if (!file.buffer.length || file.buffer.length > MAX_RESUME_SIZE) {
      throw new Error("Resume file size is invalid.");
    }

    const format = file.originalname.split(".").pop()?.toLowerCase();
    if (file.mimetype !== "application/pdf" || format !== "pdf") {
      throw new Error("Only original PDF resumes are supported.");
    }

    const pdfHeader = file.buffer.subarray(0, 5).toString("ascii");
    const pdfTrailer = file.buffer.subarray(
      Math.max(0, file.buffer.length - 1024),
    );
    if (
      pdfHeader !== "%PDF-" ||
      !pdfTrailer.includes(Buffer.from("%%EOF"))
    ) {
      throw new Error("Uploaded resume is not a valid PDF.");
    }

    const safeFileName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");

    const publicId = `${userId}/${randomUUID()}-${safeFileName}`;

    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: "veloce-apply/resumes",
          public_id: publicId,
          resource_type: "raw",
          type: "authenticated",
        },
        (error, result) => {
          if (error || !result) {
            reject(error || new Error("Cloudinary upload failed"));
            return;
          }

          resolve({
            publicId: result.public_id,
            secureUrl: result.secure_url,
            resourceType: result.resource_type,
            fileName: file.originalname,
            fileSize: file.buffer.length,
            mimeType: file.mimetype,
            sha256: createHash("sha256").update(file.buffer).digest("hex"),
          });
        },
      );

      uploadStream.end(file.buffer);
    });
  }

  async deleteResume(publicId: string): Promise<void> {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: "raw",
      type: "authenticated",
    });

    if (result.result !== "ok" && result.result !== "not found") {
      throw new Error("Failed to delete resume from Cloudinary");
    }
  }

  async downloadResume(
    publicId: string,
    fileName: string,
    expected: ResumeDownloadExpectation = {},
  ): Promise<Buffer> {
    const format = fileName.split(".").pop()?.toLowerCase();

    if (!format || !resumeFormats[format]) {
      throw new Error("Invalid resume file format");
    }
    const expectedMimeType = resumeFormats[format];
    if (expected.mimeType && expected.mimeType !== expectedMimeType) {
      throw new Error("Stored resume MIME type does not match its file extension.");
    }
    if (
      expected.fileSize !== undefined &&
      (!Number.isSafeInteger(expected.fileSize) ||
        expected.fileSize < 1 ||
        expected.fileSize > MAX_RESUME_SIZE)
    ) {
      throw new Error("Stored resume file size is invalid.");
    }
    if (
      expected.sha256 !== undefined &&
      !/^[a-f0-9]{64}$/i.test(expected.sha256)
    ) {
      throw new Error("Stored resume integrity digest is invalid.");
    }

    const downloadUrl = cloudinary.utils.private_download_url(
      publicId,
      format,
      {
        resource_type: "raw",
        type: "authenticated",
        expires_at: Math.floor(Date.now() / 1000) + 60,
      },
    );

    let response: Response;
    try {
      response = await fetch(downloadUrl, {
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError")
      ) {
        throw new Error("Cloudinary resume download timed out.", {
          cause: error,
        });
      }
      throw new Error("Cloudinary resume download request failed.", {
        cause: error,
      });
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error(
        "Cloudinary rejected the signed resume URL; it may have expired or access was denied.",
      );
    }
    if (response.status === 404) {
      throw new Error("The original resume was not found in Cloudinary.");
    }
    if (!response.ok) {
      throw new Error(`Cloudinary download failed: ${response.status}`);
    }

    const responseMimeType = response.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();
    if (
      responseMimeType !== expectedMimeType &&
      responseMimeType !== "application/octet-stream"
    ) {
      throw new Error(
        `Cloudinary returned an unexpected resume MIME type: ${responseMimeType ?? "missing"}.`,
      );
    }

    const contentLength = response.headers.get("content-length");
    let declaredContentLength: number | undefined;
    if (contentLength !== null) {
      const parsedLength = Number(contentLength);
      if (
        !Number.isSafeInteger(parsedLength) ||
        parsedLength < 1 ||
        parsedLength > MAX_RESUME_SIZE
      ) {
        throw new Error("Cloudinary returned an invalid resume content length.");
      }
      if (
        expected.fileSize !== undefined &&
        parsedLength !== expected.fileSize
      ) {
        throw new Error("Downloaded resume size does not match the stored original.");
      }
      declaredContentLength = parsedLength;
    }

    if (!response.body) {
      throw new Error("Cloudinary returned an empty resume response.");
    }

    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        totalBytes += value.byteLength;
        if (totalBytes > MAX_RESUME_SIZE) {
          await reader.cancel();
          throw new Error("Downloaded resume exceeds the maximum allowed size.");
        }
        chunks.push(Buffer.from(value));
      }
    } finally {
      reader.releaseLock();
    }

    if (totalBytes === 0) {
      throw new Error("Cloudinary returned an empty resume file.");
    }
    if (
      declaredContentLength !== undefined &&
      declaredContentLength !== totalBytes
    ) {
      throw new Error("Downloaded resume size does not match the HTTP response.");
    }
    if (
      expected.fileSize !== undefined &&
      totalBytes !== expected.fileSize
    ) {
      throw new Error("Downloaded resume size does not match the stored original.");
    }

    const buffer = Buffer.concat(chunks, totalBytes);
    if (format === "pdf") {
      const pdfHeader = buffer.subarray(0, 5).toString("ascii");
      const pdfTrailer = buffer.subarray(Math.max(0, buffer.length - 1024));
      if (pdfHeader !== "%PDF-" || !pdfTrailer.includes(Buffer.from("%%EOF"))) {
        throw new Error("Cloudinary returned an invalid PDF resume.");
      }
    } else if (buffer.subarray(0, 4).toString("binary") !== "PK\u0003\u0004") {
      throw new Error("Cloudinary returned an invalid DOCX resume.");
    }

    if (
      expected.sha256 &&
      createHash("sha256").update(buffer).digest("hex") !==
        expected.sha256.toLowerCase()
    ) {
      throw new Error(
        "Downloaded resume does not match the original uploaded file.",
      );
    }

    return buffer;
  }
}

export default new CloudinaryService();
