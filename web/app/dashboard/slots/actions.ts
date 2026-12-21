"use server";

import { revalidatePath } from "next/cache";
import { createExamSlot, setExamSlotOpen } from "../../../lib/database";
import { getOfficerSession } from "../../../lib/officer-session";

export async function addExamSlot(formData: FormData): Promise<"ok" | "invalid" | "duplicate" | "unauthorized"> {
  if (!await getOfficerSession()) return "unauthorized";
  const licenceType = formData.get("licenceType");
  const startsAt = formData.get("startsAt");
  const capacityRaw = formData.get("capacity");
  if ((licenceType !== "learner" && licenceType !== "permanent") || typeof startsAt !== "string" || typeof capacityRaw !== "string") return "invalid";
  const starts = new Date(startsAt);
  const capacity = Number(capacityRaw);
  if (!Number.isFinite(starts.getTime()) || starts.getTime() <= Date.now() || !Number.isSafeInteger(capacity) || capacity < 1 || capacity > 500) return "invalid";
  const created = await createExamSlot(licenceType, starts.toISOString(), capacity);
  revalidatePath("/dashboard/slots");
  return created ? "ok" : "duplicate";
}

export async function closeExamSlot(formData: FormData): Promise<boolean> {
  if (!await getOfficerSession()) return false;
  const id = Number(formData.get("slotId"));
  if (!Number.isSafeInteger(id) || id < 1) return false;
  const updated = await setExamSlotOpen(id, false);
  revalidatePath("/dashboard/slots");
  return updated;
}

export async function reopenExamSlot(formData: FormData): Promise<boolean> {
  if (!await getOfficerSession()) return false;
  const id = Number(formData.get("slotId"));
  if (!Number.isSafeInteger(id) || id < 1) return false;
  const updated = await setExamSlotOpen(id, true);
  revalidatePath("/dashboard/slots");
  return updated;
}
