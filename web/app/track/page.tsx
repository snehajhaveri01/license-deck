import { notFound } from "next/navigation";
import { getApplication, getAvailableExamSlots } from "../../lib/database";
import { getApplicantSession, hasSubmissionNotice } from "../../lib/applicant-session";
import ApplicantTrack from "./track-screen";

export const dynamic = "force-dynamic";

export default async function TrackPage() {
  const session = await getApplicantSession();
  const application = session ? await getApplication(session.applicationId) : undefined;
  if (session && !application) notFound();
  const submitted = application ? await hasSubmissionNotice(application.id) : false;
  const slots = application && (application.status === "awaiting_slot" || application.status === "failed")
    ? await getAvailableExamSlots(application.licenceType)
    : [];
  return <ApplicantTrack application={application ?? null} slots={slots} submitted={submitted} />;
}
