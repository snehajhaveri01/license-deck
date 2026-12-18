# AGENTS.md

How this project is being built, and what anyone (human or AI agent) needs to pick it up and continue.

## What this is

Licence Desk is an officer dashboard for reviewing driving licence applications, built as a take-home assignment for Kenpath Engineering. **Deadline: Tuesday 22 December 2026.** Read `README.md` for the product.

The owner is Sneha. She makes the design decisions.

## How we are building it

**Decisions first, code second.** Each design question was settled in conversation before a file was written. The decisions are recorded below, so nobody has to re-ask them.

Working style with the owner:

- Do not decide for her. Lay out the options with tradeoffs, ask one question at a time, then write down her choice.
- Flag conflicts between decisions as soon as you see them.
- Keep explanations short and in plain words. Avoid jargon without explaining it.
- Anything that touches the "officer always makes the final call" rule must be raised, not worked around.

## Decisions log

**Scope**

- The officer dashboard is the primary product.
- Applicant submission is NOT in the first version. Sample applications are used instead.
- Services: driving licence (learner and permanent).

**Statuses:** `submitted`, `processing`, `needs_update`, `awaiting_slot`, `scheduled`, `passed`, `failed`, `rejected`. There is no "exam done" state.

**Queue**

- Oldest first. Resubmitted applications sort by resubmission date.
- Only `submitted` and `processing` appear in the officer queue. Statuses waiting on the applicant stay out of it.

**Moves** (the single source of truth is `web/lib/workflow.ts`)

- Officer: start review, approve (to awaiting slot), return (to needs update, reason required), reject (reason required).
- Applicant: resubmit, pick slot, rebook slot after a score fail.
- Exam results: learner MCQ is scored automatically (9 of 15 to pass); driving test result is entered by the officer.

**Return vs reject**

- Return: fixable problem, same application.
- Reject: serious problem, final. The applicant starts a new application linked through `previous_application_id`.

**Failing**

- A fail carries a `failure_type`: `score` (applicant can book a new slot, same application) or `did_not_attend` (new application needed).
- A no-show is recorded as Failed with the reason "did not attend".

**History**

- Separate `application_events` table, one row per event, append-only.
- Each event records who did it, what the AI suggested, what the officer chose, and the reason sent to the applicant.
- Failed results show which test failed (for example "7 of 15").

**AI**

- AI recommends, the officer decides, and the AI never changes status.
- Checks: OCR on the Aadhaar, form vs Aadhaar comparison, photo blur (plain code), blur comparison on resubmission, face comparison score.
- No RAG (no document collection to search). No swipe interface.
- The officer review screen shows the evidence (such as old and new photo side by side), approve is a deliberate button, return and reject need a reason (AI may draft, officer edits).
- A confidence flag on AI suggestions was left out for now.

**Stack:** Next.js, Python (FastAPI), Postgres, OCR, a face-comparison model, plain code for the rest. Gujarati and English through `web/i18n`.

## Open decisions

- Where the Python service is hosted. Free tiers may sleep after idle time or limit memory, so test with a cold start before submitting. Deploy a minimal "hello" service early.
- Which OCR and face-comparison models to use.
- Where the Postgres database is hosted.
- Whether to add a "missed entry" flag for driving tests whose date has passed with no result entered.
- How officer login and the test credentials for reviewers work.

## Plan

| Date | Focus |
| --- | --- |
| 18 Dec | Architecture and foundation: data model, workflow states, project setup, dashboard |
| 19 Dec | Core workflow: application detail, document review, decisions, history |
| 20 Dec | AI: document checks, identity mismatch, officer assistance |
| 21 Dec | Polish and deployment: Gujarati UI, testing, README, GitHub, live link |
| 22 Dec | Final verification and the submission email |

## Current status (18 Dec 2026)

Done:

- `db/schema.sql`
- `web/lib/workflow.ts`
- `web/data/sample-applications.ts` (20 fake applications)
- `README.md` and this file

Not done:

- Project setup (Next.js and FastAPI apps do not exist yet)
- Script to load sample data into Postgres
- Dashboard and application screens
- AI service
- `web/i18n/en.json` and `web/i18n/gu.json`
- Synthetic faces and fake Aadhaar-style cards in `samples/` (the sample data points to `/samples/photo-N.jpg` and `/samples/aadhaar-N.jpg`, which do not exist yet)
- Deployment, login for reviewers, video walkthrough (optional)

## Rules for anyone editing this repo

1. **All workflow rules live in `web/lib/workflow.ts`.** Do not add status changes anywhere else.
2. **History is append-only.** Never edit or delete an event.
3. **The AI never changes an application's status.** It only produces suggestions and evidence.
4. **Fake data only.** Never use real names, real Aadhaar numbers or real faces.
5. **Every officer-facing string goes through i18n.** No hardcoded text in components.
6. **Reasons are required** for return and reject, and the exact text sent to the applicant is saved in the event.
7. **Update this file** when a decision changes. If code and this file disagree, fix one of them.

## Handing it off

To continue the work:

1. Read `README.md`, then the decisions log above.
2. Read `db/schema.sql` and `web/lib/workflow.ts`. Together they are the core of the system.
3. Check "Current status" and pick the next unfinished item for the current day in the plan.
4. Before making a design choice that is not in the decisions log, ask the owner, then add her answer to the log.