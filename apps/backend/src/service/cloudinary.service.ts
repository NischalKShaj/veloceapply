// file to setup the cloudinary for the uploaded resume

// importing the required modules
import { randomUUID } from "crypto";
import cloudinary from "../config/cloudinary";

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
  }> {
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
            fileSize: file.size,
            mimeType: file.mimetype,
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

  async downloadResume(publicId: string, fileName: string): Promise<Buffer> {
    const format = fileName.split(".").pop()?.toLowerCase();

    if (!format || !/^[a-z0-9]+$/.test(format)) {
      throw new Error("Invalid resume file format");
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

    const response = await fetch(downloadUrl, {
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error(`Cloudinary download failed: ${response.status}`);
    }

    const arrayBuffer = await response.arrayBuffer();

    return Buffer.from(arrayBuffer);
  }
}

export default new CloudinaryService();
