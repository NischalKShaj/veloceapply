import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findOne: vi.fn(),
  create: vi.fn(),
  findOneAndUpdate: vi.fn(),
}));

vi.mock("../models/company-email-contact.model.js", () => ({
  default: {
    findOne: mocks.findOne,
    create: mocks.create,
    findOneAndUpdate: mocks.findOneAndUpdate,
  },
}));

import { CompanyEmailDiscoveryService } from "./company-email-discovery.service.js";

const USER_ID = "6b0408afc847f51faec9a00e";
const contactId = "6b0408afc847f51faec9a010";
const input = {
  companyName: "Acme",
  jobTitle: "Engineer",
  jobDescription: "Build reliable services.",
  jobLocation: "Toronto",
};

const response = (data: Record<string, unknown>) => JSON.stringify(data);
const validResult = {
  companyName: "Acme",
  officialWebsite: "https://acme.com",
  email: "careers@acme.com",
  emailType: "Careers",
  source: "https://acme.com/contact",
  confidence: "High",
  verified: true,
};

describe("CompanyEmailDiscoveryService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findOne.mockResolvedValue(null);
    mocks.create.mockImplementation(async (contact) => contact);
  });

  it("uses the highest-priority HR address when research returns one", async () => {
    const service = new CompanyEmailDiscoveryService(
      async (prompt) => {
        expect(prompt.indexOf("1. HR email")).toBeLessThan(
          prompt.indexOf("5. General company contact email"),
        );
        return response({
          ...validResult,
          email: "hr@acme.com",
          emailType: "HR",
        });
      },
    );

    const contact = await service.findOrDiscover(USER_ID, input);

    expect(contact).toMatchObject({
      email: "hr@acme.com",
      emailType: "HR",
      verificationStatus: "discovered",
      approvedAt: null,
    });
  });

  it("does not accept an ambiguous company match", async () => {
    const service = new CompanyEmailDiscoveryService(async () =>
      response({
        ...validResult,
        companyName: "Acme Holdings",
      }),
    );

    const contact = await service.findOrDiscover(USER_ID, input);

    expect(contact).toMatchObject({
      email: null,
      verificationStatus: "rejected",
    });
    expect(contact.discoveryMessage).toContain("ambiguous");
  });

  it("records not found when live research returns no address", async () => {
    const service = new CompanyEmailDiscoveryService(async () =>
      response({
        ...validResult,
        officialWebsite: null,
        email: null,
        emailType: null,
        source: null,
        confidence: null,
      }),
    );

    await expect(service.findOrDiscover(USER_ID, input)).resolves.toMatchObject({
      email: null,
      verificationStatus: "not_found",
    });
  });

  it("reuses a saved company contact without repeating research", async () => {
    const cached = {
      verificationStatus: "pending_verification",
      email: "careers@acme.com",
    };
    const research = vi.fn(async () => response(validResult));
    mocks.findOne.mockResolvedValueOnce(cached);
    const service = new CompanyEmailDiscoveryService(research);

    await expect(service.findOrDiscover(USER_ID, input)).resolves.toBe(cached);

    expect(research).not.toHaveBeenCalled();
  });

  it("keeps an AI-marked address unverified until user approval", async () => {
    const service = new CompanyEmailDiscoveryService(async () =>
      response(validResult),
    );

    const contact = await service.findOrDiscover(USER_ID, input);

    expect(contact.verificationStatus).toBe("discovered");
    expect(contact.approvedAt).toBeNull();
    expect(contact.email).toBe("careers@acme.com");
  });

  it("moves a discovered address to pending verification when prepared", async () => {
    mocks.findOneAndUpdate.mockResolvedValue({
      _id: contactId,
      verificationStatus: "pending_verification",
    });
    const service = new CompanyEmailDiscoveryService(async () =>
      response(validResult),
    );

    await expect(
      service.markPendingVerification(USER_ID, contactId),
    ).resolves.toMatchObject({
      verificationStatus: "pending_verification",
    });
  });

  it("rejects malformed or suspicious addresses", async () => {
    const service = new CompanyEmailDiscoveryService(async () =>
      response({ ...validResult, email: "career at acme" }),
    );

    await expect(service.findOrDiscover(USER_ID, input)).resolves.toMatchObject(
      {
        email: null,
        verificationStatus: "rejected",
      },
    );
  });

  it("rejects results without an official source URL", async () => {
    const service = new CompanyEmailDiscoveryService(async () =>
      response({ ...validResult, source: null }),
    );

    await expect(service.findOrDiscover(USER_ID, input)).resolves.toMatchObject(
      {
        email: null,
        verificationStatus: "rejected",
      },
    );
  });

  it("marks research unavailable instead of treating generated text as search", async () => {
    const service = new CompanyEmailDiscoveryService(async () => {
      throw new Error("No configured research provider");
    });

    await expect(service.findOrDiscover(USER_ID, input)).resolves.toMatchObject(
      {
        email: null,
        verificationStatus: "discovery_unavailable",
      },
    );
  });

  it("requires a user-scoped pending contact before marking it verified", async () => {
    const pending = {
      _id: contactId,
      userId: USER_ID,
      email: "careers@acme.com",
      officialWebsite: "https://acme.com",
      source: "https://acme.com/contact",
      verificationStatus: "pending_verification",
    };
    mocks.findOne.mockResolvedValue(pending);
    mocks.findOneAndUpdate.mockResolvedValue({
      ...pending,
      verificationStatus: "verified",
      approvedAt: new Date(),
    });
    const service = new CompanyEmailDiscoveryService(async () =>
      response(validResult),
    );

    const approved = await service.approve(USER_ID, contactId);

    expect(mocks.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: expect.anything(),
        userId: expect.anything(),
        verificationStatus: "pending_verification",
      }),
    );
    expect(approved?.verificationStatus).toBe("verified");
    expect(approved?.approvedAt).toBeInstanceOf(Date);
  });
});
