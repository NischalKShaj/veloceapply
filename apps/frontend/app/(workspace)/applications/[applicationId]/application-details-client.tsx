"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import {
  Alert,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "@/components/workspace-ui";
import {
  getApplicationDetails,
  type ApplicationDetails,
} from "@/lib/api";

export default function ApplicationDetailsClient({
  applicationId,
}: {
  applicationId: string;
}) {
  const [application, setApplication] = useState<ApplicationDetails | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    getApplicationDetails(applicationId).then(
      (details) => {
        if (!active) return;
        setApplication(details);
        setError("");
      },
      (requestError: unknown) => {
        if (!active) return;
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load application details.",
        );
      },
    ).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [applicationId]);

  async function retry() {
    setLoading(true);
    setError("");
    try {
      setApplication(await getApplicationDetails(applicationId));
    } catch (requestError) {
      setApplication(null);
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load application details.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="APPLICATION DETAILS"
        title={application?.jobTitle ?? "Application"}
        description={application?.company}
        action={
          <Link className="button button-secondary" href="/applications">
            Back to applications
          </Link>
        }
      />

      {loading && <LoadingState label="Loading application details…" />}
      {!loading && error && (
        <Alert>
          {error}{" "}
          <button className="text-button" onClick={() => void retry()}>
            Try again
          </button>
        </Alert>
      )}

      {!loading && application && (
        <article className="content-card job-detail-content">
          <div className="job-detail-heading">
            <div>
              <p className="eyebrow">TRACKING SUMMARY</p>
              <h2>{application.jobTitle}</h2>
              <p className="job-detail-company">{application.company}</p>
            </div>
            <StatusBadge status={application.status} />
          </div>

          <div className="job-detail-facts">
            <div>
              <span>Application date</span>
              <strong>
                {new Date(application.applicationDate).toLocaleString()}
              </strong>
            </div>
            <div>
              <span>Method</span>
              <strong>
                {application.method.replace("_", " ").replace(/^\w/, (letter) =>
                  letter.toUpperCase(),
                )}
              </strong>
            </div>
            <div>
              <span>Match score</span>
              <strong>
                {application.matchScore === null
                  ? "Not available"
                  : `${application.matchScore}%`}
              </strong>
            </div>
            {application.submittedAt && (
              <div>
                <span>Submitted</span>
                <strong>
                  {new Date(application.submittedAt).toLocaleString()}
                </strong>
              </div>
            )}
            {application.source && (
              <div>
                <span>Job source</span>
                <strong>{application.source}</strong>
              </div>
            )}
          </div>

          {application.resultMessage && (
            <section className="job-detail-section">
              <h3>Latest result</h3>
              <p className="job-detail-description">
                {application.resultMessage}
              </p>
            </section>
          )}

          {application.applicationEmail && (
            <section className="job-detail-section">
              <h3>Application email</h3>
              <a href={`mailto:${application.applicationEmail}`}>
                {application.applicationEmail}
              </a>
            </section>
          )}

          <section className="job-detail-section">
            <h3>Job description</h3>
            <p className="job-detail-description">
              {application.jobDescription || "No description was provided."}
            </p>
          </section>

          {application.applicationUrl && (
            <a
              className="button button-primary"
              href={application.applicationUrl}
              rel="noopener noreferrer"
              target="_blank"
            >
              Open application link <span aria-hidden="true">↗</span>
            </a>
          )}
        </article>
      )}
    </>
  );
}
