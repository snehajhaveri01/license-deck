import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "licence_desk_officer_session";
const SESSION_SECONDS = 8 * 60 * 60;
const OFFICER_ID = 1;

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function sameSignature(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function sessionSecret(): string | null {
  const secret = process.env.OFFICER_SESSION_SECRET;
  return secret && secret.length >= 32 ? secret : null;
}

export async function createOfficerSession(): Promise<boolean> {
  const secret = sessionSecret();
  if (!secret) return false;

  const expiresAt = Date.now() + SESSION_SECONDS * 1000;
  const payload = Buffer.from(JSON.stringify({ officerId: OFFICER_ID, expiresAt })).toString("base64url");
  const token = `${payload}.${sign(payload, secret)}`;
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  return true;
}

export async function getOfficerSession(): Promise<{ officerId: number } | null> {
  const secret = sessionSecret();
  if (!secret) return null;

  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined || !sameSignature(signature, sign(payload, secret))) return null;

  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      officerId?: unknown;
      expiresAt?: unknown;
    };
    if (session.officerId !== OFFICER_ID || typeof session.expiresAt !== "number" || session.expiresAt <= Date.now()) {
      return null;
    }
    return { officerId: OFFICER_ID };
  } catch {
    return null;
  }
}

export async function clearOfficerSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
