// file to upload the resume

// importing the required modules
import ResumeParser from "../utils/resume/resume-parser.util.js";

class ResumeService {
  async processResume(file: Express.Multer.File): Promise<string> {
    const extractedText = await ResumeParser.extractText(
      file.buffer,
      file.mimetype,
    );

    return extractedText;
  }
}

export default new ResumeService();
