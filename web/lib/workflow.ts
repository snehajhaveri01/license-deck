// Workflow rules: which moves are allowed, and who can make them.
// Every status change in the app goes through this file.

export type Status =
  | "submitted"
  | "processing"
  | "needs_update"
  | "awaiting_slot"
  | "scheduled"
  | "passed"
  | "failed"
  | "rejected";

export type Actor = "officer" | "applicant" | "system";

export type FailureType = "score" | "did_not_attend";

export interface Move {
  action: string;        // name of the move
  from: Status;
  to: Status;
  by: Actor;
  reasonRequired: boolean; // officer must write a reason (sent to the applicant)
}

export const MOVES: Move[] = [
  // Officer moves
  { action: "start_review", from: "submitted",  to: "processing",    by: "officer", reasonRequired: false },
  { action: "approve",      from: "processing", to: "awaiting_slot", by: "officer", reasonRequired: false },
  { action: "return",       from: "processing", to: "needs_update",  by: "officer", reasonRequired: true },
  { action: "reject",       from: "processing", to: "rejected",      by: "officer", reasonRequired: true },

  // Applicant moves
  { action: "resubmit",     from: "needs_update",  to: "submitted", by: "applicant", reasonRequired: false },
  { action: "pick_slot",    from: "awaiting_slot", to: "scheduled", by: "applicant", reasonRequired: false },

  // After a fail on score, the applicant books a new slot on the SAME application.
  // (A did_not_attend fail has no move: the applicant starts a new application.)
  { action: "rebook_slot",  from: "failed",        to: "scheduled", by: "applicant", reasonRequired: false },

  // Exam results
  // Learner MCQ is scored automatically (9 of 15 to pass).
  { action: "mcq_pass",     from: "scheduled", to: "passed", by: "system",  reasonRequired: false },
  { action: "mcq_fail",     from: "scheduled", to: "failed", by: "system",  reasonRequired: false },
  // Driving test: the officer types in the result (including no-shows).
  { action: "driving_pass", from: "scheduled", to: "passed", by: "officer", reasonRequired: false },
  { action: "driving_fail", from: "scheduled", to: "failed", by: "officer", reasonRequired: false },
];

export const MCQ_TOTAL_QUESTIONS = 15;
export const MCQ_PASS_MARK = 9;

// Statuses where the application is waiting on the OFFICER (these appear in the queue).
export const OFFICER_QUEUE_STATUSES: Status[] = ["submitted", "processing"];

// Statuses that are always finished.
// "failed" is NOT here: a score fail can rebook a slot. Only a did_not_attend fail is finished
// (check the failure type on the latest event).
export const FINAL_STATUSES: Status[] = ["passed", "rejected"];

export function isFinished(
  status: Status,
  latestEvent?: { failureType?: FailureType }
): boolean {
  if (status === "passed" || status === "rejected") return true;

  return status === "failed" &&
    latestEvent?.failureType === "did_not_attend";
}

export function allowedMoves(status: Status, actor: Actor): Move[] {
  return MOVES.filter((m) => m.from === status && m.by === actor);
}

export function canMove(action: string, status: Status, actor: Actor): Move | null {
  return MOVES.find((m) => m.action === action && m.from === status && m.by === actor) ?? null;
}

export function mcqResult(correctAnswers: number): "mcq_pass" | "mcq_fail" {
  return correctAnswers >= MCQ_PASS_MARK ? "mcq_pass" : "mcq_fail";
}

// What the applicant is offered after a fail.
export function nextStepAfterFail(type: FailureType): "book_new_slot" | "start_new_application" {
  return type === "score" ? "book_new_slot" : "start_new_application";
}