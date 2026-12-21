// 20 FAKE sample applications for the demo. All names, numbers and documents are made up.
// Mix: submitted 4, processing 3, needs_update 3, awaiting_slot 2, scheduled 3, passed 2, failed 2, rejected 1.
// "Today" in the demo is 18 Dec 2026.

import type { Status, FailureType } from "../lib/workflow";
import type { AiAnalysis } from "../lib/ai-client";

export interface AppEvent {
  type: string;
  from: Status | null;
  to: Status;
  actor: "applicant" | "officer" | "ai" | "system";
  at: string;
  reason?: string;          // for returns/rejects: the exact message sent to the applicant
  aiSuggestion?: string;
  aiEvidence?: AiAnalysis;
  officerChoice?: string;
  examScore?: number;       // out of 15
  failureType?: FailureType;
  attempt?: number;
}

export interface CorrectionRequest {
  id: number;
  fieldKey: "applicant_name" | "date_of_birth" | "gender" | "phone" | "email" | "address" | "licence_type" | "photo" | "aadhaar";
  issue: string;
  instruction: string;
}

export interface SampleApplication {
  id: number;
  applicationCode?: string;
  applicantName: string;
  applicantLanguage?: "en" | "gu";
  phone: string;
  email: string;
  gender?: string | null;
  dateOfBirth: string;
  address: string;
  licenceType: "learner" | "permanent";
  status: Status;
  queueSince: string;       // sorting date: submission, or resubmission
  returnCount: number;
  examSlot?: string;
  previousApplicationId?: number;
  aiFlags: string[];        // what the AI noticed (shown to the officer, never decided by AI)
  photoUrl: string;
  previousPhotoUrl?: string;
  aadhaarUrl: string;
  events: AppEvent[];
  correctionRequests?: CorrectionRequest[];
}

const img = (n: number) => ({
  photoUrl: `/samples/photo-${n}.jpg`,
  aadhaarUrl: `/samples/aadhaar-${n}.jpg`,
});

