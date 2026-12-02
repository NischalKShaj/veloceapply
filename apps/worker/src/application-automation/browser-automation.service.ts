import { chromium } from "playwright";

import type {
  BrowserApplicationContext,
  BrowserExecutionOutcome,
} from "backend/application-execution";

import type { ApplicationProvider } from "./application-provider.js";
import GreenhouseProvider from "./greenhouse.provider.js";

const NAVIGATION_TIMEOUT_MS = 30_000;

export class BrowserAutomationService {
  constructor(
    private readonly providers: ApplicationProvider[] = [GreenhouseProvider],
    private readonly submissionEnabled =
      process.env.GREENHOUSE_SUBMISSION_ENABLED === "true",
  ) {}

  get canSubmitApplications() {
    return this.submissionEnabled;
  }

  async execute(
    application: BrowserApplicationContext,
  ): Promise<BrowserExecutionOutcome> {
    const provider = this.providers.find((candidate) =>
      candidate.supports(application.applicationUrl),
    );

    if (!provider) {
      return {
        status: "manual_review",
        message:
          "This application portal is not supported. No browser navigation was attempted.",
      };
    }

    const browser = await chromium.launch({
      headless: true,
      timeout: NAVIGATION_TIMEOUT_MS,
    });

    let context: Awaited<ReturnType<typeof browser.newContext>> | undefined;
    try {
      context = await browser.newContext({
        acceptDownloads: false,
        serviceWorkers: "block",
      });
      const page = await context.newPage();
      page.setDefaultTimeout(NAVIGATION_TIMEOUT_MS);
      page.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);

      await page.route("**/*", async (route) => {
        const request = route.request();
        if (
          request.isNavigationRequest() &&
          request.frame() === page.mainFrame() &&
          !provider.supports(request.url())
        ) {
          await route.abort("blockedbyclient");
          return;
        }
        await route.continue();
      });

      await page.goto(application.applicationUrl, {
        waitUntil: "domcontentloaded",
        timeout: NAVIGATION_TIMEOUT_MS,
      });

      return await provider.execute(
        page,
        application,
        this.submissionEnabled,
      );
    } finally {
      try {
        await context?.close();
      } finally {
        await browser.close();
      }
    }
  }
}

export default new BrowserAutomationService();
