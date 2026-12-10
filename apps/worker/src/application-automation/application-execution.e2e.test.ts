import { createServer } from "node:http";
import type { AddressInfo, Server } from "node:net";
import { createHash, randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Queue } from "bullmq";
import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import type {
  BrowserApplicationContext,
  BrowserExecutionOutcome,
} from "backend/application-execution";

import type { ApplicationProvider } from "./application-provider.js";
import { BrowserAutomationService } from "./browser-automation.service.js";
import GreenhouseProvider from "./greenhouse.provider.js";

const redisConnection = {
  host: "127.0.0.1",
  port: 6379,
  maxRetriesPerRequest: null,
};

const originalPdf = Buffer.from("%PDF-1.7 original test resume bytes");
const observations = new Map<
  string,
  {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    linkedIn: string;
    portfolio: string;
    resumeName: string;
    resumeMimeType: string;
    resumeBytes: number[];
    submitted: boolean;
  }[]
>();

const supportedForm = `<!doctype html>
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
      document.querySelector("#confirmation").textContent =
        location.pathname.endsWith("/no-confirmation")
          ? "Your application is being processed"
          : "Thank you for applying";
    });
  </script>
</body></html>`;

const unsupportedForm = supportedForm.replace(
  '<button id="submit-application"',
  '<label for="work_auth">Work authorization</label><textarea id="work_auth" name="job_application[work_authorization]" required></textarea><button id="submit-application"',
);
const challengePage =
  "<!doctype html><html><body>Please verify you are human</body></html>";

let mongoServer: MongoMemoryServer | undefined;
let fixtureServer: Server | undefined;
let fixtureOrigin = "";
type ExecutionServiceConstructor =
  (typeof import("backend/application-execution"))["ApplicationExecutionService"];
type ExecutionWorkerConstructor =
  (typeof import("../workers/application-execution.worker.js"))["ApplicationExecutionWorkerService"];
type SubmissionServiceConstructor =
  (typeof import("backend/application-submission"))["ApplicationSubmissionService"];
type ExecutionServiceInstance =
  (typeof import("backend/application-execution"))["applicationExecutionService"];
type JobIngestionServiceInstance =
  (typeof import("backend/job-ingestion"))["jobIngestionService"];
type JobMatchingPipelineInstance =
  (typeof import("backend/job-matching-pipeline"))["jobMatchingPipelineService"];
let ExecutionService: ExecutionServiceConstructor | undefined;
let defaultExecutionService: ExecutionServiceInstance | undefined;
let ExecutionWorker: ExecutionWorkerConstructor | undefined;
let SubmissionService: SubmissionServiceConstructor | undefined;
let JobIngestionService: JobIngestionServiceInstance | undefined;
let JobMatchingPipeline: JobMatchingPipelineInstance | undefined;
const resources: {
  queueName: string;
  queue: Queue;
  worker: InstanceType<ExecutionWorkerConstructor>;
}[] = [];
const previousEnvironment: Record<string, string | undefined> = {};

const fixtureProvider: ApplicationProvider = {
  supports(applicationUrl: string) {
    try {
      const url = new URL(applicationUrl);
      return (
        url.protocol === "http:" &&
        url.hostname === "127.0.0.1" &&
        url.pathname.startsWith("/fixture/")
      );
    } catch {
      return false;
    }
  },
  async execute(
    page,
    context: BrowserApplicationContext,
    submissionEnabled,
  ): Promise<BrowserExecutionOutcome> {
    const outcome = await GreenhouseProvider.execute(
      page,
      context,
      submissionEnabled,
    );
    const observation = await page.evaluate(async () => {
      const read = (selector: string) =>
        (document.querySelector(selector) as HTMLInputElement | null)?.value ??
        "";
      const resume = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement | null;
      const file = resume?.files?.[0];
      return {
        firstName: read("#first_name"),
        lastName: read("#last_name"),
        email: read("#email"),
        phone: read("#phone"),
        linkedIn: read("#linkedin"),
        portfolio: read("#portfolio"),
        resumeName: file?.name ?? "",
        resumeMimeType: file?.type ?? "",
        resumeBytes: file
          ? Array.from(new Uint8Array(await file.arrayBuffer()))
          : [],
        submitted:
          document
            .querySelector("#confirmation")
            ?.textContent?.includes("Thank you for applying") ?? false,
      };
    });
    const stored = observations.get(context.applicationId) ?? [];
    stored.push(observation);
    observations.set(context.applicationId, stored);

    if (
      new URL(context.applicationUrl).pathname.endsWith("/interrupt") &&
      outcome.status === "submitted"
    ) {
      throw new Error("Controlled interruption after portal confirmation");
    }

    return outcome;
  },
};

