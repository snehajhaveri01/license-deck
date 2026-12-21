export const MAX_PHOTO_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_AADHAAR_UPLOAD_BYTES = 5 * 1024 * 1024;

export function isFileWithinUploadLimit(file: Pick<File, "size" | "type">, type: "photo" | "aadhaar") {
  const maxBytes = type === "photo" ? MAX_PHOTO_UPLOAD_BYTES : MAX_AADHAAR_UPLOAD_BYTES;
  const allowedTypes = type === "photo"
    ? ["image/jpeg", "image/png"]
    : ["image/jpeg", "image/png", "application/pdf"];
  return file.size > 0 && file.size <= maxBytes && allowedTypes.includes(file.type);
}
