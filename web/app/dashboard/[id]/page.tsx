import Link from "next/link";
import { notFound } from "next/navigation";
import { getApplication } from "../../../lib/database";
import ReviewScreen from "./review-screen";

export const dynamic = "force-dynamic";

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const application = await getApplication(Number(id));
  if (!application) notFound();
  return <ReviewScreen application={application} />;
}
