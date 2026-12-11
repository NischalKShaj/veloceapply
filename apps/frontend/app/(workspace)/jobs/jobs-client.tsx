"use client";

import Link from "next/link";
import Swal from "sweetalert2";
import { useEffect, useState, type FormEvent } from "react";

import {
  Alert,
  EmptyState,
  formatDate,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "@/components/workspace-ui";
import {
  getJobs,
  prepareJobApplication,
  rejectJob,
  restoreJob,
  type JobListing,
  type PaginatedResult,
} from "@/lib/api";

const statusOptions = [
  ["", "All statuses"],
  ["unapplied", "Not applied"],
  ["in_progress", "In progress"],
  ["submitted", "Submitted"],
  ["prepared", "Awaiting approval"],
  ["failed", "Failed"],
];

const classificationOptions = [
  ["", "Active evaluations"],
  ["qualified", "Qualified"],
  ["needs_review", "Needs review"],
  ["not_qualified", "Not qualified"],
  ["rejected", "Rejected"],
];

const requestJobs = (
  page: number,
  filters: {
    role: string;
    location: string;
    minScore: string;
    status: string;
    classification: string;
  },
  sortBy: "latest" | "match",
) => {
  const query = new URLSearchParams({ page: String(page), limit: "20" });
  if (filters.role) query.set("role", filters.role);
  if (filters.location) query.set("location", filters.location);
  if (filters.minScore) query.set("minMatchScore", filters.minScore);
  if (filters.status) query.set("status", filters.status);
  if (filters.classification) {
    query.set("classification", filters.classification);
  }
  query.set("sortBy", sortBy);
  return getJobs(query);
};

export default function JobsClient() {
  const [role, setRole] = useState("");
  const [location, setLocation] = useState("");
  const [minScore, setMinScore] = useState("");
  const [status, setStatus] = useState("");
  const [classification, setClassification] = useState("");
  const [sortBy, setSortBy] = useState<"latest" | "match">("latest");
  const [appliedFilters, setAppliedFilters] = useState({
    role: "",
    location: "",
    minScore: "",
    status: "",
    classification: "",
  });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PaginatedResult<JobListing> | null>(null);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [rejectingJobId, setRejectingJobId] = useState<string | null>(null);
  const [preparingJobId, setPreparingJobId] = useState<string | null>(null);
  const [restoringJobId, setRestoringJobId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    requestJobs(page, appliedFilters, sortBy).then(
      (jobs) => {
        if (!active) return;
        setResult(jobs);
        setError("");
      },
      (requestError: unknown) => {
        if (!active) return;
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load jobs.",
        );
      },
    );

    return () => {
      active = false;
    };
  }, [appliedFilters, page, sortBy]);

  async function retryJobs() {
    setError("");
    try {
      setResult(await requestJobs(page, appliedFilters, sortBy));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load jobs.",
      );
    }
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedFilters({ role, location, minScore, status, classification });
  }

  async function handleRejectJob(job: JobListing) {
    const confirmation = await Swal.fire({
      title: `Reject ${job.title}?`,
      text: `Mark ${job.title} at ${job.company} as rejected so automation skips it and it moves out of your active job feed.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Reject job",
      cancelButtonText: "Cancel",
      focusCancel: true,
      reverseButtons: true,
      buttonsStyling: false,
      customClass: {
        popup: "veloce-swal-popup",
        title: "veloce-swal-title",
        htmlContainer: "veloce-swal-copy",
        actions: "veloce-swal-actions",
        confirmButton: "button button-primary",
        cancelButton: "button button-secondary",
      },
    });
    if (!confirmation.isConfirmed) return;

    setRejectingJobId(job.jobId);
    setActionError("");
    setActionMessage("");
    try {
      await rejectJob(job.jobId);
      setActionMessage(`Rejected "${job.title}" at ${job.company}.`);
      setResult(await requestJobs(page, appliedFilters, sortBy));
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to reject this job.",
      );
    } finally {
      setRejectingJobId(null);
    }
  }

  async function handlePrepareJob(job: JobListing) {
    setPreparingJobId(job.jobId);
    setActionError("");
    setActionMessage("");
    try {
      await prepareJobApplication(job.jobId);
      setActionMessage(
        `Prepared application for "${job.title}" at ${job.company}. Open Applications to review and approve it before sending.`,
      );
      setResult(await requestJobs(page, appliedFilters, sortBy));
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to prepare this application.",
      );
    } finally {
      setPreparingJobId(null);
    }
  }

  async function handleRestoreJob(job: JobListing) {
    setRestoringJobId(job.jobId);
    setActionError("");
    setActionMessage("");
    try {
      await restoreJob(job.jobId);
      setActionMessage(`Restored "${job.title}" at ${job.company}.`);
      setResult(await requestJobs(page, appliedFilters, sortBy));
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to restore this job.",
      );
    } finally {
      setRestoringJobId(null);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="DISCOVERY"
        title="Job evaluations"
        description="Review match scores and see whether each job meets your saved criteria."
        action={
          <Link className="button button-secondary" href="/preferences">
            Edit preferences
          </Link>
        }
      />

      <form className="filter-bar" onSubmit={applyFilters}>
        <label className="field filter-field">
          <span>Role</span>
          <input
            className="input-field"
            onChange={(event) => setRole(event.target.value)}
            placeholder="e.g. Backend Developer"
            value={role}
          />
        </label>
        <label className="field filter-field">
          <span>Location</span>
          <input
            className="input-field"
            onChange={(event) => setLocation(event.target.value)}
            placeholder="e.g. Bengaluru"
            value={location}
          />
        </label>
        <label className="field filter-field filter-score">
          <span>Minimum match</span>
          <input
            className="input-field"
            max={100}
            min={0}
            onChange={(event) => setMinScore(event.target.value)}
            placeholder="Any"
            type="number"
            value={minScore}
          />
        </label>
        <label className="field filter-field">
          <span>Application status</span>
          <select
            className="input-field"
            onChange={(event) => setStatus(event.target.value)}
            value={status}
          >
            {statusOptions.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field filter-field">
          <span>Classification</span>
          <select
            className="input-field"
            onChange={(event) => setClassification(event.target.value)}
            value={classification}
          >
            {classificationOptions.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button className="button button-primary filter-button" type="submit">
          Apply filters
        </button>
      </form>

      {error && (
        <Alert>
          {error}{" "}
          <button className="text-button" onClick={() => void retryJobs()}>
            Try again
          </button>
        </Alert>
      )}
      {actionError && <Alert>{actionError}</Alert>}
      {actionMessage && <Alert type="success">{actionMessage}</Alert>}

      {!result && !error ? (
        <LoadingState label="Finding your matches…" />
      ) : result?.items.length === 0 ? (
        <EmptyState
          title="No matched jobs yet"
          description="Once jobs have been discovered and matched to your profile, they’ll appear here."
          action={
            <Link className="button button-secondary" href="/preferences">
              Review job preferences
            </Link>
          }
        />
      ) : (
        <>
          <div className="list-summary">
            <span>
              {result?.pagination.total ?? 0} job
              {result?.pagination.total === 1 ? "" : "s"}
              {" "}evaluated
            </span>
            <label className="sort-control">
              <span>Sort by</span>
              <select
                className="input-field"
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === "latest" || value === "match") {
                    setPage(1);
                    setSortBy(value);
                  }
                }}
                value={sortBy}
              >
                <option value="latest">Latest</option>
                <option value="match">Match score</option>
              </select>
            </label>
          </div>
          <div className="job-list">
            {result?.items.map((job) => (
              <article className="job-card" key={job.jobId}>
                <div className="job-card-top">
                  <div className="job-title-block">
                    <div className="company-avatar">
                      {job.company.trim().charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <h2>{job.title}</h2>
                      <p>
                        {job.company}
                        {job.location.length > 0
                          ? ` · ${job.location.join(", ")}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <div className="match-score">
                    <strong>{job.matchScore}%</strong>
                    <span>match</span>
                  </div>
                </div>

                <div className="job-meta">
                  <span className="plain-chip">
                    Assigned to you {formatDate(job.addedAt)}
                  </span>
                  {job.workMode.map((mode) => (
                    <StatusBadge key={mode} status={mode} />
                  ))}
                  {job.isRejected && <StatusBadge status="rejected" />}
                  <StatusBadge
                    status={
                      job.classification ??
                      (job.isQualified ? "qualified" : "not_qualified")
                    }
                  />
                  {job.source && (
                    <span className="plain-chip">Source: {job.source}</span>
                  )}
                  {job.employmentType && (
                    <span className="plain-chip">{job.employmentType}</span>
                  )}
                  {job.application ? (
                    <StatusBadge status={job.application.status} />
                  ) : (
                    <span className="plain-chip">Not applied</span>
                  )}
                  {(job.salaryMin !== null || job.salaryMax !== null) && (
                    <span className="plain-chip">
                      {job.salaryCurrency ? `${job.salaryCurrency} ` : ""}
                      {job.salaryMin?.toLocaleString() ?? "—"}
                      {job.salaryMax !== null
                        ? `–${job.salaryMax.toLocaleString()}`
                        : "+"}
                    </span>
                  )}
                </div>

                <p className="job-description">{job.description}</p>

                {job.reasons && job.reasons.length > 0 && (
                  <ul className="reason-list" aria-label="Match evaluation reasons">
                    {job.reasons.slice(0, 3).map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                )}

                {(job.matchedRequiredSkills.length > 0 ||
                  job.missingRequiredSkills.length > 0 ||
                  job.missingPreferredSkills.length > 0 ||
                  job.missingCandidateMandatorySkills.length > 0 ||
                  job.matchedPreferredSkills.length > 0) && (
                  <div className="skills-block">
                    {job.matchedRequiredSkills.length > 0 && (
                      <div className="skill-line">
                        <span className="skill-label">Matched</span>
                        <div className="skill-list">
                          {job.matchedRequiredSkills.map((skill) => (
                            <span className="skill-chip skill-match" key={skill}>
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {job.matchedPreferredSkills.length > 0 && (
                      <div className="skill-line">
                        <span className="skill-label">Matched preferred</span>
                        <div className="skill-list">
                          {job.matchedPreferredSkills.map((skill) => (
                            <span className="skill-chip skill-match" key={skill}>
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {job.missingCandidateMandatorySkills.length > 0 && (
                      <div className="skill-line">
                        <span className="skill-label">
                          Missing your required
                        </span>
                        <div className="skill-list">
                          {job.missingCandidateMandatorySkills.map((skill) => (
                            <span className="skill-chip skill-missing" key={skill}>
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {job.missingRequiredSkills.length > 0 && (
                      <div className="skill-line">
                        <span className="skill-label">Missing required</span>
                        <div className="skill-list">
                          {job.missingRequiredSkills.map((skill) => (
                            <span className="skill-chip skill-missing" key={skill}>
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {job.missingPreferredSkills.length > 0 && (
                      <div className="skill-line">
                        <span className="skill-label">
                          Preferred to develop
                        </span>
                        <div className="skill-list">
                          {job.missingPreferredSkills.map((skill) => (
                            <span className="skill-chip" key={skill}>
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="job-card-footer">
                  <div className="job-card-dates">
                    <span>
                      Posted {formatDate(job.postedAt)}
                    </span>
                  </div>
                  <div className="job-card-actions">
                    <Link
                      className="button button-secondary button-small"
                      href={`/jobs/${encodeURIComponent(job.jobId)}`}
                    >
                      Job details
                    </Link>
                    {job.application ? (
                      <Link
                        className="button button-secondary button-small"
                        href={`/applications/${encodeURIComponent(job.application.id)}`}
                      >
                        Review application
                      </Link>
                    ) : (
                      !job.isRejected && (
                        <button
                          className="button button-primary button-small"
                          disabled={preparingJobId === job.jobId}
                          onClick={() => void handlePrepareJob(job)}
                          type="button"
                        >
                          {preparingJobId === job.jobId
                            ? "Preparing…"
                            : "Prepare application"}
                        </button>
                      )
                    )}
                    <a
                      className="button button-secondary button-small"
                      href={job.applicationUrl}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {job.application?.status === "prepared"
                        ? "Continue application"
                        : "Open posting"}
                      <span aria-hidden="true"> ↗</span>
                    </a>
                    {job.isRejected ? (
                      <button
                        className="button button-secondary button-small"
                        disabled={restoringJobId === job.jobId}
                        onClick={() => void handleRestoreJob(job)}
                        type="button"
                      >
                        {restoringJobId === job.jobId
                          ? "Restoring…"
                          : "Restore job"}
                      </button>
                    ) : (
                      job.application?.status !== "submitted" &&
                      job.application?.status !== "in_progress" && (
                        <button
                          className="button button-danger button-small"
                          disabled={rejectingJobId === job.jobId}
                          onClick={() => void handleRejectJob(job)}
                          type="button"
                        >
                          {rejectingJobId === job.jobId
                            ? "Rejecting…"
                            : "Reject job"}
                        </button>
                      )
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
          {result && result.pagination.totalPages > 1 && (
            <div className="pagination">
              <button
                className="button button-secondary"
                disabled={page <= 1}
                onClick={() => setPage((current) => current - 1)}
              >
                Previous
              </button>
              <span>
                Page {page} of {result.pagination.totalPages}
              </span>
              <button
                className="button button-secondary"
                disabled={page >= result.pagination.totalPages}
                onClick={() => setPage((current) => current + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
