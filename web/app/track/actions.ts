"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { bookExamSlot, getApplication, getApplicationByCodeAndPhone, recordLearnerMcq, saveApplicantCorrection, type StoredUpload } from "../../lib/database";
import { DEMO_OTP } from "../../lib/demo-otp";
import { createApplicantSession, getApplicantSession, revokeApplicantSession } from "../../lib/applicant-session";
import { validateUpload } from "../../lib/upload-validation";
import { LEARNER_MCQ, scoreLearnerMcq } from "../../lib/mcq";

export async function verifyApplicant(
  _previousState: { error: string | null },
  formData: FormData,
): Promise<{ error: string | null }> {
  const applicationCode = formData.get("applicationCode");
  const phone = formData.get("phone");
  const otp = formData.get("otp");

  if (
    typeof applicationCode !== "string" || typeof phone !== "string" || typeof otp !== "string" ||
    applicationCode.trim().length < 1 || applicationCode.trim().length > 120 ||
    phone.trim().length < 1 || phone.trim().length > 32 ||
    otp.length !== DEMO_OTP.length || otp !== DEMO_OTP
  ) {
    return { error: "invalid_access" };
  }

  let application;
  try {
    application = await getApplicationByCodeAndPhone(applicationCode.trim().toUpperCase(), phone.trim());
  } catch {
    return { error: "verification_failed" };
  }
  if (!application) return { error: "invalid_access" };

  try {
    await createApplicantSession(application.id);
  } catch {
    return { error: "verification_failed" };
  }
  redirect("/track");
}

export async function logoutApplicant(): Promise<void> {
  await revokeApplicantSession();
  redirect("/track");
}

export async function applicantBookExamSlot(formData: FormData): Promise<"ok" | "invalid" | "unavailable" | "unauthorized"> {
  const session = await getApplicantSession();
  if (!session) return "unauthorized";
  const slotId = Number(formData.get("slotId"));
  if (!Number.isSafeInteger(slotId) || slotId < 1) return "invalid";
  const result = await bookExamSlot(session.applicationId, slotId);
  revalidatePath("/track");
  if (result === "ok") return "ok";
  if (result === "not_found") return "unauthorized";
  if (result === "invalid_transition") return "invalid";
  return "unavailable";
}

export async function submitApplicantCorrections(formData: FormData): Promise<"ok" | "invalid" | "missing" | "save_failed" | "unauthorized"> {
  const session = await getApplicantSession();
  if (!session) return "unauthorized";
  const application = await getApplication(session.applicationId);
  if (!application || application.status !== "needs_update" || !application.correctionRequests?.length) return "invalid";
  const allowed = new Set(application.correctionRequests.map((request) => request.fieldKey));
  const updates: Record<string, string> = {};
  for (const field of ["applicant_name", "date_of_birth", "gender", "phone", "email", "address", "licence_type"] as const) {
    if (allowed.has(field)) {
      const value = formData.get(field);
      if (typeof value !== "string" || !value.trim()) return "missing";
      updates[field] = value.trim();
    }
  }
  const uploads: StoredUpload[] = [];
  for (const field of ["photo", "aadhaar"] as const) {
    if (allowed.has(field)) {
      const upload = await validateUpload(formData.get(field), field);
      if (!upload) return "missing";
      uploads.push(upload);
    }
  }
  const result = await saveApplicantCorrection(session.applicationId, updates, uploads);
  revalidatePath("/track");
  return result === "ok" ? "ok" : result === "missing_correction" ? "missing" : result === "invalid_state" ? "invalid" : "save_failed";
}

export async function submitLearnerMcq(formData: FormData): Promise<"ok" | "invalid" | "save_failed" | "unauthorized"> {
  const session = await getApplicantSession();
  if (!session) return "unauthorized";
  const answers: number[] = [];
  for (let index = 0; index < LEARNER_MCQ.length; index += 1) {
    const raw = formData.get(`q${index + 1}`);
    if (typeof raw !== "string" || !/^[0-2]$/.test(raw)) return "invalid";
    answers.push(Number(raw));
  }
  const score = scoreLearnerMcq(answers);
  if (score === null) return "invalid";
  const result = await recordLearnerMcq(session.applicationId, score);
  revalidatePath("/track");
  return result === "ok" ? "ok" : result === "invalid_transition" ? "invalid" : "save_failed";
}
