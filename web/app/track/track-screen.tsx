"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import en from "../../languages/en.json";
import gu from "../../languages/gu.json";
import type { SampleApplication } from "../../data/sample-application";
import { DEMO_OTP } from "../../lib/demo-otp";
import { verifyApplicant, logoutApplicant } from "./actions";
import StatusBadge from "../../components/status-badge";

const dictionaries = { en, gu };
type Lang = "en" | "gu";
const initialState = { error: null as string | null };

export default function ApplicantTrack({ application }: { application: SampleApplication | null }) {
  const [lang, setLang] = useState<Lang>("en");
  const [state, formAction, pending] = useActionState(verifyApplicant, initialState);
  const t = dictionaries[lang];
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const date = (value: string) => new Date(value).toLocaleString(lang === "gu" ? "gu-IN" : "en-IN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
  });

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
          <StatusBadge status={application.status} label={t.status[application.status]} />
        </div>
        <section className="card applicant-feedback">
          <div className="card-head"><h2 className="card-title">{t.applicant.feedback}</h2></div>
          {application.events.filter((event) => (event.officerChoice === "return" || event.officerChoice === "reject") && event.reason).length === 0
            ? <p className="empty">{t.applicant.noFeedback}</p>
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
