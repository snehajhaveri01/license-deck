# AGENTS.md

How this project is being built, and what anyone (human or AI agent) needs to pick it up and continue.

## What this is

Licence Desk is a driving licence application platform with public, applicant, and officer experiences, built as a take-home assignment for Kenpath Engineering.

**Deadline: Tuesday 22 December 2026.**

Read `README.md` for the product.

The owner is Sneha. She makes the design decisions.

## How we are building it

**Decisions first, code second.**

Each design question should be settled in conversation before implementation. Decisions are recorded below so nobody has to re-ask them.

### Working style with the owner

- Do not decide for her. Lay out options with trade-offs, ask one question at a time, then record her choice.
- Flag conflicts between decisions as soon as you see them.
- Keep explanations short and in plain language. Explain jargon when necessary.
- Anything that touches the "officer always makes the final call" rule must be raised, not worked around.
- Do not implement architecture or product changes without agreement.
- Inspect the existing code before proposing changes.
- Make small, focused changes instead of rewriting working code.
- Explain what changed and how to verify it.
- Never claim something works unless it has actually been tested.

## Decisions log

### Scope

- V1 includes a public landing page, login and role selection, the officer panel, and the applicant portal.
- Applicants do not register accounts; they access applications using the application ID, registered phone number, and fixed demo OTP.
- Applicant access is application-based. A demo OTP replaces real SMS for V1 and must be replaceable by a real provider later.
- Services: driving licence (learner and permanent).
- Use one common application form for both licence types.
- The application form collects name, date of birth, gender, phone, email, address, licence type, applicant photo, and Aadhaar document.
- Gender choices are exactly: Male, Female, Other, Prefer not to say.
- Application IDs follow `LD-{APPLICANT_NAME}-{BIRTH_YEAR}`. Uppercase the full name, replace spaces with hyphens, remove punctuation, and append a 4-character uppercase alphanumeric suffix only when the base ID collides (for example, `LD-SNEHA-JHAVERI-2003-A7K2`). Do not expose full date of birth in the ID.
- After submission, details are read-only except fields and documents explicitly requested for correction by an officer.
- Return decisions can include multiple correction requests, each linked to the return event.
- A successful submission provides an application ID and downloadable PDF receipt. Do not include document contents in the receipt.
- Applicant photo uploads accept JPG/PNG up to 5 MB. Aadhaar uploads accept JPG/PNG/PDF up to 5 MB. Enforce type and size on both client and server.
- Store uploaded document bytes in PostgreSQL. This keeps files with application data but increases database size and backup time.
- Use fictional records and synthetic faces/documents only.

### Statuses

`submitted`, `processing`, `needs_update`, `awaiting_slot`, `scheduled`, `passed`, `failed`, `rejected`.

There is no "exam done" state.

### Queue

- Oldest first.
- Resubmitted applications sort by resubmission date.
- Only `submitted` and `processing` appear in the officer queue.
- Statuses waiting on the applicant stay out of the officer queue.

### Moves

The single source of truth is `web/lib/workflow.ts`.

- Officer: start review, approve (to awaiting slot), return (to needs update, reason required), reject (reason required).
- Applicant: resubmit, pick slot, rebook slot after a score fail.
- Exam results: learner MCQ is scored automatically (9 of 15 to pass); driving test result is entered by the officer.

### Return vs reject

- Return: fixable problem, same application.
- Reject: serious problem, final. The applicant starts a new application linked through `previous_application_id`.

### Failing

- A fail carries a `failure_type`:
  - `score`: applicant can book a new slot on the same application.
  - `did_not_attend`: a new application is needed.
- A no-show is recorded as Failed with the reason "did not attend".

### History

- Separate `application_events` table, one row per event, append-only.
- Each event records who did it, what the AI suggested, what the officer chose, and the reason sent to the applicant.
- Failed results show which test failed (for example, "7 of 15").

### AI

- AI recommends; the officer decides. AI never changes application status.
- Checks:
  - OCR on the Aadhaar.
  - Form vs Aadhaar comparison.
  - Photo blur detection using plain code.
  - Blur comparison on resubmission.
  - Face comparison score.
