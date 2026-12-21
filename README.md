# Licence Desk

A bilingual driving licence application platform for applicants and RTO officers. Applicants can apply, track their application and respond to correction requests. Officers review applications with AI assistance and always make the final decision.

> **Status (21 Dec 2026):** the officer dashboard, PostgreSQL-backed decisions, public landing page, officer login, applicant tracking, AI review checks and synthetic review documents are implemented. Four migrations are applied locally; the database has 20 applications, 53 events, a queue of 7, and three Gujarati-language applicants. Applicant submission and correction/resubmission remain to be built.

## The problem

Getting a driving licence in India often costs people a full day at the RTO: queues, a missing document discovered late, and a second trip. Officers, meanwhile, work through applications that arrive incomplete, with blurry photos or details that do not match the Aadhaar card, and they have no clear view of what needs attention first.

**Who it affects**

- Applicants, who lose time and wages on repeat visits.
- RTO officers, who spend their time chasing paperwork instead of making decisions.

I took the learner licence exam myself, which is why the exam rules (15 questions, 9 correct to pass) come from real experience.

## V1 experiences

The V1 product has a public landing page, an officer panel, and an applicant portal. The officer panel runs on synthetic sample applications. Applicants can currently verify access to an existing application and view its status, feedback, and event history. New application submission and responses to corrections remain to be implemented.

An officer will be able to:

- See pending applications, oldest first, with applications that are waiting on the applicant kept out of the way.
- Open an application, review the documents and see what the AI noticed.
- Move it through the workflow and decide: **approve, return or reject**, with reasons.
- Record driving test results, including no-shows.
- See the full history of every application.

Applicants will be able to:

- Submit a learner or permanent licence application through one common form.
- Receive an application ID and downloadable PDF receipt.
- Access an application with its ID, registered phone number and a fixed demo OTP. Applicant accounts and real SMS delivery are out of scope for V1.
- Track status and history, respond to officer correction requests, and resubmit.
- Select an examination slot and rebook after a score failure.

After submission, application details are read-only except for the fields and documents an officer specifically requests to be corrected. Applicants cannot edit rejected applications.

Application IDs use `LD-{APPLICANT_NAME}-{BIRTH_YEAR}`. Names are uppercased, spaces become hyphens, punctuation is removed, and a four-character uppercase alphanumeric suffix is added only if the ID collides. The ID does not include the full date of birth.

The planned application form will validate uploads on the server. Applicant photos may be JPG or PNG up to 5 MB. Aadhaar documents may be JPG, PNG or PDF up to 10 MB. Uploaded file bytes will be stored in PostgreSQL. Synthetic files only; never use real Aadhaar documents or real faces.

Applicant access uses the application ID, registered phone number, and demo OTP `123456`. The verification page displays the OTP with a demo-only note. Successful verification creates a PostgreSQL-backed session with a hashed random token; the session expires after 30 days and can be revoked at sign-out.

### Workflow

| Status | Meaning | Waiting on |
| --- | --- | --- |
| Submitted | Arrived, nobody has touched it | Officer |
| Processing | Officer is reviewing | Officer |
| Needs update | Returned for a fixable problem (e.g. blurry photo) | Applicant |
| Awaiting slot | Approved, applicant must pick an exam slot | Applicant |
| Scheduled | Exam or driving test booked | Exam day |
| Passed | Exam or test passed | Nobody (finished) |
| Failed | Exam or test failed | See below |
| Rejected | Serious problem with documents | Nobody (finished) |

Key rules:

- **Return vs reject.** Return is for fixable issues and keeps the same application. Reject is for serious problems and the applicant must start a brand new application, linked to the old one.
- **Queue order.** Oldest first. A resubmitted application is sorted by its resubmission date.
- **Exams.** The learner MCQ exam is scored automatically (9 of 15 to pass). The driving test result is entered by the officer.
- **Failing.** A score fail lets the applicant book a new slot on the same application. A no-show is recorded as Failed with the reason "did not attend", and the applicant starts a new application.
- **History.** Every event is stored as its own entry (who, when, what the AI suggested, what the officer chose, and the reason sent to the applicant). Nothing is overwritten.

## Where AI helps and why

AI recommends. The officer decides. The AI never changes an application's status.

| Check | How | Why it helps |
| --- | --- | --- |
| Read the Aadhaar card | Tesseract OCR | Saves the officer from retyping details; only the final four Aadhaar digits are returned |
| Compare Aadhaar with the form | Plain code on the OCR output | Catches name and date of birth mismatches |
| Is the photo clear? | Plain code (blur measurement) | Catches the most common reason for returns |
| Is the new photo better than the old one? | Compare blur scores | Lets resubmissions be checked quickly |
| Does the applicant photo match the Aadhaar photo? | Optional OpenCV YuNet/SFace comparison, disabled by default | Shows a score for the officer to judge when model files are configured |

The checks run in a small FastAPI service. Tesseract handles text; OpenCV computes photo sharpness and compares names/dates with plain code. If OCR cannot read a field, the result says it is unavailable and asks the officer to check. The service does not return a full Aadhaar number. Face comparison stays off by default; it needs both properly licensed model files and properly licensed synthetic face photos before it can be enabled.

