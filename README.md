# Licence Desk

A dashboard for RTO officers to review driving licence applications faster, with AI help at every step and the officer always making the final call. Available in Gujarati and English.

> **Status (18 Dec 2026):** design and foundation. The database schema, workflow rules and sample data are written. The dashboard, AI service and deployment are in progress. Sections marked **TODO** are filled in as each part is built.

## The problem

Getting a driving licence in India often costs people a full day at the RTO: queues, a missing document discovered late, and a second trip. Officers, meanwhile, work through applications that arrive incomplete, with blurry photos or details that do not match the Aadhaar card, and they have no clear view of what needs attention first.

**Who it affects**

- Applicants, who lose time and wages on repeat visits.
- RTO officers, who spend their time chasing paperwork instead of making decisions.

I took the learner licence exam myself, which is why the exam rules (15 questions, 9 correct to pass) come from real experience.

## What the application does

The product is the **officer dashboard**. For this first version, applicant submission is out of scope and the app runs on realistic sample applications (fake names, fake documents).

An officer can:

- See pending applications, oldest first, with applications that are waiting on the applicant kept out of the way.
- Open an application, review the documents and see what the AI noticed.
- Move it through the workflow and decide: **approve, return or reject**, with reasons.
- Record driving test results, including no-shows.
- See the full history of every application.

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
| Read the Aadhaar card | OCR | Saves the officer from retyping details |
| Compare Aadhaar with the form | Plain code on the OCR output | Catches name and date of birth mismatches |
| Is the photo clear? | Plain code (blur measurement) | Catches the most common reason for returns |
| Is the new photo better than the old one? | Compare blur scores | Lets resubmissions be checked quickly |
| Does the selfie match the Aadhaar photo? | Face-comparison model | Shows a score for the officer to judge |

How it is kept honest:

- The officer sees the evidence (for example both photos side by side), not just a verdict.
- Approving is a deliberate button press, and returns and rejections require a reason. The AI can draft the reason, the officer edits it.
- The history records what the AI suggested next to what the officer chose, so overrides are visible.
- Face matching on small Aadhaar photos can be wrong, so it is a score and never a decision.

I chose not to use RAG: the only documents in the process are an Aadhaar card and a photo, so there is no knowledge base to search.

## How I would measure impact

**TODO:** exact numbers need real or pilot data. The metrics I would track, each measured before and after:

- Time from submission to decision.
- Share of applications returned more than once.
- Officer time spent per application.
- Number of RTO visits per applicant.
- How often officers override an AI suggestion (a high rate means the AI is not helping).

**Why I expect it to work:** problems such as a blurry photo or a name mismatch are caught on the first review instead of the second or third, and the officer starts each application with the evidence already in front of them.

## Main technical decisions

- **Monorepo with two apps.** `web` (Next.js) for the dashboard, `ai-service` (Python, FastAPI) for OCR, face comparison and photo checks, because those models are Python-based.
- **Postgres with a separate events table.** One row per application plus one row per event, so questions like "which applications were returned more than once?" are simple queries.
- **All workflow rules in one file** (`web/lib/workflow.ts`), so the allowed moves are easy to read and test.
- **Gujarati and English** through translation files, with a language toggle.
- **No RAG, no vision LLM** for the first version. OCR, a face-comparison model and plain code cover every check.
- **Fake data only.** Sample names, phone numbers, faces and Aadhaar-style cards are all made up.

## Project structure

```
licence-desk/
├── README.md
├── AGENTS.md        # how this project is built and how to hand it off
├── docs/
├── db/              # schema.sql (+ seed script, TODO)
├── web/             # Next.js dashboard
│   ├── lib/workflow.ts
│   └── data/sample-applications.ts
├── ai-service/      # Python FastAPI service (TODO)
└── samples/         # fake photos and Aadhaar-style cards (TODO)
```

## How to run locally

**TODO.** Will be filled in once the app runs. It will cover: creating the Postgres database from `db/schema.sql`, loading the sample applications, starting `ai-service`, starting `web`, and the environment variables each needs.

## Live demo

**TODO.** Link and test login credentials will be added here after deployment.