- No RAG. No document collection to search.
- No swipe interface.
- The officer review screen shows evidence, such as old and new photos side by side.
- Approve is a deliberate officer action.
- Return and reject require a reason. AI may draft the reason, but the officer edits and confirms it.
- A confidence flag on AI suggestions was left out for now.

### Stack

- Next.js 15.
- The Next.js application is a self-contained npm project rooted at `web/`. Run `npm install`, `npm run typecheck`, `npm run build`, `npm run db:seed`, and `npm run db:migrate` from that directory.
- `web/package.json`, `web/package-lock.json`, `web/next.config.ts`, `web/tsconfig.json`, and `web/.env.example` belong to the web app. Vercel Root Directory is `web`.
- Python with FastAPI.
- PostgreSQL.
- OCR.
- A face-comparison model.
- Plain code for the remaining checks.
- Gujarati and English through the existing i18n dictionaries.
- The existing dictionaries are `web/languages/en.json` and `web/languages/gu.json`; keep using them rather than introducing a second `web/i18n` directory.

### Open decisions

- Where the Python service is hosted. Free tiers may sleep after idle time or limit memory, so test with a cold start before submitting. Deploy a minimal hello service early.
- Which licensed YuNet/SFace model files to source and configure for face comparison; the feature remains off by default until that is done.
- Where the PostgreSQL database is hosted for deployment.
- Whether to add a "missed entry" flag for driving tests whose date has passed with no result entered.
- Verify the deployment upload path for 5 MB applicant uploads; submission stays disabled until this is verified.

### Examination slot management

- Officers create and close available examination slots through a protected officer-managed screen. Applicants only see persisted open slots for their licence type; booking must check capacity while locking the slot row.
- Optional demo slot fixtures are added only by the local-only `npm run db:seed-demo-slots` command. It refuses remote DB hosts and leaves existing slots unchanged; never treat those examples as an actual office schedule.

### Applicant and examination implementation decisions

- Learner MCQ has 15 safety questions and passes at 9 correct. Answer keys remain server-side.
- The driving test result is recorded by an officer as pass, score fail, or did not attend.
- Applicant receipt uses a print view and the browser's Save as PDF option; document contents are excluded.
- Applicant submission is gated behind `APPLICATION_SUBMISSION_ENABLED=true` and defaults to off until the hosting path for up to 5 MB uploads is verified. No chunked upload decision has been made.

### Officer login decision

- V1 uses one shared demo username and password configured in `.env`.
- The server checks the credentials and creates a signed HttpOnly cookie session that expires after 8 hours; no session table or new dependency is needed.
- There are no individual officer accounts in this version.
- This demo login is separate from `officers.id = 1`, which is only the audit actor recorded for demo decisions.

### Applicant verification decision

- Applicants enter the application ID, registered phone number, and fixed demo OTP `123456`.
- Show the OTP on the verification page with a clear demo-only note. It is intentionally not secret and does not represent real phone verification.
- After verification, create a PostgreSQL-backed applicant session linked to the application. Store a hash of a random session token so the session can be revoked without storing the bearer token. The HttpOnly cookie and database record expire after 30 days.

### AI implementation decisions

- Use Tesseract OCR through the lightweight `pytesseract` wrapper, with the Tesseract binary installed by the service Dockerfile; it avoids bundling a larger OCR model.
- Use OpenCV Laplacian variance for photo sharpness. Face comparison is off by default; when enabled, it uses OpenCV YuNet/SFace model files supplied through environment variables and reports unavailable when files or faces are missing.
- The AI suggestion is a recommendation only: reject for a clear name or DOB mismatch, return for a blurry photo or minor name mismatch, approve only when photo/name/DOB checks all match, and otherwise ask the officer to review manually. It never changes status.
- Store each application's selected language for officer-written drafts. Synthetic applications #5–#7 use Gujarati; other samples default to English. Future submission saves English or Gujarati.
- The current OCR setup uses Tesseract's English default and English sample cards. Gujarati OCR is out of scope until Gujarati trained data is packaged and explicitly requested by the OCR call.

## Plan

| Date | Focus |
|---|---|
| 18 Dec | Architecture and foundation: data model, workflow states, project setup, dashboard |
| 19 Dec | Core workflow: application detail, document review, decisions, history |
| 20 Dec | AI: document checks, identity mismatch, officer assistance |
| 21 Dec | Polish and deployment: Gujarati UI, testing, README, GitHub, live link |
| 22 Dec | Final verification and submission email |

