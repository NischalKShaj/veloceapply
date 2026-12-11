"use client";

import Swal from "sweetalert2";
import Link from "next/link";
import { useEffect, useState } from "react";

import {
  Alert,
  EmptyState,
  formatDate,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "@/components/workspace-ui";
import {
  getApplications,
  markApplicationSubmitted,
  rejectApplication,
  restoreApplication,
  type ApplicationListing,
  type PaginatedResult,
} from "@/lib/api";

const statuses = [
  "",
  "in_progress",
  "submitted",
  "prepared",
  "rejected",
  "failed",
];

const requestApplications = (page: number, status: string, search: string) => {
  const query = new URLSearchParams({ page: String(page), limit: "20" });
  if (status) query.set("status", status);
  if (search.trim()) query.set("search", search.trim());
  return getApplications(query);
};

export default function ApplicationsClient() {
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] =
    useState<PaginatedResult<ApplicationListing> | null>(null);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [message, setMessage] = useState("");
  const [updatingApplicationId, setUpdatingApplicationId] = useState<
    string | null
  >(null);

  useEffect(() => {
    let active = true;

    const timeout = window.setTimeout(() => {
      requestApplications(page, status, search).then(
        (applications) => {
          if (!active) return;
          setResult(applications);
          setError("");
        },
        (requestError: unknown) => {
          if (!active) return;
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load applications.",
          );
        },
      );
    }, search ? 250 : 0);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [page, status, search]);

  async function retryApplications() {
    setError("");
    try {
      setResult(await requestApplications(page, status, search));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load applications.",
      );
    }
  }

  async function handleMarkSubmitted(application: ApplicationListing) {
    const confirmation = await Swal.fire({
      title: "Mark this application as submitted?",
      text: "Confirm that you completed the application on the external portal. This only updates VeloceApply; it does not submit the application for you.",
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Yes, mark as submitted",
      cancelButtonText: "Cancel",
      focusCancel: true,
      reverseButtons: true,
      buttonsStyling: false,
      customClass: {
        popup: "veloce-swal-popup",
        title: "veloce-swal-title",
        htmlContainer: "veloce-swal-copy",
        footer: "veloce-swal-footer",
        actions: "veloce-swal-actions",
        confirmButton: "button button-primary",
        cancelButton: "button button-secondary",
      },
    });

    if (!confirmation.isConfirmed) return;

    setActionError("");
    setMessage("");
    setUpdatingApplicationId(application.id);

    let update: Awaited<ReturnType<typeof markApplicationSubmitted>>;
    try {
      update = await markApplicationSubmitted(application.id);
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to update the application status.",
      );
      setUpdatingApplicationId(null);
      return;
    }

    setResult((current) => {
      if (!current) return current;
      const items = current.items
        .map((item) =>
          item.id === application.id
            ? {
                ...item,
                status: update.status,
                submittedAt: update.submittedAt,
              }
            : item,
        )
        .filter((item) => status !== "prepared" || item.id !== application.id);
      const total =
        status === "prepared"
          ? Math.max(0, current.pagination.total - 1)
          : current.pagination.total;
      const totalPages = Math.ceil(total / current.pagination.limit);

      return {
        ...current,
        items,
        pagination: { ...current.pagination, total, totalPages },
      };
    });
    setMessage(
      `“${application.jobTitle}” at ${application.company} was marked as submitted.`,
    );

    try {
      let refreshed = await requestApplications(page, status, search);
      if (page > refreshed.pagination.totalPages) {
        const nextPage = Math.max(1, refreshed.pagination.totalPages);
        setPage(nextPage);
        refreshed = await requestApplications(nextPage, status, search);
      }
      setResult(refreshed);
    } catch (requestError) {
      setActionError(
        `Application status was updated, but the list could not be refreshed. ${
          requestError instanceof Error
            ? requestError.message
            : "Reload the page to see the latest status."
        }`,
      );
    } finally {
      setUpdatingApplicationId(null);
    }
  }

  async function handleRejectApplication(application: ApplicationListing) {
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

    setActionError("");
    setMessage("");
    setUpdatingApplicationId(application.id);

    try {
      await rejectApplication(application.id);
      setMessage(
        `“${application.jobTitle}” at ${application.company} was marked as rejected.`,
      );
      setResult(await requestApplications(page, status, search));
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to reject the application.",
      );
    } finally {
      setUpdatingApplicationId(null);
    }
  }

  async function handleRestoreApplication(application: ApplicationListing) {
    setActionError("");
    setMessage("");
    setUpdatingApplicationId(application.id);

    try {
      await restoreApplication(application.id);
      setMessage(
        `“${application.jobTitle}” at ${application.company} was restored to awaiting approval.`,
      );
      setResult(await requestApplications(page, status, search));
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to restore the application.",
      );
    } finally {
      setUpdatingApplicationId(null);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="APPLICATION TRACKING"
        title="Applications"
        description="Keep track of applications prepared and submitted from your profile."
      />

      <div className="list-toolbar">
        <p className="muted-copy">
          {result?.pagination.total ?? "—"} recorded applications
        </p>
        <label className="field compact-field">
          <span className="sr-only">Search company or job title</span>
          <input
            className="input-field"
            onChange={(event) => {
              setPage(1);
              setSearch(event.target.value);
            }}
            placeholder="Search company or job"
            maxLength={100}
            type="search"
            value={search}
          />
        </label>
        <label className="field compact-field">
          <span className="sr-only">Filter by application status</span>
          <select
            className="input-field"
            onChange={(event) => {
              setPage(1);
              setStatus(event.target.value);
            }}
            value={status}
          >
            {statuses.map((value) => (
              <option key={value || "all"} value={value}>
                {value
                  ? value.replace("_", " ").replace(/^\w/, (letter) =>
                      letter.toUpperCase(),
                    )
                  : "All statuses"}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <Alert>
          {error}{" "}
          <button
            className="text-button"
            onClick={() => void retryApplications()}
          >
            Try again
          </button>
        </Alert>
      )}
      {actionError && <Alert>{actionError}</Alert>}
      {message && <Alert type="success">{message}</Alert>}

      {!result && !error ? (
        <LoadingState label="Loading applications…" />
      ) : result?.items.length === 0 ? (
        <EmptyState
          title={
            search || status
              ? "No applications match these filters"
              : "No applications to track yet"
          }
          description={
            search || status
              ? "Try a different company or job title, or clear the status filter."
              : "When automation prepares or submits an application, its status and result will appear here."
          }
          action={
            (search || status) && (
              <button
                className="button button-secondary"
                onClick={() => {
                  setSearch("");
                  setStatus("");
                  setPage(1);
                }}
                type="button"
              >
                Clear filters
              </button>
            )
          }
        />
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Role & company</th>
                  <th>Date added</th>
                  <th>Match</th>
                  <th>Method</th>
                  <th>Status</th>
                  <th>Result</th>
                  <th>Details & actions</th>
                </tr>
              </thead>
              <tbody>
                {result?.items.map((application) => (
                  <tr key={application.id}>
                    <td>
                      <strong>{application.jobTitle}</strong>
                      <span className="table-subtext">{application.company}</span>
                    </td>
                    <td>
                      {formatDate(application.addedAt)}
                    </td>
                    <td>
                      {application.matchScore === null
                        ? "—"
                        : `${application.matchScore}%`}
                    </td>
                    <td>
                      {application.method.replace("_", " ").replace(/^\w/, (letter) =>
                        letter.toUpperCase(),
                      )}
                    </td>
                    <td>
                      <StatusBadge status={application.status} />
                    </td>
                    <td className="result-cell">
                      {application.resultMessage ?? "—"}
                      {application.browserExecutionStatus !== "not_queued" && (
                        <span className="table-subtext">
                          Browser:{" "}
                          {application.browserExecutionStatus.replace(
                            /_/g,
                            " ",
                          )}
                        </span>
                      )}
                    </td>
                    <td>
                      <Link
                        className="table-link"
                        href={`/applications/${encodeURIComponent(application.id)}`}
                      >
                        View details
                      </Link>
                      {application.applicationUrl && (
                        <a
                          className="table-link"
                          href={application.applicationUrl}
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          Open ↗
                        </a>
                      )}
                      {application.status === "prepared" &&
                        application.method === "external_portal" &&
                        [
                          "not_queued",
                          "awaiting_authorization",
                          "manual_review",
                          "failed",
                        ].includes(application.browserExecutionStatus) && (
                          <button
                            className="table-link table-action-button"
                            disabled={updatingApplicationId === application.id}
                            onClick={() =>
                              void handleMarkSubmitted(application)
                            }
                            type="button"
                          >
                            {updatingApplicationId === application.id
                              ? "Updating…"
                              : "Mark submitted"}
                          </button>
                        )}
                      {(application.status === "prepared" ||
                        application.status === "failed") &&
                        !["queued", "running", "submitted"].includes(
                          application.browserExecutionStatus,
                        ) && (
                          <button
                            className="table-link table-action-button table-action-danger"
                            disabled={updatingApplicationId === application.id}
                            onClick={() =>
                              void handleRejectApplication(application)
                            }
                            type="button"
                          >
                            {updatingApplicationId === application.id
                              ? "Updating…"
                              : "Reject"}
                          </button>
                        )}
                      {application.status === "rejected" && (
                        <button
                          className="table-link table-action-button"
                          disabled={updatingApplicationId === application.id}
                          onClick={() =>
                            void handleRestoreApplication(application)
                          }
                          type="button"
                        >
                          {updatingApplicationId === application.id
                            ? "Updating…"
                            : "Restore"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
