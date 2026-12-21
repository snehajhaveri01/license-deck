import { redirect } from "next/navigation";
import { getOfficerSession } from "../../lib/officer-session";
import OfficerShell from "../../components/officer-shell";

export default async function OfficerDashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getOfficerSession();
  if (!session) redirect("/login/officer");
  return <OfficerShell>{children}</OfficerShell>;
}
