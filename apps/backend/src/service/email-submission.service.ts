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

export interface DiscoverySummaryEmailData {
  recipientEmail: string;
  recipientName?: string | null;
  jobsFound: number;
  jobsInserted: number;
  jobsUpdated: number;
  qualifiedCount: number;
  applicationsPrepared: number;
  intervalMinutes: number;
  sources: {
    name: string;
    status: string;
    found: number;
    error?: string | null;
  }[];
  runAt: Date;
}

class EmailSubmissionService {
  private createGmailTransporter() {
    const gmailUser = process.env.GMAIL_USER;
    const gmailPassword = process.env.GMAIL_APP_PASSWORD;

    if (!gmailUser || !gmailPassword) {
      throw new Error("Gmail credentials are not configured");
    }

    return {
      gmailUser,
      transporter: nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: gmailUser,
          pass: gmailPassword,
        },
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 30000,
      }),
    };
  }

  async sendApplicationEmail(data: ApplicationEmailData) {
    if (data.resume.mimeType !== "application/pdf") {
      throw new Error("Only the original resume PDF can be attached");
    }

    const { gmailUser, transporter } = this.createGmailTransporter();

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

  async sendDiscoverySummaryEmail(data: DiscoverySummaryEmailData) {
    const { gmailUser, transporter } = this.createGmailTransporter();
    const intervalLabel =
      data.intervalMinutes === 240
        ? "every 4 hours (240 minutes)"
        : `every ${data.intervalMinutes} minutes`;
    const sourceLines =
      data.sources.length > 0
        ? data.sources
            .map(
              (source) =>
                `- ${source.name}: ${source.found} found (${source.status}${source.error ? ` - ${source.error}` : ""})`,
            )
            .join("\n")
        : "- No sources executed";

    const result = await transporter.sendMail({
      from: gmailUser,
      to: data.recipientEmail,
      subject: `VeloceApply Discovery Run: Found ${data.jobsFound} job${data.jobsFound === 1 ? "" : "s"} (${data.qualifiedCount} qualified)`,
      text: `Hi ${data.recipientName?.trim() || "there"},

Your VeloceApply job discovery scheduler has completed a run at ${data.runAt.toISOString()}.

Summary:
- Total jobs found: ${data.jobsFound}
- New jobs saved: ${data.jobsInserted}
- Existing jobs updated: ${data.jobsUpdated}
- Qualified matches: ${data.qualifiedCount}
- Applications prepared for approval: ${data.applicationsPrepared}
- Next scheduled cadence: ${intervalLabel}

Sources:
${sourceLines}

Any prepared applications are waiting in your VeloceApply dashboard for your manual review and approval before submission.

Best regards,
VeloceApply`,
    });

    return {
      success: true,
      messageId: result.messageId,
    };
  }

  async verifyConnection() {
    const { transporter } = this.createGmailTransporter();

    await transporter.verify();

    console.log("Gmail SMTP connection verified successfully");
  }
}

export default new EmailSubmissionService();
