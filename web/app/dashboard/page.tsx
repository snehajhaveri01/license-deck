
import { getApplications } from "../../lib/database";
import Dashboard from "./dashboard";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const applications = await getApplications();
  return <Dashboard apps={applications} />;
}