const delay = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const applicationModel = () => mongoose.model("Application");
const jobModel = () => mongoose.model("Job");
const resumeProfileModel = () => mongoose.model("ResumeProfile");
const preferencesModel = () => mongoose.model("CandidatePreferences");
const userJobMatchModel = () => mongoose.model("UserJobMatch");
const userModel = () => mongoose.model("User");

const waitForApplication = async (
  applicationId: string,
  predicate: (application: any) => boolean,
) => {
  const startedAt = Date.now();
  while (Date.now() - startedAt < 20_000) {
    const application = await applicationModel().findById(applicationId);
    if (application && predicate(application)) return application;
    await delay(50);
  }
  throw new Error(`Timed out waiting for application ${applicationId}`);
};

const createApplication = async (
  fixturePath: string,
  submissionService: InstanceType<SubmissionServiceConstructor>,
  prepareThroughSubmissionService = true,
  autoSubmitEnabled = false,
) => {
  const userId = new mongoose.Types.ObjectId();
  await userModel().create({
    _id: userId,
    name: "Alex Example",
    email: `${userId.toString()}@example.test`,
    password: "controlled-test-password",
    autoSubmitEnabled,
  });
  const externalId = randomUUID();
  const jobUrl = `${fixtureOrigin}/fixture/${fixturePath}`;
  const ingestionResult = await JobIngestionService!.saveJobs([
    {
      title: "Backend Developer",
      company: "Local Fixture Company",
      description: "Controlled local test form",
      location: ["Remote"],
      workMode: ["remote"],
      employmentType: "full-time",
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      requiredSkills: ["Node.js"],
      preferredSkills: [],
      experienceMin: null,
      experienceMax: null,
      source: "integration-test",
      externalId,
      applicationUrl: jobUrl,
      applicationEmail: null,
      postedAt: null,
    },
  ]);
  if (ingestionResult.failed !== 0 || ingestionResult.inserted !== 1) {
    throw new Error("Controlled job discovery ingestion did not insert one job.");
  }

  const job = await jobModel().findOne({ source: "integration-test", externalId });
  if (!job) throw new Error("Ingested controlled job was not persisted.");

  await resumeProfileModel().create({
    userId,
    originalResume: {
      fileName: "original-resume.pdf",
      mimeType: "application/pdf",
      fileSize: originalPdf.length,
      sha256: createHash("sha256").update(originalPdf).digest("hex"),
      storageProvider: "cloudinary",
      cloudinaryPublicId: `test/${userId.toString()}`,
      resourceType: "raw",
    },
    personalInfo: {
      name: "Alex Example",
      email: "alex@example.test",
      phone: "+1 555 0100",
      linkedIn: "https://linkedin.example/alex",
      github: "https://github.example/alex",
      portfolio: "https://alex.example",
      location: null,
    },
    skills: ["Node.js"],
  });
  await preferencesModel().create({
    userId,
    targetRoles: ["Backend Developer"],
    preferredLocations: ["Remote"],
    workMode: ["remote"],
    minSalaryLpa: 0,
    experienceYears: 2,
    mandatorySkills: ["Node.js"],
    preferredSkills: [],
    minMatchScore: 75,
    dailyApplicationLimit: 5,
    isActive: true,
  });
  const matchingResult =
    await JobMatchingPipeline!.matchJobsForUser(userId.toString());
  if (
    matchingResult.failed !== 0 ||
    !matchingResult.processedJobIds.includes(job._id.toString())
  ) {
    throw new Error("Controlled job matching did not process the discovered job.");
  }
  const match = await userJobMatchModel().findOne({
    userId,
    jobId: job._id,
  });
  if (!match?.isQualified) {
    throw new Error("The controlled job was not qualified for the test profile.");
  }

  if (prepareThroughSubmissionService) {
    const result = await submissionService.submitApplication(
      userId.toString(),
      match._id.toString(),
      autoSubmitEnabled ? { source: "automation" } : undefined,
    );
    return {
      id: result.applicationId.toString(),
      userId: userId.toString(),
      jobId: job._id.toString(),
    };
  }

  const resume = await resumeProfileModel().findOne({ userId });
  const application = await applicationModel().create({
    userId,
    jobId: job._id,
    matchId: match._id,
    resumeProfileId: resume!._id,
    jobSnapshot: {
      title: job.title,
      company: job.company,
      description: job.description,
      applicationUrl: job.applicationUrl,
      source: job.source,
      externalId: job.externalId,
      applicationEmail: null,
    },
    method: "external_portal",
    result: "prepared",
    resultMessage: "Application prepared for external portal submission.",
  });
  return {
    id: application._id.toString(),
    userId: userId.toString(),
    jobId: job._id.toString(),
  };
};

