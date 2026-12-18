import { notFound } from "next/navigation";
import { getApplication } from "../../lib/database";
import { getApplicantSession } from "../../lib/applicant-session";
import ApplicantTrack from "./track-screen";

export const dynamic = "force-dynamic";

export default async function TrackPage() {
  const session = await getApplicantSession();
  const application = session ? await getApplication(session.applicationId) : undefined;
  if (session && !application) notFound();
  return <ApplicantTrack application={application ?? null} />;
}