## Current status (updated 21 Dec 2026)

### Done

**Project foundation**
- Next.js 15.1.6 project setup.
- Local PostgreSQL 19 installation and pgAdmin 4 configuration.
- Local `licence_desk` database created.
- `web/.env` is local and ignored by Git; `web/.env.example` documents the required web and database variables.
- Web npm commands and database scripts run from `web/`. The seed reads shared schema at `../db/schema.sql`; the migration runner reads `../db/migrations/`.

**Database**
- `db/schema.sql` implemented.
- Main tables: `applications`, `application_events`, and `officers`.
- Seed script configured through `npm run db:seed` from `web/`.
- The seed script refuses the working database name `licence_desk`.
- Forward-only applicant migrations are run with `npm run db:migrate` from `web/`; migrations refuse the working database unless separately reviewed and explicitly allowed.
- Migration tested on a separate disposable database: all 20 application rows, 53 event rows, and queue count 7 were preserved; repeated migration was a no-op; event edits were blocked.
- The migration test database was dropped. The reviewed additive migration was also applied to the working `licence_desk` database; verification confirmed it still has 20 applications, 53 events, and queue count 7. The destructive seed script was not run against it.
- Migrations `001_applicant_portal_foundation.sql`, `002_applicant_sessions.sql`, and `003_applicant_language.sql` were tested together on disposable seeded databases and applied to the working database. Applicant sessions/revocation were exercised; existing applications default to English; only `en`/`gu` are allowed. Read-only verification confirmed 20 applications, 53 events, queue count 7, and three recorded migrations. Disposable databases were dropped; the destructive seed script was not run against the working database.
- Successfully loaded 20 synthetic applications and 53 application events.
- Verified officer queue count: 7.
- AI findings stored in the `ai_flags` column.

**Workflow**
- `web/lib/workflow.ts` contains the workflow statuses, allowed moves, actors, and MCQ rules.
- `web/lib/queue.ts` contains officer queue, waiting-on-applicant, driving-test and waiting-time calculations.
- Recoverable score failures are distinguished from did-not-attend failures.
- Finished dashboard count includes passed, rejected, and did-not-attend applications, but excludes recoverable score failures.

**Dashboard**
- Officer dashboard built with English and Gujarati switching.
- Dashboard reads application data from PostgreSQL through `web/lib/database.ts`.
- Displays pending applications, today's driving tests, applications waiting on applicants, and finished applications.
- AI findings are displayed in the officer queue.
- Queue sorting and waiting-time indicators implemented.

**Application review**
- Review route implemented at `/dashboard/[id]`.
- Review page reads application details and event history from PostgreSQL.
- Shows applicant details, AI findings, documents and application history.
- Approve, return and reject controls are displayed.
- Return and reject require a reason.
- Decisions are submitted through a Next.js Server Action and saved with their event in one PostgreSQL transaction.
- The transaction locks and checks the current database status through `web/lib/workflow.ts`; return increments `return_count`.
- Demo officer ID `1` is recorded for audit events. Shared demo officer login is implemented at `/login/officer`, with credentials and signing secret read from `web/.env`; dashboard routes use the agreed 8-hour signed HttpOnly session. Hosting credentials must be configured separately in the deployment environment.
- On success, the review page refreshes from PostgreSQL and stays open; errors keep the entered reason visible.
- Verified approve, return, reject, invalid transition, failed-event rollback, concurrent decisions, and reloaded review-page output against a separately created and seeded disposable PostgreSQL database.
- The disposable database was dropped after verification; the working `licence_desk` database was not used for decision tests.
- Officers can run AI checks manually. Results are stored as an append-only `ai_analysis` event with JSON evidence and a suggestion; `ai_flags` updates without changing application status. Officer decision events record the latest AI suggestion alongside the officer's choice.
- Return/reject reason drafts use the stored applicant language and remain editable before submission.
- OCR, photo-sharpness, name/DOB checks and previous-photo sharpness comparison are served by `ai-service`.
- The face-match adapter is off by default and returns an unavailable reason if disabled, model files are absent, or either image has no face.
- `/health` and `/analyze` passed local HTTP smoke checks using synthetic cards/photos. OCR returned only the final four Aadhaar digits. TypeScript and the production build pass.
- Full local Chrome E2E passed against a disposable PostgreSQL database: officer login, dashboard, AI analysis, approve, return, reject, AI suggestion/officer choice history, applicant verification/tracking and sign-out. The disposable database was dropped; the working database was not changed.
- The same E2E run confirmed that an AI recommendation does not force the officer's choice: all three sample AI suggestions were `approve`, and the officer independently approved, returned, and rejected the three applications.
- Date-only values are selected from PostgreSQL as `YYYY-MM-DD` text so Node timezone conversion cannot shift the DOB by one day.