const startWorker = async (
  submissionEnabled: boolean,
  queueName = `application-execution-e2e-${randomUUID()}`,
) => {
  if (!ExecutionService || !ExecutionWorker || !SubmissionService) {
    throw new Error("Integration test modules were not initialized.");
  }

  const queue = new Queue(queueName, {
    connection: redisConnection,
    defaultJobOptions: {
      attempts: 1,
      removeOnComplete: true,
      removeOnFail: true,
    },
  });
  const downloadCalls: { publicId: string; fileName: string }[] = [];
  const executionService = new ExecutionService(queue, async (publicId, fileName) => {
    downloadCalls.push({ publicId, fileName });
    return Buffer.from(originalPdf);
  });
  const submissionService = new SubmissionService(
    executionService,
  );
  const browserAutomation = new BrowserAutomationService(
    [fixtureProvider],
    submissionEnabled,
  );
  const worker = new ExecutionWorker!(
    queueName,
    redisConnection,
    executionService,
    browserAutomation,
  );
  resources.push({ queueName, queue, worker });
  worker.start();
  return {
    queueName,
    queue,
    worker,
    executionService,
    submissionService,
    downloadCalls,
  };
};

beforeAll(async () => {
  for (const key of [
    "REDIS_URL",
    "CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET",
    "GREENHOUSE_SUBMISSION_ENABLED",
  ]) {
    previousEnvironment[key] = process.env[key];
  }
  process.env.REDIS_URL = "redis://127.0.0.1:6379";
  process.env.CLOUD_NAME = "integration-test";
  process.env.CLOUDINARY_API_KEY = "integration-test";
  process.env.CLOUDINARY_API_SECRET = "integration-test";
  process.env.GREENHOUSE_SUBMISSION_ENABLED = "false";

  mongoServer = await MongoMemoryServer.create({
    binary: { version: "7.0.14" },
  });
  await mongoose.connect(mongoServer.getUri());

  const [
    serviceModule,
    workerModule,
    submissionModule,
    ingestionModule,
    matchingModule,
  ] = await Promise.all([
    import("backend/application-execution"),
    import("../workers/application-execution.worker.js"),
    import("backend/application-submission"),
    import("backend/job-ingestion"),
    import("backend/job-matching-pipeline"),
  ]);
  ExecutionService = serviceModule.ApplicationExecutionService;
  defaultExecutionService = serviceModule.applicationExecutionService;
  ExecutionWorker = workerModule.ApplicationExecutionWorkerService;
  SubmissionService = submissionModule.ApplicationSubmissionService;
  JobIngestionService = ingestionModule.jobIngestionService;
  JobMatchingPipeline = matchingModule.jobMatchingPipelineService;

  fixtureServer = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    if (request.url === "/fixture/unsupported") {
      response.end(unsupportedForm);
    } else if (request.url === "/fixture/challenge") {
      response.end(challengePage);
    } else {
      response.end(supportedForm);
    }
  });
  await new Promise<void>((resolve, reject) => {
    fixtureServer?.once("error", reject);
    fixtureServer?.listen(0, "127.0.0.1", resolve);
  });
  fixtureOrigin = `http://127.0.0.1:${(
    fixtureServer.address() as AddressInfo
  ).port}`;
});

