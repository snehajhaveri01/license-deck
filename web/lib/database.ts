import { randomBytes } from "node:crypto";
import { Pool, type QueryResultRow } from "pg";
import type { AppEvent, CorrectionRequest, SampleApplication } from "../data/sample-application";
import type { AiAnalysis } from "./ai-client";
import type { FailureType, Status } from "./workflow";
import { canMove, mcqResult } from "./workflow";

const globalForPg = globalThis as typeof globalThis & { licenceDeskPool?: Pool };

export const db = globalForPg.licenceDeskPool ?? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: false } : undefined,
});

if (process.env.NODE_ENV !== "production") globalForPg.licenceDeskPool = db;

interface ApplicationRow extends QueryResultRow {
  id: number;
  application_code: string;
  applicant_name: string;
  applicant_language: "en" | "gu";
  phone: string;
  email: string;
  gender: string | null;
  date_of_birth: Date | string;
  birth_date_text: string;
  address: string | null;
  licence_type: "learner" | "permanent";
  status: Status;
  queue_since: Date | string;
  return_count: number;
  exam_slot: Date | string | null;
  previous_application_id: number | null;
  photo_url: string | null;
  aadhaar_url: string | null;
  ai_flags: string[];
}

interface EventRow extends QueryResultRow {
  id: number;
  application_id: number;
  event_type: string;
  from_status: Status | null;
  to_status: Status;
  actor_type: AppEvent["actor"];
  ai_suggestion: string | null;
  ai_evidence: AiAnalysis | null;
  officer_choice: string | null;
  reason: string | null;
  exam_score: number | null;
  failure_type: FailureType | null;
  attempt: number;
  created_at: Date | string;
}

const iso = (value: Date | string) => value instanceof Date ? value.toISOString() : value;
export type OfficerDecisionAction = "approve" | "return" | "reject";
type StartReviewResult = { ok: true } | { ok: false; error: "not_found" | "invalid_transition" | "save_failed" };
export interface ExamSlot { id: number; licenceType: "learner" | "permanent"; startsAt: string; capacity: number; isOpen: boolean; isDemo: boolean; booked: number; }
export interface StoredUpload { type: "photo" | "aadhaar"; filename: string; mimeType: string; bytes: Buffer; }
type DecisionFailure = "not_found" | "invalid_transition" | "reason_required" | "corrections_required" | "save_failed";
type DecisionResult = { ok: true } | { ok: false; error: DecisionFailure };

function mapEvent(row: EventRow): AppEvent {
  return {
    type: row.event_type,
    from: row.from_status,
    to: row.to_status,
    actor: row.actor_type,
    at: iso(row.created_at),
    ...(row.reason ? { reason: row.reason } : {}),
    ...(row.ai_suggestion ? { aiSuggestion: row.ai_suggestion } : {}),
    ...(row.ai_evidence ? { aiEvidence: row.ai_evidence } : {}),
    ...(row.officer_choice ? { officerChoice: row.officer_choice } : {}),
    ...(row.exam_score !== null ? { examScore: row.exam_score } : {}),
    ...(row.failure_type ? { failureType: row.failure_type } : {}),
    attempt: row.attempt,
  };
}

function mapApplication(row: ApplicationRow, events: AppEvent[]): SampleApplication {
  const currentPhotoNumber = row.photo_url?.match(/^\/samples\/photo-(\d+)\.jpg$/)?.[1];
  const hasResubmission = events.some((event) => event.type === "resubmitted");
  return {
    id: row.id,
    applicationCode: row.application_code,
    applicantName: row.applicant_name,
    applicantLanguage: row.applicant_language,
    phone: row.phone,
    email: row.email,
    gender: row.gender,
    dateOfBirth: row.birth_date_text,
    address: row.address ?? "",
    licenceType: row.licence_type,
    status: row.status,
    queueSince: iso(row.queue_since),
    returnCount: row.return_count,
    ...(row.exam_slot ? { examSlot: iso(row.exam_slot) } : {}),
    ...(row.previous_application_id ? { previousApplicationId: row.previous_application_id } : {}),
    aiFlags: row.ai_flags ?? [],
    photoUrl: row.photo_url ?? "",
    ...(hasResubmission && currentPhotoNumber ? { previousPhotoUrl: `/samples/photo-${currentPhotoNumber}-before.jpg` } : {}),
    aadhaarUrl: row.aadhaar_url ?? "",
    events,
  };
}

