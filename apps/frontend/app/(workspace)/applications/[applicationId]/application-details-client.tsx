"use client";

import Swal from "sweetalert2";
import Link from "next/link";
import { useEffect, useState } from "react";

import {
  Alert,
  formatDate,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "@/components/workspace-ui";
import {
  authorizeBrowserSubmission,
  approveDiscoveredEmailRecipient,
  getApplicationDetails,
  rejectApplication,
  restoreApplication,
  sendPreparedEmail,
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
  const [actionError, setActionError] = useState("");
  const [authorizing, setAuthorizing] = useState(false);
  const [approvingRecipient, setApprovingRecipient] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [restoring, setRestoring] = useState(false);

  async function handleApproveRecipient() {
    const confirmation = await Swal.fire({
      title: "Approve this company email?",
      text: "Review the address and source first. Approval marks this recipient as verified for your account; it does not send the application.",
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Approve recipient",
      cancelButtonText: "Cancel",
      focusCancel: true,
      reverseButtons: true,
    });
    if (!confirmation.isConfirmed) return;

    setApprovingRecipient(true);
    setActionError("");
    try {
      await approveDiscoveredEmailRecipient(applicationId);
      setApplication(await getApplicationDetails(applicationId));
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to approve the company email.",
      );
    } finally {
      setApprovingRecipient(false);
    }
  }

  async function handleSendPreparedEmail() {
    const confirmation = await Swal.fire({
      title: "Send this application email?",
      text: "VeloceApply will email the reviewed recipient and attach your original resume PDF. Continue only if you authorize sending this application.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Send application",
      cancelButtonText: "Cancel",
      focusCancel: true,
      reverseButtons: true,
    });
    if (!confirmation.isConfirmed) return;

    setSendingEmail(true);
    setActionError("");
    try {
      await sendPreparedEmail(applicationId);
      setApplication(await getApplicationDetails(applicationId));
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to send the application email.",
      );
    } finally {
      setSendingEmail(false);
    }
  }

  async function handleRejectApplication() {
    if (!application) return;
    const confirmation = await Swal.fire({
      title: `Reject ${application.jobTitle}?`,
      text: `Mark this application for ${application.company} as rejected. It will not be submitted, and future discovery runs will skip this job.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Reject application",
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
      await rejectApplication(applicationId);
      setApplication(await getApplicationDetails(applicationId));
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to reject this application.",
      );
    } finally {
      setRejecting(false);
    }
  }

  async function handleRestoreApplication() {
    if (!application) return;
    setRestoring(true);
    setActionError("");
    try {
      await restoreApplication(applicationId);
      setApplication(await getApplicationDetails(applicationId));
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to restore this application.",
      );
    } finally {
      setRestoring(false);
    }
  }

  async function handleAuthorizeSubmission() {
    const confirmation = await Swal.fire({
      title: "Authorize real application submission?",
      text: "VeloceApply will submit this application to Greenhouse using your profile information and original resume. This action cannot be undone. Continue only if you have reviewed the application details.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Authorize submission",
      cancelButtonText: "Cancel",
      focusCancel: true,
      reverseButtons: true,
    });

    if (!confirmation.isConfirmed) return;

    setAuthorizing(true);
    setActionError("");
    try {
      const result = await authorizeBrowserSubmission(applicationId);
      setApplication((current) =>
        current
          ? {
              ...current,
              browserExecutionStatus: result.browserExecutionStatus,
              browserExecutionMessage:
                "Submission authorized and queued for browser execution.",
            }
          : current,
      );
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to authorize browser submission.",
      );
    } finally {
      setAuthorizing(false);
    }
  }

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
      {!loading && actionError && <Alert>{actionError}</Alert>}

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
              <span>Added to your applications</span>
              <strong>
                {formatDate(application.addedAt, true)}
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

          {application.browserExecutionStatus !== "not_queued" && (
            <section className="job-detail-section">
              <h3>Browser execution</h3>
              <p className="job-detail-description">
                Status:{" "}
                {application.browserExecutionStatus.replace(/_/g, " ")}
                {application.browserExecutionMessage
                  ? ` — ${application.browserExecutionMessage}`
                  : ""}
              </p>
            </section>
          )}

          {application.status === "prepared" &&
            application.method === "external_portal" &&
            application.browserExecutionStatus ===
              "awaiting_authorization" && (
              <section className="job-detail-section">
                <h3>Explicit submission authorization</h3>
                <p className="job-detail-description">
                  The supported fields and original resume are prepared. Review
                  the details above before authorizing a real submission.
                </p>
                <button
                  className="button button-primary"
                  disabled={authorizing}
                  onClick={() => void handleAuthorizeSubmission()}
                  type="button"
                >
                  {authorizing
                    ? "Authorizing…"
                    : "Review and authorize submission"}
                </button>
              </section>
            )}

          <section className="job-detail-section">
            <h3>Company contact and application email</h3>
            <p>
              Company: <strong>{application.company}</strong>
            </p>
            {application.officialWebsite && (
              <p>
                Official website:{" "}
                <a
                  href={application.officialWebsite}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {application.officialWebsite}
                </a>
              </p>
            )}
            {application.applicationEmail ? (
              <>
                <p>
                  Recipient:{" "}
                  {application.applicationEmailVerified ? (
                    <a href={`mailto:${application.applicationEmail}`}>
                      {application.applicationEmail}
                    </a>
                  ) : (
                    <strong>{application.applicationEmail}</strong>
                  )}
                </p>
                {application.applicationEmailType && (
                  <p>Category: {application.applicationEmailType}</p>
                )}
                <p>
                  Verification status:{" "}
                  {application.applicationEmailVerified
                    ? "Verified"
                    : application.applicationEmailVerificationStatus?.replace(
                        /_/g,
                        " ",
                      ) ?? "Pending verification"}
                </p>
                {application.applicationEmailSource && (
                  <p>
                    Source:{" "}
                    <a
                      href={application.applicationEmailSource}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {application.applicationEmailSource}
                    </a>
                  </p>
                )}
                {application.applicationEmailDiscoveredAt && (
                  <p>
                    Discovered:{" "}
                    {new Date(
                      application.applicationEmailDiscoveredAt,
                    ).toLocaleString()}
                  </p>
                )}
                {application.hasDiscoveredEmailContact &&
                  !application.applicationEmailVerified &&
                  application.applicationEmailVerificationStatus ===
                    "pending_verification" && (
                    <button
                      className="button button-secondary"
                      disabled={approvingRecipient}
                      onClick={() => void handleApproveRecipient()}
                      type="button"
                    >
                      {approvingRecipient
                        ? "Approving…"
                        : "Review and approve recipient"}
                    </button>
                  )}
                {application.status === "prepared" &&
                  application.applicationEmailVerified && (
                    <button
                      className="button button-primary"
                      disabled={sendingEmail}
                      onClick={() => void handleSendPreparedEmail()}
                      type="button"
                    >
                      {sendingEmail ? "Sending…" : "Authorize and send email"}
                    </button>
                  )}
                {!application.applicationEmailVerified && (
                  <p className="job-detail-description">
                    {application.hasDiscoveredEmailContact
                      ? "This recipient cannot be sent to until you review and approve it."
                      : "This provider-supplied recipient is not verified and cannot be sent to from VeloceApply. Review the company website manually."}
                  </p>
                )}
              </>
            ) : (
              <p className="job-detail-description">
                {application.applicationEmailVerificationStatus ===
                "discovery_unavailable"
                  ? "Live company email research is currently unavailable. Review the job posting or contact the company manually."
                  : application.applicationEmailVerificationStatus ===
                      "not_found"
                    ? "No reliable public company email was found. Review the job posting or contact the company manually."
                    : "No reliable application email is available. Manual review is required."}
              </p>
            )}
          </section>

          <section className="job-detail-section">
            <h3>Job description</h3>
            <p className="job-detail-description">
              {application.jobDescription || "No description was provided."}
            </p>
          </section>

          <div className="job-card-actions">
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
            {(application.status === "prepared" ||
              application.status === "failed") &&
              !["queued", "running", "submitted"].includes(
                application.browserExecutionStatus,
              ) && (
                <button
                  className="button button-danger"
                  disabled={rejecting}
                  onClick={() => void handleRejectApplication()}
                  type="button"
                >
                  {rejecting ? "Rejecting…" : "Reject application"}
                </button>
              )}
            {application.status === "rejected" && (
              <button
                className="button button-secondary"
                disabled={restoring}
                onClick={() => void handleRestoreApplication()}
                type="button"
              >
                {restoring ? "Restoring…" : "Restore application"}
              </button>
            )}
          </div>
        </article>
      )}
    </>
  );
}
