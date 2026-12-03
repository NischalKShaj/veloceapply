"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import {
  Alert,
  EmptyState,
  formatDate,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "@/components/workspace-ui";
import { getJobs, type JobListing, type PaginatedResult } from "@/lib/api";

const statusOptions = [
  ["", "All statuses"],
  ["unapplied", "Not applied"],
  ["in_progress", "In progress"],
  ["submitted", "Submitted"],
  ["prepared", "Prepared"],
  ["failed", "Failed"],
];

const requestJobs = (
  page: number,
  filters: { role: string; location: string; minScore: string; status: string },
  sortBy: "latest" | "match",
) => {
  const query = new URLSearchParams({ page: String(page), limit: "20" });
  if (filters.role) query.set("role", filters.role);
  if (filters.location) query.set("location", filters.location);
  if (filters.minScore) query.set("minMatchScore", filters.minScore);
  if (filters.status) query.set("status", filters.status);
  query.set("sortBy", sortBy);
  return getJobs(query);
};

export default function JobsClient() {
  const [role, setRole] = useState("");
  const [location, setLocation] = useState("");
  const [minScore, setMinScore] = useState("");
  const [status, setStatus] = useState("");
  const [sortBy, setSortBy] = useState<"latest" | "match">("latest");
  const [appliedFilters, setAppliedFilters] = useState({
    role: "",
    location: "",
    minScore: "",
    status: "",
  });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PaginatedResult<JobListing> | null>(null);
  const [error, setError] = useState("");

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
    setAppliedFilters({ role, location, minScore, status });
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
                  <span
                    className={`status-badge ${
                      job.isQualified
                        ? "status-qualified"
                        : "status-unqualified"
                    }`}
                  >
                    {job.isQualified ? "Qualified" : "Not qualified"}
                  </span>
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
                    <a
                      className="button button-secondary button-small"
                      href={job.applicationUrl}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {job.application?.status === "prepared"
                        ? "Continue application"
                        : "View application"}
                      <span aria-hidden="true"> ↗</span>
                    </a>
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
