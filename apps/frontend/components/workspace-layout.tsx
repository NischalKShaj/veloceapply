"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";

import {
  clearSession,
  getSessionSnapshot,
  getSessionUser,
  getSessionToken,
  subscribeToSession,
} from "@/lib/api";

const navigation = [
  { href: "/dashboard", label: "Overview", code: "OV" },
  { href: "/jobs", label: "Job matches", code: "JB" },
  { href: "/applications", label: "Applications", code: "AP" },
  { href: "/resume", label: "Resume", code: "RS" },
  { href: "/preferences", label: "Preferences", code: "PF" },
  { href: "/profile", label: "Profile", code: "PR" },
];

export default function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const sessionSnapshot = useSyncExternalStore(
    subscribeToSession,
    getSessionSnapshot,
    () => null,
  );
  const sessionToken =
    sessionSnapshot === null ? null : getSessionToken();
  const user = sessionToken ? getSessionUser() : null;

  useEffect(() => {
    if (!getSessionToken()) {
      router.replace("/login");
    }
  }, [router, sessionSnapshot]);

  const signOut = () => {
    clearSession();
    router.replace("/login");
  };

  if (!sessionToken) {
    return (
      <main className="screen-loader" aria-live="polite">
        <span className="spinner" />
        <p>Loading your workspace…</p>
      </main>
    );
  }

  return (
    <div className="workspace">
      <aside className="sidebar">
        <Link className="brand" href="/dashboard" aria-label="VeloceApply home">
          <span className="brand-mark">V</span>
          <span>
            <strong>VeloceApply</strong>
            <small>Career workspace</small>
          </span>
        </Link>

        <div className="sidebar-label">WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {navigation.map((item) => {
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                className={`nav-link${active ? " nav-link-active" : ""}`}
                href={item.href}
                key={item.href}
              >
                <span className="nav-code">{item.code}</span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-help">
          <span className="help-dot" />
          <div>
            <strong>Your profile, your pace</strong>
            <p>Automation only processes jobs that match your saved criteria.</p>
          </div>
        </div>
      </aside>

      <div className="workspace-main">
        <header className="topbar">
          <div className="mobile-brand">
            <span className="brand-mark">V</span>
            <strong>VeloceApply</strong>
          </div>
          <div className="topbar-spacer" />
          <div className="user-menu">
            <div className="user-avatar">
              {(user?.name?.trim().charAt(0) || "U").toUpperCase()}
            </div>
            <div className="user-details">
              <strong>{user?.name ?? "Your account"}</strong>
              <span>{user?.email ?? ""}</span>
            </div>
            <button className="button button-quiet" onClick={signOut}>
              Sign out
            </button>
          </div>
        </header>
        <main className="workspace-content">{children}</main>
      </div>
    </div>
  );
}
