# VeloceApply

VeloceApply is a job-discovery and application workspace. It uses a candidate's
resume and saved preferences to find and score jobs, track applications, and
automate parts of the application workflow.

## What it does

- Accounts and profile management with authenticated workspace pages.
- Resume upload and profile extraction with an AI provider.
- Saved job-search preferences, including roles, locations, work modes, match
  score, and a daily application limit.
- Job discovery through Jobvetta, followed by matching and qualification.
- Job-match and application lists with filters, details, and status tracking.
- Background automation for discovery and eligible applications. Automation
  runs once when started and is then scheduled daily at 10:00 India Standard
  Time while active.
- Supported external-portal applications can be prepared for the user to
  complete. Browser assistance is limited to supported portals, and portal
  submission requires explicit authorization and configuration.

## End-to-end user journey

1. **Create an account.** Register and sign in. The API returns a signed
   session token; the browser keeps it in session storage and sends it with
   authenticated requests.
2. **Build a candidate profile.** Upload a resume. The backend extracts its
   text, asks the configured AI provider to produce a structured profile, and
   saves the profile and original resume. Review the extracted information and
   complete the candidate's job preferences.
3. **Set preferences.** Choose target roles, locations, work modes, skills,
   minimum match score, salary and experience criteria, and the daily
   application limit. A resume and preferences with target roles and work
   modes are required to start automation.
