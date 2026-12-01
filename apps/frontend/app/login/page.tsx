"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { login, saveSession } from "@/lib/api";
import { Alert } from "@/components/workspace-ui";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);

    try {
      const session = await login(email.trim(), password);
      saveSession(session);
      router.replace("/dashboard");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to log in. Please try again.",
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
          <p className="eyebrow eyebrow-light">A clearer path to your next role</p>
          <h1>Spend less time applying. More time moving forward.</h1>
          <p>
            Bring your resume and preferences. We’ll help you discover relevant
            opportunities and keep every next step in one place.
          </p>
        </div>
        <span className="auth-aside-foot">Your search, organized.</span>
      </section>

      <section className="auth-panel">
        <div className="auth-form-wrap">
          <p className="eyebrow">WELCOME BACK</p>
          <h2>Sign in to your account</h2>
          <p className="muted-copy">
            Pick up where you left off in your job search.
          </p>

          {error && <Alert>{error}</Alert>}

          <form className="form-stack" onSubmit={handleSubmit}>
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
                autoComplete="current-password"
                className="input-field"
                minLength={8}
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </label>
            <button className="button button-primary button-wide" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <p className="auth-footer">
            New to VeloceApply? <Link href="/register">Create an account</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
