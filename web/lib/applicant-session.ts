import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "./database";

const COOKIE_NAME = "licence_desk_applicant_session";
const SUBMISSION_NOTICE_COOKIE = "licence_desk_submission_notice";
const SESSION_SECONDS = 30 * 24 * 60 * 60;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createApplicantSession(applicationId: number, submissionNotice = false): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000);

  await db.query(
    "DELETE FROM applicant_sessions WHERE expires_at <= now() OR revoked_at IS NOT NULL",
  );
  await db.query(
    "INSERT INTO applicant_sessions (application_id, token_hash, expires_at) VALUES ($1, $2, $3)",
    [applicationId, tokenHash, expiresAt],
  );

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
    expires: expiresAt,
  });
  if (submissionNotice) cookieStore.set(SUBMISSION_NOTICE_COOKIE, String(applicationId), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/track", maxAge: 300,
  });
}

export async function hasSubmissionNotice(applicationId: number): Promise<boolean> {
  const cookieStore = await cookies();
  return cookieStore.get(SUBMISSION_NOTICE_COOKIE)?.value === String(applicationId);
}

export async function getApplicantSession(): Promise<{ applicationId: number } | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  const result = await db.query<{ application_id: number }>(
    `SELECT application_id FROM applicant_sessions
     WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
    [hashToken(token)],
  );
  return result.rows[0] ? { applicationId: result.rows[0].application_id } : null;
}

export async function revokeApplicantSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (token) {
    await db.query(
      "UPDATE applicant_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL",
      [hashToken(token)],
    );
  }
  cookieStore.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  cookieStore.set(SUBMISSION_NOTICE_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/track", maxAge: 0 });
}
