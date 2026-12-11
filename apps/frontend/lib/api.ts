import type {
  ApplicationMethod,
  ApplicationResult as ApplicationStatus,
  BrowserExecutionStatus,
  CandidatePreferencesData as CandidatePreferences,
  DiscoveryRunStatus,
  DiscoverySourceSummary,
  JobMatchBreakdown,
  MatchClassification,
  UserSummary,
  WorkMode,
} from "shared-types";

export type {
  ApplicationMethod,
  ApplicationStatus,
  BrowserExecutionStatus,
  CandidatePreferences,
  DiscoveryRunStatus,
  DiscoverySourceSummary,
  JobMatchBreakdown,
  MatchClassification,
  UserSummary,
  WorkMode,
};

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ??
  "http://localhost:5000";
const SESSION_CHANGE_EVENT = "veloceapply:session-change";

export interface ApiEnvelope<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface UserProfile extends UserSummary {
  id: string;
}

export interface LoginResult {
  token: string;
  user: UserSummary;
}

export interface ResumeProfile {
  personalInfo: {
    name: string | null;
    email: string | null;
    phone: string | null;
    location: string | null;
    linkedIn: string | null;
    github: string | null;
    portfolio: string | null;
  };
  professionalSummary: string | null;
  skills: string[];
  experience: {
    company: string;
    designation: string;
    employmentType: string | null;
    location: string | null;
    startDate: string | null;
    endDate: string | null;
    responsibilities: string[];
  }[];
  education: {
    institution: string;
    degree: string;
    fieldOfStudy: string | null;
    startDate: string | null;
    endDate: string | null;
    grade: string | null;
  }[];
  projects: {
    name: string;
    description: string;
    technologies: string[];
    url: string | null;
  }[];
  certifications: {
    name: string;
    issuer: string | null;
    issueDate: string | null;
  }[];
  languages: string[];
  originalResume: {
    fileName: string;
    mimeType: string;
    fileSize: number;
  };
}

export interface JobListing {
  jobId: string;
  title: string;
  company: string;
  description: string;
  location: string[];
  workMode: WorkMode[];
  employmentType: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  requiredSkills: string[];
  preferredSkills: string[];
  applicationUrl: string;
  source?: string;
  addedAt: string | null;
  postedAt: string | null;
  matchScore: number;
  isQualified: boolean;
  classification?: MatchClassification;
  reasons?: string[];
  isRejected?: boolean;
  rejectedAt?: string | null;
  matchedRequiredSkills: string[];
  missingRequiredSkills: string[];
  missingPreferredSkills: string[];
  missingCandidateMandatorySkills: string[];
  matchedPreferredSkills: string[];
  application: {
    id: string;
    status: ApplicationStatus;
    method: ApplicationMethod;
    resultMessage: string | null;
    createdAt: string;
  } | null;
}

export interface JobDetails extends JobListing {
  experienceMin: number | null;
  experienceMax: number | null;
  breakdown: JobMatchBreakdown;
}

export interface ApplicationListing {
  id: string;
  company: string;
  jobTitle: string;
  addedAt: string | null;
  matchScore: number | null;
  method: ApplicationMethod;
  status: ApplicationStatus;
  browserExecutionStatus: BrowserExecutionStatus;
  browserExecutionMessage: string | null;
  applicationUrl: string;
  resultMessage: string | null;
  submittedAt: string | null;
}

