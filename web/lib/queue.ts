// Queue and priority rules for the officer dashboard.
import { OFFICER_QUEUE_STATUSES, type Status } from "./workflow";
import type { SampleApplication } from "../data/sample-application";

// The demo runs as if "now" is 18 Dec 2026, so the sample dates always make sense.
export const DEMO_NOW = new Date("2026-12-18T10:30:00+05:30");

const IST = "Asia/Kolkata";
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: IST }); // YYYY-MM-DD

// Applications waiting on the OFFICER, oldest first.
// (A resubmitted application is sorted by its resubmission date: that is queueSince.)
export function officerQueue(apps: SampleApplication[]): SampleApplication[] {
  return apps
    .filter((a) => OFFICER_QUEUE_STATUSES.includes(a.status))
    .sort((a, b) => new Date(a.queueSince).getTime() - new Date(b.queueSince).getTime());
}

// Waiting on the applicant: kept out of the officer's queue.
export function waitingOnApplicant(apps: SampleApplication[]): SampleApplication[] {
  const waiting: Status[] = ["needs_update", "awaiting_slot"];
  return apps.filter((a) => waiting.includes(a.status));
}

// Permanent licence driving tests scheduled for today.
export function todaysDrivingTests(apps: SampleApplication[], now: Date = DEMO_NOW): SampleApplication[] {
  return apps
    .filter(
      (a) =>
        a.licenceType === "permanent" &&
        a.status === "scheduled" &&
        a.examSlot !== undefined &&
        dayKey(new Date(a.examSlot)) === dayKey(now)
    )
    .sort((a, b) => new Date(a.examSlot!).getTime() - new Date(b.examSlot!).getTime());
}

export function daysWaiting(queueSince: string, now: Date = DEMO_NOW): number {
  const ms = now.getTime() - new Date(queueSince).getTime();
  return Math.max(0, Math.floor(ms / (1000 * 60 * 60 * 24)));
}