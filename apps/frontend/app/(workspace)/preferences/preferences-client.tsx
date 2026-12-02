"use client";

import Link from "next/link";
import Swal from "sweetalert2";
import { useCallback, useEffect, useState, type FormEvent } from "react";

import {
  Alert,
  LoadingState,
  PageHeader,
} from "@/components/workspace-ui";
import {
  ApiError,
  getPreferences,
  getResumeProfile,
  getUserProfile,
  savePreferences,
  updateAutoSubmitEnabled,
  type CandidatePreferences,
} from "@/lib/api";
import { updateAutoSubmitWithConfirmation } from "@/lib/auto-submit";

const defaultPreferences: CandidatePreferences = {
  targetRoles: [],
  preferredLocations: [],
  workMode: ["remote"],
  minSalaryLpa: 0,
  experienceYears: 0,
  mandatorySkills: [],
  preferredSkills: [],
  minMatchScore: 75,
  dailyApplicationLimit: 5,
  isActive: false,
};

const asText = (values: string[]) => values.join(", ");
const asList = (value: string) =>
  value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

export default function PreferencesClient() {
  const [preferences, setPreferences] =
    useState<CandidatePreferences>(defaultPreferences);
  const [roles, setRoles] = useState("");
  const [locations, setLocations] = useState("");
  const [mandatorySkills, setMandatorySkills] = useState("");
  const [preferredSkills, setPreferredSkills] = useState("");
  const [resumeSkills, setResumeSkills] = useState<string[] | null>(null);
  const [resumeSkillsError, setResumeSkillsError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [autoSubmitEnabled, setAutoSubmitEnabled] = useState(false);
  const [autoSubmitLoading, setAutoSubmitLoading] = useState(true);
  const [autoSubmitReady, setAutoSubmitReady] = useState(false);
  const [autoSubmitSaving, setAutoSubmitSaving] = useState(false);
  const [autoSubmitError, setAutoSubmitError] = useState("");
  const [autoSubmitMessage, setAutoSubmitMessage] = useState("");

  const applyPreferences = useCallback((saved: CandidatePreferences) => {
    setPreferences(saved);
    setRoles(asText(saved.targetRoles));
    setLocations(asText(saved.preferredLocations));
    setMandatorySkills(asText(saved.mandatorySkills));
    setPreferredSkills(asText(saved.preferredSkills));
  }, []);

  useEffect(() => {
    let active = true;

    getPreferences()
      .then((saved) => {
        if (!active) return;
        setError("");
        applyPreferences(saved);
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        if (requestError instanceof ApiError && requestError.status === 404) {
          setError("");
          setPreferences(defaultPreferences);
          return;
        }

        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load preferences.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applyPreferences]);

  useEffect(() => {
    let active = true;

    getUserProfile().then(
      (profile) => {
        if (!active) return;
        setAutoSubmitEnabled(profile.autoSubmitEnabled);
        setAutoSubmitReady(true);
        setAutoSubmitError("");
      },
      (requestError: unknown) => {
        if (!active) return;
        setAutoSubmitError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load your automatic submission setting.",
        );
      },
    ).finally(() => {
      if (active) setAutoSubmitLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    getResumeProfile().then(
      (profile) => {
        if (!active) return;

        const skills = profile.skills
          .map((skill) => skill.trim())
          .filter(Boolean);
        setResumeSkills(
          Array.from(
            new Map(skills.map((skill) => [skill.toLowerCase(), skill])).values(),
          ),
        );
        setResumeSkillsError("");
      },
      (requestError: unknown) => {
        if (!active) return;
        if (requestError instanceof ApiError && requestError.status === 404) {
          setResumeSkills([]);
          return;
        }

        setResumeSkillsError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load skills from your resume.",
        );
      },
    );

    return () => {
      active = false;
    };
  }, []);

  async function reloadPreferences() {
    setError("");
    setLoading(true);
    try {
      applyPreferences(await getPreferences());
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 404) {
        setPreferences(defaultPreferences);
        return;
      }
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load preferences.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function reloadAutoSubmitSetting() {
    setAutoSubmitError("");
    setAutoSubmitLoading(true);
    try {
      const profile = await getUserProfile();
      setAutoSubmitEnabled(profile.autoSubmitEnabled);
      setAutoSubmitReady(true);
    } catch (requestError) {
      setAutoSubmitError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load your automatic submission setting.",
      );
    } finally {
      setAutoSubmitLoading(false);
    }
  }

  async function handleAutoSubmitChange(enabled: boolean) {
    setAutoSubmitError("");
    setAutoSubmitMessage("");
    setAutoSubmitSaving(true);

    try {
      const updatedProfile = await updateAutoSubmitWithConfirmation(
        enabled,
        async () => {
          const confirmation = await Swal.fire({
            title: "Enable automatic submissions?",
            text: "Eligible email and supported job-portal applications may be submitted automatically when they meet your preferences and pass all safety checks.",
            icon: "warning",
            showCancelButton: true,
            confirmButtonText: "Enable auto-submit",
            cancelButtonText: "Keep it off",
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
          return confirmation.isConfirmed;
        },
        updateAutoSubmitEnabled,
      );

      if (!updatedProfile) return;
      setAutoSubmitEnabled(updatedProfile.autoSubmitEnabled);
      setAutoSubmitReady(true);

      try {
        const persistedProfile = await getUserProfile();
        setAutoSubmitEnabled(persistedProfile.autoSubmitEnabled);
      } catch {
        setAutoSubmitError(
          "The setting was saved, but its latest value could not be refreshed.",
        );
        return;
      }

      setAutoSubmitMessage(
        updatedProfile.autoSubmitEnabled
          ? "Automatic submission is enabled."
          : "Automatic submission is disabled.",
      );
    } catch (requestError) {
      setAutoSubmitError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to update automatic submission.",
      );
    } finally {
      setAutoSubmitSaving(false);
    }
  }

  function update<K extends keyof CandidatePreferences>(
    key: K,
    value: CandidatePreferences[K],
  ) {
    setPreferences((current) => ({ ...current, [key]: value }));
  }

  function toggleWorkMode(mode: CandidatePreferences["workMode"][number]) {
    const selected = preferences.workMode.includes(mode)
      ? preferences.workMode.filter((item) => item !== mode)
      : [...preferences.workMode, mode];

    update("workMode", selected);
  }

  function toggleResumeSkill(skill: string) {
    setMandatorySkills((current) => {
      const selectedSkills = asList(current);
      const alreadySelected = selectedSkills.some(
        (selected) => selected.toLowerCase() === skill.toLowerCase(),
      );

      return asText(
        alreadySelected
          ? selectedSkills.filter(
              (selected) => selected.toLowerCase() !== skill.toLowerCase(),
            )
          : [...selectedSkills, skill],
      );
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preferences.workMode.length === 0) {
      setError("Select at least one work mode before saving your preferences.");
      return;
    }

    setError("");
    setMessage("");
    setSaving(true);

    const payload: CandidatePreferences = {
      ...preferences,
      targetRoles: asList(roles),
      preferredLocations: asList(locations),
      mandatorySkills: asList(mandatorySkills),
      preferredSkills: asList(preferredSkills),
    };

    try {
      const saved = await savePreferences(payload);
      setPreferences(saved);
      setMessage("Your job preferences have been saved.");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to save preferences.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingState label="Loading your preferences…" />;

  if (error) {
    return (
      <>
        <PageHeader
          eyebrow="PERSONALIZE YOUR SEARCH"
          title="Job preferences"
          description="These settings guide discovery and help determine which jobs are a fit."
        />
        <Alert>
          {error}{" "}
          <button
            className="text-button"
            onClick={() => {
              setError("");
              setLoading(true);
              void reloadPreferences();
            }}
          >
            Try again
          </button>
        </Alert>
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="PERSONALIZE YOUR SEARCH"
        title="Job preferences"
        description="These settings guide discovery and help determine which jobs are a fit."
      />

      {error && <Alert>{error}</Alert>}
      {message && <Alert type="success">{message}</Alert>}

      <form className="settings-form" onSubmit={handleSubmit}>
        <section className="content-card settings-card">
          <div className="settings-section-heading">
            <span className="section-index">01</span>
            <div>
              <h2>Roles & locations</h2>
              <p>Tell us where and what you want to work on.</p>
            </div>
          </div>
          <label className="field">
            <span>Target roles <b aria-hidden="true">*</b></span>
            <textarea
              className="input-field textarea-field"
              onChange={(event) => setRoles(event.target.value)}
              placeholder="Backend Developer, Platform Engineer"
              required
              rows={2}
              value={roles}
            />
            <small>Separate multiple roles with commas.</small>
          </label>
          <label className="field">
            <span>Preferred locations</span>
            <textarea
              className="input-field textarea-field"
              onChange={(event) => setLocations(event.target.value)}
              placeholder="Bengaluru, Remote, Hyderabad"
              rows={2}
              value={locations}
            />
            <small>Leave blank if you’re open to any location.</small>
          </label>
          <fieldset className="field workmode-field">
            <legend>Work mode</legend>
            <div className="checkbox-grid">
              {(["remote", "hybrid", "onsite"] as const).map((mode) => (
                <label className="checkbox-option" key={mode}>
                  <input
                    checked={preferences.workMode.includes(mode)}
                    onChange={() => toggleWorkMode(mode)}
                    type="checkbox"
                  />
                  <span>{mode === "onsite" ? "On-site" : mode}</span>
                </label>
              ))}
            </div>
            {preferences.workMode.length === 0 && (
              <small className="field-validation" role="status">
                Select at least one work mode.
              </small>
            )}
          </fieldset>
        </section>

        <section className="content-card settings-card">
          <div className="settings-section-heading">
            <span className="section-index">02</span>
            <div>
              <h2>Skills & experience</h2>
              <p>Separate must-haves from skills you’d like to use.</p>
            </div>
          </div>
          <label className="field">
            <span>Mandatory skills</span>
            <textarea
              className="input-field textarea-field"
              onChange={(event) => setMandatorySkills(event.target.value)}
              placeholder="Node.js, TypeScript"
              rows={2}
              value={mandatorySkills}
            />
            <small>Jobs are evaluated against these required skills.</small>
          </label>
          <fieldset className="field workmode-field">
            <legend>Skills extracted from your resume</legend>
            <small>
              Select the skills you want to require for job matches.
            </small>
            {resumeSkillsError && <Alert>{resumeSkillsError}</Alert>}
            {resumeSkills === null && !resumeSkillsError && (
              <small>Loading resume skills…</small>
            )}
            {resumeSkills && resumeSkills.length > 0 && (
              <div className="checkbox-grid">
                {resumeSkills.map((skill) => (
                  <label className="checkbox-option" key={skill}>
                    <input
                      checked={asList(mandatorySkills).some(
                        (selected) =>
                          selected.toLowerCase() === skill.toLowerCase(),
                      )}
                      onChange={() => toggleResumeSkill(skill)}
                      type="checkbox"
                    />
                    <span>{skill}</span>
                  </label>
                ))}
              </div>
            )}
            {resumeSkills?.length === 0 && !resumeSkillsError && (
              <small>
                No resume skills found.{" "}
                <Link href="/resume">Upload a resume</Link> to populate this
                list.
              </small>
            )}
          </fieldset>
          <label className="field">
            <span>Preferred skills</span>
            <textarea
              className="input-field textarea-field"
              onChange={(event) => setPreferredSkills(event.target.value)}
              placeholder="Redis, AWS"
              rows={2}
              value={preferredSkills}
            />
          </label>
          <label className="field field-narrow">
            <span>Years of experience</span>
            <input
              className="input-field"
              min={0}
              onChange={(event) =>
                update("experienceYears", Number(event.target.value))
              }
              type="number"
              value={preferences.experienceYears}
            />
          </label>
        </section>

        <section className="content-card settings-card">
          <div className="settings-section-heading">
            <span className="section-index">03</span>
            <div>
              <h2>Application criteria</h2>
              <p>Control your match threshold and daily application volume.</p>
            </div>
          </div>
          <div className="settings-number-grid">
            <label className="field">
              <span>Minimum salary (LPA)</span>
              <input
                className="input-field"
                min={0}
                onChange={(event) =>
                  update("minSalaryLpa", Number(event.target.value))
                }
                type="number"
                value={preferences.minSalaryLpa}
              />
            </label>
            <label className="field">
              <span>Minimum match score (%)</span>
              <input
                className="input-field"
                max={100}
                min={0}
                onChange={(event) =>
                  update("minMatchScore", Number(event.target.value))
                }
                type="number"
                value={preferences.minMatchScore}
              />
            </label>
            <label className="field">
              <span>Daily application limit</span>
              <input
                className="input-field"
                max={50}
                min={1}
                onChange={(event) =>
                  update("dailyApplicationLimit", Number(event.target.value))
                }
                type="number"
                value={preferences.dailyApplicationLimit}
              />
            </label>
          </div>
        </section>

        <section className="content-card settings-card">
          <div className="settings-section-heading">
            <span className="section-index">04</span>
            <div>
              <h2>Automatic submission</h2>
              <p>Choose whether eligible applications can be sent for you.</p>
            </div>
          </div>
          <p>
            When enabled, eligible email and supported job-portal applications
            may be submitted automatically after the existing safety checks.
            Unsupported questions and verification challenges still require
            manual review.
          </p>
          <p className="muted-copy">
            Current criteria: at least {preferences.minMatchScore}% match and
            up to {preferences.dailyApplicationLimit} applications per day.
          </p>
          {autoSubmitError && (
            <Alert>
              {autoSubmitError}{" "}
              <button
                className="text-button"
                disabled={autoSubmitLoading || autoSubmitSaving}
                onClick={() => void reloadAutoSubmitSetting()}
                type="button"
              >
                Retry
              </button>
            </Alert>
          )}
          {autoSubmitMessage && (
            <Alert type="success">{autoSubmitMessage}</Alert>
          )}
          {autoSubmitLoading || !autoSubmitReady ? (
            <small>
              {autoSubmitLoading
                ? "Loading automatic submission setting…"
                : "Automatic submission setting is unavailable until it can be refreshed."}
            </small>
          ) : (
            <label className="checkbox-option">
              <input
                checked={autoSubmitEnabled}
                disabled={autoSubmitSaving}
                onChange={(event) =>
                  void handleAutoSubmitChange(event.target.checked)
                }
                role="switch"
                type="checkbox"
              />
              <span>
                {autoSubmitSaving
                  ? "Updating…"
                  : autoSubmitEnabled
                    ? "Auto-submit is on"
                    : "Auto-submit is off"}
              </span>
            </label>
          )}
        </section>

        <div className="form-actions">
          <p>Automation status is managed from your dashboard.</p>
          <button
            className="button button-primary"
            disabled={saving || preferences.workMode.length === 0}
            type="submit"
          >
            {saving ? "Saving…" : "Save preferences"}
          </button>
        </div>
      </form>
    </>
  );
}
