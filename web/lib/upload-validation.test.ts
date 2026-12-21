import assert from "node:assert/strict";
import test from "node:test";
import { validateUpload } from "./upload-validation";
import { MAX_AADHAAR_UPLOAD_BYTES, MAX_PHOTO_UPLOAD_BYTES, isFileWithinUploadLimit } from "./upload-limits";

const MiB = 1024 * 1024;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const pdfSignature = Buffer.from("%PDF-");
const jpegSignature = Buffer.from([0xff, 0xd8, 0xff]);

function makeFile(size: number, mimeType: string, signature: Buffer, name = "synthetic-upload") {
  return new File([signature, Buffer.alloc(Math.max(0, size - signature.length))], name, { type: mimeType });
}

test("both configured upload limits are exactly 5 MiB", () => {
  assert.equal(MAX_PHOTO_UPLOAD_BYTES, 5 * MiB);
  assert.equal(MAX_AADHAAR_UPLOAD_BYTES, 5 * MiB);
});

test("client validation accepts allowed formats at 5 MiB and rejects 5 MiB plus one byte", () => {
  for (const [type, mime, signature] of [
    ["photo", "image/jpeg", jpegSignature],
    ["photo", "image/png", pngSignature],
    ["aadhaar", "image/jpeg", jpegSignature],
    ["aadhaar", "image/png", pngSignature],
    ["aadhaar", "application/pdf", pdfSignature],
  ] as const) {
    assert.equal(isFileWithinUploadLimit(makeFile(5 * MiB, mime, signature), type), true, `${type} ${mime} at 5 MiB`);
    assert.equal(isFileWithinUploadLimit(makeFile(5 * MiB + 1, mime, signature), type), false, `${type} ${mime} above 5 MiB`);
  }
});

test("server validation accepts an Aadhaar PDF at 5 MiB and rejects one byte over", async () => {
  assert.ok(await validateUpload(makeFile(5 * MiB, "application/pdf", pdfSignature), "aadhaar"));
  assert.equal(await validateUpload(makeFile(5 * MiB + 1, "application/pdf", pdfSignature), "aadhaar"), null);
});

test("server validation accepts a photo at 5 MiB and rejects one byte over", async () => {
  assert.ok(await validateUpload(makeFile(5 * MiB, "image/jpeg", jpegSignature), "photo"));
  assert.equal(await validateUpload(makeFile(5 * MiB + 1, "image/jpeg", jpegSignature), "photo"), null);
});

test("server rejects file content that does not match the declared type", async () => {
  assert.equal(await validateUpload(makeFile(128, "application/pdf", jpegSignature), "aadhaar"), null);
});
