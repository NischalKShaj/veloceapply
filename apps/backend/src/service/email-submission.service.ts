// file to setup the email submission for the selected job

// importing the required modules
import nodemailer from "nodemailer";

interface ApplicationEmailData {
  recipientEmail: string;
  applicantName: string;
  applicantEmail: string;
  applicantSummary?: string | null;
  applicantSkills?: string[];
  jobTitle: string;
  company: string;
  resume: {
    fileName: string;
    mimeType: string;
    buffer: Buffer;
  };
}

class EmailSubmissionService {
  async sendApplicationEmail(data: ApplicationEmailData) {
    if (data.resume.mimeType !== "application/pdf") {
      throw new Error("Only the original resume PDF can be attached");
    }

    const gmailUser = process.env.GMAIL_USER;
    const gmailPassword = process.env.GMAIL_APP_PASSWORD;

    if (!gmailUser || !gmailPassword) {
      throw new Error("Gmail credentials are not configured");
    }

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: gmailUser,
        pass: gmailPassword,
      },
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 30000,
    });

    const result = await transporter.sendMail({
      from: gmailUser,
      to: data.recipientEmail,
      subject: `Application for ${data.jobTitle} - ${data.company}`,
      text: `Dear Hiring Team,

I am writing to express my interest in the ${data.jobTitle} position at ${data.company}.

${data.applicantSummary ? `My professional background: ${data.applicantSummary}\n\n` : ""}${data.applicantSkills?.length ? `Relevant skills include: ${data.applicantSkills.join(", ")}.\n\n` : ""}
Please find my resume attached for your consideration.

I would appreciate the opportunity to discuss how my skills and experience align with this position.

Thank you for your time and consideration.

Best regards,
${data.applicantName}
${data.applicantEmail}`,
      attachments: [
        {
          filename: data.resume.fileName,
          content: data.resume.buffer,
          contentType: data.resume.mimeType,
        },
      ],
    });

    return {
      success: true,
      messageId: result.messageId,
    };
  }

  async verifyConnection() {
    const gmailUser = process.env.GMAIL_USER;
    const gmailPassword = process.env.GMAIL_APP_PASSWORD;

    if (!gmailUser || !gmailPassword) {
      throw new Error("Gmail credentials are not configured");
    }

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: gmailUser,
        pass: gmailPassword,
      },
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 30000,
    });

    await transporter.verify();

    console.log("Gmail SMTP connection verified successfully");
  }
}

export default new EmailSubmissionService();
