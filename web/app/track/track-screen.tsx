"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import en from "../../languages/en.json";
import gu from "../../languages/gu.json";
import type { SampleApplication } from "../../data/sample-application";
import type { ExamSlot } from "../../lib/database";
import { DEMO_OTP } from "../../lib/demo-otp";
import { applicantBookExamSlot, submitApplicantCorrections, submitLearnerMcq, verifyApplicant, logoutApplicant } from "./actions";
import { LEARNER_MCQ_IDS } from "../../lib/mcq-questions";
import { isFileWithinUploadLimit } from "../../lib/upload-limits";
import StatusBadge from "../../components/status-badge";

const dictionaries = { en, gu };
type Lang = "en" | "gu";
const initialState = { error: null as string | null };

export default function ApplicantTrack({ application, slots, submitted }: { application: SampleApplication | null; slots: ExamSlot[]; submitted: boolean }) {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>("en");
  const [state, formAction, pending] = useActionState(verifyApplicant, initialState);
  const [bookingMessage, setBookingMessage] = useState<string | null>(null);
  const [correctionMessage, setCorrectionMessage] = useState<string | null>(null);
  const [mcqMessage, setMcqMessage] = useState<string | null>(null);
  const t = dictionaries[lang];
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const date = (value: string) => new Date(value).toLocaleString(lang === "gu" ? "gu-IN" : "en-IN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
  });
  const canBook = application && (application.status === "awaiting_slot" || (application.status === "failed" && application.events.at(-1)?.failureType === "score"));

  return <>
    <header className="topbar"><div className="topbar-inner">
      <Link className="brand brand-link" href="/"><span className="brand-name">{t.appName}</span><span className="brand-sub">{t.home.serviceLabel}</span></Link>
      <div className="lang" role="group" aria-label={t.language}>
        <span className="lang-label">{t.language}</span>
        <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
        <button type="button" aria-pressed={lang === "gu"} onClick={() => setLang("gu")}>ગુજરાતી</button>
      </div>
      {application && <form action={logoutApplicant}><button className="logout-button" type="submit">{t.auth.logout}</button></form>}
    </div></header>
    <main className={application ? "page applicant-page" : "page login-page"}>
      {!application ? <>
        <Link className="back-link" href="/">← {t.home.backHome}</Link>
        <section className="login-card">
          <p className="eyebrow">{t.auth.applicant}</p>
          <h1>{t.applicant.verifyTitle}</h1>
          <p className="card-hint">{t.applicant.verifyDescription}</p>
          <p className="demo-otp-note">{t.applicant.demoOtp.replace("{otp}", DEMO_OTP)}</p>
          <form action={formAction} className="login-form">
            <label htmlFor="application-code">{t.applicant.applicationCode}</label>
            <input id="application-code" name="applicationCode" type="text" autoCapitalize="characters" autoComplete="off" placeholder={t.applicant.applicationCodePlaceholder} required />
            <label htmlFor="registered-phone">{t.applicant.registeredPhone}</label>
            <input id="registered-phone" name="phone" type="tel" autoComplete="tel" placeholder={t.applicant.phonePlaceholder} required />
            <label htmlFor="applicant-otp">{t.applicant.otp}</label>
            <input id="applicant-otp" name="otp" type="text" inputMode="numeric" autoComplete="one-time-code" placeholder={DEMO_OTP} required />
            {state.error && <p className="decision-error" role="alert">{t.applicant.errors[state.error as keyof typeof t.applicant.errors]}</p>}
            <button className="landing-primary" type="submit" disabled={pending}>{pending ? t.applicant.verifying : t.applicant.verify}</button>
          </form>
        </section>
      </> : <>
        <div className="review-heading">
          <div><p className="eyebrow">{t.applicant.applicationCode}: {application.applicationCode}</p><h1>{application.applicantName}</h1></div>
          <div className="applicant-track-actions"><StatusBadge status={application.status} label={t.status[application.status]} /><Link className="landing-secondary" href="/track/receipt">{t.receipt.open}</Link></div>
        </div>
        {submitted && <section className="application-confirmation" role="status"><h2>{t.applicationForm.submittedTitle}</h2><p>{t.applicationForm.submittedText}</p><strong>{application.applicationCode}</strong></section>}
        {canBook && <section className="card applicant-slot-card">
          <div className="card-head"><h2 className="card-title">{t.applicant.examSlots.title}</h2><p className="card-hint">{t.applicant.examSlots.description}</p></div>
          {slots.length === 0 ? <p className="empty">{t.applicant.examSlots.empty}</p> : <form action={async (data) => { const result = await applicantBookExamSlot(data); setBookingMessage(result === "ok" ? t.applicant.examSlots.booked : result === "unauthorized" ? t.applicant.examSlots.sessionError : result === "invalid" ? t.applicant.examSlots.invalid : t.applicant.examSlots.unavailable); }} className="slot-form applicant-slot-form">
            <label htmlFor="exam-slot">{t.applicant.examSlots.choose}<select id="exam-slot" name="slotId" required defaultValue=""><option value="" disabled>{t.applicant.examSlots.select}</option>{slots.map((slot) => <option key={slot.id} value={slot.id}>{slot.isDemo ? `${t.applicant.examSlots.demo} · ` : ""}{date(slot.startsAt)} · {slot.capacity - slot.booked} {t.applicant.examSlots.remaining}</option>)}</select></label>
            <button className="decision-button approve" type="submit">{t.applicant.examSlots.book}</button>
          </form>}{bookingMessage && <p className="decision-sent" role="status">{bookingMessage}</p>}
        </section>}
        {application.status === "scheduled" && application.licenceType === "learner" && <section className="card learner-mcq-card">
          <div className="card-head"><h2 className="card-title">{t.applicant.mcq.title}</h2><p className="card-hint">{t.applicant.mcq.description}</p></div>
          <form className="learner-mcq-form" action={async (data) => { const result = await submitLearnerMcq(data); setMcqMessage(result === "ok" ? t.applicant.mcq.saved : result === "unauthorized" ? t.applicant.mcq.sessionError : result === "invalid" ? t.applicant.mcq.invalid : t.applicant.mcq.saveFailed); if (result === "ok") router.refresh(); }}>
            {LEARNER_MCQ_IDS.map((id, index) => { const question = t.applicant.mcq.questions[index]; return <fieldset className="mcq-question" key={id}><legend>{index + 1}. {question.text}</legend>{question.options.map((option, optionIndex) => <label key={optionIndex}><input type="radio" name={`q${index + 1}`} value={optionIndex} required />{option}</label>)}</fieldset>; })}
            {mcqMessage && <p className="decision-sent" role="status">{mcqMessage}</p>}
            <button className="landing-primary" type="submit">{t.applicant.mcq.submit}</button>
          </form>
        </section>}
        {application.status === "needs_update" && application.correctionRequests?.length ? <section className="card applicant-correction-card">
          <div className="card-head"><h2 className="card-title">{t.applicant.correctionForm.title}</h2><p className="card-hint">{t.applicant.correctionForm.description}</p></div>
          <form className="application-form correction-form" action={async (data) => {
            const result = await submitApplicantCorrections(data);
            setCorrectionMessage(result === "ok" ? t.applicant.correctionForm.saved : result === "unauthorized" ? t.applicant.correctionForm.sessionError : result === "missing" ? t.applicant.correctionForm.missing : result === "invalid" ? t.applicant.correctionForm.invalid : t.applicant.correctionForm.saveFailed);
            if (result === "ok") router.refresh();
          }}>
            {application.correctionRequests.map((request) => <div className="requested-field" key={request.id}>
              <div className="requested-field-note"><strong>{t.review.fields[request.fieldKey]}</strong><p>{request.issue}</p><p>{request.instruction}</p></div>
              {request.fieldKey === "applicant_name" && <label>{t.applicationForm.name}<input name="applicant_name" defaultValue={application.applicantName} required /></label>}
              {request.fieldKey === "date_of_birth" && <label>{t.applicationForm.dob}<input name="date_of_birth" type="date" defaultValue={application.dateOfBirth} required /></label>}
              {request.fieldKey === "gender" && <label>{t.applicationForm.gender}<select name="gender" defaultValue="" required><option value="" disabled>{t.applicationForm.choose}</option><option value="Male">{t.applicationForm.genders.male}</option><option value="Female">{t.applicationForm.genders.female}</option><option value="Other">{t.applicationForm.genders.other}</option><option value="Prefer not to say">{t.applicationForm.genders.preferNotToSay}</option></select></label>}
              {request.fieldKey === "phone" && <label>{t.applicationForm.phone}<input name="phone" type="tel" defaultValue={application.phone} required /></label>}
              {request.fieldKey === "email" && <label>{t.applicationForm.email}<input name="email" type="email" defaultValue={application.email} required /></label>}
              {request.fieldKey === "address" && <label>{t.applicationForm.address}<textarea name="address" rows={3} defaultValue={application.address} required /></label>}
              {request.fieldKey === "licence_type" && <label>{t.applicationForm.licence}<select name="licence_type" defaultValue={application.licenceType} required><option value="learner">{t.learner}</option><option value="permanent">{t.permanent}</option></select></label>}
              {request.fieldKey === "photo" && <label>{t.applicationForm.photo}<span className="field-help">{t.applicationForm.photoHelp}</span><input name="photo" type="file" accept="image/jpeg,image/png" required onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.setCustomValidity(file && !isFileWithinUploadLimit(file, "photo") ? t.applicationForm.errors.photo : ""); }} /></label>}
              {request.fieldKey === "aadhaar" && <label>{t.applicationForm.aadhaar}<span className="field-help">{t.applicationForm.aadhaarHelp}</span><input name="aadhaar" type="file" accept="image/jpeg,image/png,application/pdf" required onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.setCustomValidity(file && !isFileWithinUploadLimit(file, "aadhaar") ? t.applicationForm.errors.aadhaar : ""); }} /></label>}
            </div>)}
            {correctionMessage && <p className="decision-sent" role="status">{correctionMessage}</p>}
            <button className="landing-primary" type="submit">{t.applicant.correctionForm.submit}</button>
          </form>
        </section> : null}
        <section className="card applicant-feedback">
          <div className="card-head"><h2 className="card-title">{t.applicant.feedback}</h2></div>
          {application.correctionRequests?.length ? <ul>{application.correctionRequests.map((request) => <li key={request.id}>
            <strong>{t.review.fields[request.fieldKey]}</strong><p>{request.issue}</p><p>{request.instruction}</p>
          </li>)}</ul> : null}
          {application.events.filter((event) => (event.officerChoice === "return" || event.officerChoice === "reject") && event.reason).length === 0
            ? (!application.correctionRequests?.length && <p className="empty">{t.applicant.noFeedback}</p>)
            : <ul>{application.events.filter((event) => (event.officerChoice === "return" || event.officerChoice === "reject") && event.reason).map((event, i) => (
              <li key={`${event.at}-${i}`}><strong>{date(event.at)}</strong><p>{event.reason}</p></li>
            ))}</ul>}
        </section>
        <section className="card applicant-history">
          <div className="card-head"><h2 className="card-title">{t.applicant.history}</h2></div>
          <ol className="history-list">{application.events.map((event, i) => <li key={`${event.at}-${i}`}>
            <div className="history-top"><strong>{t.review.events[event.type as keyof typeof t.review.events] ?? event.type.replaceAll("_", " ")}</strong><time>{date(event.at)}</time></div>
            <div className="history-meta">{t.review.actors[event.actor]}{event.from ? ` · ${t.status[event.from]} → ` : " · "}{t.status[event.to]}</div>
            {event.reason && <p><b>{t.review.reason}:</b> {event.reason}</p>}
            {event.examScore !== undefined && <p><b>{t.review.examScore}:</b> {event.examScore} / 15</p>}
          </li>)}</ol>
        </section>
      </>}
    </main>
  </>;
}
