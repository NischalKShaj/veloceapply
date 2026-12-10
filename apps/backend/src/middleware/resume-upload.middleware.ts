// middleware to upload the resume

// importing the required modules
import multer, { FileFilterCallback } from "multer";
import { Request } from "express";

class ResumeUploadMiddleware {
  private storage = multer.memoryStorage();

  private fileFilter(
    req: Request,
    file: Express.Multer.File,
    callback: FileFilterCallback,
  ): void {
    const isPdfMimeType = file.mimetype === "application/pdf";
    const isPdfExtension = file.originalname.toLowerCase().endsWith(".pdf");

    if (!isPdfMimeType || !isPdfExtension) {
      return callback(new Error("Only PDF files are allowed"));
    }

    callback(null, true);
  }

  uploadResume() {
    return multer({
      storage: this.storage,
      fileFilter: this.fileFilter,
      limits: {
        fileSize: 20 * 1024 * 1024,
      },
    }).single("resume");
  }
}

export default new ResumeUploadMiddleware();
