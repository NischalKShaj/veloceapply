// file to parse the resume uploaded

// importing the required modules
import pdfParse from "pdf-parse";

class ResumeParser {
  async extractText(buffer: Buffer, mimetype: string): Promise<string> {
    if (mimetype !== "application/pdf") {
      throw new Error("Only PDF resumes are supported");
    }

    const pdfHeader = buffer.subarray(0, 5).toString("ascii");
    const pdfTrailer = buffer.subarray(Math.max(0, buffer.length - 1024));
    if (pdfHeader !== "%PDF-" || !pdfTrailer.includes(Buffer.from("%%EOF"))) {
      throw new Error("Uploaded resume is not a valid PDF document");
    }

    const result = await pdfParse(buffer);
    const extractedText = result.text;

    const cleanedText = extractedText
      .replace(/\r\n/g, "\n")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    if (!cleanedText) {
      throw new Error(
        "Unable to extract text. The document may be scanned or empty.",
      );
    }

    return cleanedText;
  }
}

export default new ResumeParser();
