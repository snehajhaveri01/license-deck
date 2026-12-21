# Licence Desk

A bilingual (English/Gujarati) driving-licence application and review portal. Licence Desk includes a public entry point, an officer workspace, and an applicant tracking experience, backed by PostgreSQL and a separate Python AI-check service.

**Live demo:** https://license-deck.vercel.app

> **Demo only.** Use synthetic applicant data and documents. Do not upload real Aadhaar documents or other sensitive personal information to the demo.

## Product areas

- **Public portal:** service landing page and role selection.
- **Officer portal:** authenticated dashboard, application review, document previews, AI evidence, decision history, and approve/return/reject actions.
- **Applicant portal:** application tracking using application ID, registered phone number, and demo OTP; correction resubmission; learner MCQ; and exam-slot booking where available.
- **AI checks:** a separate FastAPI service that checks photo quality and extracts/compares selected Aadhaar details. AI output is advisory; the officer remains responsible for the final decision.
- **Languages:** English and Gujarati.

## Technology

- Next.js 15, React 19, TypeScript
- PostgreSQL
- Python 3.11, FastAPI, OpenCV, Tesseract OCR and Pillow
- Playwright for browser smoke testing

## Repository layout

```text
.
├── ai-service/        # FastAPI AI document-check service
├── db/
│   ├── migrations/    # Forward-only SQL migrations
│   ├── migrate.ts     # Migration runner
│   └── schema.sql     # Base database schema
├── scripts/           # Smoke tests and synthetic document generator
└── web/               # Next.js application
    ├── app/           # Public, officer and applicant routes
    ├── data/          # Synthetic demo application data
    ├── languages/     # English and Gujarati dictionaries
    ├── lib/           # Database, sessions, workflow and AI client
    └── public/        # Static assets and sample documents
```

## Prerequisites

- Node.js 20 or later (Node 22 recommended)
- npm
- PostgreSQL 15 or later
- Python 3.11
- Tesseract OCR installed and available on `PATH` if running the AI service locally

On macOS, Tesseract can be installed with:

```bash
brew install tesseract
```

## Local setup

### 1. Create a local database

Create a **disposable local development database**. For example:

```bash
createdb licence_desk_local
```

Use a database name other than `licence_desk` for local development. The migration and seed scripts deliberately include safeguards around the working database.

### 2. Configure the web application

```bash
cd web
cp .env.example .env
```

Edit `web/.env` and set the values below. Never commit `.env`.

```dotenv
DATABASE_URL=postgresql://YOUR_USER:YOUR_PASSWORD@localhost:5432/licence_desk_local
PGSSL=false

AI_SERVICE_URL=http://localhost:8000

# Enable only when you want to demonstrate the public application form.
APPLICATION_SUBMISSION_ENABLED=false

OFFICER_DEMO_USERNAME=choose-a-local-demo-username
OFFICER_DEMO_PASSWORD=choose-a-strong-local-demo-password
OFFICER_SESSION_SECRET=replace-with-at-least-32-random-characters

FACE_MATCH_ENABLED=false
FACE_DETECTOR_MODEL=
FACE_RECOGNITION_MODEL=
```

Generate a session secret, for example:

```bash
openssl rand -hex 32
```

The officer login is configured through environment variables; there is no default officer password in the repository.

### 3. Install dependencies and initialize the database

From the `web/` directory:

```bash
npm ci
npm run db:seed
npm run db:migrate
```

`db:seed` is **destructive**: it drops and recreates the Licence Desk tables and loads synthetic sample applications. Run it only against a disposable local database. Never run it against a shared, staging, or production database.

The migration runner is forward-only and skips migrations already recorded in `schema_migrations`. It refuses to migrate a database named `licence_desk` unless `ALLOW_WORKING_DB_MIGRATIONS=true` is explicitly set. Do not bypass that safeguard unless you have independently verified the target and have a backup.

### 4. Generate synthetic document assets

From the repository root:

```bash
python3 scripts/generate-sample-documents.py
```

This creates synthetic sample documents used by the demo. Do not replace them with real identity documents.

### 5. Start the AI service

In a separate terminal, from the repository root:

```bash
cd ai-service
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

Check the service:

```bash
curl http://localhost:8000/health
```

Expected response:

```json
{"status":"ok"}
```

The AI service uses Tesseract OCR. If Tesseract is not installed or cannot be found, OCR checks may not work even if the API health endpoint responds.

### 6. Start the web application

In another terminal, from `web/`:

```bash
npm run dev
```

Open http://localhost:3000.

For a production build:

```bash
npm run typecheck
npm run build
npm start
```

## Demo access

### Officer portal

- **Live application:** https://license-deck.vercel.app/login/officer
- **Username:** use the demo username supplied privately by the project owner.
- **Password:** use the current demo password supplied privately by the project owner.

Officer credentials are deployment secrets and are intentionally not printed in this README, committed to source control, or embedded in the application. They are configured with `OFFICER_DEMO_USERNAME`, `OFFICER_DEMO_PASSWORD`, and `OFFICER_SESSION_SECRET`.

For a local setup, create your own credentials in `web/.env`. Do not reuse production credentials.

### Applicant tracking

Use the sample applicant record:

- **Application ID:** `LD-KAVITA-PATEL-2001`
- **Registered phone:** `9000000001`
- **Demo OTP:** `123456`
- **Tracking page:** https://license-deck.vercel.app/track

These are synthetic demo values. The OTP is intentionally visible in the demo verification flow and is not suitable for real authentication.

## Upload constraints

- Applicant photo: JPG or PNG, maximum 5 MB.
- Aadhaar document: JPG, PNG or PDF, maximum 5 MB.
- File size, MIME type and file signatures are validated server-side.

Use only synthetic documents in demonstrations.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `PGSSL` | Set to `true` when the database connection requires SSL |
| `AI_SERVICE_URL` | Base URL of the FastAPI service |
| `APPLICATION_SUBMISSION_ENABLED` | Set to `true` to enable the public application submission action |
| `OFFICER_DEMO_USERNAME` | Configured officer demo username |
| `OFFICER_DEMO_PASSWORD` | Configured officer demo password |
| `OFFICER_SESSION_SECRET` | Secret used to protect officer sessions; use at least 32 characters |
| `FACE_MATCH_ENABLED` | Optional face-match feature flag |
| `FACE_DETECTOR_MODEL` | Optional face detector model path/configuration |
| `FACE_RECOGNITION_MODEL` | Optional face recognition model path/configuration |

Keep all secrets in local environment files or deployment secret settings. Never add credentials, database URLs, private keys, or real applicant information to Git.

## Useful commands

Run these from `web/` unless noted otherwise:

```bash
npm run dev             # Start Next.js development server
npm run typecheck       # TypeScript validation
npm run build           # Production build
npm run test:uploads    # Upload validation tests
npm run db:migrate      # Apply pending SQL migrations
npm run db:seed         # DESTRUCTIVE: reset a disposable database and load demo data
npm run db:seed-demo-slots  # Add local synthetic exam slots if none exist
```

Browser smoke test setup (from the repository root):

```bash
python3 -m pip install playwright
python3 -m playwright install chromium
```

The smoke test reads `OFFICER_USERNAME` and `OFFICER_PASSWORD` from the environment or prompts for them. Example:

```bash
export OFFICER_USERNAME="your-demo-username"
export OFFICER_PASSWORD="your-demo-password"
python3 scripts/smoke_test_v2.py
```

The smoke test is primarily read-only, but its AI-check action can append an AI analysis event to an application's history. Do not use it against data where that event would be inappropriate. Avoid sharing Playwright traces or videos publicly because they may contain session data or typed content.

## Security and demo-data notes

- Use synthetic applicant identities and documents only.
- Do not commit `.env` files or share database connection strings.
- Rotate any credential or database password that has been exposed.
- Keep production officer credentials private and distribute them through a secure channel.
- Do not run the destructive seed command against a working or production database.
- AI findings are decision support only; officers make the final application decision.
- The demo OTP is not a production authentication mechanism.
- Confirm deployment environment variables and database backups before changing production configuration.

## Current demo limitations

This repository is a demonstration project, not a production government identity-verification service. The demo OTP is fixed, the officer account is environment-configured, and face matching is optional and disabled by default in the sample configuration. Production use would require real identity-provider integrations, robust OTP delivery, operational monitoring, privacy/security review, retention controls and formal authorization.

## License

No license file is included in this repository. All rights reserved unless a separate license is added.
