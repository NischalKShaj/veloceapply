"use client";

import Link from "next/link";
import Swal from "sweetalert2";
import { useCallback, useEffect, useState } from "react";

import { Alert, LoadingState, PageHeader } from "@/components/workspace-ui";
import {
  ApiError,
  getDashboard,
  getPreferences,
  getResumeProfile,
  pauseAutomation,
  startAutomation,
  type DashboardSummary,
} from "@/lib/api";

export default function DashboardClient() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [setupIssues, setSetupIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setError("");
    setRefreshing(true);
    try {
      setSummary(await getDashboard());
      setError("");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load your dashboard.",
      );
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const loadSummary = () => {
      getDashboard().then(
        (dashboard) => {
          if (!active) return;
          setSummary(dashboard);
          setError("");
        },
        (requestError: unknown) => {
          if (!active) return;
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load your dashboard.",
          );
        },
      );
    };

    loadSummary();
    const intervalId = window.setInterval(loadSummary, 30_000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  async function updateAutomation(shouldStart: boolean) {
    setActionError("");
    setBusy(true);
    try {
      if (shouldStart) {
        await startAutomation();
      } else {
        await pauseAutomation();
      }
      await refresh();
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to update automation.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleAutomationClick() {
    if (summary?.automation.isActive) {
      await updateAutomation(false);
      return;
    }

    setActionError("");
    setSetupIssues([]);
    setBusy(true);

    try {
      const [resumeResult, preferencesResult] = await Promise.allSettled([
        getResumeProfile(),
        getPreferences(),
      ]);
      const missing: string[] = [];

      if (resumeResult.status === "rejected") {
        if (
          resumeResult.reason instanceof ApiError &&
          resumeResult.reason.status === 404
        ) {
          missing.push("Upload a resume");
        } else {
          throw resumeResult.reason;
        }
      }

      if (preferencesResult.status === "rejected") {
        if (
          preferencesResult.reason instanceof ApiError &&
          preferencesResult.reason.status === 404
        ) {
          missing.push("Save job preferences");
        } else {
          throw preferencesResult.reason;
        }
      } else if (
        preferencesResult.value.targetRoles.length === 0 ||
        preferencesResult.value.workMode.length === 0
      ) {
        missing.push("Complete required job preferences");
      }

      if (missing.length > 0) {
        setSetupIssues(missing);
        return;
      }
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to verify your automation setup.",
      );
      return;
    } finally {
      setBusy(false);
    }

    const confirmation = await Swal.fire({
      title: "Start an automation run?",
      text: "This queues one run now, then schedules a run each day at 10:00 IST while automation is active. Each run uses your saved resume and preferences to find and match jobs, then processes eligible applications within your daily limit.",
      icon: "info",
      iconColor: "#176f50",
      footer:
        "Job searches use the shared provider API quota and may be skipped if it is exhausted. External portal applications are prepared for you to complete. Pausing prevents future scheduled runs; an in-progress run may finish.",
      showCancelButton: true,
      confirmButtonText: "Start automation",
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

    if (confirmation.isConfirmed) {
      await updateAutomation(true);
    }
  }

  if (!summary && !error) {
    return <LoadingState label="Loading your dashboard…" />;
  }

  if (!summary) {
    return (
      <>
        <PageHeader
          eyebrow="YOUR JOB SEARCH"
          title="Overview"
          description="A clear view of your search, matches, and applications."
        />
        <Alert>
          {error}{" "}
          <button className="text-button" onClick={() => void refresh()}>
            Try again
          </button>
        </Alert>
      </>
    );
  }

  const data = summary;
  const usagePercent =
    data.applications.dailyLimit > 0
      ? Math.min(
          100,
          (data.applications.today / data.applications.dailyLimit) * 100,
        )
      : 0;

  return (
    <>
      <PageHeader
        eyebrow="YOUR JOB SEARCH"
        title="Overview"
        description="A clear view of your search, matches, and applications."
        action={
          <div className="dashboard-actions">
            <button
              className="button button-secondary"
              disabled={refreshing}
              onClick={() => void refresh()}
              type="button"
            >
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            <button
              className={`button ${
                data.automation.isActive
                  ? "button-secondary"
                  : "button-primary"
              }`}
              disabled={busy}
              onClick={handleAutomationClick}
              type="button"
            >
              {busy
                ? "Please wait…"
                : data.automation.isActive
                  ? "Pause automation"
                  : "Start automation"}
            </button>
          </div>
        }
      />

      {error && (
        <Alert>
          {error}{" "}
          <button className="text-button" onClick={() => void refresh()}>
            Try again
          </button>
        </Alert>
      )}
      {actionError && <Alert>{actionError}</Alert>}
      {setupIssues.length > 0 && (
        <Alert type="info">
          <strong>Complete these steps before starting automation:</strong>
          <ul className="setup-issue-list">
            {setupIssues.map((issue) => (
              <li key={issue}>
                {issue}
                {issue === "Upload a resume" && (
                  <>
                    {" — "}
                    <Link href="/resume">go to Resume</Link>
                  </>
                )}
                {(issue === "Save job preferences" ||
                  issue === "Complete required job preferences") && (
                  <>
                    {" — "}
                    <Link href="/preferences">go to Preferences</Link>
                  </>
                )}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      <section className="automation-banner">
        <div className="automation-indicator">
          <span
            className={`automation-dot ${
              data.automation.isActive ? "automation-dot-active" : ""
            }`}
          />
          <div>
            <strong>
              Automation {data.automation.isActive ? "is active" : "is paused"}
            </strong>
            <p>
              {data.automation.isActive
                ? "Automation runs once when started, then daily at 10:00 IST while active."
                : "Start automation when your resume and job preferences are ready."}
            </p>
          </div>
        </div>
        <Link className="subtle-link" href="/preferences">
          Review preferences <span aria-hidden="true">→</span>
        </Link>
      </section>

      <section className="metric-grid" aria-label="Job search summary">
        <article className="metric-card">
          <span className="metric-label">Jobs discovered</span>
          <strong className="metric-value">{data.jobs.discovered}</strong>
          <span className="metric-caption">
            Jobs considered for your preferences
          </span>
        </article>
        <article className="metric-card">
          <span className="metric-label">Profile matches</span>
          <strong className="metric-value">{data.jobs.matching}</strong>
          <span className="metric-caption">Qualified for your preferences</span>
        </article>
        <article className="metric-card">
          <span className="metric-label">Submitted</span>
          <strong className="metric-value">{data.applications.submitted}</strong>
          <span className="metric-caption">Applications sent successfully</span>
        </article>
        <article className="metric-card">
          <span className="metric-label">Prepared</span>
          <strong className="metric-value">{data.applications.prepared}</strong>
          <span className="metric-caption">Ready for an external portal</span>
        </article>
      </section>

      <section className="dashboard-lower-grid">
        <article className="content-card">
          <div className="card-heading">
            <div>
              <p className="eyebrow">DAILY ACTIVITY</p>
              <h2>Application usage</h2>
            </div>
            <Link className="subtle-link" href="/applications">
              View applications <span aria-hidden="true">→</span>
            </Link>
          </div>
          <div className="usage-summary">
            <strong>{data.applications.today}</strong>
            <span>
              of {data.applications.dailyLimit || "—"} applications today
            </span>
          </div>
          <div
            className="usage-track"
            role="progressbar"
            aria-label="Daily application usage"
            aria-valuenow={data.applications.today}
            aria-valuemin={0}
            aria-valuemax={data.applications.dailyLimit}
          >
            <span style={{ width: `${usagePercent}%` }} />
          </div>
          <div className="usage-footer">
            <span>{data.applications.inProgress} in progress</span>
            <span>{data.applications.failed} failed</span>
          </div>
        </article>

        <article className="content-card setup-card">
          <p className="eyebrow">GET STARTED</p>
          <h2>Build your search profile</h2>
          <p className="muted-copy">
            Add your resume and preferences to make matches more relevant.
          </p>
          <div className="setup-links">
            <Link href="/resume">
              <span className="setup-number">01</span>
              <span>
                <strong>Upload your resume</strong>
                <small>We’ll extract your profile and skills</small>
              </span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link href="/preferences">
              <span className="setup-number">02</span>
              <span>
                <strong>Set job preferences</strong>
                <small>Roles, locations, and work modes</small>
              </span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </article>
      </section>

    </>
  );
}
