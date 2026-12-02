import type { Page } from "playwright";

import type {
  BrowserApplicationContext,
  BrowserExecutionOutcome,
} from "backend/application-execution";

export interface ApplicationProvider {
  supports(applicationUrl: string): boolean;
  execute(
    page: Page,
    context: BrowserApplicationContext,
    submissionEnabled: boolean,
  ): Promise<BrowserExecutionOutcome>;
}
