-- Licence Desk: database schema (Postgres)
-- Two main tables: applications (one row each) and application_events (one row per thing that happens).

-- Where an application is right now.
CREATE TYPE application_status AS ENUM (
  'submitted',     -- just arrived, nobody has touched it
  'processing',    -- an officer is reviewing it
  'needs_update',  -- sent back; waiting on the APPLICANT
  'awaiting_slot', -- officer approved; waiting on the APPLICANT to pick an exam slot
  'scheduled',     -- exam slot booked. Learner MCQ: scored automatically. Driving test: officer enters the result.
  'passed',
  'failed',
  'rejected'       -- serious problem; FINAL. The applicant must start a brand new application.
);

CREATE TYPE licence_type AS ENUM ('learner', 'permanent');

-- Officers who log in to the dashboard.
CREATE TABLE officers (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  preferred_language TEXT NOT NULL DEFAULT 'gu' CHECK (preferred_language IN ('gu', 'en'))
);

-- One row per application. Always shows the CURRENT state only.
CREATE TABLE applications (
  id             SERIAL PRIMARY KEY,
  applicant_name TEXT NOT NULL,
  applicant_language TEXT NOT NULL DEFAULT 'en',
  phone          TEXT NOT NULL,
  email          TEXT NOT NULL,
  date_of_birth  DATE NOT NULL,
  address        TEXT,
  licence_type   licence_type NOT NULL,

  status         application_status NOT NULL DEFAULT 'submitted',

  -- The date the officer queue sorts by.
  -- Set on first submission and reset on every resubmission (decision: sort by resubmission date).
  queue_since    TIMESTAMPTZ NOT NULL DEFAULT now(),

  return_count   INT NOT NULL DEFAULT 0,   -- how many times it was sent back

  -- Set when this application was started after an earlier one was rejected,
  -- so the old story stays findable.
  previous_application_id INT REFERENCES applications(id),
  exam_slot      TIMESTAMPTZ,              -- set once an exam is scheduled

  -- Files (sample/fake data only)
  photo_url      TEXT,
  aadhaar_url    TEXT,
  ai_flags TEXT[] NOT NULL DEFAULT '{}',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every event that happens to an application. Rows are only ever added, never changed.
CREATE TABLE application_events (
  id             SERIAL PRIMARY KEY,
  application_id INT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,

  event_type     TEXT NOT NULL,   -- e.g. submitted, returned, resubmitted, scheduled, exam_result, approved, rejected
  from_status    application_status,
  to_status      application_status NOT NULL,

  -- Who did it
  actor_type     TEXT NOT NULL CHECK (actor_type IN ('applicant', 'officer', 'ai', 'system')),
  officer_id     INT REFERENCES officers(id),

  -- What the AI suggested vs. what the officer chose (kept so overrides are visible)
  ai_suggestion  TEXT,            -- e.g. 'return: photo still blurry'
  ai_evidence    JSONB,           -- scores and findings behind the suggestion
  officer_choice TEXT,            -- e.g. 'return', 'approve', 'reject'

  -- Reason text. For returns, this is the exact message sent to the applicant.
  reason         TEXT,
  exam_score     INT,             -- for MCQ results, e.g. 7 (out of 15)

  -- Only set when the result is a fail. Decides what the applicant is offered next:
  --   'score'          -> book a new exam slot (same application)
  --   'did_not_attend' -> start a brand new application
  failure_type   TEXT CHECK (failure_type IN ('score', 'did_not_attend')),
  attempt        INT NOT NULL DEFAULT 1,

  notified_at    TIMESTAMPTZ,     -- when the applicant was told

  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_events_application ON application_events (application_id, created_at);

-- The officer's queue: only applications waiting on the OFFICER, oldest first.
-- needs_update and awaiting_slot are left out because those are waiting on the applicant.
-- rejected, passed and failed are left out because they are finished.
CREATE VIEW officer_queue AS
SELECT *
FROM applications
WHERE status IN ('submitted', 'processing')
ORDER BY queue_since ASC;