export const sampleApplications: SampleApplication[] = [
  // ---------- SUBMITTED (4) ----------
  {
    id: 1, applicantName: "Kavita Patel", phone: "9000000001", email: "kavita.patel@example.com",
    dateOfBirth: "2001-03-14", address: "Adajan, Surat", licenceType: "learner", status: "submitted",
    queueSince: "2026-12-10T09:15:00+05:30", returnCount: 0,
    aiFlags: [], ...img(1),
    events: [{ type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-10T09:15:00+05:30" }],
  },
  {
    id: 2, applicantName: "Jignesh Desai", phone: "9000000002", email: "jignesh.desai@example.com",
    dateOfBirth: "1998-07-22", address: "Varachha, Surat", licenceType: "permanent", status: "submitted",
    queueSince: "2026-12-12T14:40:00+05:30", returnCount: 0,
    aiFlags: ["Name on form is 'Jignesh Desai', Aadhaar reads 'Jignesh K Desai' (minor mismatch)"], ...img(2),
    events: [{ type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-12T14:40:00+05:30" }],
  },
  {
    // Resubmitted after a return: sorted by the resubmission date
    id: 3, applicantName: "Hetal Shah", phone: "9000000003", email: "hetal.shah@example.com",
    dateOfBirth: "2000-11-05", address: "Piplod, Surat", licenceType: "learner", status: "submitted",
    queueSince: "2026-12-17T18:05:00+05:30", returnCount: 1,
    aiFlags: ["Resubmitted: new photo is sharper than the earlier one (sharpness 82 vs 31)"], ...img(3),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-08T10:00:00+05:30" },
      { type: "returned", from: "processing", to: "needs_update", actor: "officer", at: "2026-12-09T11:20:00+05:30",
        reason: "Your photo is blurry. Please upload a clear, front-facing photo in good light.",
        aiSuggestion: "return: photo blurry", officerChoice: "return", attempt: 1 },
      { type: "resubmitted", from: "needs_update", to: "submitted", actor: "applicant", at: "2026-12-17T18:05:00+05:30" },
    ],
  },
  {
    id: 4, applicantName: "Mehul Mehta", phone: "9000000004", email: "mehul.mehta@example.com",
    dateOfBirth: "1995-01-30", address: "Vesu, Surat", licenceType: "permanent", status: "submitted",
    queueSince: "2026-12-16T08:30:00+05:30", returnCount: 0,
    aiFlags: ["Photo looks blurry (sharpness 28)", "Learner licence details present"], ...img(4),
    events: [{ type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-16T08:30:00+05:30" }],
  },

  // ---------- PROCESSING (3) ----------
  {
    id: 5, applicantName: "Pooja Solanki", phone: "9000000005", email: "pooja.solanki@example.com",
    applicantLanguage: "gu",
    dateOfBirth: "2002-05-18", address: "Katargam, Surat", licenceType: "learner", status: "processing",
    queueSince: "2026-12-09T12:00:00+05:30", returnCount: 0,
    aiFlags: ["All checks passed: name, date of birth and photo look consistent"], ...img(5),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-09T12:00:00+05:30" },
      { type: "review_started", from: "submitted", to: "processing", actor: "officer", at: "2026-12-18T09:40:00+05:30" },
    ],
  },
  {
    id: 6, applicantName: "Rakesh Chauhan", phone: "9000000006", email: "rakesh.chauhan@example.com",
    applicantLanguage: "gu",
    dateOfBirth: "1990-09-02", address: "Udhna, Surat", licenceType: "permanent", status: "processing",
    queueSince: "2026-12-11T16:20:00+05:30", returnCount: 0,
    aiFlags: ["Face match score 0.58 (low). Officer should compare both photos"], ...img(6),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-11T16:20:00+05:30" },
      { type: "review_started", from: "submitted", to: "processing", actor: "officer", at: "2026-12-18T09:45:00+05:30" },
    ],
  },
  {
    id: 7, applicantName: "Nirali Parmar", phone: "9000000007", email: "nirali.parmar@example.com",
    applicantLanguage: "gu",
    dateOfBirth: "1999-12-25", address: "Althan, Surat", licenceType: "learner", status: "processing",
    queueSince: "2026-12-13T10:10:00+05:30", returnCount: 0,
    aiFlags: ["Aadhaar date of birth (1999-12-25) matches the form"], ...img(7),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-13T10:10:00+05:30" },
      { type: "review_started", from: "submitted", to: "processing", actor: "officer", at: "2026-12-18T09:50:00+05:30" },
    ],
  },

  // ---------- NEEDS UPDATE (3) ----------
  {
    id: 8, applicantName: "Bhavesh Rana", phone: "9000000008", email: "bhavesh.rana@example.com",
    dateOfBirth: "1997-04-11", address: "Sachin, Surat", licenceType: "learner", status: "needs_update",
    queueSince: "2026-12-14T13:00:00+05:30", returnCount: 1,
    aiFlags: [], ...img(8),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-14T13:00:00+05:30" },
      { type: "returned", from: "processing", to: "needs_update", actor: "officer", at: "2026-12-15T10:30:00+05:30",
        reason: "The Aadhaar scan is cut off at the edges. Please upload the full card.",
        aiSuggestion: "return: Aadhaar number not readable", officerChoice: "return", attempt: 1 },
    ],
  },
  {
    id: 9, applicantName: "Dhara Joshi", phone: "9000000009", email: "dhara.joshi@example.com",
    dateOfBirth: "2003-02-08", address: "Rander, Surat", licenceType: "learner", status: "needs_update",
    queueSince: "2026-12-05T09:00:00+05:30", returnCount: 2,
    aiFlags: [], ...img(9),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-05T09:00:00+05:30" },
      { type: "returned", from: "processing", to: "needs_update", actor: "officer", at: "2026-12-06T11:00:00+05:30",
        reason: "Your photo is blurry. Please upload a clear photo.", aiSuggestion: "return: photo blurry", officerChoice: "return", attempt: 1 },
      { type: "resubmitted", from: "needs_update", to: "submitted", actor: "applicant", at: "2026-12-10T17:00:00+05:30" },
      { type: "returned", from: "processing", to: "needs_update", actor: "officer", at: "2026-12-11T10:15:00+05:30",
        reason: "Your photo is still blurry. Please upload a clear, front-facing photo in good light.",
        aiSuggestion: "return: photo still blurry", officerChoice: "return", attempt: 2 },
    ],
  },
  {
    id: 10, applicantName: "Kunal Trivedi", phone: "9000000010", email: "kunal.trivedi@example.com",
    dateOfBirth: "1994-06-17", address: "Dumas Road, Surat", licenceType: "permanent", status: "needs_update",
    queueSince: "2026-12-12T15:30:00+05:30", returnCount: 1,
    aiFlags: [], ...img(10),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-12T15:30:00+05:30" },
      { type: "returned", from: "processing", to: "needs_update", actor: "officer", at: "2026-12-16T12:00:00+05:30",
        reason: "Address on the form does not match your Aadhaar. Please correct the address.",
        aiSuggestion: "return: address mismatch", officerChoice: "return", attempt: 1 },
    ],
  },

  // ---------- AWAITING SLOT (2) ----------
  {
    id: 11, applicantName: "Sejal Gandhi", phone: "9000000011", email: "sejal.gandhi@example.com",
    dateOfBirth: "2000-08-29", address: "Citylight, Surat", licenceType: "learner", status: "awaiting_slot",
    queueSince: "2026-12-07T11:30:00+05:30", returnCount: 0,
    aiFlags: [], ...img(11),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-07T11:30:00+05:30" },
      { type: "approved", from: "processing", to: "awaiting_slot", actor: "officer", at: "2026-12-17T15:00:00+05:30",
        aiSuggestion: "approve: all checks passed", officerChoice: "approve" },
    ],
  },
  {
    id: 12, applicantName: "Vishal Vyas", phone: "9000000012", email: "vishal.vyas@example.com",
    dateOfBirth: "1996-10-03", address: "Magdalla, Surat", licenceType: "permanent", status: "awaiting_slot",
    queueSince: "2026-12-06T10:00:00+05:30", returnCount: 1,
    aiFlags: [], ...img(12),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-06T10:00:00+05:30" },
      { type: "returned", from: "processing", to: "needs_update", actor: "officer", at: "2026-12-07T10:00:00+05:30",
        reason: "Please upload your learner licence copy.", officerChoice: "return", attempt: 1 },
      { type: "resubmitted", from: "needs_update", to: "submitted", actor: "applicant", at: "2026-12-12T09:00:00+05:30" },
      { type: "approved", from: "processing", to: "awaiting_slot", actor: "officer", at: "2026-12-16T11:45:00+05:30",
        aiSuggestion: "approve: learner licence readable, photo clear", officerChoice: "approve" },
    ],
  },

  // ---------- SCHEDULED (3) ----------
  {
    id: 13, applicantName: "Krupa Modi", phone: "9000000013", email: "krupa.modi@example.com",
    dateOfBirth: "2001-09-12", address: "Pal, Surat", licenceType: "learner", status: "scheduled",
    queueSince: "2026-12-04T09:30:00+05:30", returnCount: 0, examSlot: "2026-12-21T11:00:00+05:30",
    aiFlags: [], ...img(13),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-04T09:30:00+05:30" },
      { type: "approved", from: "processing", to: "awaiting_slot", actor: "officer", at: "2026-12-14T10:00:00+05:30", officerChoice: "approve" },
      { type: "slot_booked", from: "awaiting_slot", to: "scheduled", actor: "applicant", at: "2026-12-15T19:00:00+05:30" },
    ],
  },
  {
    // Driving test TODAY: shows in "Today's driving tests"
    id: 14, applicantName: "Tejas Bhatt", phone: "9000000014", email: "tejas.bhatt@example.com",
    dateOfBirth: "1993-03-21", address: "Bhatar, Surat", licenceType: "permanent", status: "scheduled",
    queueSince: "2026-11-28T10:00:00+05:30", returnCount: 0, examSlot: "2026-12-18T10:30:00+05:30",
    aiFlags: [], ...img(14),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-11-28T10:00:00+05:30" },
      { type: "approved", from: "processing", to: "awaiting_slot", actor: "officer", at: "2026-12-05T10:00:00+05:30", officerChoice: "approve" },
      { type: "slot_booked", from: "awaiting_slot", to: "scheduled", actor: "applicant", at: "2026-12-06T20:00:00+05:30" },
    ],
  },
  {
    // Driving test was YESTERDAY and no result entered: shows as missed entry
    id: 15, applicantName: "Riddhi Thakkar", phone: "9000000015", email: "riddhi.thakkar@example.com",
    dateOfBirth: "1999-05-07", address: "Nanpura, Surat", licenceType: "permanent", status: "scheduled",
    queueSince: "2026-11-27T10:00:00+05:30", returnCount: 0, examSlot: "2026-12-17T14:00:00+05:30",
    aiFlags: [], ...img(15),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-11-27T10:00:00+05:30" },
      { type: "approved", from: "processing", to: "awaiting_slot", actor: "officer", at: "2026-12-03T10:00:00+05:30", officerChoice: "approve" },
      { type: "slot_booked", from: "awaiting_slot", to: "scheduled", actor: "applicant", at: "2026-12-04T09:00:00+05:30" },
    ],
  },

  // ---------- PASSED (2) ----------
  {
    id: 16, applicantName: "Harsh Kapadia", phone: "9000000016", email: "harsh.kapadia@example.com",
    dateOfBirth: "2000-01-19", address: "Ghod Dod Road, Surat", licenceType: "learner", status: "passed",
    queueSince: "2026-11-20T10:00:00+05:30", returnCount: 0, examSlot: "2026-12-10T11:00:00+05:30",
    aiFlags: [], ...img(16),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-11-20T10:00:00+05:30" },
      { type: "approved", from: "processing", to: "awaiting_slot", actor: "officer", at: "2026-11-25T10:00:00+05:30", officerChoice: "approve" },
      { type: "slot_booked", from: "awaiting_slot", to: "scheduled", actor: "applicant", at: "2026-11-26T18:00:00+05:30" },
      { type: "exam_result", from: "scheduled", to: "passed", actor: "system", at: "2026-12-10T11:25:00+05:30", examScore: 12 },
    ],
  },
  {
    id: 17, applicantName: "Mansi Rathod", phone: "9000000017", email: "mansi.rathod@example.com",
    dateOfBirth: "1998-11-11", address: "Athwa, Surat", licenceType: "permanent", status: "passed",
    queueSince: "2026-11-15T10:00:00+05:30", returnCount: 0, examSlot: "2026-12-14T10:00:00+05:30",
    aiFlags: [], ...img(17),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-11-15T10:00:00+05:30" },
      { type: "approved", from: "processing", to: "awaiting_slot", actor: "officer", at: "2026-11-22T10:00:00+05:30", officerChoice: "approve" },
      { type: "slot_booked", from: "awaiting_slot", to: "scheduled", actor: "applicant", at: "2026-11-23T10:00:00+05:30" },
      { type: "exam_result", from: "scheduled", to: "passed", actor: "officer", at: "2026-12-14T11:10:00+05:30" },
    ],
  },

  // ---------- FAILED (2) ----------
  {
    // Score fail: applicant can book a new slot on the same application
    id: 18, applicantName: "Parth Dave", phone: "9000000018", email: "parth.dave@example.com",
    dateOfBirth: "2002-07-04", address: "Parle Point, Surat", licenceType: "learner", status: "failed",
    queueSince: "2026-11-18T10:00:00+05:30", returnCount: 0, examSlot: "2026-12-12T11:00:00+05:30",
    aiFlags: [], ...img(18),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-11-18T10:00:00+05:30" },
      { type: "approved", from: "processing", to: "awaiting_slot", actor: "officer", at: "2026-11-24T10:00:00+05:30", officerChoice: "approve" },
      { type: "slot_booked", from: "awaiting_slot", to: "scheduled", actor: "applicant", at: "2026-11-25T10:00:00+05:30" },
      { type: "exam_result", from: "scheduled", to: "failed", actor: "system", at: "2026-12-12T11:20:00+05:30",
        examScore: 7, failureType: "score", reason: "Failed the learner exam: 7 of 15 correct (9 needed).", attempt: 1 },
    ],
  },
  {
    // Did not attend: the applicant must start a new application
    id: 19, applicantName: "Foram Vora", phone: "9000000019", email: "foram.vora@example.com",
    dateOfBirth: "1997-12-01", address: "Ring Road, Surat", licenceType: "permanent", status: "failed",
    queueSince: "2026-11-16T10:00:00+05:30", returnCount: 0, examSlot: "2026-12-15T09:30:00+05:30",
    aiFlags: [], ...img(19),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-11-16T10:00:00+05:30" },
      { type: "approved", from: "processing", to: "awaiting_slot", actor: "officer", at: "2026-11-23T10:00:00+05:30", officerChoice: "approve" },
      { type: "slot_booked", from: "awaiting_slot", to: "scheduled", actor: "applicant", at: "2026-11-24T10:00:00+05:30" },
      { type: "exam_result", from: "scheduled", to: "failed", actor: "officer", at: "2026-12-15T12:00:00+05:30",
        failureType: "did_not_attend", reason: "Did not attend the driving test.", attempt: 1 },
    ],
  },

  // ---------- REJECTED (1) ----------
  {
    id: 20, applicantName: "Chirag Zaveri", phone: "9000000020", email: "chirag.zaveri@example.com",
    dateOfBirth: "1992-02-14", address: "Bamroli, Surat", licenceType: "permanent", status: "rejected",
    queueSince: "2026-12-02T10:00:00+05:30", returnCount: 0,
    aiFlags: ["Aadhaar date of birth (1990-02-14) does not match the form (1992-02-14)"], ...img(20),
    events: [
      { type: "submitted", from: null, to: "submitted", actor: "applicant", at: "2026-12-02T10:00:00+05:30" },
      { type: "rejected", from: "processing", to: "rejected", actor: "officer", at: "2026-12-04T11:30:00+05:30",
        reason: "Date of birth on your Aadhaar does not match your application. Please start a new application with correct details.",
        aiSuggestion: "reject: date of birth mismatch", officerChoice: "reject" },
    ],
  },
];
