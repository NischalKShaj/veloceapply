// file to parse the resume uploaded

// importing the required modules
import pdfParse from "pdf-parse";
import mammoth from "mammoth";

class ResumeParser {
  async extractText(buffer: Buffer, mimetype: string): Promise<string> {
    let extractedText = "";

    if (mimetype === "application/pdf") {
      const result = await pdfParse(buffer);
      extractedText = result.text;
    } else if (
      mimetype ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      const result = await mammoth.extractRawText({ buffer });
      extractedText = result.value;
    } else {
      throw new Error("Unsupported resume format");
    }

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
