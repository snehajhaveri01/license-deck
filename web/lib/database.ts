import { Pool, type QueryResultRow } from "pg";
import type { AppEvent, SampleApplication } from "../data/sample-application";
import type { AiAnalysis } from "./ai-client";
import type { FailureType, Status } from "./workflow";
import { canMove } from "./workflow";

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
type DecisionFailure = "not_found" | "invalid_transition" | "reason_required" | "save_failed";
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
  return mapApplication(row, history.rows.map(mapEvent));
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

export async function saveOfficerDecision(
  applicationId: number,
  action: OfficerDecisionAction,
  reason: string,
  officerId: number,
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
