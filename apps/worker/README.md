# Worker application automation

The worker consumes `application-execution` jobs separately from the daily job
discovery worker. For supported Greenhouse forms it fills fields backed by the
candidate profile and attaches the original linked PDF. Unsupported required
questions, challenges, unsupported portals, or unclear submission results are
left for manual review.
On startup, the worker queues any older prepared portal applications that were
not yet queued. An interrupted, authorized submission is not retried blindly;
it is moved to manual review because the portal may already have accepted it.
Browser execution verifies the original PDF against its upload-time SHA-256.
Resume profiles created before this integrity metadata was added must be
re-uploaded before they can enter browser execution.

Real portal submission is disabled unless `GREENHOUSE_SUBMISSION_ENABLED=true`
is set in both the backend and worker environments. Even with that gate enabled,
a user must explicitly authorize each application from its details page. Keep
the gate unset or `false` during development.

From the repository root:

```powershell
npm run dev:worker
```

This builds the backend package first so the worker can load its shared service
exports.

The worker loads `apps/worker/.env` when started from the repository root and
requires the existing MongoDB and Redis configuration. The backend loads its
environment from its current working directory. Install the local headless
Chromium browser after dependencies are installed:

```powershell
npx playwright install chromium
```

The controlled Greenhouse form tests use only a local fixture server and do not
send real applications. They require a local Redis server at
`127.0.0.1:6379`; `mongodb-memory-server` downloads MongoDB 7.0.14 on its first
run. The test uses a unique BullMQ queue and an in-memory MongoDB instance, not
the configured production database or Redis:

```powershell
npm test --workspace=apps/worker
```
