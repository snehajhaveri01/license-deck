# Deployment runbook

This runbook describes the three services without choosing a hosting vendor. A hosted PostgreSQL provider and web/container host are still open project decisions. Do not deploy until the owner selects them.

## 1. Prepare PostgreSQL

1. Create a PostgreSQL database on the selected provider and copy its connection URL.
2. For a fresh, empty demo database only, load the synthetic records once. The seed script drops and recreates the Licence Desk tables, so never run it on a populated database:

   ```sh
   cd web
   DATABASE_URL='postgresql://…' PGSSL=true npm run db:seed
   ```

3. From a trusted local checkout, run the additive migrations with the hosted URL:

   ```sh
   DATABASE_URL='postgresql://…' PGSSL=true ALLOW_WORKING_DB_MIGRATIONS=true npm run db:migrate
   ```

4. Verify `SELECT count(*) FROM schema_migrations;`, `SELECT count(*) FROM applications;`, and `SELECT count(*) FROM application_events;` before connecting the web service. After applying all migrations, a seeded demo should show six migrations, 20 applications and 53 events.

## 2. Deploy the AI service

Tesseract OCR needs both the Python `pytesseract` wrapper and the system Tesseract executable. The checked-in Dockerfile installs the executable. Choose a service host that can build and run this Dockerfile; a Python-only host without Tesseract will report OCR as unavailable. Gujarati OCR is not configured in V1.

1. Build the service image from the repository root:

   ```sh
   docker build -t licence-desk-ai:latest ./ai-service
   ```

2. Push the image to the chosen host's container registry and create a service from it.
3. Expose port `8000` only to the web service where the host supports private networking. Keep `FACE_MATCH_ENABLED=false` until properly licensed YuNet/SFace model files and synthetic faces are available.
4. Check `GET /health` and set the web service's `AI_SERVICE_URL` to the service's private URL, such as `http://licence-desk-ai:8000`.

## 3. Deploy the web service

1. Connect the repository to a Node.js host using Node 22.9 or newer. For Vercel, set **Root Directory** to `web`; this is where the Next.js manifest and build output now live.
2. Install and build from `web/`: `npm ci && npm run build`. For a self-hosted Node process, run `npm start` from `web/`.
3. Set these host environment variables; do not upload or commit a `.env` file:

   - `DATABASE_URL`: hosted PostgreSQL connection URL
   - `PGSSL`: `true` if the database requires TLS
   - `AI_SERVICE_URL`: private FastAPI service URL
   - `OFFICER_DEMO_USERNAME` and `OFFICER_DEMO_PASSWORD`: reviewer login
   - `OFFICER_SESSION_SECRET`: random secret of at least 32 characters
   - `APPLICATION_SUBMISSION_ENABLED`: leave unset or `false` until the selected host's upload path has been verified with the 5 MB file limit
   - `FACE_MATCH_ENABLED=false` (until model files are approved)
   - `FACE_DETECTOR_MODEL` and `FACE_RECOGNITION_MODEL` only if face comparison is later approved and enabled

4. Open `/`, sign in at `/login/officer`, open a synthetic application, and run AI checks. If the service is unavailable, the officer can still make the decision.
5. Open `/track` and verify an application using its ID, registered phone, and the displayed demo OTP.

Applicant photos accept JPG/PNG up to 5 MB. Aadhaar documents accept JPG/PNG/PDF up to 5 MB. Confirm the host accepts the request size with multipart overhead before enabling submission.

The local-only `db:seed-demo-slots` command adds fictional future schedule examples and refuses remote hosts. Create the actual office schedule from the protected `/dashboard/slots` screen after deployment.

## Before deployment

- Choose and review the PostgreSQL and application hosting providers, including their cost, backups, private networking and cold-start behavior.
- Configure real reviewer credentials through the host's secret store. Never reuse the local temporary test credentials.
- Seed only a newly created, empty demo database. Only the additive migration runner is safe for a populated database.
- No deployment has been performed from this runbook.
