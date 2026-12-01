"use client";

import { useEffect, useRef, useState } from "react";

import {
  Alert,
  EmptyState,
  LoadingState,
  PageHeader,
} from "@/components/workspace-ui";
import {
  ApiError,
  apiBlob,
  getResumeProfile,
  type ResumeProfile,
  uploadResume,
} from "@/lib/api";

const webUrl = (value: string) => {
  try {
    const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
};

const formatFileSize = (size: number) =>
  size < 1024 * 1024
    ? `${Math.max(1, Math.round(size / 1024))} KB`
    : `${(size / (1024 * 1024)).toFixed(1)} MB`;

function ProfileLink({ label, value }: { label: string; value: string }) {
  const href = webUrl(value);

  return (
    <div>
      <span>{label}</span>
      <strong>
        {href ? (
          <a href={href} rel="noopener noreferrer" target="_blank">
            {value}
          </a>
        ) : (
          value
        )}
      </strong>
    </div>
  );
}

export default function ResumeClient() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState<ResumeProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;

    getResumeProfile()
      .then((resumeProfile) => {
        if (!active) return;
        setProfile(resumeProfile);
        setError("");
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        if (requestError instanceof ApiError && requestError.status === 404) {
          setProfile(null);
          return;
        }

        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load your resume profile.",
        );
      })
      .finally(() => {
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
      setProfile(await getResumeProfile());
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 404) {
        setProfile(null);
        return;
      }
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load your resume profile.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleUpload(file?: File) {
    if (!file) return;
    setError("");
    setMessage("");

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please choose a PDF resume.");
      return;
    }

    if (file.type && file.type !== "application/pdf") {
      setError("The selected file is not a PDF.");
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      setError("The PDF must be 20 MB or smaller.");
      return;
    }

    setUploading(true);
    try {
      const savedProfile = await uploadResume(file);
      setProfile(savedProfile);
      setMessage("Resume uploaded and parsed successfully.");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to process the selected resume.",
      );
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function downloadResume() {
    if (!profile) return;
    setError("");
    setDownloading(true);
    try {
      const blob = await apiBlob("/resumes/download");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = profile.originalResume.fileName;
      link.click();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to download your original resume.",
      );
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="PROFILE SOURCE"
        title="Resume"
        description="Your original resume is stored unchanged. Extracted details are used to match relevant jobs."
        action={
          profile ? (
            <button
              className="button button-secondary"
              disabled={downloading}
              onClick={downloadResume}
            >
              {downloading ? "Preparing…" : "Download original"}
            </button>
          ) : undefined
        }
      />

      {error && <Alert>{error}</Alert>}
      {message && <Alert type="success">{message}</Alert>}

      <section className="content-card resume-upload-card">
        <div className="upload-copy">
          <div className="upload-symbol">PDF</div>
          <div>
            <h2>{profile ? "Replace your resume" : "Upload your resume"}</h2>
            <p className="muted-copy">
              Choose a PDF file up to 20 MB. We’ll extract your profile and keep
              the original file available for applications.
            </p>
          </div>
        </div>
        <input
          accept="application/pdf,.pdf"
          className="visually-hidden"
          onChange={(event) => void handleUpload(event.target.files?.[0])}
          ref={inputRef}
          type="file"
        />
        <button
          className="button button-primary"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? "Uploading and parsing…" : profile ? "Choose new PDF" : "Choose PDF"}
        </button>
      </section>

      {loading ? (
        <LoadingState label="Loading resume profile…" />
      ) : !profile && !error ? (
        <EmptyState
          title="Your resume profile will appear here"
          description="Upload a PDF resume to extract your skills, experience, education, and contact details."
        />
      ) : profile ? (
        <div className="resume-grid">
          <section className="content-card resume-profile-card">
            <div className="card-heading">
              <div>
                <p className="eyebrow">EXTRACTED PROFILE</p>
                <h2>{profile.personalInfo.name || "Candidate profile"}</h2>
              </div>
              <span className="status-badge status-submitted">Parsed</span>
            </div>
            <div className="profile-facts">
              {profile.personalInfo.email && (
                <div>
                  <span>Email</span>
                  <strong>{profile.personalInfo.email}</strong>
                </div>
              )}
              {profile.personalInfo.phone && (
                <div>
                  <span>Phone</span>
                  <strong>{profile.personalInfo.phone}</strong>
                </div>
              )}
              {profile.personalInfo.location && (
                <div>
                  <span>Location</span>
                  <strong>{profile.personalInfo.location}</strong>
                </div>
              )}
              {profile.personalInfo.linkedIn && (
                <ProfileLink
                  label="LinkedIn"
                  value={profile.personalInfo.linkedIn}
                />
              )}
              {profile.personalInfo.github && (
                <ProfileLink label="GitHub" value={profile.personalInfo.github} />
              )}
              {profile.personalInfo.portfolio && (
                <ProfileLink
                  label="Portfolio"
                  value={profile.personalInfo.portfolio}
                />
              )}
              <div>
                <span>Original file</span>
                <strong>
                  {profile.originalResume.fileName} ·{" "}
                  {formatFileSize(profile.originalResume.fileSize)}
                </strong>
              </div>
            </div>
            {profile.professionalSummary && (
              <div className="profile-section">
                <h3>Professional summary</h3>
                <p>{profile.professionalSummary}</p>
              </div>
            )}
            <div className="profile-section">
              <h3>Skills</h3>
              {profile.skills.length > 0 ? (
                <div className="skill-list">
                  {profile.skills.map((skill) => (
                    <span className="skill-chip skill-match" key={skill}>
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="muted-copy">No skills were extracted.</p>
              )}
            </div>
          </section>

          <section className="content-card">
            <div className="card-heading">
              <div>
                <p className="eyebrow">PROJECTS</p>
                <h2>Selected work</h2>
              </div>
            </div>
            {profile.projects.length > 0 ? (
              <div className="resume-project-list">
                {profile.projects.map((project, index) => {
                  const projectUrl = project.url ? webUrl(project.url) : null;

                  return (
                    <article
                      className="resume-project"
                      key={`${project.name}-${index}`}
                    >
                      <h3>{project.name}</h3>
                      {project.description && <p>{project.description}</p>}
                      {project.technologies.length > 0 && (
                        <div className="skill-list">
                          {project.technologies.map((technology) => (
                            <span className="plain-chip" key={technology}>
                              {technology}
                            </span>
                          ))}
                        </div>
                      )}
                      {project.url && (
                        <p>
                          {projectUrl ? (
                            <a
                              className="subtle-link"
                              href={projectUrl}
                              rel="noopener noreferrer"
                              target="_blank"
                            >
                              View project ↗
                            </a>
                          ) : (
                            project.url
                          )}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="muted-copy">No projects were extracted.</p>
            )}
          </section>

          <section className="content-card">
            <div className="card-heading">
              <div>
                <p className="eyebrow">CAREER HISTORY</p>
                <h2>Experience & education</h2>
              </div>
            </div>
            {profile.experience.length > 0 ? (
              <div className="timeline">
                {profile.experience.map((item, index) => (
                  <article className="timeline-item" key={`${item.company}-${index}`}>
                    <span className="timeline-dot" />
                    <div>
                      <h3>{item.designation}</h3>
                      <p className="timeline-company">
                        {item.company}
                        {item.location ? ` · ${item.location}` : ""}
                      </p>
                      <span className="timeline-date">
                        {item.startDate || "Start date unavailable"} —{" "}
                        {item.endDate || "End date unavailable"}
                      </span>
                      {item.employmentType && (
                        <span className="timeline-date">
                          {item.employmentType}
                        </span>
                      )}
                      {item.responsibilities.length > 0 && (
                        <ul className="resume-responsibilities">
                          {item.responsibilities.map((responsibility) => (
                            <li key={responsibility}>{responsibility}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="muted-copy">No experience was extracted.</p>
            )}
            {profile.education.length > 0 && (
              <div className="profile-section">
                <h3>Education</h3>
                {profile.education.map((item, index) => (
                  <p className="education-item" key={`${item.institution}-${index}`}>
                    <strong>{item.degree}</strong>
                    <span>
                      {item.institution}
                      {item.fieldOfStudy ? ` · ${item.fieldOfStudy}` : ""}
                    </span>
                    <span>
                      {item.startDate || "Start date unavailable"} —{" "}
                      {item.endDate || "End date unavailable"}
                      {item.grade ? ` · ${item.grade}` : ""}
                    </span>
                  </p>
                ))}
              </div>
            )}
            <div className="profile-section">
              <h3>Certifications</h3>
              {profile.certifications.length > 0 ? (
                <div className="resume-certification-list">
                  {profile.certifications.map((certification, index) => (
                    <p
                      className="education-item"
                      key={`${certification.name}-${index}`}
                    >
                      <strong>{certification.name}</strong>
                      <span>
                        {certification.issuer || "Issuer unavailable"}
                        {certification.issueDate
                          ? ` · ${certification.issueDate}`
                          : ""}
                      </span>
                    </p>
                  ))}
                </div>
              ) : (
                <p className="muted-copy">No certifications were extracted.</p>
              )}
            </div>
            <div className="profile-section">
              <h3>Languages</h3>
              {profile.languages.length > 0 ? (
                <div className="skill-list">
                  {profile.languages.map((language) => (
                    <span className="plain-chip" key={language}>
                      {language}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="muted-copy">No languages were extracted.</p>
              )}
            </div>
          </section>
        </div>
      ) : (
        <button
          className="button button-secondary"
          onClick={() => {
            setError("");
            setLoading(true);
            void reloadProfile();
          }}
        >
          Try again
        </button>
      )}
    </>
  );
}
