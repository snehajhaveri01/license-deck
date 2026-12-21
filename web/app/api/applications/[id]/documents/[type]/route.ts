import { getApplicantSession } from "../../../../../../lib/applicant-session";
import { getLatestStoredDocument } from "../../../../../../lib/database";
import { getOfficerSession } from "../../../../../../lib/officer-session";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; type: string }> }) {
  const { id: rawId, type: rawType } = await params;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1 || (rawType !== "photo" && rawType !== "aadhaar")) return new Response("Not found", { status: 404 });
  const [officer, applicant] = await Promise.all([getOfficerSession(), getApplicantSession()]);
  if (!officer && applicant?.applicationId !== id) return new Response("Not found", { status: 404 });
  const document = await getLatestStoredDocument(id, rawType);
  if (!document) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(document.bytes), {
    status: 200,
    headers: {
      "Content-Type": document.mimeType,
      "Content-Disposition": `inline; filename="${document.filename.replace(/["\\\r\n]/g, "_")}"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
