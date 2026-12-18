"use server";

import { timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { clearOfficerSession, createOfficerSession } from "../../lib/officer-session";

function constantTimeMatch(input: string, expected: string): boolean {
  const inputBytes = Buffer.from(input);
  const expectedBytes = Buffer.from(expected);
  return inputBytes.length === expectedBytes.length && timingSafeEqual(inputBytes, expectedBytes);
}

export async function loginOfficer(
  _previousState: { error: string | null },
  formData: FormData,
): Promise<{ error: string | null }> {
  const configuredUsername = process.env.OFFICER_DEMO_USERNAME;
  const configuredPassword = process.env.OFFICER_DEMO_PASSWORD;
  const configuredSecret = process.env.OFFICER_SESSION_SECRET;
  if (!configuredUsername || !configuredPassword || !configuredSecret || configuredSecret.length < 32) {
    return { error: "not_configured" };
  }

  const username = formData.get("username");
  const password = formData.get("password");
  if (
    typeof username !== "string" || typeof password !== "string" ||
    !constantTimeMatch(username.trim(), configuredUsername) ||
    !constantTimeMatch(password, configuredPassword)
  ) {
    return { error: "invalid_credentials" };
  }

  if (!await createOfficerSession()) return { error: "not_configured" };
  redirect("/dashboard");
}

export async function logoutOfficer(): Promise<void> {
  await clearOfficerSession();
  redirect("/login");
}
