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
    const allowedMimeTypes = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];

    if (!allowedMimeTypes.includes(file.mimetype)) {
      return callback(new Error("Only PDF and DOCX files are allowed"));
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