export interface ApplicationDetails extends ApplicationListing {
  jobDescription: string;
  source: string;
  externalId: string;
  officialWebsite?: string | null;
  applicationEmail: string | null;
  applicationEmailType: string | null;
  applicationEmailSource: string | null;
  applicationEmailVerificationStatus: string | null;
  applicationEmailDiscoveredAt: string | null;
  applicationEmailApprovedAt: string | null;
  applicationEmailVerified: boolean;
  hasDiscoveredEmailContact: boolean;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface DiscoveryRunSummary {
  status: DiscoveryRunStatus;
  startedAt: string;
  finishedAt: string | null;
  totalFound: number;
  totalInserted: number;
  totalUpdated: number;
  jobsMatched: number;
  applicationsPrepared: number;
  errorMessage: string | null;
  sources: DiscoverySourceSummary[];
}

export interface DashboardSummary {
  jobs: {
    discovered: number;
    discoveredToday: number;
    matching: number;
    needsReview: number;
    notQualified: number;
    rejected?: number;
  };
  applications: {
    total: number;
    inProgress: number;
    submitted: number;
    prepared: number;
    awaitingApproval: number;
    rejected?: number;
    failed: number;
    today: number;
    dailyLimit: number;
  };
  automation: {
    isActive: boolean;
    intervalMinutes: number;
    nextRunAt: string | null;
    lastRun: DiscoveryRunSummary | null;
  };
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const readErrorMessage = (payload: unknown, fallback: string) => {
  if (!payload || typeof payload !== "object") return fallback;

  const body = payload as {
    message?: unknown;
    error?: unknown;
    errors?: {
      formErrors?: unknown;
      fieldErrors?: Record<string, unknown>;
    };
  };
  const validation = (body.errors ?? body.error) as
    | {
        formErrors?: unknown;
        fieldErrors?: Record<string, unknown>;
      }
    | undefined;

  const validationMessages = [
    ...(Array.isArray(validation?.formErrors)
      ? validation.formErrors.filter(
          (item): item is string => typeof item === "string",
        )
      : []),
    ...Object.values(validation?.fieldErrors ?? {}).flatMap((value) =>
      Array.isArray(value)
        ? value.filter((item): item is string => typeof item === "string")
        : [],
    ),
  ];

  const message = typeof body.message === "string" ? body.message : fallback;

  return validationMessages.length
    ? `${message}: ${validationMessages.join(", ")}`
    : message;
};

const getToken = () =>
  typeof window === "undefined"
    ? null
    : window.sessionStorage.getItem("veloceapply_token");

const handleUnauthorized = (token: string | null) => {
  if (token && typeof window !== "undefined") {
    clearSession();
  }
};

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  const isFormData =
    typeof FormData !== "undefined" && init.body instanceof FormData;

