import type { Locator, Page } from "playwright";

import type {
  BrowserApplicationContext,
  BrowserExecutionOutcome,
} from "backend/application-execution";

import type { ApplicationProvider } from "./application-provider.js";

const greenhouseHosts = new Set([
  "boards.greenhouse.io",
  "job-boards.greenhouse.io",
]);

const challengeText =
  /\b(captcha|verify you are human|prove you are human|one[- ]time password|two[- ]factor|multi[- ]factor|unusual traffic|security challenge|sign in to continue|log in to continue)\b/i;
const successText =
  /\b(thanks for applying|thank you for applying|application (?:has been|was) submitted|we(?:'ve| have) received your application|successfully submitted)\b/i;

const fieldMappings: {
  selectors: string[];
  label: RegExp;
  value: (context: BrowserApplicationContext) => string | null;
}[] = [
  {
    selectors: [
      'input[name="first_name"]',
      'input[name*="[first_name]"]',
      "input#first_name",
    ],
    label: /^(first name|given name)\s*\*?$/i,
    value: (context) => {
      const name = context.candidate.name?.trim();
      return name ? name.split(/\s+/)[0] : null;
    },
  },
  {
    selectors: [
      'input[name="last_name"]',
      'input[name*="[last_name]"]',
      "input#last_name",
    ],
    label: /^(last name|family name|surname)\s*\*?$/i,
    value: (context) => {
      const name = context.candidate.name?.trim();
      const parts = name ? name.split(/\s+/) : [];
      return parts.length > 1 ? parts.slice(1).join(" ") : null;
    },
  },
  {
    selectors: [
      'input[type="email"]',
      'input[name="email"]',
      'input[name*="[email]"]',
      "input#email",
    ],
    label: /^(email|email address|e-mail|e-mail address)\s*\*?$/i,
    value: (context) => context.candidate.email,
  },
  {
    selectors: [
      'input[type="tel"]',
      'input[name="phone"]',
      'input[name*="[phone]"]',
      "input#phone",
    ],
    label: /^(phone|phone number|mobile|mobile number|telephone)\s*\*?$/i,
    value: (context) => context.candidate.phone,
  },
  {
    selectors: [
      'input[name*="linkedin" i]',
      "input#linkedin",
      'input[autocomplete="url"][name*="linkedin" i]',
    ],
    label: /^linkedin(\s+(profile|url))?\s*\*?$/i,
    value: (context) => context.candidate.linkedIn,
  },
  {
    selectors: [
      'input[name*="portfolio" i]',
      'input[name*="website" i]',
      "input#portfolio",
      "input#website",
    ],
    label: /^(portfolio(\s+url)?|personal website|website(\s+url)?)\s*\*?$/i,
    value: (context) => context.candidate.portfolio,
  },
  {
    selectors: ['input[name*="github" i]', "input#github"],
    label: /^github(\s+(profile|url))?\s*\*?$/i,
    value: (context) => context.candidate.github,
  },
];

const firstVisible = async (
  page: Page,
  selectors: string[],
  label: RegExp,
) => {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if ((await locator.count()) > 0 && (await locator.isVisible())) {
      const fillable = await locator.evaluate(
        (element) =>
          element instanceof HTMLInputElement &&
          ["text", "email", "tel", "url", "search"].includes(element.type),
      );
      if (fillable) return locator;
    }
  }

  const labeled = page.getByLabel(label).first();
  if ((await labeled.count()) > 0 && (await labeled.isVisible())) {
    const fillable = await labeled.evaluate(
      (element) =>
        element instanceof HTMLInputElement &&
        ["text", "email", "tel", "url", "search"].includes(element.type),
    );
    if (fillable) return labeled;
  }

  return null;
};

const findResumeInput = async (page: Page) => {
  for (const selector of [
    'input[type="file"][name*="resume" i]',
    'input[type="file"][name*="cv" i]',
    'input[type="file"]#resume',
  ]) {
    const locator = page.locator(selector).first();
    if ((await locator.count()) > 0) return locator;
  }

  const labeled = page
    .getByLabel(/^(resume|curriculum vitae|cv)\s*\*?$/i)
    .first();
  return (await labeled.count()) > 0 ? labeled : null;
};

const visibleBodyText = async (page: Page) =>
  (await page.locator("body").innerText()).slice(0, 30_000);
const confirmationSelector =
  'h1, h2, [role="alert"], [role="status"], [data-automation*="confirmation" i], [class*="confirmation" i]';

const visibleConfirmationMessages = async (page: Page) =>
  page.locator(confirmationSelector).evaluateAll((elements) =>
    elements
      .filter((element) => element.getClientRects().length > 0)
      .map((element) => element.textContent?.trim() ?? "")
      .filter(Boolean),
  );

const normalizeIdentity = (value: string) =>
  value
    .toLowerCase()
    .replace(/[\[\]_.-]+/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const supportedAliases = [
  "first name",
  "given name",
  "last name",
  "family name",
  "surname",
  "email",
  "email address",
  "e mail",
  "e mail address",
  "phone",
  "phone number",
  "mobile",
  "mobile number",
  "telephone",
  "linkedin",
  "linkedin profile",
  "linkedin url",
  "linkedin profile url",
  "portfolio",
  "portfolio url",
  "personal website",
  "website",
  "website url",
  "github",
  "github profile",
  "github url",
  "resume",
  "cv",
  "curriculum vitae",
];

const isSupportedRequiredField = (field: {
  name: string;
  id: string;
  label: string;
  placeholder: string;
  associatedLabels: string[];
  tagName: string;
  type: string;
}) => {
  const nameParts = field.name
    .split(/[\[\]]/)
    .map(normalizeIdentity)
    .filter(Boolean);
  const identifiers = [field.id, ...nameParts].map(normalizeIdentity);
  const labels = [
    field.label,
    field.placeholder,
    ...field.associatedLabels,
  ].map(normalizeIdentity);
  const isResume = [...identifiers, ...labels].some((value) =>
    ["resume", "cv", "curriculum vitae"].includes(value),
  );
  const matchesKnownField = supportedAliases.some(
    (alias) => identifiers.includes(alias) || labels.includes(alias),
  );
  if (!matchesKnownField || field.tagName !== "INPUT") return false;
  if (isResume) return field.type === "file";

  return ["text", "email", "tel", "url", "search"].includes(field.type);
};

class GreenhouseProvider implements ApplicationProvider {
  supports(applicationUrl: string) {
    try {
      const url = new URL(applicationUrl);
      return (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        greenhouseHosts.has(url.hostname.toLowerCase())
      );
    } catch {
      return false;
    }
  }

  async execute(
    page: Page,
    context: BrowserApplicationContext,
    submissionEnabled: boolean,
  ): Promise<BrowserExecutionOutcome> {
    const body = await visibleBodyText(page);
    if (challengeText.test(body)) {
      return {
        status: "manual_review",
        message:
          "A CAPTCHA, authentication, or anti-bot challenge was detected. No challenge was bypassed; complete this application manually.",
      };
    }

    if ((await page.locator("form").count()) === 0) {
      return {
        status: "manual_review",
        message: "No supported Greenhouse application form was found.",
      };
    }

    for (const mapping of fieldMappings) {
      const value = mapping.value(context);
      if (!value) continue;

      const control = await firstVisible(page, mapping.selectors, mapping.label);
      if (control) await control.fill(value);
    }

    const resumeInput = await findResumeInput(page);

    if (resumeInput) {
      await resumeInput.setInputFiles({
        name: context.resume.fileName,
        mimeType: context.resume.mimeType,
        buffer: context.resume.buffer,
      });
    }

    const requiredControls = page.locator(
      'input[required], select[required], textarea[required], [aria-required="true"]',
    );
    const unsupported: string[] = [];
    const missing: string[] = [];

    for (let index = 0; index < (await requiredControls.count()); index += 1) {
      const control = requiredControls.nth(index);
      const fieldInfo = await control.evaluate((element) => {
        const field = element as HTMLElement & {
          name?: string;
          value?: string;
          labels?: NodeListOf<HTMLLabelElement> | null;
        };
        const name = field.getAttribute("name") ?? "";
        const id = field.id ?? "";
        const label = field.getAttribute("aria-label") ?? "";
        const placeholder = field.getAttribute("placeholder") ?? "";
        const associatedLabels = Array.from(field.labels ?? []).map((item) =>
          item.innerText.trim(),
        );
        const tagName = field.tagName;
        const type =
          field instanceof HTMLInputElement ? field.type.toLowerCase() : "";
        const value =
          field instanceof HTMLInputElement && field.type === "file"
            ? field.files?.length
              ? "file"
              : ""
            : field instanceof HTMLInputElement &&
                (field.type === "checkbox" || field.type === "radio")
              ? field.checked
                ? "checked"
                : ""
              : field instanceof HTMLInputElement ||
                field instanceof HTMLSelectElement ||
                field instanceof HTMLTextAreaElement
              ? String(field.value)
                : "";
        return {
          name,
          id,
          label,
          placeholder,
          associatedLabels,
          tagName,
          type,
          value,
        };
      });
      const description =
        fieldInfo.label ||
        fieldInfo.placeholder ||
        fieldInfo.associatedLabels.join(" / ") ||
        fieldInfo.name ||
        fieldInfo.id ||
        "unnamed required field";

      if (!isSupportedRequiredField(fieldInfo)) {
        unsupported.push(description);
      } else if (!fieldInfo.value) {
        missing.push(description);
      }
    }

    if (!resumeInput) missing.push("resume upload");

    const invalidFields = await page.locator(":invalid").count();
    if (unsupported.length > 0 || missing.length > 0 || invalidFields > 0) {
      const details = [
        unsupported.length > 0
          ? `Unsupported required fields: ${unsupported.join(", ")}.`
          : "",
        missing.length > 0
          ? `Required information is unavailable or not mapped: ${missing.join(", ")}.`
          : "",
        invalidFields > 0 ? "The form still has invalid required values." : "",
      ]
        .filter(Boolean)
        .join(" ");

      return {
        status: "manual_review",
        message: `${details} Review and complete the form manually; no application was submitted.`,
      };
    }

    const afterFillText = await visibleBodyText(page);
    if (challengeText.test(afterFillText)) {
      return {
        status: "manual_review",
        message:
          "A CAPTCHA, authentication, or anti-bot challenge appeared. No challenge was bypassed; complete this application manually.",
      };
    }

    if (!context.submissionAuthorized) {
      return {
        status: "awaiting_authorization",
        message:
          "The supported fields and original resume are ready. Review the application and explicitly authorize submission to continue.",
      };
    }

    if (!submissionEnabled) {
      return {
        status: "manual_review",
        message:
          "Browser submission is disabled by the worker configuration. The form was prepared but not submitted.",
      };
    }

    let submitButton: Locator | null = null;
    const button = page.getByRole("button", {
      name: /^(submit application|submit)$/i,
    }).first();
    if ((await button.count()) > 0 && (await button.isVisible())) {
      submitButton = button;
    } else {
      const inputButton = page.locator(
        'input[type="submit"][value*="submit" i]',
      ).first();
      if (
        (await inputButton.count()) > 0 &&
        (await inputButton.isVisible())
      ) {
        submitButton = inputButton;
      }
    }

    if (!submitButton) {
      return {
        status: "manual_review",
        message: "A supported submit control was not found; no application was submitted.",
      };
    }

    const beforeUrl = page.url();
    const beforeConfirmationMessages = await visibleConfirmationMessages(page);
    await submitButton.click();
    try {
      await page.waitForFunction(
        ({ oldUrl, oldMessages, selector, successPattern }) => {
          const success = new RegExp(successPattern, "i");
          const messages = Array.from(
            document.querySelectorAll(selector),
          ).filter((element) => element.getClientRects().length > 0);
          const messageTexts = messages.map(
            (element) => element.textContent?.trim() ?? "",
          );
          return (
            window.location.href !== oldUrl ||
            messageTexts.some(
              (message) =>
                success.test(message) && !oldMessages.includes(message),
            )
          );
        },
        {
          oldUrl: beforeUrl,
          oldMessages: beforeConfirmationMessages,
          selector: confirmationSelector,
          successPattern: successText.source,
        },
        { timeout: 5000 },
      );
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "TimeoutError") {
        throw error;
      }
    }

    const resultText = await visibleBodyText(page);

    if (challengeText.test(resultText)) {
      return {
        status: "manual_review",
        message:
          "A CAPTCHA, authentication, or anti-bot challenge appeared during submission. The application was not confirmed as submitted; verify the portal manually.",
      };
    }

    const afterConfirmationMessages = await visibleConfirmationMessages(page);
    const recognizableConfirmation = afterConfirmationMessages.some(
      (message) =>
        successText.test(message) &&
        (page.url() !== beforeUrl ||
          !beforeConfirmationMessages.includes(message)),
    );
    if (!recognizableConfirmation) {
      return {
        status: "manual_review",
        message:
          "The portal did not show a recognizable success confirmation. Verify the application status manually; it has not been marked submitted.",
      };
    }

    return {
      status: "submitted",
      message: "Greenhouse displayed a successful application confirmation.",
    };
  }
}

export default new GreenhouseProvider();