export async function saveAiAnalysis(applicationId: number, analysis: AiAnalysis): Promise<boolean> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query<{ status: Status }>(
      "SELECT status FROM applications WHERE id = $1 FOR UPDATE",
      [applicationId],
    );
    if (!current.rows[0]) {
      await client.query("ROLLBACK");
      return false;
    }
    if (current.rows[0].status !== "submitted" && current.rows[0].status !== "processing") {
      await client.query("ROLLBACK");
      return false;
    }
    const flags = analysis.issue_codes.map((code) => `ai.${code}`);
    if (analysis.photo.verdict === "clear") flags.push("ai.photo_clear");
    if (analysis.checks.name_match === "match") flags.push("ai.name_match");
    if (analysis.checks.dob_match === "match") flags.push("ai.dob_match");
    await client.query("UPDATE applications SET ai_flags = $1 WHERE id = $2", [flags, applicationId]);
    await client.query(
      `INSERT INTO application_events
         (application_id, event_type, from_status, to_status, actor_type, ai_suggestion, ai_evidence)
       VALUES ($1, 'ai_analysis', $2, $2, 'ai', $3, $4::jsonb)`,
      [applicationId, current.rows[0].status, analysis.suggestion, JSON.stringify(analysis)],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("Unable to save AI analysis.", error);
    throw error;
  } finally {
    client.release();
  }
}

export async function getApplications(): Promise<SampleApplication[]> {
  const [applications, history] = await Promise.all([
    db.query<ApplicationRow>("SELECT *, date_of_birth::text AS birth_date_text FROM applications ORDER BY queue_since ASC"),
    db.query<EventRow>("SELECT * FROM application_events ORDER BY created_at ASC, id ASC"),
  ]);
  const eventsByApplication = new Map<number, AppEvent[]>();
  for (const row of history.rows) {
    const events = eventsByApplication.get(row.application_id) ?? [];
    events.push(mapEvent(row));
    eventsByApplication.set(row.application_id, events);
  }
  return applications.rows.map((row) => mapApplication(row, eventsByApplication.get(row.id) ?? []));
}

export async function getApplication(id: number): Promise<SampleApplication | undefined> {
  const result = await db.query<ApplicationRow>("SELECT *, date_of_birth::text AS birth_date_text FROM applications WHERE id = $1", [id]);
  const row = result.rows[0];
  if (!row) return undefined;
  const history = await db.query<EventRow>(
    "SELECT * FROM application_events WHERE application_id = $1 ORDER BY created_at ASC, id ASC",
    [id],
  );
  const application = mapApplication(row, history.rows.map(mapEvent));
  const corrections = await db.query<{
    id: number; field_key: CorrectionRequest["fieldKey"]; issue: string; instruction: string;
  }>(`SELECT id, field_key, issue, instruction FROM correction_requests
      WHERE application_id = $1 AND return_event_id = (
        SELECT id FROM application_events WHERE application_id = $1 AND event_type = 'returned' ORDER BY id DESC LIMIT 1
      ) ORDER BY created_at, id`, [id]);
  application.correctionRequests = corrections.rows.map((item) => ({ id: item.id, fieldKey: item.field_key, issue: item.issue, instruction: item.instruction }));
  return application;
}

export async function getApplicationByCodeAndPhone(
  applicationCode: string,
  phone: string,
): Promise<SampleApplication | undefined> {
  const result = await db.query<ApplicationRow>(
    "SELECT *, date_of_birth::text AS birth_date_text FROM applications WHERE application_code = $1 AND phone = $2",
    [applicationCode, phone],
  );
  const row = result.rows[0];
  if (!row) return undefined;
  const history = await db.query<EventRow>(
    "SELECT * FROM application_events WHERE application_id = $1 ORDER BY created_at ASC, id ASC",
    [row.id],
  );
  return mapApplication(row, history.rows.map(mapEvent));
}

