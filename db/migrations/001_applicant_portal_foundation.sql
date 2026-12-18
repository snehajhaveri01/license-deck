-- V1 applicant foundation. Apply after the original schema and sample seed.
-- This migration is additive and preserves existing application/event rows.

ALTER TABLE applications
  ADD COLUMN gender TEXT,
  ADD COLUMN application_code TEXT;

ALTER TABLE applications
  ADD CONSTRAINT applications_gender_check
  CHECK (gender IS NULL OR gender IN ('Male', 'Female', 'Other', 'Prefer not to say'));

-- Backfill public IDs without changing internal numeric IDs or event relationships.
-- Existing collisions get a four-character hexadecimal suffix derived from an
-- increasing counter. New IDs will be allocated by the application layer.
DO $$
DECLARE
  app_row RECORD;
  name_part TEXT;
  base_code TEXT;
  candidate TEXT;
  suffix_number INTEGER;
BEGIN
  FOR app_row IN
    SELECT id, applicant_name, date_of_birth FROM applications ORDER BY id
  LOOP
    name_part := upper(regexp_replace(trim(app_row.applicant_name), '[[:punct:]]', '', 'g'));
    name_part := regexp_replace(name_part, '[[:space:]]+', '-', 'g');
    name_part := trim(BOTH '-' FROM name_part);
    IF name_part = '' THEN
      name_part := 'APPLICANT';
    END IF;

    base_code := 'LD-' || name_part || '-' || to_char(app_row.date_of_birth, 'YYYY');
    candidate := base_code;
    suffix_number := 0;

    WHILE EXISTS (SELECT 1 FROM applications WHERE application_code = candidate) LOOP
      suffix_number := suffix_number + 1;
      IF suffix_number > 65535 THEN
        RAISE EXCEPTION 'Too many application ID collisions for %', base_code;
      END IF;
      candidate := base_code || '-' || lpad(upper(to_hex(suffix_number)), 4, '0');
    END LOOP;

    UPDATE applications SET application_code = candidate WHERE id = app_row.id;
  END LOOP;
END;
$$;

ALTER TABLE applications
  ALTER COLUMN application_code SET NOT NULL,
  ADD CONSTRAINT applications_application_code_key UNIQUE (application_code);

-- Each upload is a separate version. File bytes stay in PostgreSQL.
CREATE TABLE application_documents (
  id               BIGSERIAL PRIMARY KEY,
  application_id   INT NOT NULL REFERENCES applications(id),
  document_type    TEXT NOT NULL CHECK (document_type IN ('photo', 'aadhaar')),
  version          INT NOT NULL CHECK (version > 0),
  original_filename TEXT NOT NULL,
  mime_type        TEXT NOT NULL,
  file_size_bytes  INT NOT NULL CHECK (file_size_bytes > 0),
  file_data        BYTEA NOT NULL,
  uploaded_by      TEXT NOT NULL CHECK (uploaded_by IN ('applicant', 'officer', 'system')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (application_id, document_type, version),
  CHECK (file_size_bytes = octet_length(file_data)),
  CHECK (
    (document_type = 'photo'
      AND mime_type IN ('image/jpeg', 'image/png')
      AND file_size_bytes <= 5242880)
    OR
    (document_type = 'aadhaar'
      AND mime_type IN ('image/jpeg', 'image/png', 'application/pdf')
      AND file_size_bytes <= 10485760)
  )
);

-- Exam availability is represented separately from the selected timestamp.
-- Capacity is checked by locking the slot row and counting current scheduled bookings.
CREATE TABLE exam_slots (
  id            BIGSERIAL PRIMARY KEY,
  licence_type  licence_type NOT NULL,
  starts_at     TIMESTAMPTZ NOT NULL,
  capacity      INT NOT NULL CHECK (capacity > 0),
  is_open       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (licence_type, starts_at)
);

ALTER TABLE applications
  ADD COLUMN exam_slot_id BIGINT REFERENCES exam_slots(id);

ALTER TABLE application_events
  ADD COLUMN exam_slot_id BIGINT REFERENCES exam_slots(id),
  ADD CONSTRAINT application_events_id_application_key UNIQUE (id, application_id);

-- Multiple correction requests can be attached to one return event.
CREATE TABLE correction_requests (
  id               BIGSERIAL PRIMARY KEY,
  application_id   INT NOT NULL REFERENCES applications(id),
  return_event_id  INT NOT NULL,
  field_key        TEXT NOT NULL CHECK (field_key IN (
    'applicant_name', 'date_of_birth', 'gender', 'phone', 'email', 'address',
    'licence_type', 'photo', 'aadhaar'
  )),
  issue            TEXT NOT NULL CHECK (length(trim(issue)) > 0),
  instruction      TEXT NOT NULL CHECK (length(trim(instruction)) > 0),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (return_event_id, application_id)
    REFERENCES application_events(id, application_id)
);

CREATE FUNCTION require_return_event_for_correction()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  linked_event_type TEXT;
BEGIN
  SELECT event_type INTO linked_event_type
  FROM application_events
  WHERE id = NEW.return_event_id AND application_id = NEW.application_id;

  IF linked_event_type IS DISTINCT FROM 'returned' THEN
    RAISE EXCEPTION 'Correction requests must reference a returned event';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER correction_requests_return_event_guard
  BEFORE INSERT ON correction_requests
  FOR EACH ROW EXECUTE FUNCTION require_return_event_for_correction();

-- Protect the audit history at the database boundary, including cascading deletes.
CREATE FUNCTION prevent_application_event_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Application events are append-only';
END;
$$;

CREATE TRIGGER application_events_append_only
  BEFORE UPDATE OR DELETE ON application_events
  FOR EACH ROW EXECUTE FUNCTION prevent_application_event_mutation();
