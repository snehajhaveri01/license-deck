"use server";

import { revalidatePath } from "next/cache";
import { getApplication, recordDrivingTestResult, saveAiAnalysis, saveOfficerDecision, saveOfficerStartReview, type OfficerDecisionAction } from "../../../lib/database";
import { analyzeApplicationDocuments } from "../../../lib/ai-client";
import { getOfficerSession } from "../../../lib/officer-session";

const DECISION_ACTIONS: OfficerDecisionAction[] = ["approve", "return", "reject"];

export async function startOfficerReview(applicationId: unknown) {
  if (typeof applicationId !== "number" || !Number.isSafeInteger(applicationId) || applicationId < 1) {
    return { ok: false as const, error: "invalid_input" as const };
  }
  const session = await getOfficerSession();
  if (!session) return { ok: false as const, error: "unauthorized" as const };
  const result = await saveOfficerStartReview(applicationId, session.officerId);
  if (result.ok) {
    revalidatePath(`/dashboard/${applicationId}`);
    revalidatePath("/dashboard");
  }
  return result;
}

export async function submitDrivingTestResult(applicationId: unknown, result: unknown) {
  if (typeof applicationId !== "number" || !Number.isSafeInteger(applicationId) || applicationId < 1 || (result !== "passed" && result !== "failed" && result !== "did_not_attend")) {
    return { ok: false as const, error: "invalid_input" as const };
  }
  const session = await getOfficerSession();
  if (!session) return { ok: false as const, error: "unauthorized" as const };
  const saved = await recordDrivingTestResult(applicationId, result, session.officerId);
  if (saved === "ok") {
    revalidatePath(`/dashboard/${applicationId}`);
    revalidatePath("/dashboard");
    return { ok: true as const };
  }
  return { ok: false as const, error: saved };
}

const CORRECTION_FIELDS = ["applicant_name", "date_of_birth", "gender", "phone", "email", "address", "licence_type", "photo", "aadhaar"] as const;

export async function recordOfficerDecision(applicationId: unknown, action: unknown, reason: unknown, correctionInput: unknown = []) {
  if (typeof applicationId !== "number" || !Number.isSafeInteger(applicationId) || applicationId < 1) {
    return { ok: false as const, error: "invalid_input" as const };
  }
  if (typeof action !== "string" || !DECISION_ACTIONS.includes(action as OfficerDecisionAction)) {
    return { ok: false as const, error: "invalid_input" as const };
  }
  if (typeof reason !== "string") {
    return { ok: false as const, error: "invalid_input" as const };
  }
  if (!Array.isArray(correctionInput) || correctionInput.length > 9 || correctionInput.some((item) => {
    if (!item || typeof item !== "object") return true;
    const correction = item as Record<string, unknown>;
    return typeof correction.fieldKey !== "string" || !CORRECTION_FIELDS.includes(correction.fieldKey as typeof CORRECTION_FIELDS[number]) ||
      typeof correction.issue !== "string" || correction.issue.trim().length < 1 || correction.issue.length > 500 ||
      typeof correction.instruction !== "string" || correction.instruction.trim().length < 1 || correction.instruction.length > 1000;
  }) || new Set(correctionInput.map((item) => (item as { fieldKey?: unknown })?.fieldKey)).size !== correctionInput.length) return { ok: false as const, error: "invalid_input" as const };

  const session = await getOfficerSession();
  if (!session) return { ok: false as const, error: "unauthorized" as const };

  const result = await saveOfficerDecision(
    applicationId,
    action as OfficerDecisionAction,
    reason,
    session.officerId,
    correctionInput as Array<{ fieldKey: typeof CORRECTION_FIELDS[number]; issue: string; instruction: string }>,
  );

  if (result.ok) {
    revalidatePath(`/dashboard/${applicationId}`);
    revalidatePath("/dashboard");
  }
  return result;
}

export async function runAiChecks(applicationId: unknown) {
  if (typeof applicationId !== "number" || !Number.isSafeInteger(applicationId) || applicationId < 1) {
    return { ok: false as const, error: "invalid_input" as const };
  }
  const session = await getOfficerSession();
  if (!session) return { ok: false as const, error: "unauthorized" as const };
  try {
    const application = await getApplication(applicationId);
    if (!application) return { ok: false as const, error: "not_found" as const };
    if (application.status !== "submitted" && application.status !== "processing") {
      return { ok: false as const, error: "invalid_state" as const };
    }
    const analysis = await analyzeApplicationDocuments({
      photoUrl: application.photoUrl,
      aadhaarUrl: application.aadhaarUrl,
      previousPhotoUrl: application.previousPhotoUrl,
      name: application.applicantName,
      dob: application.dateOfBirth,
    });
    const saved = await saveAiAnalysis(applicationId, analysis);
    if (!saved) return { ok: false as const, error: "invalid_state" as const };
    revalidatePath(`/dashboard/${applicationId}`);
    revalidatePath("/dashboard");
    return { ok: true as const, analysis };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "sample_document_unavailable") {
      return { ok: false as const, error: "document_unavailable" as const };
    }
    if (message === "document_unsupported") return { ok: false as const, error: "document_unsupported" as const };
    if (message === "document_unavailable") return { ok: false as const, error: "document_unavailable" as const };
    return { ok: false as const, error: "unavailable" as const };
  }
}
