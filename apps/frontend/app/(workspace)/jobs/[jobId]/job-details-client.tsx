"use client";

import Link from "next/link";
import Swal from "sweetalert2";
import { useEffect, useState } from "react";

import {
  Alert,
  formatDate,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "@/components/workspace-ui";
import {
  getJobDetails,
  prepareJobApplication,
  rejectJob,
  restoreJob,
  type JobDetails,
} from "@/lib/api";

const scoreLabels: [keyof JobDetails["breakdown"], string][] = [
  ["titleScore", "Role title"],
  ["mandatorySkillsScore", "Mandatory skills"],
  ["preferredSkillsScore", "Preferred skills"],
  ["experienceScore", "Experience"],
  ["locationScore", "Location"],
  ["workModeScore", "Work mode"],
  ["salaryScore", "Salary"],
];

function formatSalary(job: JobDetails) {
  if (job.salaryMin === null && job.salaryMax === null) {
    return "Not provided";
  }

  const minimum = job.salaryMin?.toLocaleString() ?? "—";
  const maximum = job.salaryMax?.toLocaleString() ?? "—";
  const range =
    job.salaryMin !== null && job.salaryMax !== null
      ? `${minimum}–${maximum}`
      : job.salaryMin !== null
        ? `${minimum}+`
        : `Up to ${maximum}`;

  return `${job.salaryCurrency ? `${job.salaryCurrency} ` : ""}${range}`;
}

function formatExperience(job: JobDetails) {
  if (job.experienceMin === null && job.experienceMax === null) {
    return "Not specified";
  }
  if (job.experienceMin === null) return `Up to ${job.experienceMax} years`;
  if (job.experienceMax === null) return `${job.experienceMin}+ years`;
  return `${job.experienceMin}–${job.experienceMax} years`;
}

function SkillSection({
  title,
  skills,
  emptyMessage,
  tone = "neutral",
}: {
  title: string;
  skills: string[];
  emptyMessage: string;
  tone?: "neutral" | "matched" | "missing";
}) {
  const toneClass =
    tone === "matched"
      ? "skill-match"
      : tone === "missing"
        ? "skill-missing"
        : "";

  return (
    <section className="job-detail-section">
      <h3>{title}</h3>
      {skills.length > 0 ? (
        <div className="skill-list">
          {skills.map((skill) => (
            <span
              className={`skill-chip ${toneClass}`.trim()}
              key={skill}
            >
              {skill}
            </span>
          ))}
        </div>
      ) : (
        <p className="muted-copy">{emptyMessage}</p>
      )}
    </section>
  );
}

export default function JobDetailsClient({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<JobDetails | null>(null);
  const [loadedJobId, setLoadedJobId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    let active = true;

    getJobDetails(jobId).then(
      (details) => {
        if (!active) return;
        setJob(details);
        setLoadedJobId(jobId);
        setError("");
      },
      (requestError: unknown) => {
        if (!active) return;
        setLoadedJobId(jobId);
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load job details.",
        );
      },
    ).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [jobId]);

  async function retry() {
    setLoading(true);
    setError("");
    try {
      setJob(await getJobDetails(jobId));
      setLoadedJobId(jobId);
    } catch (requestError) {
      setJob(null);
      setLoadedJobId(jobId);
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load job details.",
      );
    } finally {
      setLoading(false);
    }
  }

  const isCurrentJobLoaded = loadedJobId === jobId;
  const currentJob = isCurrentJobLoaded ? job : null;
  const currentError = isCurrentJobLoaded ? error : "";

  async function handleReject() {
    if (!currentJob) return;
    const confirmation = await Swal.fire({
      title: `Reject ${currentJob.title}?`,
      text: `Mark ${currentJob.title} at ${currentJob.company} as rejected so it is excluded from automated application preparation.`,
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

    setRejecting(true);
    setActionError("");
    try {
      await rejectJob(currentJob.jobId);
      setJob(await getJobDetails(jobId));
      setLoadedJobId(jobId);
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to reject this job.",
      );
    } finally {
      setRejecting(false);
    }
  }

  async function handlePrepare() {
    if (!currentJob) return;
    setPreparing(true);
    setActionError("");
    setActionMessage("");
    try {
      await prepareJobApplication(currentJob.jobId);
      setActionMessage(
        "Application prepared. Open it to review and approve before sending.",
      );
      setJob(await getJobDetails(jobId));
      setLoadedJobId(jobId);
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to prepare this application.",
      );
    } finally {
      setPreparing(false);
    }
  }

  async function handleRestore() {
    if (!currentJob) return;
    setRestoring(true);
    setActionError("");
    setActionMessage("");
    try {
      await restoreJob(currentJob.jobId);
      setActionMessage("Job restored to active evaluations.");
      setJob(await getJobDetails(jobId));
      setLoadedJobId(jobId);
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to restore this job.",
      );
    } finally {
      setRestoring(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="JOB DETAILS"
        title={currentJob?.title ?? "Job details"}
        description={currentJob?.company}
        action={
          <Link className="button button-secondary" href="/jobs">
            Back to jobs
          </Link>
        }
      />

      {(loading || !isCurrentJobLoaded) && (
        <LoadingState label="Loading job details…" />
      )}
      {!loading && currentError && (
        <Alert>
          {currentError}{" "}
          <button className="text-button" onClick={() => void retry()}>
            Try again
          </button>
        </Alert>
      )}

      {!loading && currentJob && (
        <div className="job-detail-layout">
          <article className="content-card job-detail-content">
            <div className="job-detail-heading">
              <div>
                <p className="eyebrow">POSITION</p>
                <h2>{currentJob.title}</h2>
                <p className="job-detail-company">{currentJob.company}</p>
              </div>
              <div className="job-detail-badges">
                {currentJob.isRejected && <StatusBadge status="rejected" />}
                <StatusBadge
                  status={
                    currentJob.classification ??
                    (currentJob.isQualified ? "qualified" : "not_qualified")
                  }
                />
              </div>
            </div>

            <div className="job-meta">
              {currentJob.source && (
                <span className="plain-chip">Source: {currentJob.source}</span>
              )}
              {currentJob.location.map((location) => (
                <span className="plain-chip" key={location}>
                  {location}
                </span>
              ))}
              {currentJob.workMode.map((mode) => (
                <StatusBadge key={mode} status={mode} />
              ))}
              {currentJob.employmentType && (
                <span className="plain-chip">{currentJob.employmentType}</span>
              )}
              {currentJob.application && (
                <StatusBadge status={currentJob.application.status} />
              )}
            </div>

            <div className="job-detail-facts">
              <div>
                <span>Salary</span>
                <strong>{formatSalary(currentJob)}</strong>
              </div>
              <div>
                <span>Experience</span>
                <strong>{formatExperience(currentJob)}</strong>
              </div>
              <div>
                <span>Assigned to you</span>
                <strong>
                  {formatDate(currentJob.addedAt)}
                </strong>
              </div>
              <div>
                <span>Posted</span>
                <strong>
                  {formatDate(currentJob.postedAt)}
                </strong>
              </div>
            </div>

            <section className="job-detail-section">
              <h3>Full description</h3>
              <p className="job-detail-description">
                {currentJob.description || "No description was provided."}
              </p>
            </section>

            <SkillSection
              title="Required skills"
              skills={currentJob.requiredSkills}
              emptyMessage="No required skills listed."
            />
            <SkillSection
              title="Preferred skills"
              skills={currentJob.preferredSkills}
              emptyMessage="No preferred skills listed."
            />
            {currentJob.matchedRequiredSkills.length > 0 && (
              <SkillSection
                title="Matched required skills"
                skills={currentJob.matchedRequiredSkills}
                emptyMessage=""
                tone="matched"
              />
            )}
            {currentJob.missingRequiredSkills.length > 0 && (
              <SkillSection
                title="Missing job-required skills"
                skills={currentJob.missingRequiredSkills}
                emptyMessage=""
                tone="missing"
              />
            )}
            {currentJob.matchedPreferredSkills.length > 0 && (
              <SkillSection
                title="Matched preferred skills"
                skills={currentJob.matchedPreferredSkills}
                emptyMessage=""
                tone="matched"
              />
            )}
            {currentJob.missingPreferredSkills.length > 0 && (
              <SkillSection
                title="Missing preferred skills"
                skills={currentJob.missingPreferredSkills}
                emptyMessage=""
                tone="missing"
              />
            )}
            {currentJob.missingCandidateMandatorySkills.length > 0 && (
              <SkillSection
                title="Your missing mandatory skills"
                skills={currentJob.missingCandidateMandatorySkills}
                emptyMessage=""
                tone="missing"
              />
            )}
          </article>

          <aside className="job-detail-sidebar">
            <section className="content-card job-detail-match">
              <p className="eyebrow">YOUR MATCH</p>
              <strong className="job-detail-score">
                {currentJob.matchScore}%
              </strong>
              <p className="muted-copy">
                {currentJob.classification === "qualified" || currentJob.isQualified
                  ? "This job meets your saved eligibility criteria."
                  : currentJob.classification === "needs_review"
                    ? "This job partially matches your criteria or has undisclosed details — review before applying."
                    : "This job does not meet all of your saved eligibility criteria."}
              </p>
              {currentJob.reasons && currentJob.reasons.length > 0 && (
                <ul className="reason-list" aria-label="Why this match score">
                  {currentJob.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              )}
              <div className="job-detail-breakdown">
                {scoreLabels.map(([key, label]) => {
                  const score = currentJob.breakdown[key];

                  return (
                    <div className="job-detail-score-row" key={key}>
                      <div>
                        <span>{label}</span>
                        <strong>{score}%</strong>
                      </div>
                      <div
                        className="job-detail-score-track"
                        role="progressbar"
                        aria-label={`${label} match score`}
                        aria-valuenow={score}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <span
                          style={{
                            width: `${Math.min(100, Math.max(0, score))}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              {currentJob.application?.resultMessage && (
                <p className="muted-copy">
                  {currentJob.application.resultMessage}
                </p>
              )}
              {!currentJob.isRejected && !currentJob.application && (
                <button
                  className="button button-primary button-wide"
                  disabled={preparing}
                  onClick={() => void handlePrepare()}
                  type="button"
                >
                  {preparing ? "Preparing…" : "Prepare application"}
                </button>
              )}
              {currentJob.application && (
                <Link
                  className="button button-primary button-wide"
                  href={`/applications/${encodeURIComponent(currentJob.application.id)}`}
                >
                  Review prepared application
                </Link>
              )}
              <a
                className="button button-secondary button-wide"
                href={currentJob.applicationUrl}
                rel="noopener noreferrer"
                target="_blank"
              >
                {currentJob.application?.status === "prepared"
                  ? "Continue application"
                  : "Open posting"}
                <span aria-hidden="true"> ↗</span>
              </a>
              {actionError && <Alert>{actionError}</Alert>}
              {actionMessage && <Alert type="success">{actionMessage}</Alert>}
              {currentJob.isRejected ? (
                <>
                  <p className="muted-copy">
                    Manually rejected
                    {currentJob.rejectedAt
                      ? ` on ${formatDate(currentJob.rejectedAt, true)}`
                      : ""}
                    .
                  </p>
                  <button
                    className="button button-secondary button-wide"
                    disabled={restoring}
                    onClick={() => void handleRestore()}
                    type="button"
                  >
                    {restoring ? "Restoring…" : "Restore job"}
                  </button>
                </>
              ) : (
                currentJob.application?.status !== "submitted" &&
                currentJob.application?.status !== "in_progress" && (
                  <button
                    className="button button-danger button-wide"
                    disabled={rejecting}
                    onClick={() => void handleReject()}
                    type="button"
                  >
                    {rejecting ? "Rejecting…" : "Reject job"}
                  </button>
                )
              )}
            </section>
          </aside>
        </div>
      )}
    </>
  );
}
