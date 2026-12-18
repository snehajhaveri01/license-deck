-- Applicant access is application-based. Store a hash of the random bearer token,
-- not the token itself, so an individual session can be revoked server-side.
CREATE TABLE applicant_sessions (
  id              BIGSERIAL PRIMARY KEY,
  application_id  INT NOT NULL REFERENCES applications(id),
  token_hash      CHAR(64) NOT NULL UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at      TIMESTAMPTZ NOT NULL,
  revoked_at      TIMESTAMPTZ,
  CHECK (expires_at > created_at)
);

CREATE INDEX idx_applicant_sessions_application
  ON applicant_sessions (application_id, expires_at);

CREATE INDEX idx_applicant_sessions_active_expiry
  ON applicant_sessions (expires_at)
  WHERE revoked_at IS NULL;