4. **Discover and evaluate jobs.** A run searches Jobvetta, stores/updates
   discovered jobs, and calculates a user-specific score for active jobs.
   The scoring formula and qualification gates are described in
   [Match scoring and qualification](#match-scoring-and-qualification).
5. **Review matches.** The Job Matches page lists evaluated jobs and labels
   them Qualified or Not qualified. A qualified match is not itself an
   application. Review the score, matched/missing skills, and job details
   before deciding what to do.
6. **Create/process applications.** Automation selects qualified matches that
   meet the saved minimum score, have no existing application, and fit within
   the remaining daily limit. Applications can be sent by email when eligible;
   otherwise, email and external-portal applications may be prepared for review
   or completion. Supported portal automation has additional authorization
   and feature-flag checks.
7. **Track progress.** The Applications page shows each application, its
   method, result, and (for browser-assisted applications) browser execution
   status. Users can review details and complete or update eligible prepared
   applications.
8. **Control future runs.** Starting automation queues a run immediately and
   schedules daily runs at 10:00 India Standard Time. Pausing removes future
   scheduled runs; an already-running job may finish.

## Jobs, qualification, and applications

These are separate counts and concepts:

- **Discovered/evaluated job:** a job has been found and evaluated against the
  candidate's profile. It may still be unqualified.
- **Qualified match:** the score and qualification checks meet the saved
  criteria. Qualification does not create an application.
- **Application:** a distinct record is created when an application is
  processed or prepared. A discovered job, including an unqualified one, does
  not count toward application usage unless an application record exists.

The application result can be:

| Result | Meaning |
| --- | --- |
| `in_progress` | An application submission is being processed. |
| `submitted` | Submission was confirmed by email or supported portal automation, or the user marked a prepared portal application as submitted. A manually marked portal application is the user's confirmation, not an independent portal receipt. |
| `prepared` | Application information is ready for review, manual sending, or completion on the external portal. It has not necessarily been sent. |
| `failed` | Processing or sending failed. Review the message on the application details page. |

External portal execution also has its own status (for example `queued`,
`running`, `awaiting_authorization`, `manual_review`, `submitted`, or `failed`).
That browser status is separate from the application result above.

Automatic application submission is constrained by the saved minimum match
score, qualification state, duplicate-application checks, required resume
data, and the daily application limit. The auto-submit preference and
`GREENHOUSE_SUBMISSION_ENABLED` control additional automatic-submission
eligibility; neither makes unsupported portals submit automatically.

## Match scoring and qualification

The current overall score is a weighted average of available criteria. If a
job does not provide data for a criterion, that criterion is omitted from the
average; the system also checks total data coverage before qualifying the job.

| Criterion | Weight |
| --- | ---: |
| Role/title | 20% |
| Job-required skills | 30% |
| Job-preferred skills | 15% |
| Experience | 15% |
| Location | 10% |
| Work mode | 5% |
| Salary | 5% |

For a job to be marked Qualified, all of these conditions must hold:

- The overall score meets the candidate's saved minimum match score.
- At least 40% of the total scoring criteria weight has usable job data.
- All candidate-mandatory skills in Preferences appear in the resume profile.
- If the job lists required skills, at least 75% of them match the resume.
- If the job lists preferred skills, at least 80% of them match the resume.

These are separate from the application limit. A qualified match is eligible
for automation only when it also meets the saved minimum score, has no
existing application, and there is remaining daily capacity.

## Dashboard metrics

- **Jobs discovered** counts active jobs evaluated for the user; it can include
  jobs that are not qualified.
- **Profile matches** counts qualified user-job matches.
- **Submitted** and **Prepared** are totals of applications in those results.
- The **Application usage** card counts application records created today
  compared with the daily application limit saved in Preferences. The date
  boundary is midnight India Standard Time and the progress bar is capped at
  100%. It counts application records, not discovered/qualified jobs, and is
  not restricted to qualified matches or a particular application status.
  Therefore, discovering two unqualified jobs alone does not increase this
  number.

The usage card's **in progress** and **failed** footer counts are overall
application-status totals, not just today's applications. Dashboard data
refreshes every 30 seconds and can also be refreshed manually.

## Technology

| Area | Technologies |
| --- | --- |
| Frontend | Next.js, React, TypeScript |
| API | Node.js, Express, TypeScript |
| Data | MongoDB with Mongoose |
| Background processing | Redis, BullMQ, worker processes |
| Browser automation | Playwright |
| AI | Google Gemini or OpenAI, with optional provider fallback |
| Resume storage | Cloudinary |
| Email submission | Nodemailer with Gmail |
| Job source | Jobvetta API |

## Repository layout

```text
apps/
  frontend/   Next.js web application
  backend/    Express API, data models, matching and application services
  worker/     BullMQ workers, scheduler and browser automation
packages/
  validators/ Workspace package manifest
  shared-types/ Workspace package manifest
```

The two `packages/` directories currently contain package manifests but no
shared implementation code. Most application logic is in `apps/backend/src`;
the frontend communicates with it through `apps/frontend/lib/api.ts`, and
background jobs are consumed by `apps/worker/src`.

### Components and stored records

| Component / record | Responsibility |
| --- | --- |
| Frontend (`apps/frontend/app`) | Landing, authentication, and signed-in workspace pages. `lib/api.ts` talks to the API and manages the browser session token. |
| Backend routes/controllers | HTTP endpoints, authentication, input validation, and API responses. |
| Backend services | Resume processing, job ingestion/matching, dashboard queries, application workflows, quotas, and automation coordination. |
| MongoDB models | `User`, `CandidatePreferences`, `ResumeProfile`, `Job`, `UserJobMatch`, and `Application` records. |
| Redis/BullMQ | Queues and schedules automation and application-execution jobs. |
| Worker (`apps/worker/src`) | Consumes queues, runs automation, and performs supported browser-assisted application work. |
| External services | Jobvetta supplies job listings; Gemini/OpenAI extract resume profiles; Cloudinary stores resume files; Gmail sends eligible application emails. |

## Prerequisites

- Node.js 20.9 or newer and npm.
- MongoDB and Redis available locally or by URL.
- API credentials for the external services you intend to use. See
  [Environment variables](#environment-variables).

Install dependencies from the repository root:

```bash
npm install
```

For a quick local database and queue setup with Docker, you can run:

```bash
docker run --name veloceapply-mongo -p 27017:27017 -d mongo:7
docker run --name veloceapply-redis -p 6379:6379 -d redis:7
```

These commands are optional if MongoDB and Redis are already running. The
development containers use default credentials and are not production
configurations.

## Environment variables

Create local environment files; do not commit credentials.

### Backend: `apps/backend/.env`

```dotenv
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/veloceapply
REDIS_URL=redis://127.0.0.1:6379
JWT_SECRET=replace-with-a-long-random-secret

# Required for resume storage
CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

# Job discovery
JOBVETTA_API_KEY=

# AI: gemini is the default provider
AI_PRIMARY_PROVIDER=gemini
GEMINI_API_KEY=
# Optional: openai or gemini
AI_FALLBACK_PROVIDER=
OPENAI_API_KEY=
```

The app also supports `AI_PROVIDER` as an alias for `AI_PRIMARY_PROVIDER`,
`GEMINI_MODEL` and `OPENAI_MODEL` to select provider models, and
`AI_TIMEOUT_MS` to configure the AI request timeout (default: `30000`).
`JOBVETTA_DAILY_REQUEST_LIMIT` optionally configures the shared Jobvetta request
budget; it defaults to 5 and is capped at 5.

Optional integrations:

```dotenv
# Enable supported Greenhouse submission behavior only when configured for it
GREENHOUSE_SUBMISSION_ENABLED=false

# Gmail application email submission
GMAIL_USER=
GMAIL_APP_PASSWORD=
```

Configure Gmail credentials in the process that sends the email: the backend
for user-triggered email sends, and the worker for automation-triggered sends.
Set `GREENHOUSE_SUBMISSION_ENABLED=true` in both the backend and worker only
when enabling the supported Greenhouse browser-submission flow. It is disabled
by default.

### Worker: `apps/worker/.env`

The worker runs separately from the API, so provide its own service
configuration. At minimum it needs Redis and MongoDB; automation also needs
the job-source, AI, and Cloudinary credentials used by the backend services.

```dotenv
REDIS_URL=redis://127.0.0.1:6379
MONGODB_URI=mongodb://127.0.0.1:27017/veloceapply
CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
JOBVETTA_API_KEY=
AI_PRIMARY_PROVIDER=gemini
GEMINI_API_KEY=
GREENHOUSE_SUBMISSION_ENABLED=false
```

If using OpenAI, add `AI_PRIMARY_PROVIDER=openai` and `OPENAI_API_KEY`, or set
`AI_FALLBACK_PROVIDER` and its corresponding API key. Add Gmail credentials if
the worker must send application email.

### Frontend: `apps/frontend/.env.local`

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:5000
```

The frontend defaults to `http://localhost:5000` when this variable is omitted.

## Run locally

Start MongoDB and Redis first, then run each process in a separate terminal
from the repository root:

```bash
# Terminal 1: Express API
npm run dev:backend

# Terminal 2: Next.js frontend
npm run dev

# Terminal 3: background workers (builds the backend first)
npm run dev:worker
```

The frontend is served by Next.js (usually at `http://localhost:3000`) and the
API at `http://localhost:5000`. Check API availability at
`http://localhost:5000/api/health`.

The worker is needed for scheduled automation and queued application
processing. The frontend and API can be explored without starting it, but
background jobs will not be processed.

For browser-assisted applications, install Playwright's Chromium browser once:

```bash
npx playwright install chromium
```

The browser provider currently supports Greenhouse job-board hosts. Unsupported
application portals are left for manual review; the browser automation does
not attempt arbitrary websites.

## Frontend pages

| Page | Purpose |
| --- | --- |
| `/` | Redirects to `/dashboard` |
| `/register`, `/login` | Account creation and sign-in |
| `/dashboard` | Search and application overview, automation controls |
| `/jobs` | Evaluated job matches, filters, and sorting (Latest by default or Match score) |
| `/jobs/[jobId]` | Job and match details |
| `/applications` | Application list and status filters |
| `/applications/[applicationId]` | Application details and available actions |
| `/resume` | Resume upload and extracted profile |
| `/preferences` | Job criteria, match threshold, daily limit, and automation state |
| `/profile` | Account profile and auto-submit preference |

## Common commands

Run commands from the repository root:

```bash
# Backend
npm run typecheck --workspace=apps/backend
npm run test --workspace=apps/backend
npm run build --workspace=apps/backend
npm run start --workspace=apps/backend

# Frontend
npm run lint --workspace=apps/frontend
npm run test --workspace=apps/frontend
npx tsc --noEmit -p apps/frontend/tsconfig.json
npm run build --workspace=apps/frontend
npm run start --workspace=apps/frontend

# Worker
npm run typecheck --workspace=apps/worker
npm run test --workspace=apps/worker
npm run build --workspace=apps/worker
npm run start --workspace=apps/worker
```

The worker test command builds the backend package before running its tests.

## API routes

The API is mounted at the root of the backend origin (default
`http://localhost:5000`):

| Method and route | Purpose |
| --- | --- |
| `GET /api/health` | Health check |
| `POST /auth/register`, `POST /auth/login` | Register and sign in |
| `GET /users/me`, `PATCH /users/me` | Read/update account profile |
| `PATCH /users/me/auto-submit` | Update auto-submit preference |
| `GET /resumes/profile`, `POST /resumes/upload`, `GET /resumes/download` | Read profile, upload resume, download original |
| `GET /preferences`, `POST /preferences` | Read/save job-search preferences |
| `GET /jobs`, `GET /jobs/:jobId` | List/filter matches and read job details |
| `GET /applications`, `GET /applications/:applicationId` | List and read applications |
| `PATCH /applications/:applicationId/submit` | Mark an eligible prepared portal application submitted |
| `PATCH /applications/:applicationId/send-email` | Send a prepared email application |
| `PATCH /applications/:applicationId/authorize-browser-submission` | Authorize supported browser submission |
| `GET /dashboard` | Read dashboard summary |
| `POST /automation/start`, `POST /automation/pause` | Start or pause automation |

Most workspace routes require authentication. The frontend stores the session
token in browser session storage and sends it through its API client.

## Operational notes

- MongoDB stores users, resume profiles, jobs, preferences, matches, and
  applications. Redis is used by BullMQ for automation and application queues.
- Keep the API, worker, and frontend environment variables in their own local
  files as described above. Never commit secrets; `.env` files are ignored by
  Git.
- Resume extraction sends resume text to the configured AI provider. Resume
  files are stored using Cloudinary. Configure those third parties according
  to your organization's privacy and data-retention requirements.
- A production deployment needs reachable MongoDB and Redis services, the
  frontend, backend API, and a running worker. Configure `NEXT_PUBLIC_API_URL`
  to point to the deployed API and use production-grade secrets and credentials.
