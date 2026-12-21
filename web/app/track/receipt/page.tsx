import { redirect } from "next/navigation";
import { getApplicantSession } from "../../../lib/applicant-session";
import { getApplication } from "../../../lib/database";
import ReceiptScreen from "./receipt-screen";

export const dynamic = "force-dynamic";

export default async function ReceiptPage() {
  const session = await getApplicantSession();
  if (!session) redirect("/track");
  const application = await getApplication(session.applicationId);
  if (!application) redirect("/track");
  return <ReceiptScreen application={application} />;
}
