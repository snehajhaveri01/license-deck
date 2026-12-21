// /import { readFile } from "node:fs/promises";
// import path from "node:path";
// import { getLatestStoredDocument } from "./database";

// export type AiSuggestion = "approve" | "return" | "reject" | "review";
// export type AiAnalysis = {
//   photo: { sharpness_score: number; verdict: "clear" | "blurry"; reason: string };
//   aadhaar: { name: string | null; dob: string | null; number_last4: string | null; confidence: number };
//   checks: { name_match: "match" | "minor_mismatch" | "mismatch" | "unavailable"; dob_match: "match" | "mismatch" | "unavailable" };
//   face_match: { available: false; reason: string } | { available: true; score: number; verdict: "match" | "review" };
//   suggestion: AiSuggestion;
//   issue_codes: string[];
//   photo_comparison?: { previous_score: number; new_score: number; verdict: "sharper" | "not_sharper" } | { available: false; reason: string };
// };

// async function readSampleImage(url: string): Promise<{ bytes: Buffer; type: string }> {
//   // Application rows only point to generated demo sample files. Keep this whitelist
//   // so a database value cannot turn into an arbitrary server-side file read.
//   const match = /^\/samples\/(photo-\d+(?:-before)?|aadhaar-\d+)\.(jpg|png)$/i.exec(url);
//   if (!match) throw new Error("sample_document_unavailable");
//   const filename = `${match[1]}.${match[2]}`;
//   const candidates = [
//     path.join(process.cwd(), "public", "samples", filename),
//     path.join(process.cwd(), "web", "public", "samples", filename),
//   ];
//   let lastError: unknown;
//   for (const file of candidates) {
//     try {
//       return { bytes: await readFile(file), type: match[2].toLowerCase() === "png" ? "image/png" : "image/jpeg" };
//     } catch (error) {
//       lastError = error;
//     }
//   }
//   throw lastError ?? new Error("sample_document_unavailable");
// }

// async function readApplicationImage(url: string, expected: "photo" | "aadhaar"): Promise<{ bytes: Buffer; type: string }> {
//   if (url.startsWith("/samples/")) return readSampleImage(url);
//   const match = /^\/api\/applications\/(\d+)\/documents\/(photo|aadhaar)$/.exec(url);
//   if (!match || match[2] !== expected) throw new Error("document_unavailable");
//   const document = await getLatestStoredDocument(Number(match[1]), expected);
//   if (!document || !["image/jpeg", "image/png"].includes(document.mimeType)) throw new Error("document_unsupported");
//   return { bytes: document.bytes, type: document.mimeType };
// }

// export async function analyzeApplicationDocuments(input: {
//   photoUrl: string;
//   aadhaarUrl: string;
//   previousPhotoUrl?: string;
//   name: string;
//   dob: string;
// }): Promise<AiAnalysis> {
//   const serviceUrl = process.env.AI_SERVICE_URL?.replace(/\/$/, "");
//   if (!serviceUrl) throw new Error("ai_service_unconfigured");
//   const [photo, aadhaar, previous] = await Promise.all([
//     readApplicationImage(input.photoUrl, "photo"),
//     readApplicationImage(input.aadhaarUrl, "aadhaar"),
//     input.previousPhotoUrl ? readSampleImage(input.previousPhotoUrl) : Promise.resolve(undefined),
//   ]);

//   const form = new FormData();
//   form.append("photo", new Blob([photo.bytes], { type: photo.type }), "photo" + (photo.type === "image/png" ? ".png" : ".jpg"));
//   form.append("aadhaar", new Blob([aadhaar.bytes], { type: aadhaar.type }), "aadhaar" + (aadhaar.type === "image/png" ? ".png" : ".jpg"));
//   form.append("name", input.name);
//   form.append("dob", input.dob);
//   if (previous) form.append("previous_photo", new Blob([previous.bytes], { type: previous.type }), "previous-photo.jpg");

//   let lastError: unknown;
//   for (let attempt = 0; attempt < 2; attempt += 1) {
//     const controller = new AbortController();
//     const timeout = setTimeout(() => controller.abort(), 15_000);
//     try {
//       const response = await fetch(`${serviceUrl}/analyze`, {
//         method: "POST",
//         body: form,
//         signal: controller.signal,
//         cache: "no-store",
//       });
//       if (!response.ok) throw new Error(`ai_service_http_${response.status}`);
//       return await response.json() as AiAnalysis;
//     } catch (error) {
//       lastError = error;
//     } finally {
//       clearTimeout(timeout);
//     }
//   }
//   throw lastError ?? new Error("ai_service_unavailable");
// }