### V1 applicant and public experience status

Implemented:
- Public landing page at `/` and role selection at `/login`.
- Shared demo officer login and protected dashboard routes.
- Applicant verification and tracking at `/track`, using application ID, registered phone and displayed demo OTP `123456`.
- Applicant sessions use random tokens and store only the token hash in PostgreSQL. They expire after 30 days and are revoked on sign-out.
- Applicant tracking displays current status, return/rejection feedback and event history, with English and Gujarati strings.
- Applicant session table and indexes are in migration `002_applicant_sessions.sql`.
- TypeScript and production build pass. Applicant migrations and session revocation passed a disposable-database check.

Implemented locally:
- Applicant submission with collision-safe IDs, server-side MIME/magic-byte and size validation, PostgreSQL BYTEA storage, applicant session creation, and a print receipt. The feature is disabled by default pending the upload-hosting decision.
- Officer correction requests and applicant correction checklist, restricted updates, and resubmission.
- Protected officer exam-slot management, applicant slot booking, and score-failure rebooking.
- 15-question learner test with 9/15 pass mark, plus officer-entered driving-test result and no-show handling.

**AI service**
- FastAPI service and Dockerfile implemented in `ai-service/`.
- Tesseract OCR, date/name comparison and OpenCV sharpness checks are implemented.
- The review page can run checks, display translated evidence, save `ai_evidence`/AI history and draft applicant-language reasons.
- Deployment and model-file licensing/configuration for optional face comparison are still open.

**Synthetic review documents**
- `scripts/generate-sample-documents.py` creates 20 masked demo identity cards and abstract placeholder portraits under `web/public/samples/`.
- #2 has the documented minor name mismatch, #20 has the documented DOB mismatch, #4/#9 photos are blurred, and #3 has a blurred earlier photo plus a sharper resubmission.
- All 20 cards were checked with OCR; only the intended #2 name and #20 DOB mismatches appeared. The photo blur and #3 sharpness comparison were checked.

**Deployment preparation**
- `DEPLOY.md` documents database migration, web and AI service steps without selecting a vendor or deploying.
- Web scripts use `web/.env` only when it exists, allowing hosted environment variables to work without a committed or uploaded `.env` file.
- The AI Dockerfile is implemented but not built locally because Docker is not installed in this environment.

**Latest technical fix**
- Date-only values remain `YYYY-MM-DD` across PostgreSQL reads, avoiding both React rendering errors and timezone day shifts.
- `npm run typecheck` and `npm run build` pass.

### Not done

**Priority 1: remaining deployment readiness**
- Select web, AI and PostgreSQL hosting. The AI host must run the Dockerfile; hosting is the largest remaining blocker.
- Build and verify the AI image once a Docker-capable environment is available.
- Configure permanent reviewer credentials and signing secret through the chosen host's secret store.
- No deployment was performed.

**Priority 2: applicant submission deployment gate**
- Verify a hosting path that accepts 5 MB applicant uploads, then enable `APPLICATION_SUBMISSION_ENABLED` only after verifying it.
- Configure hosted PostgreSQL, officer credentials, session secret and AI URL in the deployment secret store.
- Build and smoke-test the AI container on the selected host; Docker is unavailable in this environment.

**Deployment and submission**
- Decide hosted PostgreSQL location and deploy only after local verification.
- Test the AI service cold start and English/Gujarati workflows.
- Prepare GitHub link, reviewer credentials and submission email.

The production build passed on 21 Dec 2026 after the AI review integration.