export async function saveOfficerStartReview(applicationId: number, officerId: number): Promise<StartReviewResult> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query<{ status: Status }>(
      "SELECT status FROM applications WHERE id = $1 FOR UPDATE",
      [applicationId],
    );
    if (!current.rows[0]) throw new Error("start_review:not_found");
    const move = canMove("start_review", current.rows[0].status, "officer");
    if (!move) throw new Error("start_review:invalid_transition");
    await client.query("UPDATE applications SET status = $1 WHERE id = $2", [move.to, applicationId]);
    await client.query(
      `INSERT INTO application_events
         (application_id, event_type, from_status, to_status, actor_type, officer_id)
       VALUES ($1, 'review_started', $2, $3, 'officer', $4)`,
      [applicationId, move.from, move.to, officerId],
    );
    await client.query("COMMIT");
    return { ok: true };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    const message = error instanceof Error ? error.message : "";
    if (message.startsWith("start_review:")) {
      return { ok: false, error: message.slice("start_review:".length) as StartReviewResult extends { ok: false; error: infer E } ? E : never };
    }
    console.error("Unable to start officer review.", error);
    return { ok: false, error: "save_failed" };
  } finally {
    client.release();
  }
}

export async function getExamSlots(): Promise<ExamSlot[]> {
  const result = await db.query<{
    id: number; licence_type: "learner" | "permanent"; starts_at: Date | string;
    capacity: number; is_open: boolean; is_demo: boolean; booked: string;
  }>(
    `SELECT s.id, s.licence_type, s.starts_at, s.capacity, s.is_open, s.is_demo,
            count(a.id) FILTER (WHERE a.status = 'scheduled') AS booked
     FROM exam_slots s
     LEFT JOIN applications a ON a.exam_slot_id = s.id
     GROUP BY s.id ORDER BY s.starts_at ASC`,
  );
  return result.rows.map((row) => ({
    id: row.id, licenceType: row.licence_type, startsAt: iso(row.starts_at), capacity: row.capacity,
    isOpen: row.is_open, isDemo: row.is_demo, booked: Number(row.booked),
  }));
}

export async function getAvailableExamSlots(licenceType: "learner" | "permanent"): Promise<ExamSlot[]> {
  const result = await db.query<{
    id: number; licence_type: "learner" | "permanent"; starts_at: Date | string;
    capacity: number; is_open: boolean; is_demo: boolean; booked: string;
  }>(
    `SELECT s.id, s.licence_type, s.starts_at, s.capacity, s.is_open, s.is_demo,
            count(a.id) FILTER (WHERE a.status = 'scheduled') AS booked
     FROM exam_slots s
     LEFT JOIN applications a ON a.exam_slot_id = s.id
     WHERE s.licence_type = $1 AND s.is_open = TRUE AND s.starts_at > now()
     GROUP BY s.id HAVING count(a.id) FILTER (WHERE a.status = 'scheduled') < s.capacity
     ORDER BY s.starts_at ASC`, [licenceType],
  );
  return result.rows.map((row) => ({ id: row.id, licenceType: row.licence_type, startsAt: iso(row.starts_at), capacity: row.capacity, isOpen: row.is_open, isDemo: row.is_demo, booked: Number(row.booked) }));
}