afterEach(async () => {
  process.env.GREENHOUSE_SUBMISSION_ENABLED = "false";
  observations.clear();
  for (const resource of resources.splice(0).reverse()) {
    await resource.worker.stop();
    const cleanupQueue = new Queue(resource.queueName, {
      connection: redisConnection,
    });
    await cleanupQueue.obliterate({ force: true });
    await cleanupQueue.close();
  }
  await applicationModel().deleteMany({});
  await jobModel().deleteMany({});
  await resumeProfileModel().deleteMany({});
  await preferencesModel().deleteMany({});
  await userJobMatchModel().deleteMany({});
  await userModel().deleteMany({});
});

afterAll(async () => {
  if (fixtureServer) {
    await new Promise<void>((resolve, reject) => {
      fixtureServer?.close((error) => (error ? reject(error) : resolve()));
    });
  }
  await defaultExecutionService?.close();
  await mongoose.disconnect();
  await mongoServer?.stop();
  for (const [key, value] of Object.entries(previousEnvironment)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("application execution queue-to-worker integration", () => {
  it("prepares, queues, populates the form, attaches the original PDF, then submits only after both gates and authorization", async () => {
    const { executionService, downloadCalls, submissionService } =
      await startWorker(true);
    const application = await createApplication("apply", submissionService);

    expect(
      await executionService.enqueuePreparedApplication(application.id),
    ).toEqual({ status: "not_queued" });

    const prepared = await waitForApplication(
      application.id,
      (record) => record.browserExecutionStatus === "awaiting_authorization",
    );
    expect(prepared.result).toBe("prepared");
    expect(observations.get(application.id)).toHaveLength(1);
    expect(observations.get(application.id)?.[0]).toMatchObject({
      firstName: "Alex",
      lastName: "Example",
      email: "alex@example.test",
      phone: "+1 555 0100",
      linkedIn: "https://linkedin.example/alex",
      portfolio: "https://alex.example",
      resumeName: "original-resume.pdf",
      resumeMimeType: "application/pdf",
      resumeBytes: Array.from(originalPdf),
      submitted: false,
    });
    expect(downloadCalls).toEqual([
      {
        publicId: expect.stringContaining(application.userId),
        fileName: "original-resume.pdf",
      },
    ]);

    expect(
      await executionService.authorizeAndQueue(
        application.userId,
        application.id,
      ),
    ).toEqual({ status: "disabled" });

    process.env.GREENHOUSE_SUBMISSION_ENABLED = "true";
    await expect(
      executionService.authorizeAndQueue(application.userId, application.id),
    ).resolves.toMatchObject({ status: "queued" });

    const submitted = await waitForApplication(
      application.id,
      (record) => record.browserExecutionStatus === "submitted",
    );
    expect(submitted.result).toBe("submitted");
    expect(submitted.submittedAt).toBeInstanceOf(Date);
    expect(observations.get(application.id)).toHaveLength(2);
    expect(observations.get(application.id)?.[1].submitted).toBe(true);
    expect(
      await executionService.authorizeAndQueue(
        application.userId,
        application.id,
      ),
    ).toMatchObject({ status: "conflict" });
  }, 60_000);

  it("keeps browser submission awaiting explicit manual authorization even when autoSubmitEnabled and gate are enabled", async () => {
    process.env.GREENHOUSE_SUBMISSION_ENABLED = "true";
    const { executionService, submissionService } = await startWorker(true);
    const application = await createApplication(
      "apply",
      submissionService,
      true,
      true,
    );

    const prepared = await waitForApplication(
      application.id,
      (record) => record.browserExecutionStatus === "awaiting_authorization",
    );

    expect(prepared.result).toBe("prepared");
    expect(prepared.authorizationSource).toBeNull();
    expect(prepared.externalSubmissionAuthorizedAt).toBeNull();
    expect(observations.get(application.id)).toHaveLength(1);
    expect(observations.get(application.id)?.[0].submitted).toBe(false);

    await expect(
      executionService.authorizeAndQueue(application.userId, application.id),
    ).resolves.toMatchObject({ status: "queued" });

    const submitted = await waitForApplication(
      application.id,
      (record) => record.browserExecutionStatus === "submitted",
    );
    expect(submitted.result).toBe("submitted");
    expect(submitted.authorizationSource).toBe("manual");
    expect(observations.get(application.id)).toHaveLength(2);
    expect(observations.get(application.id)?.[1].submitted).toBe(true);
  }, 60_000);

  it("persists manual review for unsupported required questions and challenges", async () => {
    const { submissionService } = await startWorker(true);
    const unsupported = await createApplication(
      "unsupported",
      submissionService,
    );
    const challenge = await createApplication("challenge", submissionService);

    const unsupportedResult = await waitForApplication(
      unsupported.id,
      (record) => record.browserExecutionStatus === "manual_review",
    );
    const challengeResult = await waitForApplication(
      challenge.id,
      (record) => record.browserExecutionStatus === "manual_review",
    );

    expect(unsupportedResult.result).toBe("prepared");
    expect(unsupportedResult.browserExecutionMessage).toContain(
      "Work authorization",
    );
    expect(challengeResult.result).toBe("prepared");
    expect(challengeResult.browserExecutionMessage).toContain(
      "No challenge was bypassed",
    );
    expect(observations.get(unsupported.id)?.[0].submitted).toBe(false);
    expect(observations.get(challenge.id)?.[0].submitted).toBe(false);
  }, 60_000);

  it("keeps the application prepared when confirmation is absent or execution is interrupted after a portal confirmation", async () => {
    const { executionService, submissionService } = await startWorker(true);
    const noConfirmation = await createApplication(
      "no-confirmation",
      submissionService,
    );
    const interrupted = await createApplication("interrupt", submissionService);
    await waitForApplication(
      noConfirmation.id,
      (record) => record.browserExecutionStatus === "awaiting_authorization",
    );
    await waitForApplication(
      interrupted.id,
      (record) => record.browserExecutionStatus === "awaiting_authorization",
    );

    process.env.GREENHOUSE_SUBMISSION_ENABLED = "true";
    await executionService.authorizeAndQueue(
      noConfirmation.userId,
      noConfirmation.id,
    );
    await executionService.authorizeAndQueue(
      interrupted.userId,
      interrupted.id,
    );

    const unconfirmed = await waitForApplication(
      noConfirmation.id,
      (record) => record.browserExecutionStatus === "manual_review",
    );
    const uncertain = await waitForApplication(
      interrupted.id,
      (record) => record.browserExecutionStatus === "manual_review",
    );

    expect(unconfirmed.result).toBe("prepared");
    expect(unconfirmed.browserExecutionMessage).toContain(
      "did not show a recognizable success confirmation",
    );
    expect(uncertain.result).toBe("prepared");
    expect(uncertain.browserExecutionMessage).toContain(
      "portal outcome is uncertain",
    );
    expect(observations.get(noConfirmation.id)?.[1].submitted).toBe(false);
    expect(observations.get(interrupted.id)?.[1].submitted).toBe(true);
  }, 60_000);

  it("does not submit with the worker gate disabled and safely recovers interrupted queue states", async () => {
    const { queue, worker, executionService, submissionService } =
      await startWorker(false);
    const gateDisabled = await createApplication(
      "apply",
      submissionService,
      true,
      true,
    );
    const awaitingAuthorization = await waitForApplication(
      gateDisabled.id,
      (record) => record.browserExecutionStatus === "awaiting_authorization",
    );
    expect(awaitingAuthorization.authorizationSource).toBeNull();
    expect(awaitingAuthorization.externalSubmissionAuthorizedAt).toBeNull();
    process.env.GREENHOUSE_SUBMISSION_ENABLED = "true";
    await executionService.authorizeAndQueue(
      gateDisabled.userId,
      gateDisabled.id,
    );
    const gateResult = await waitForApplication(
      gateDisabled.id,
      (record) => record.browserExecutionStatus === "manual_review",
    );
    expect(gateResult.result).toBe("prepared");
    expect(gateResult.browserExecutionMessage).toContain(
      "disabled by the worker configuration",
    );
    expect(observations.get(gateDisabled.id)?.[1].submitted).toBe(false);

    const interruptedPreparation = await createApplication(
      "apply",
      submissionService,
      false,
    );
    await applicationModel().updateOne(
      { _id: interruptedPreparation.id },
      {
        $set: {
          browserExecutionStatus: "running",
          browserExecutionStartedAt: new Date(Date.now() - 240_000),
        },
      },
    );
    const queueName = queue.name;
    await worker.stop();
    const preparationRecoveryQueue = new Queue(queueName, {
      connection: redisConnection,
    });
    await preparationRecoveryQueue.add(
      "execute-application",
      { applicationId: interruptedPreparation.id },
      { jobId: `${interruptedPreparation.id}-stale-preparation` },
    );
    await preparationRecoveryQueue.close();
    const restartedWorker = await startWorker(true, queueName);
    const recovered = await waitForApplication(
      interruptedPreparation.id,
      (record) => record.browserExecutionStatus === "awaiting_authorization",
    );
    expect(recovered.result).toBe("prepared");
    expect(observations.get(interruptedPreparation.id)).toHaveLength(1);

    const interruptedAuthorized = await createApplication(
      "apply",
      restartedWorker.submissionService,
      false,
    );
    await applicationModel().updateOne(
      { _id: interruptedAuthorized.id },
      {
        $set: {
          browserExecutionStatus: "running",
          browserExecutionStartedAt: new Date(Date.now() - 240_000),
          externalSubmissionAuthorizedAt: new Date(Date.now() - 240_000),
        },
      },
    );
    await restartedWorker.worker.stop();
    const authorizedRecoveryQueue = new Queue(queueName, {
      connection: redisConnection,
    });
    await authorizedRecoveryQueue.add(
      "execute-application",
      { applicationId: interruptedAuthorized.id },
      { jobId: `${interruptedAuthorized.id}-stale-authorized` },
    );
    await authorizedRecoveryQueue.close();
    await startWorker(true, queueName);
    const uncertain = await waitForApplication(
      interruptedAuthorized.id,
      (record) => record.browserExecutionStatus === "manual_review",
    );
    expect(uncertain.result).toBe("prepared");
    expect(uncertain.browserExecutionMessage).toContain(
      "No retry was attempted",
    );
    expect(observations.has(interruptedAuthorized.id)).toBe(false);
  }, 60_000);
});