  if (!isFormData && init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  if (response.status === 401) handleUnauthorized(token);

  const payload = (await response.json().catch(() => null)) as
    | ApiEnvelope<T>
    | { message?: unknown; errors?: ApiEnvelope<T>["data"] }
    | null;

  if (!response.ok) {
    throw new ApiError(
      readErrorMessage(payload, "The request could not be completed"),
      response.status,
    );
  }

  if (!payload || !("data" in payload)) {
    throw new ApiError(
      "The server returned an invalid response",
      response.status,
    );
  }

  return payload.data;
}

export async function apiBlob(path: string): Promise<Blob> {
  const token = getToken();
  const headers = new Headers();

  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_BASE_URL}${path}`, { headers });

  if (response.status === 401) handleUnauthorized(token);

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ApiError(
      readErrorMessage(payload, "The file could not be downloaded"),
      response.status,
    );
  }

  return response.blob();
}

export function saveSession(result: LoginResult) {
  window.sessionStorage.setItem("veloceapply_token", result.token);
  window.sessionStorage.setItem(
    "veloceapply_user",
    JSON.stringify(result.user),
  );
  window.dispatchEvent(new Event(SESSION_CHANGE_EVENT));
}

export function getSessionToken() {
  return getToken();
}

export function getSessionSnapshot() {
  if (typeof window === "undefined") return null;

  return JSON.stringify([
    getToken(),
    window.sessionStorage.getItem("veloceapply_user"),
  ]);
}

export function subscribeToSession(callback: () => void) {
  if (typeof window === "undefined") return () => {};

  window.addEventListener(SESSION_CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);

  return () => {
    window.removeEventListener(SESSION_CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getSessionUser(): UserSummary | null {
  const storedUser = window.sessionStorage.getItem("veloceapply_user");
  if (!storedUser) return null;

  try {
    return JSON.parse(storedUser) as UserSummary;
  } catch {
    window.sessionStorage.removeItem("veloceapply_user");
    return null;
  }
}

export async function login(email: string, password: string) {
  return apiRequest<LoginResult>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function register(name: string, email: string, password: string) {
  return apiRequest<UserSummary>("/auth/register", {
    method: "POST",
    body: JSON.stringify({ name, email, password }),
  });
}

export function getUserProfile() {
  return apiRequest<UserProfile>("/users/me");
}

export function updateUserProfile(
  profile: Pick<UserSummary, "name" | "email">,
) {
  return apiRequest<UserProfile>("/users/me", {
    method: "PATCH",
    body: JSON.stringify(profile),
  });
}

export function updateSessionUser(user: UserSummary) {
  window.sessionStorage.setItem("veloceapply_user", JSON.stringify(user));
  window.dispatchEvent(new Event(SESSION_CHANGE_EVENT));
}

export function getDashboard() {
  return apiRequest<DashboardSummary>("/dashboard");
}

export function getJobs(query: URLSearchParams) {
  const search = query.toString();
  return apiRequest<PaginatedResult<JobListing>>(
    `/jobs${search ? `?${search}` : ""}`,
  );
}

export function getJobDetails(jobId: string) {
  return apiRequest<JobDetails>(`/jobs/${encodeURIComponent(jobId)}`);
}

export function rejectJob(jobId: string) {
  return apiRequest<{
    jobId: string;
    isRejected: boolean;
    rejectedAt: string | null;
  }>(`/jobs/${encodeURIComponent(jobId)}/reject`, {
    method: "PATCH",
  });
}

export function restoreJob(jobId: string) {
  return apiRequest<{
    jobId: string;
    isRejected: boolean;
    rejectedAt: null;
  }>(`/jobs/${encodeURIComponent(jobId)}/restore`, {
    method: "PATCH",
  });
}

export function prepareJobApplication(jobId: string) {
  return apiRequest<{
    jobId: string;
    applicationId: string | null;
  }>(`/jobs/${encodeURIComponent(jobId)}/prepare`, {
    method: "POST",
  });
}

export function getApplications(query: URLSearchParams) {
  const search = query.toString();
  return apiRequest<PaginatedResult<ApplicationListing>>(
    `/applications${search ? `?${search}` : ""}`,
  );
}

export function getApplicationDetails(applicationId: string) {
  return apiRequest<ApplicationDetails>(
    `/applications/${encodeURIComponent(applicationId)}`,
  );
}

export function markApplicationSubmitted(applicationId: string) {
  return apiRequest<{
    id: string;
    status: ApplicationStatus;
    submittedAt: string;
  }>(`/applications/${encodeURIComponent(applicationId)}/submit`, {
    method: "PATCH",
  });
}

export function rejectApplication(applicationId: string) {
  return apiRequest<{
    id: string;
    jobId: string;
    status: ApplicationStatus;
  }>(`/applications/${encodeURIComponent(applicationId)}/reject`, {
    method: "PATCH",
  });
}

export function restoreApplication(applicationId: string) {
  return apiRequest<{
    id: string;
    jobId: string;
    status: ApplicationStatus;
  }>(`/applications/${encodeURIComponent(applicationId)}/restore`, {
    method: "PATCH",
  });
}

export function authorizeBrowserSubmission(applicationId: string) {
  return apiRequest<{
    id: string;
    browserExecutionStatus: BrowserExecutionStatus;
  }>(
    `/applications/${encodeURIComponent(applicationId)}/authorize-browser-submission`,
    { method: "PATCH" },
  );
}

export function approveDiscoveredEmailRecipient(applicationId: string) {
  return apiRequest<{
    id: string;
    verificationStatus: "verified";
  }>(`/applications/${encodeURIComponent(applicationId)}/approve-email-recipient`, {
    method: "PATCH",
  });
}

export function sendPreparedEmail(applicationId: string) {
  return apiRequest<{ id: string; messageId: string }>(
    `/applications/${encodeURIComponent(applicationId)}/send-email`,
    { method: "PATCH" },
  );
}

export function getPreferences() {
  return apiRequest<CandidatePreferences>("/preferences");
}

export function savePreferences(preferences: CandidatePreferences) {
  return apiRequest<CandidatePreferences>("/preferences", {
    method: "POST",
    body: JSON.stringify(preferences),
  });
}

export function getResumeProfile() {
  return apiRequest<ResumeProfile>("/resumes/profile");
}

export function uploadResume(file: File) {
  const formData = new FormData();
  formData.append("resume", file);

  return apiRequest<ResumeProfile>("/resumes/upload", {
    method: "POST",
    body: formData,
  });
}

export function startAutomation() {
  return apiRequest<{ jobId: string; status: string }>("/automation/start", {
    method: "POST",
  });
}

export function pauseAutomation() {
  return apiRequest<{ isActive: boolean }>("/automation/pause", {
    method: "POST",
  });
}

export function clearSession() {
  window.sessionStorage.removeItem("veloceapply_token");
  window.sessionStorage.removeItem("veloceapply_user");
  window.dispatchEvent(new Event(SESSION_CHANGE_EVENT));
}