export async function createApplicantApplication(input: {
  name: string; dateOfBirth: string; gender: string; phone: string; email: string; address: string;
  licenceType: "learner" | "permanent"; photo: StoredUpload; aadhaar: StoredUpload;
}): Promise<{ id: number; applicationCode: string } | null> {
  const baseName = input.name.normalize("NFKC").replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-").replace(/-+/g, "-").toUpperCase() || "APPLICANT";
  const baseCode = `LD-${baseName}-${input.dateOfBirth.slice(0, 4)}`;
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    let applicationId: number | undefined;
    let applicationCode = baseCode;
    for (let attempt = 0; attempt < 40 && !applicationId; attempt += 1) {
      if (attempt > 0) {
        const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
        const suffix = Array.from(randomBytes(4), (byte) => alphabet[byte % alphabet.length]).join("");
        applicationCode = `${baseCode}-${suffix}`;
      }
      const inserted = await client.query<{ id: number }>(
        `INSERT INTO applications (applicant_name, phone, email, date_of_birth, gender, address, licence_type, application_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (application_code) DO NOTHING RETURNING id`,
        [input.name, input.phone, input.email, input.dateOfBirth, input.gender, input.address, input.licenceType, applicationCode],
      );
      applicationId = inserted.rows[0]?.id;
    }
    if (!applicationId) throw new Error("application_code_collision");
    await client.query(
      "UPDATE applications SET photo_url = $1, aadhaar_url = $2 WHERE id = $3",
      [`/api/applications/${applicationId}/documents/photo`, `/api/applications/${applicationId}/documents/aadhaar`, applicationId],
    );
    for (const upload of [input.photo, input.aadhaar]) {
      await client.query(
        `INSERT INTO application_documents (application_id, document_type, version, original_filename, mime_type, file_size_bytes, file_data, uploaded_by)
         VALUES ($1, $2, 1, $3, $4, $5, $6, 'applicant')`,
        [applicationId, upload.type, upload.filename, upload.mimeType, upload.bytes.length, upload.bytes],
      );
    }
    await client.query(
      `INSERT INTO application_events (application_id, event_type, from_status, to_status, actor_type)
       VALUES ($1, 'submitted', NULL, 'submitted', 'applicant')`, [applicationId],
    );
    await client.query("COMMIT");
    return { id: applicationId, applicationCode };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("Unable to save application submission.", error instanceof Error ? error.message : "unknown error");
    return null;
  } finally { client.release(); }
}

export async function getLatestStoredDocument(applicationId: number, type: "photo" | "aadhaar"): Promise<{ mimeType: string; bytes: Buffer; filename: string } | undefined> {
  const result = await db.query<{ mime_type: string; file_data: Buffer; original_filename: string }>(
    `SELECT mime_type, file_data, original_filename FROM application_documents
     WHERE application_id = $1 AND document_type = $2 ORDER BY version DESC LIMIT 1`, [applicationId, type],
  );
  const row = result.rows[0];
  return row ? { mimeType: row.mime_type, bytes: row.file_data, filename: row.original_filename } : undefined;
}

