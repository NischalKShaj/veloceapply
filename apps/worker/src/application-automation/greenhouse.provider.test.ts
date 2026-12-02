import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";

import type {
  BrowserApplicationContext,
  BrowserExecutionOutcome,
} from "backend/application-execution";

import type { ApplicationProvider } from "./application-provider.js";
import { BrowserAutomationService } from "./browser-automation.service.js";
import GreenhouseProvider from "./greenhouse.provider.js";

const applicationForm = `<!doctype html>
<html><body>
  <form>
    <label for="first_name">First name</label>
    <input id="first_name" name="job_application[first_name]" required>
    <label for="last_name">Last name</label>
    <input id="last_name" name="job_application[last_name]" required>
    <label for="email">Email</label>
    <input id="email" name="job_application[email]" type="email" required>
    <label for="phone">Phone</label>
    <input id="phone" name="job_application[phone]" type="tel" required>
    <label for="linkedin">LinkedIn</label>
    <input id="linkedin" name="job_application[linkedin]">
    <label for="portfolio">Portfolio</label>
    <input id="portfolio" name="job_application[portfolio]">
    <label for="resume">Resume</label>
    <input id="resume" name="job_application[resume]" type="file" required>
    <button id="submit-application" type="button">Submit Application</button>
  </form>
  <p id="confirmation" role="status"></p>
  <script>
    document.querySelector("#submit-application").addEventListener("click", () => {
      if (location.pathname.endsWith("/ambiguous")) return;
      document.querySelector("#confirmation").textContent =
        "Thank you for applying";
    });
  </script>
</body></html>`;

const unsupportedForm = `<!doctype html>
<html><body>
  <form>
    <input name="job_application[first_name]" required>
    <input name="job_application[last_name]" required>
    <input name="job_application[email]" type="email" required>
    <input name="job_application[resume]" type="file" required>
    <textarea name="job_application[work_authorization]" required></textarea>
    <select name="job_application[answers_attributes][0][text_value]" required>
      <option value="yes" selected>Yes</option>
    </select>
    <input type="radio" name="job_application[answers_attributes][1][boolean_value]" value="yes" checked required>
    <input type="checkbox" name="job_application[answers_attributes][2][boolean_value]" checked required>
    <button type="button">Submit</button>
  </form>
</body></html>`;

const variationForm = `<!doctype html>
<html><body>
  <form>
    <label for="given">Given name</label>
    <input id="given" name="candidate_given" required>
    <label for="surname">Surname</label>
    <input id="surname" name="candidate_surname" required>
    <label for="contact">Email address</label>
    <input id="contact" name="contact_email" type="email" required>
    <label for="mobile">Mobile number</label>
    <input id="mobile" name="contact_number" type="tel" required>
    <label for="professional-profile">LinkedIn profile</label>
    <input id="professional-profile" name="profile_url">
    <label for="personal-site">Personal website</label>
    <input id="personal-site" name="site_url" type="url">
    <label for="cv">Curriculum vitae</label>
    <input id="cv" name="cv_file" type="file" required>
    <button id="submit-application" type="button">Submit Application</button>
  </form>
  <h1 id="confirmation" role="status"></h1>
  <script>
    document.querySelector("#submit-application").addEventListener("click", () => {
      document.querySelector("#confirmation").textContent = "Thank you for applying";
    });
  </script>
</body></html>`;

const ambiguousForm = applicationForm.replace(
  "</body>",
  '<p>We will show "Thank you for applying" after a successful submission.</p></body>',
);

const challengePage =
  "<!doctype html><html><body>Please verify you are human</body></html>";

let server: Server | undefined;

