
import { sampleApplications } from "../../data/sample-application";
import Dashboard from "./dashboard";

export default function DashboardPage() {
  return <Dashboard apps={sampleApplications} />;
}
