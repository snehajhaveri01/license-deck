import { redirect } from "next/navigation";
import { getOfficerSession } from "../../lib/officer-session";

export default async function OfficerDashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getOfficerSession();
  if (!session) redirect("/login/officer");
  return children;
}
