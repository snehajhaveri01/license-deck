"use server";

import { revalidatePath } from "next/cache";
import { getApplication, saveAiAnalysis, saveOfficerDecision, type OfficerDecisionAction } from "../../../lib/database";
import { analyzeApplicationDocuments } from "../../../lib/ai-client";
import { getOfficerSession } from "../../../lib/officer-session";

const DECISION_ACTIONS: OfficerDecisionAction[] = ["approve", "return", "reject"];

export async function recordOfficerDecision(applicationId: unknown, action: unknown, reason: unknown) {
  if (typeof applicationId !== "number" || !Number.isSafeInteger(applicationId) || applicationId < 1) {
    return { ok: false as const, error: "invalid_input" as const };
  }
  if (typeof action !== "string" || !DECISION_ACTIONS.includes(action as OfficerDecisionAction)) {
    return { ok: false as const, error: "invalid_input" as const };
  }
  if (typeof reason !== "string") {
    return { ok: false as const, error: "invalid_input" as const };
  }

  const session = await getOfficerSession();
  if (!session) return { ok: false as const, error: "unauthorized" as const };

  const result = await saveOfficerDecision(
    applicationId,
    action as OfficerDecisionAction,
    reason,
    session.officerId,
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
    return { ok: false as const, error: "unavailable" as const };
  }
}