export async function saveApplicantCorrection(
  applicationId: number,
  updates: Record<string, string>,
  uploads: StoredUpload[],
): Promise<"ok" | "invalid_state" | "missing_correction" | "save_failed"> {
  const columns: Record<string, string> = {
    applicant_name: "applicant_name", date_of_birth: "date_of_birth", gender: "gender", phone: "phone",
    email: "email", address: "address", licence_type: "licence_type",
  };
  const allowedFields = new Set([...Object.keys(columns), "photo", "aadhaar"]);
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const app = await client.query<{ status: Status }>("SELECT status FROM applications WHERE id = $1 FOR UPDATE", [applicationId]);
    if (app.rows[0]?.status !== "needs_update") throw new Error("correction:invalid_state");
    const lastReturn = await client.query<{ id: number }>(
      "SELECT id FROM application_events WHERE application_id = $1 AND event_type = 'returned' ORDER BY id DESC LIMIT 1", [applicationId],
    );
    if (!lastReturn.rows[0]) throw new Error("correction:invalid_state");
    const requested = await client.query<{ field_key: string }>(
      "SELECT field_key FROM correction_requests WHERE application_id = $1 AND return_event_id = $2 ORDER BY id", [applicationId, lastReturn.rows[0].id],
    );
    const fields = new Set(requested.rows.map((row) => row.field_key));
    if (!fields.size || [...fields].some((field) => !allowedFields.has(field)) || Object.keys(updates).some((key) => !columns[key] || !fields.has(key)) || uploads.some((upload) => !fields.has(upload.type))) {
      throw new Error("correction:invalid_state");
    }
    for (const field of fields) {
      if (columns[field] && !updates[field]?.trim()) throw new Error("correction:missing_correction");
      if ((field === "photo" || field === "aadhaar") && !uploads.some((upload) => upload.type === field)) throw new Error("correction:missing_correction");
    }
    if (updates.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.email)) throw new Error("correction:missing_correction");
    if (updates.phone && (updates.phone.trim().length < 5 || updates.phone.trim().length > 32 || !/^[+()\d\s-]+$/.test(updates.phone.trim()))) throw new Error("correction:missing_correction");
    if (updates.date_of_birth) {
      const dob = updates.date_of_birth;
      const parsedDob = Date.parse(`${dob}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || !Number.isFinite(parsedDob) || new Date(parsedDob).toISOString().slice(0, 10) !== dob || dob >= new Date().toISOString().slice(0, 10)) throw new Error("correction:missing_correction");
    }
    if (updates.gender && !["Male", "Female", "Other", "Prefer not to say"].includes(updates.gender)) throw new Error("correction:missing_correction");
    if (updates.licence_type && !["learner", "permanent"].includes(updates.licence_type)) throw new Error("correction:missing_correction");
    for (const [key, value] of Object.entries(updates)) {
      const column = columns[key];
      if (column) await client.query(`UPDATE applications SET ${column} = $1 WHERE id = $2`, [value.trim(), applicationId]);
    }
    for (const upload of uploads) {
      const version = await client.query<{ next_version: number }>(
        "SELECT COALESCE(max(version), 0) + 1 AS next_version FROM application_documents WHERE application_id = $1 AND document_type = $2", [applicationId, upload.type],
      );
      await client.query(
        `INSERT INTO application_documents (application_id, document_type, version, original_filename, mime_type, file_size_bytes, file_data, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'applicant')`,
        [applicationId, upload.type, version.rows[0].next_version, upload.filename, upload.mimeType, upload.bytes.length, upload.bytes],
      );
    }
    const move = canMove("resubmit", app.rows[0].status, "applicant");
    if (!move) throw new Error("correction:invalid_state");
    await client.query("UPDATE applications SET status = $1, queue_since = now() WHERE id = $2", [move.to, applicationId]);
    await client.query(
      `INSERT INTO application_events (application_id, event_type, from_status, to_status, actor_type)
       VALUES ($1, 'resubmitted', $2, $3, 'applicant')`, [applicationId, move.from, move.to],
    );
    await client.query("COMMIT");
    return "ok";
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    const message = error instanceof Error ? error.message : "";
    if (message === "correction:invalid_state") return "invalid_state";
    if (message === "correction:missing_correction") return "missing_correction";
    console.error("Unable to save applicant correction.", error instanceof Error ? error.message : "unknown error");
    return "save_failed";
  } finally { client.release(); }
}

export async function createExamSlot(licenceType: "learner" | "permanent", startsAt: string, capacity: number): Promise<boolean> {
  const result = await db.query(
    `INSERT INTO exam_slots (licence_type, starts_at, capacity) VALUES ($1, $2, $3)
     ON CONFLICT (licence_type, starts_at) DO NOTHING`,
    [licenceType, startsAt, capacity],
  );
  return (result.rowCount ?? 0) === 1;
}

export async function setExamSlotOpen(slotId: number, isOpen: boolean): Promise<boolean> {
  const result = await db.query(
    `UPDATE exam_slots SET is_open = $2
     WHERE id = $1 AND ($2 = FALSE OR capacity > (
       SELECT count(*) FROM applications WHERE exam_slot_id = $1 AND status = 'scheduled'
     ))`,
    [slotId, isOpen],
  );
  return (result.rowCount ?? 0) === 1;
}

export async function bookExamSlot(applicationId: number, slotId: number): Promise<"ok" | "not_found" | "invalid_transition" | "slot_unavailable"> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const applicationResult = await client.query<{ status: Status; licence_type: "learner" | "permanent" }>(
      "SELECT status, licence_type FROM applications WHERE id = $1 FOR UPDATE", [applicationId],
    );
    const application = applicationResult.rows[0];
    if (!application) throw new Error("booking:not_found");
    const slotResult = await client.query<{ licence_type: "learner" | "permanent"; starts_at: Date | string; capacity: number; is_open: boolean }>(
      "SELECT licence_type, starts_at, capacity, is_open FROM exam_slots WHERE id = $1 FOR UPDATE", [slotId],
    );
    const slot = slotResult.rows[0];
    if (!slot || !slot.is_open || slot.licence_type !== application.licence_type) throw new Error("booking:slot_unavailable");
    const moveAction = application.status === "failed" ? "rebook_slot" : "pick_slot";
    const move = canMove(moveAction, application.status, "applicant");
    if (!move) throw new Error("booking:invalid_transition");
    if (application.status === "failed") {
      const lastResult = await client.query<{ failure_type: FailureType | null }>(
        "SELECT failure_type FROM application_events WHERE application_id = $1 ORDER BY id DESC LIMIT 1", [applicationId],
      );
      if (lastResult.rows[0]?.failure_type !== "score") throw new Error("booking:invalid_transition");
    }
    const countResult = await client.query<{ count: string }>(
      "SELECT count(*) FROM applications WHERE exam_slot_id = $1 AND status = 'scheduled'", [slotId],
    );
    if (Number(countResult.rows[0].count) >= slot.capacity) throw new Error("booking:slot_unavailable");
    const attemptResult = await client.query<{ attempt: number }>(
      "SELECT COALESCE(max(attempt), 0) + 1 AS attempt FROM application_events WHERE application_id = $1", [applicationId],
    );
    await client.query("UPDATE applications SET status = $1, exam_slot_id = $2, exam_slot = $3 WHERE id = $4", [move.to, slotId, slot.starts_at, applicationId]);
    await client.query(
      `INSERT INTO application_events (application_id, event_type, from_status, to_status, actor_type, exam_slot_id, attempt)
       VALUES ($1, 'slot_booked', $2, $3, 'applicant', $4, $5)`,
      [applicationId, move.from, move.to, slotId, attemptResult.rows[0].attempt],
    );
    await client.query("COMMIT");
    return "ok";
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    const message = error instanceof Error ? error.message : "";
    if (message.startsWith("booking:")) return message.slice("booking:".length) as "not_found" | "invalid_transition" | "slot_unavailable";
    console.error("Unable to book exam slot.", error);
    return "slot_unavailable";
  } finally { client.release(); }
}

export async function recordLearnerMcq(applicationId: number, correctAnswers: number): Promise<"ok" | "invalid_transition" | "save_failed"> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const app = await client.query<{ status: Status; licence_type: "learner" | "permanent" }>(
      "SELECT status, licence_type FROM applications WHERE id = $1 FOR UPDATE", [applicationId],
    );
    if (app.rows[0]?.status !== "scheduled" || app.rows[0].licence_type !== "learner") throw new Error("mcq:invalid_transition");
    const action = mcqResult(correctAnswers);
    const move = canMove(action, app.rows[0].status, "system");
    if (!move) throw new Error("mcq:invalid_transition");
    const attempt = await client.query<{ attempt: number }>(
      "SELECT COALESCE(max(attempt), 0) + 1 AS attempt FROM application_events WHERE application_id = $1 AND event_type = 'exam_result'", [applicationId],
    );
    const reason = action === "mcq_fail" ? `Failed the learner exam: ${correctAnswers} of 15 correct (9 needed).` : null;
    await client.query("UPDATE applications SET status = $1 WHERE id = $2", [move.to, applicationId]);
    await client.query(
      `INSERT INTO application_events (application_id, event_type, from_status, to_status, actor_type, exam_score, failure_type, reason, attempt)
       VALUES ($1, 'exam_result', $2, $3, 'system', $4, $5, $6, $7)`,
      [applicationId, move.from, move.to, correctAnswers, action === "mcq_fail" ? "score" : null, reason, attempt.rows[0].attempt],
    );
    await client.query("COMMIT");
    return "ok";
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    if (error instanceof Error && error.message === "mcq:invalid_transition") return "invalid_transition";
    console.error("Unable to save learner exam result.", error instanceof Error ? error.message : "unknown error");
    return "save_failed";
  } finally { client.release(); }
}

export async function recordDrivingTestResult(applicationId: number, result: "passed" | "failed" | "did_not_attend", officerId: number): Promise<"ok" | "invalid_transition" | "save_failed"> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const app = await client.query<{ status: Status; licence_type: "learner" | "permanent" }>(
      "SELECT status, licence_type FROM applications WHERE id = $1 FOR UPDATE", [applicationId],
    );
    if (app.rows[0]?.status !== "scheduled" || app.rows[0].licence_type !== "permanent") throw new Error("driving:invalid_transition");
    const action = result === "passed" ? "driving_pass" : "driving_fail";
    const move = canMove(action, app.rows[0].status, "officer");
    if (!move) throw new Error("driving:invalid_transition");
    const attempt = await client.query<{ attempt: number }>(
      "SELECT COALESCE(max(attempt), 0) + 1 AS attempt FROM application_events WHERE application_id = $1 AND event_type = 'exam_result'", [applicationId],
    );
    const failureType = result === "passed" ? null : result === "did_not_attend" ? "did_not_attend" : "score";
    const reason = result === "did_not_attend" ? "Did not attend the driving test." : result === "failed" ? "Did not pass the driving test." : null;
    await client.query("UPDATE applications SET status = $1 WHERE id = $2", [move.to, applicationId]);
    await client.query(
      `INSERT INTO application_events (application_id, event_type, from_status, to_status, actor_type, officer_id, failure_type, reason, attempt)
       VALUES ($1, 'exam_result', $2, $3, 'officer', $4, $5, $6, $7)`,
      [applicationId, move.from, move.to, officerId, failureType, reason, attempt.rows[0].attempt],
    );
    await client.query("COMMIT");
    return "ok";
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    if (error instanceof Error && error.message === "driving:invalid_transition") return "invalid_transition";
    console.error("Unable to save driving test result.", error instanceof Error ? error.message : "unknown error");
    return "save_failed";
  } finally { client.release(); }
}

export async function saveOfficerDecision(
  applicationId: number,
  action: OfficerDecisionAction,
  reason: string,
  officerId: number,
  corrections: Array<{ fieldKey: CorrectionRequest["fieldKey"]; issue: string; instruction: string }> = [],
): Promise<DecisionResult> {
  const client = await db.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    // Lock the application row so simultaneous decisions cannot both use the same old status.
    const currentResult = await client.query<{ status: Status }>(
      "SELECT status FROM applications WHERE id = $1 FOR UPDATE",
      [applicationId],
    );
    const current = currentResult.rows[0];
    if (!current) throw new Error("decision:not_found");

    const move = canMove(action, current.status, "officer");
    if (!move) throw new Error("decision:invalid_transition");
    if (move.reasonRequired && !reason.trim()) throw new Error("decision:reason_required");
    if (action === "return" && corrections.length === 0) throw new Error("decision:corrections_required");

    const eventType = action === "approve" ? "approved" : action === "return" ? "returned" : "rejected";
    const aiResult = await client.query<{ ai_suggestion: string | null }>(
      `SELECT ai_suggestion FROM application_events
       WHERE application_id = $1 AND actor_type = 'ai' AND event_type = 'ai_analysis'
       ORDER BY id DESC LIMIT 1`,
      [applicationId],
    );
    await client.query(
      `UPDATE applications
       SET status = $1,
           return_count = return_count + CASE WHEN $2 = 'return' THEN 1 ELSE 0 END
       WHERE id = $3`,
      [move.to, action, applicationId],
    );
    await client.query(
      `INSERT INTO application_events
         (application_id, event_type, from_status, to_status, actor_type, officer_id, ai_suggestion, officer_choice, reason)
       VALUES ($1, $2, $3, $4, 'officer', $5, $6, $7, $8)`,
      [applicationId, eventType, move.from, move.to, officerId, aiResult.rows[0]?.ai_suggestion ?? null, action, reason || null],
    );
    if (action === "return") {
      const eventResult = await client.query<{ id: number }>(
        "SELECT id FROM application_events WHERE application_id = $1 ORDER BY id DESC LIMIT 1", [applicationId],
      );
      for (const correction of corrections) {
        await client.query(
          `INSERT INTO correction_requests (application_id, return_event_id, field_key, issue, instruction)
           VALUES ($1, $2, $3, $4, $5)`,
          [applicationId, eventResult.rows[0].id, correction.fieldKey, correction.issue, correction.instruction],
        );
      }
    }

    await client.query("COMMIT");
    transactionStarted = false;
    return { ok: true };
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK").catch(() => undefined);
    }
    const message = error instanceof Error ? error.message : "";
    if (message.startsWith("decision:")) {
      return { ok: false, error: message.slice("decision:".length) as DecisionFailure };
    }
    console.error("Unable to save officer decision.", error);
    return { ok: false, error: "save_failed" };
  } finally {
    client.release();
  }
}
