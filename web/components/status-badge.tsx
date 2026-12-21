import type { Status } from "../lib/workflow";

export default function StatusBadge({ status, label }: { status: Status; label: string }) {
  const group = status === "submitted" || status === "processing"
    ? "officer"
    : status === "needs_update" || status === "awaiting_slot"
      ? "applicant"
      : status === "scheduled" ? "scheduled" : "complete";
  return <span className={`status-badge status-${status} status-group-${group}`}><span aria-hidden="true" className="status-mark" />{label}</span>;
}
