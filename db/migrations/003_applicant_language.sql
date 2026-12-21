ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS applicant_language TEXT NOT NULL DEFAULT 'en';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'applications_applicant_language_check'
  ) THEN
    ALTER TABLE applications
      ADD CONSTRAINT applications_applicant_language_check
      CHECK (applicant_language IN ('en', 'gu'));
  END IF;
END $$;
