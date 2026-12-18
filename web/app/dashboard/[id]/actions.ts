"use server";

import { revalidatePath } from "next/cache";
import { saveOfficerDecision, type OfficerDecisionAction } from "../../../lib/database";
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