### Demo-language and OCR note (21 Dec 2026)
- Sample applications #5, #6 and #7 are Gujarati-language applicants so officers can see Gujarati return/reject drafts. Migration `004_demo_applicant_languages.sql` sets them on existing synthetic databases; the seed script preserves the same choice for newly seeded databases.
- Migration 004 was tested on and dropped with a disposable database, then applied to the working synthetic database with the migration safeguard flag. Read-only verification confirmed 20 applications, 53 events, queue count 7, four migrations and three Gujarati applications. Browser checks confirmed the Gujarati return draft appears for #5–#7 without submitting a decision.
- README and deployment notes explain that OCR defaults to English, Gujarati training data is not currently installed, and the AI host must run the checked-in Dockerfile because Tesseract is a system executable.

## UI decisions

- Use the existing global CSS and English/Gujarati dictionaries; do not add a component library.
- Use a shared civic design system: deep navy officer navigation, powder-blue and cool off-white page surfaces, white content panels, restrained cobalt actions, fine borders and subtle shadows. Keep the public/applicant experience on the same palette and type scale.
- Keep officer navigation in a responsive left sidebar on desktop and a compact top navigation on smaller screens. Keep the language control and sign-out available on every protected officer route.
- Use responsive page headings, forms, cards, tables and status badges consistently; retain the existing data, action, error, empty and loading states.
- Keep the pending application queue visually primary, with compact supporting counts and test list.
- Use one status badge system across officer and applicant views. Badges distinguish officer-waiting statuses from applicant-waiting statuses by both colour and shape.
- Use static skeletons for page loading and translated retry messaging for dashboard errors. Reduced-motion disables non-essential transitions.
- Use the same translated loading skeleton and retry fallback for public/applicant routes that fetch page data.
- Keep layouts flexible on small screens and allow Gujarati text to wrap instead of clipping it.
- Add motion only to the requested short, meaningful interactions. Leave out decorative and continuous animation so the review workflow stays calm.
- The AI endpoint returns its checks together. Show a single honest in-progress state and reveal the returned evidence together; do not simulate separate server progress.
- Use Motion for the requested brief counter and saved-message feedback only; use a native dialog for keyboard-operable image zoom.
- Keep one officer shell and language state in the protected dashboard layout so dashboard-to-review navigation does not remount or flash navigation.
- Show previous and current applicant photos as separate labeled images side by side; do not use a slider for photo comparison.
- Keep the AI check action in the main officer review action area and the evidence in the AI findings panel.
- Show the pending officer queue and all-applications view as Queue / All tabs in one applications panel, so the same applications are not displayed in two stacked lists. Keep all-status, licence-type, search and sort filters in the All tab.
- Label the `awaiting_slot` filter as “Approved · Awaiting slot” because approve is a transition into that existing workflow status, not a separate status.
- Keep applicant tracking on public `LD-...` IDs. Use sample ID, matching sample phone and demo OTP in translated placeholders; numeric `#id` values remain officer-facing internal references.
- Use a consistent two-column details/AI area and full-width documents/history sections on wide review layouts, collapsing to one column on narrow screens.

## Rules for anyone editing this repo

1. **All workflow rules live in `web/lib/workflow.ts`.** Do not add status changes elsewhere.
2. **History is append-only.** Never edit or delete an event.
3. **The AI never changes an application's status.** It only produces suggestions and evidence.
4. **Fake data only.** Never use real names, real Aadhaar numbers or real faces.
5. **Every officer-facing string goes through i18n.** No hardcoded text in components.
6. **Reasons are required** for return and reject, and the exact text sent to the applicant is saved in the event.
7. **Database writes must preserve consistency.** An application status change and its corresponding event must not be saved separately.
8. **Update this file** when a decision changes.
9. If code and this file disagree, flag the conflict and resolve it with the owner.
10. Never silently change existing product or architecture decisions.

## Handing it off

To continue the work:

1. Read `README.md`, then this file.
2. Read `db/schema.sql`, `db/migrations/`, and `web/lib/workflow.ts`. Together they define the data model and allowed moves.
3. Run web commands from `web/`; inspect `../db/migrate.ts`, `lib/database.ts`, and the current dashboard and review routes.
4. Check the current status and pick the next unfinished item.
5. Before making a design choice that is not in the decisions log, ask the owner.
6. Record the owner's decision here before implementing it.

**Remember: Sneha owns the decisions. Your job is to help her reason through them, implement the agreed solution, and verify the result.**
