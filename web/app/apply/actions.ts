"use server";

import { redirect } from "next/navigation";
import { createApplicantApplication } from "../../lib/database";
import { createApplicantSession } from "../../lib/applicant-session";
import { validateUpload } from "../../lib/upload-validation";

export interface ApplicationFormState { error: string | null; }

export async function submitApplication(_state: ApplicationFormState, formData: FormData): Promise<ApplicationFormState> {
  if (process.env.APPLICATION_SUBMISSION_ENABLED !== "true") return { error: "disabled" };
  const name = formData.get("name");
  const dateOfBirth = formData.get("dateOfBirth");
  const gender = formData.get("gender");
  const phone = formData.get("phone");
  const email = formData.get("email");
  const address = formData.get("address");
  const licenceType = formData.get("licenceType");
  if ([name, dateOfBirth, gender, phone, email, address].some((v) => typeof v !== "string")) return { error: "invalid" };
  const fullName = (name as string).trim();
  const dob = dateOfBirth as string;
  const normalizedPhone = (phone as string).trim();
  const emailValue = (email as string).trim();
  const addressValue = (address as string).trim();
  const genderValue = gender as string;
  if (fullName.length < 2 || fullName.length > 160 || !/^\d{4}-\d{2}-\d{2}$/.test(dob) || !Number.isFinite(Date.parse(`${dob}T00:00:00Z`)) || new Date(`${dob}T00:00:00Z`).toISOString().slice(0, 10) !== dob || dob >= new Date().toISOString().slice(0, 10)) return { error: "invalid" };
  if (!new Set(["Male", "Female", "Other", "Prefer not to say"]).has(genderValue) || normalizedPhone.length < 5 || normalizedPhone.length > 32 || !/^[+()\d\s-]+$/.test(normalizedPhone) || emailValue.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue) || addressValue.length < 5 || addressValue.length > 1000) return { error: "invalid" };
  if (licenceType !== "learner" && licenceType !== "permanent") return { error: "invalid" };
  const [photo, aadhaar] = await Promise.all([validateUpload(formData.get("photo"), "photo"), validateUpload(formData.get("aadhaar"), "aadhaar")]);
  if (!photo) return { error: "photo" };
  if (!aadhaar) return { error: "aadhaar" };
  const result = await createApplicantApplication({ name: fullName, dateOfBirth: dob, gender: genderValue, phone: normalizedPhone, email: emailValue, address: addressValue, licenceType, photo, aadhaar });
  if (!result) return { error: "save_failed" };
  await createApplicantSession(result.id, true);
  redirect("/track?submitted=1");
}