**OCR language scope:** the demo cards use English. Tesseract assumes English when no language is specified, and this service currently does not request Gujarati OCR. Real Aadhaar cards may contain Gujarati text, which this demo is not validated to read. Gujarati OCR would require the Gujarati trained data (for example, Debian's `tesseract-ocr-guj`) in the runtime image and an explicit `eng+guj` language setting, followed by tests with synthetic Gujarati cards. See the [Tesseract language usage](https://tesseract-ocr.github.io/tessdoc/Command-Line-Usage.html) and [Debian Gujarati language-data package](https://packages.debian.org/bookworm/tesseract-ocr-guj).

How it is kept honest:

- The officer sees the evidence (for example both photos side by side), not just a verdict.
- Approving is a deliberate button press, and returns and rejections require a reason. The AI can draft the reason, the officer edits it.
- The history records what the AI suggested next to what the officer chose, so overrides are visible.
- Face matching on small Aadhaar photos can be wrong, so it is a score and never a decision.

I chose not to use RAG: the only documents in the process are an Aadhaar card and a photo, so there is no knowledge base to search.

## How I would measure impact

There is no pilot data yet, so no measured impact numbers are claimed. The metrics to collect before and after a pilot are:

- Time from submission to decision.
- Share of applications returned more than once.
- Officer time spent per application.
- Number of RTO visits per applicant.
- How often officers override an AI suggestion (a high rate means the AI is not helping).

**Why I expect it to work:** problems such as a blurry photo or a name mismatch are caught on the first review instead of the second or third, and the officer starts each application with the evidence already in front of them.

## Main technical decisions

- **Monorepo with two apps.** `web` (Next.js) for the dashboard, `ai-service` (Python, FastAPI) for OCR, optional face comparison and photo checks.
- **Postgres with a separate events table.** One row per application plus one row per event, so questions like "which applications were returned more than once?" are simple queries.
- **All workflow rules in one file** (`web/lib/workflow.ts`), so the allowed moves are easy to read and test.
- **Gujarati and English** through `web/languages/en.json` and `web/languages/gu.json`, with a language toggle. Applicant language is stored so correction drafts use the applicant's selected language; synthetic applications #5–#7 use Gujarati to make translated drafts visible in the demo.
- **No RAG, no vision LLM** for the first version. OCR, a face-comparison model and plain code cover every check.
- **Fake data only.** Sample names, phone numbers, faces and Aadhaar-style cards are all made up.
- **Uploaded documents are stored in PostgreSQL.** The database will keep document versions so corrected uploads do not erase earlier evidence.
- **Public application codes are separate from internal numeric database IDs.** Existing application/event relationships and officer routes can keep their internal IDs.

## Project structure

```
licence-desk/
├── README.md
├── AGENTS.md        # how this project is built and how to hand it off
├── docs/
├── db/              # base schema and forward-only migrations
├── web/             # self-contained Next.js app and npm project
│   ├── package.json
│   ├── package-lock.json
│   ├── next.config.ts
│   ├── tsconfig.json
│   ├── .env.example
│   ├── lib/workflow.ts
│   ├── data/sample-application.ts
│   ├── languages/   # English and Gujarati UI strings
│   └── public/samples/ # synthetic photos and Aadhaar-style cards
└── ai-service/      # Python FastAPI OCR and photo-check service
```

## How to run locally

Use Node.js 22.9 or newer. Run all web npm commands from `web/`. For a new checkout, copy `web/.env.example` to `web/.env` and set `DATABASE_URL`, `PGSSL`, `AI_SERVICE_URL`, `OFFICER_DEMO_USERNAME`, `OFFICER_DEMO_PASSWORD`, and an `OFFICER_SESSION_SECRET` of at least 32 characters. Hosted deployments set the same variables in the host's environment settings. The officer login uses one shared demo credential and an 8-hour signed session cookie; it is not individual officer account management. Applicant sign-in and tracking are implemented; application submission is not.

```sh
cd web
cp .env.example .env
npm install
npm run dev
```

In a second terminal, start the AI service from its own directory. Tesseract must also be installed on the host (`brew install tesseract` on macOS; the Dockerfile installs it in the container).

```sh
cd ai-service
python3 -m venv /tmp/licence-desk-ai
source /tmp/licence-desk-ai/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

The service URL defaults to `http://localhost:8000` in `.env.example`. Face comparison stays off unless `FACE_MATCH_ENABLED=true` and both model paths are configured. No model files or real face images are included.

The synthetic review files are reproducible with `npm run samples:generate` from `web/`. They include 20 masked demo identity cards and abstract placeholder portraits (not generated faces), deliberate #2/#20 mismatches, blurry #4/#9 photos, and old/new photos for resubmitted applications. All cards are visibly marked as samples and use masked numbers.

**Seed safety:** run database scripts from `web/`. `npm run db:seed` drops and recreates the Licence Desk tables in the database named by `DATABASE_URL`. It refuses the working database named `licence_desk`; use it only with a new or disposable database. After seeding, run `npm run db:migrate` to apply the forward-only schema updates. The migration command refuses `licence_desk` unless `ALLOW_WORKING_DB_MIGRATIONS=true` is explicitly set after reviewing the migration.

For an empty disposable database, set its `DATABASE_URL` in `web/.env`, then from `web/` run `npm run db:seed` followed by `npm run db:migrate`. Never run the seed command against a database with data you want to keep.

## Vercel

Set the Vercel **Root Directory** to `web`. Vercel will then install from `web/package-lock.json` and find the Next.js build output under `web/.next`. Add the environment variables listed above in Vercel's project settings; do not upload `web/.env`.

The production build and `npm run typecheck` completed successfully on 21 Dec 2026. `/health` and `/analyze` were checked locally with synthetic test images. The officer/applicant browser flow was also exercised against a disposable database; the working database retained 20 applications, 53 events and a queue of 7. The AI Docker image was not built locally because Docker is unavailable in this environment.

## Live demo

**TODO.** Link and test login credentials will be added here after deployment.

**Deployment blocker:** no host has been selected yet. The AI service needs a host that can build and run the checked-in Dockerfile, and PostgreSQL hosting still needs a decision.
