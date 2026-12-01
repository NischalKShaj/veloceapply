"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import {
  Alert,
  LoadingState,
  PageHeader,
} from "@/components/workspace-ui";
import {
  getUserProfile,
  updateSessionUser,
  updateUserProfile,
  type UserSummary,
} from "@/lib/api";

export default function ProfileClient() {
  const [profile, setProfile] = useState<UserSummary | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;

    getUserProfile().then(
      (user) => {
        if (!active) return;
        setProfile(user);
        setName(user.name);
        setEmail(user.email);
      },
      (requestError: unknown) => {
        if (!active) return;
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load your profile.",
        );
      },
    ).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  async function reloadProfile() {
    setError("");
    setLoading(true);
    try {
      const user = await getUserProfile();
      setProfile(user);
      setName(user.name);
      setEmail(user.email);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load your profile.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);

    try {
      const updated = await updateUserProfile({
        name: name.trim(),
        email: email.trim(),
      });
      setProfile(updated);
      setName(updated.name);
      setEmail(updated.email);
      updateSessionUser(updated);
      setMessage("Your account profile has been updated.");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to update your profile.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="ACCOUNT"
        title="Profile & settings"
        description="Manage the account details used to sign in to VeloceApply."
      />

      {loading ? (
        <LoadingState label="Loading your profile…" />
      ) : !profile ? (
        <Alert>
          {error || "Your profile could not be loaded."}{" "}
          <button className="text-button" onClick={() => void reloadProfile()}>
            Try again
          </button>
        </Alert>
      ) : (
        <>
          {error && <Alert>{error}</Alert>}
          {message && <Alert type="success">{message}</Alert>}

          <div className="profile-settings-grid">
            <section className="content-card">
              <div className="settings-section-heading">
                <span className="section-index">01</span>
                <div>
                  <h2>Account details</h2>
                  <p>Update your name and sign-in email address.</p>
                </div>
              </div>
              <form className="form-stack" onSubmit={handleSubmit}>
                <label className="field">
                  <span>Full name</span>
                  <input
                    autoComplete="name"
                    className="input-field"
                    maxLength={100}
                    minLength={2}
                    onChange={(event) => setName(event.target.value)}
                    required
                    value={name}
                  />
                </label>
                <label className="field">
                  <span>Email address</span>
                  <input
                    autoComplete="email"
                    className="input-field"
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    type="email"
                    value={email}
                  />
                  <small>
                    If you change this address, use the new email the next time
                    you sign in.
                  </small>
                </label>
                <div className="form-actions">
                  <span className="muted-copy">
                    Changes apply immediately to this account.
                  </span>
                  <button
                    className="button button-primary"
                    disabled={saving}
                    type="submit"
                  >
                    {saving ? "Saving…" : "Save profile"}
                  </button>
                </div>
              </form>
            </section>

            <section className="content-card">
              <div className="settings-section-heading">
                <span className="section-index">02</span>
                <div>
                  <h2>Job-search setup</h2>
                  <p>Manage the profile and criteria used for job matching.</p>
                </div>
              </div>
              <div className="profile-settings-links">
                <Link href="/resume">
                  <span>
                    <strong>Resume profile</strong>
                    <small>Review your uploaded resume and extracted details.</small>
                  </span>
                  <span aria-hidden="true">→</span>
                </Link>
                <Link href="/preferences">
                  <span>
                    <strong>Job preferences</strong>
                    <small>Update roles, locations, skills and limits.</small>
                  </span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </section>
          </div>
        </>
      )}
    </>
  );
}
