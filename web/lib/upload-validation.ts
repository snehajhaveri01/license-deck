import type { StoredUpload } from "./database";
import { MAX_AADHAAR_UPLOAD_BYTES, MAX_PHOTO_UPLOAD_BYTES } from "./upload-limits";

function isJpeg(bytes: Buffer) { return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff; }
function isPng(bytes: Buffer) { return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])); }
function isPdf(bytes: Buffer) { return bytes.subarray(0, 5).toString("ascii") === "%PDF-"; }

export async function validateUpload(value: FormDataEntryValue | null, type: StoredUpload["type"]): Promise<StoredUpload | null> {
  if (!(value instanceof File) || value.size === 0) return null;
  const maxSize = type === "photo" ? MAX_PHOTO_UPLOAD_BYTES : MAX_AADHAAR_UPLOAD_BYTES;
  if (value.size > maxSize) return null;
  const bytes = Buffer.from(await value.arrayBuffer());
  const valid = type === "photo"
    ? ((value.type === "image/jpeg" && isJpeg(bytes)) || (value.type === "image/png" && isPng(bytes)))
    : ((value.type === "image/jpeg" && isJpeg(bytes)) || (value.type === "image/png" && isPng(bytes)) || (value.type === "application/pdf" && isPdf(bytes)));
  if (!valid) return null;
  const filename = value.name.replace(/[\/\\\u0000-\u001f]/g, "_").slice(0, 160) || `${type}.${value.type === "application/pdf" ? "pdf" : "image"}`;
  return { type, filename, mimeType: value.type, bytes };
}
