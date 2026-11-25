// file for orchestrating the automated applying

// importing the required modules
import ApplicationService from "./application.service.js";

class ApplicationOrchestratorService {
  async processApplication(userId: string, matchId: string) {
    try {
      // Prepare the application and retrieve the original resume.
      const application = await ApplicationService.prepareApplication(
        userId,
        matchId,
      );

      console.log(
        `Application prepared: ${application.job.company} - ${application.job.title}`,
      );

      // Submission will be handled by the submission service.
      // We will connect the actual submission methods next.

      return {
        success: true,
        message: "Application prepared successfully",
        job: application.job,
        match: application.match,
        resume: application.resume,
      };
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Application processing failed";

      console.error(`Application processing failed: ${message}`);

      return {
        success: false,
        message,
      };
    }
  }
}

export default new ApplicationOrchestratorService();
