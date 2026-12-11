import type { ReactNode } from "react";

export function formatDate(
  value: string | null | undefined,
  includeTime = false,
) {
  if (!value) return "Date unavailable";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";

  return includeTime
    ? date.toLocaleString("en-GB")
    : date.toLocaleDateString("en-GB");
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {action && <div className="page-header-action">{action}</div>}
    </div>
  );
}

export function Alert({
  children,
  type = "error",
}: {
  children: ReactNode;
  type?: "error" | "success" | "info";
}) {
  return (
    <div className={`alert alert-${type}`} role={type === "error" ? "alert" : "status"}>
      {children}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-mark">—</span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="loading-state" aria-live="polite">
      <span className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const labels: Record<string, string> = {
    in_progress: "In progress",
    submitted: "Submitted",
    prepared: "Awaiting approval",
    failed: "Failed",
    qualified: "Qualified",
    needs_review: "Needs review",
    not_qualified: "Not qualified",
    rejected: "Rejected",
    remote: "Remote",
    hybrid: "Hybrid",
    onsite: "On-site",
  };

  return (
    <span className={`status-badge status-${status}`}>
      {labels[status] ?? status}
    </span>
  );
}
