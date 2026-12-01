"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { register } from "@/lib/api";
import { Alert } from "@/components/workspace-ui";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);

    try {
      await register(name.trim(), email.trim(), password);
      router.replace("/login");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to create your account. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-aside">
        <Link className="brand brand-light" href="/">
          <span className="brand-mark">V</span>
          <span>
            <strong>VeloceApply</strong>
            <small>Career workspace</small>
          </span>
        </Link>
        <div className="auth-aside-copy">
          <p className="eyebrow eyebrow-light">Start with your profile</p>
          <h1>A more focused job search begins here.</h1>
          <p>
            Your resume and preferences stay at the center of every match, so
            you can focus on the opportunities that matter.
          </p>
        </div>
        <span className="auth-aside-foot">One profile. Better direction.</span>
      </section>

      <section className="auth-panel">
        <div className="auth-form-wrap">
          <p className="eyebrow">CREATE YOUR ACCOUNT</p>
          <h2>Get started</h2>
          <p className="muted-copy">
            Create an account to set up your job-search workspace.
          </p>

          {error && <Alert>{error}</Alert>}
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
            </label>
            <label className="field">
              <span>Password</span>
              <input
                autoComplete="new-password"
                className="input-field"
                minLength={8}
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
              <small>Use at least 8 characters.</small>
            </label>
            <button className="button button-primary button-wide" disabled={busy}>
              {busy ? "Creating account…" : "Create account"}
            </button>
          </form>

          <p className="auth-footer">
            Already have an account? <Link href="/login">Sign in</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