const startFixtureServer = async () => {
  server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    if (request.url === "/unsupported") {
      response.end(unsupportedForm);
    } else if (request.url === "/challenge") {
      response.end(challengePage);
    } else if (request.url === "/variations") {
      response.end(variationForm);
    } else if (request.url === "/ambiguous") {
      response.end(ambiguousForm);
    } else {
      response.end(applicationForm);
    }
  });

  await new Promise<void>((resolve, reject) => {
    server?.once("error", reject);
    server?.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
};

const createContext = (
  applicationUrl: string,
  submissionAuthorized = false,
): BrowserApplicationContext => ({
  applicationId: "controlled-test-application",
  applicationUrl,
  candidate: {
    name: "Alex Example",
    email: "alex@example.test",
    phone: "+1 555 0100",
    linkedIn: "https://linkedin.example/alex",
    portfolio: "https://alex.example",
    github: "https://github.example/alex",
  },
  resume: {
    fileName: "original-resume.pdf",
    mimeType: "application/pdf",
    sha256: "controlled-test-digest",
    buffer: Buffer.from("%PDF-1.7 controlled fixture"),
  },
  submissionAuthorized,
});

const makeTestProvider = (
  capture: (values: Record<string, string>) => void,
): ApplicationProvider => ({
  supports(applicationUrl: string) {
    try {
      return new URL(applicationUrl).hostname === "127.0.0.1";
    } catch {
      return false;
    }
  },
  async execute(page, context, submissionEnabled) {
    const outcome: BrowserExecutionOutcome = await GreenhouseProvider.execute(
      page,
      context,
      submissionEnabled,
    );
    const values = await page.evaluate(() => {
      const read = (selector: string) =>
        (document.querySelector(selector) as HTMLInputElement | null)?.value ??
        "";
      const resume = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement | null;
      return {
        firstName: read("#first_name, #given"),
        lastName: read("#last_name, #surname"),
        email: read("#email, #contact"),
        phone: read("#phone, #mobile"),
        linkedIn: read("#linkedin, #professional-profile"),
        portfolio: read("#portfolio, #personal-site"),
        resumeName: resume?.files?.[0]?.name ?? "",
        submitted:
          document.querySelector("#confirmation")?.textContent?.includes(
            "Thank you for applying",
          )
            ? "true"
            : "false",
      };
    });
    capture(values);
    return outcome;
  },
});

afterEach(async () => {
  if (!server) return;
  await new Promise<void>((resolve, reject) => {
    server?.close((error) => (error ? reject(error) : resolve()));
  });
  server = undefined;
});

describe("Greenhouse browser automation", () => {
  it("maps profile fields and original PDF, then submits only after authorization", async () => {
    const origin = await startFixtureServer();
    const snapshots: Record<string, string>[] = [];
    const provider = makeTestProvider((values) => snapshots.push(values));
    const browser = new BrowserAutomationService([provider], true);

    const prepared = await browser.execute(
      createContext(`${origin}/apply`, false),
    );
    expect(prepared.status).toBe("awaiting_authorization");
    expect(snapshots[0]).toMatchObject({
      firstName: "Alex",
      lastName: "Example",
      email: "alex@example.test",
      phone: "+1 555 0100",
      linkedIn: "https://linkedin.example/alex",
      portfolio: "https://alex.example",
      resumeName: "original-resume.pdf",
      submitted: "false",
    });

    const submitted = await browser.execute(
      createContext(`${origin}/apply`, true),
    );
    expect(submitted.status).toBe("submitted");
    expect(snapshots[1].submitted).toBe("true");
  });

  it("requires manual review for unsupported required questions", async () => {
    const origin = await startFixtureServer();
    const browser = new BrowserAutomationService(
      [makeTestProvider(() => {})],
      true,
    );

    const result = await browser.execute(
      createContext(`${origin}/unsupported`, true),
    );

    expect(result.status).toBe("manual_review");
    expect(result.message).toContain("work_authorization");
    expect(result.message).toContain("no application was submitted");
  });

  it("maps common label and field-name variations without answering custom questions", async () => {
    const origin = await startFixtureServer();
    const snapshots: Record<string, string>[] = [];
    const browser = new BrowserAutomationService(
      [makeTestProvider((values) => snapshots.push(values))],
      true,
    );

    const result = await browser.execute(
      createContext(`${origin}/variations`),
    );

    expect(result.status).toBe("awaiting_authorization");
    expect(snapshots[0]).toMatchObject({
      firstName: "Alex",
      lastName: "Example",
      email: "alex@example.test",
      phone: "+1 555 0100",
      linkedIn: "https://linkedin.example/alex",
      portfolio: "https://alex.example",
      resumeName: "original-resume.pdf",
    });
  });

  it("does not bypass anti-bot challenges", async () => {
    const origin = await startFixtureServer();
    const browser = new BrowserAutomationService(
      [makeTestProvider(() => {})],
      true,
    );

    const result = await browser.execute(
      createContext(`${origin}/challenge`, true),
    );

    expect(result.status).toBe("manual_review");
    expect(result.message).toContain("No challenge was bypassed");
  });

  it("keeps submission disabled when the worker gate is off", async () => {
    const origin = await startFixtureServer();
    const snapshots: Record<string, string>[] = [];
    const browser = new BrowserAutomationService(
      [makeTestProvider((values) => snapshots.push(values))],
      false,
    );

    const result = await browser.execute(
      createContext(`${origin}/apply`, true),
    );

    expect(result.status).toBe("manual_review");
    expect(result.message).toContain("disabled by the worker configuration");
    expect(snapshots[0].submitted).toBe("false");
  });

  it("does not treat generic success copy or a clicked button as submission confirmation", async () => {
    const origin = await startFixtureServer();
    const browser = new BrowserAutomationService(
      [makeTestProvider(() => {})],
      true,
    );

    const result = await browser.execute(
      createContext(`${origin}/ambiguous`, true),
    );

    expect(result.status).toBe("manual_review");
    expect(result.message).toContain(
      "did not show a recognizable success confirmation",
    );
  });
});
