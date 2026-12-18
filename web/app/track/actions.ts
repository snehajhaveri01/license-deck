"use server";

import { redirect } from "next/navigation";
import { getApplicationByCodeAndPhone } from "../../lib/database";
import { DEMO_OTP } from "../../lib/demo-otp";
import { createApplicantSession, revokeApplicantSession } from "../../lib/applicant-session";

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