import { readFile } from "node:fs/promises";
import path from "node:path";
import { getLatestStoredDocument } from "./database";

export type AiSuggestion = "approve" | "return" | "reject" | "review";
function toBlobPart(bytes: Buffer): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

export type AiAnalysis = {
  photo: { sharpness_score: number; verdict: "clear" | "blurry"; reason: string };
  aadhaar: { name: string | null; dob: string | null; number_last4: string | null; confidence: number };
  checks: { name_match: "match" | "minor_mismatch" | "mismatch" | "unavailable"; dob_match: "match" | "mismatch" | "unavailable" };
  face_match: { available: false; reason: string } | { available: true; score: number; verdict: "match" | "review" };
  suggestion: AiSuggestion;
  issue_codes: string[];
  photo_comparison?: { previous_score: number; new_score: number; verdict: "sharper" | "not_sharper" } | { available: false; reason: string };
};

async function readSampleImage(url: string): Promise<{ bytes: Buffer; type: string }> {
  // Application rows only point to generated demo sample files. Keep this whitelist
  // so a database value cannot turn into an arbitrary server-side file read.
  const match = /^\/samples\/(photo-\d+(?:-before)?|aadhaar-\d+)\.(jpg|png)$/i.exec(url);
  if (!match) throw new Error("sample_document_unavailable");
  const filename = `${match[1]}.${match[2]}`;
  const candidates = [
    path.join(process.cwd(), "public", "samples", filename),
    path.join(process.cwd(), "web", "public", "samples", filename),
  ];
  let lastError: unknown;
  for (const file of candidates) {
    try {
      return { bytes: await readFile(file), type: match[2].toLowerCase() === "png" ? "image/png" : "image/jpeg" };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("sample_document_unavailable");
}

async function readApplicationImage(url: string, expected: "photo" | "aadhaar"): Promise<{ bytes: Buffer; type: string }> {
  if (url.startsWith("/samples/")) return readSampleImage(url);
  const match = /^\/api\/applications\/(\d+)\/documents\/(photo|aadhaar)$/.exec(url);
  if (!match || match[2] !== expected) throw new Error("document_unavailable");
  const document = await getLatestStoredDocument(Number(match[1]), expected);
  if (!document || !["image/jpeg", "image/png"].includes(document.mimeType)) throw new Error("document_unsupported");
  return { bytes: document.bytes, type: document.mimeType };
}

export async function analyzeApplicationDocuments(input: {
  photoUrl: string;
  aadhaarUrl: string;
  previousPhotoUrl?: string;
  name: string;
  dob: string;
}): Promise<AiAnalysis> {
  const serviceUrl = process.env.AI_SERVICE_URL?.replace(/\/$/, "");
  if (!serviceUrl) throw new Error("ai_service_unconfigured");

  const [photo, aadhaar, previous] = await Promise.all([
    readApplicationImage(input.photoUrl, "photo"),
    readApplicationImage(input.aadhaarUrl, "aadhaar"),
    input.previousPhotoUrl ? readSampleImage(input.previousPhotoUrl) : Promise.resolve(undefined),
  ]);

  const form = new FormData();
  form.append("photo", new Blob([toBlobPart(photo.bytes)], { type: photo.type }), `photo${photo.type === "image/png" ? ".png" : ".jpg"}`);
  form.append("aadhaar", new Blob([toBlobPart(aadhaar.bytes)], { type: aadhaar.type }), `aadhaar${aadhaar.type === "image/png" ? ".png" : ".jpg"}`);
  form.append("name", input.name);
  form.append("dob", input.dob);
  if (previous) {
    form.append("previous_photo", new Blob([toBlobPart(previous.bytes)], { type: previous.type }), `previous-photo${previous.type === "image/png" ? ".png" : ".jpg"}`);
  }

  // OCR and image analysis can take longer on a cold Railway replica. Make one
  // bounded request instead of retrying and potentially duplicating CPU-heavy work.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);

  try {
    const response = await fetch(`${serviceUrl}/analyze`, {
      method: "POST",
      body: form,
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`ai_service_http_${response.status}${detail ? `: ${detail.slice(0, 300)}` : ""}`);
    }

    return await response.json() as AiAnalysis;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("ai_service_timeout_after_60s");
    }
    throw error instanceof Error ? error : new Error("ai_service_unavailable");
  } finally {
    clearTimeout(timeout);
  }
}
