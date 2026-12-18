"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import en from "../../../languages/en.json";
import gu from "../../../languages/gu.json";
import type { SampleApplication } from "../../../data/sample-application";
import { recordOfficerDecision } from "./actions";
import { logoutOfficer } from "../../login/actions";

const dictionaries = { en, gu };
type Lang = "en" | "gu";

export default function ReviewScreen({ application: a }: { application: SampleApplication }) {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>("en");
  const [pendingAction, setPendingAction] = useState<"return" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const t = dictionaries[lang];
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const date = (value: string) => new Date(value).toLocaleString(lang === "gu" ? "gu-IN" : "en-IN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
  });

  const applyDecision = async (action: "approve" | "return" | "reject") => {
    if (saving || (action !== "approve" && !reason.trim())) return;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await recordOfficerDecision(a.id, action, reason);
      if (result.ok === false) {
        setSaveError(result.error);
        return;
      }
      setPendingAction(null);
      setReason("");
      router.refresh();
    } catch {
      setSaveError("save_failed");
    } finally {
      setSaving(false);
    }
  };

  return <>
    <header className="topbar"><div className="topbar-inner">
      <div className="brand"><span className="brand-name">{t.appName}</span><span className="brand-sub">{t.subtitle}</span></div>
      <div className="lang" role="group" aria-label={t.language}>
        <span className="lang-label">{t.language}</span>
        <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
        <button type="button" aria-pressed={lang === "gu"} onClick={() => setLang("gu")}>ગુજરાતી</button>
      </div>
      <form action={logoutOfficer}><button className="logout-button" type="submit">{t.auth.logout}</button></form>
    </div></header>
    <main className="page">
      <Link className="back-link" href="/dashboard">← {t.review.back}</Link>
      <div className="review-heading">
        <div><p className="eyebrow">{t.review.application} #{a.id}</p><h1>{a.applicantName}</h1></div>
        <span className="pill">{t.status[a.status]}</span>
      </div>
      {saveError && <p className="decision-error" role="alert">{t.review.errors[saveError as keyof typeof t.review.errors]}</p>}
      <div className="review-grid">
        {a.status === "processing" && <section className="card decision-card">
          <div className="card-head"><h2 className="card-title">{t.review.decision}</h2><p className="card-hint">{t.review.decisionHint}</p></div>
          <div className="decision-actions">
            <button type="button" className="decision-button approve" disabled={saving} onClick={() => applyDecision("approve")}>{saving ? t.review.saving : t.review.approve}</button>
            <button type="button" className="decision-button secondary" disabled={saving} onClick={() => { setSaveError(null); setPendingAction("return"); }}>{t.review.return}</button>
            <button type="button" className="decision-button reject" disabled={saving} onClick={() => { setSaveError(null); setPendingAction("reject"); }}>{t.review.reject}</button>
          </div>
          {pendingAction && <div className="reason-form">
            <label htmlFor="decision-reason">{t.review.reasonRequired}</label>
            <textarea id="decision-reason" value={reason} onChange={(event) => setReason(event.target.value)} rows={3} />
            <div className="reason-controls">
              <button type="button" className="decision-button secondary" disabled={saving} onClick={() => { setPendingAction(null); setReason(""); setSaveError(null); }}>{t.review.cancel}</button>
              <button type="button" className={`decision-button ${pendingAction === "reject" ? "reject" : "approve"}`} disabled={!reason.trim() || saving} onClick={() => applyDecision(pendingAction)}>{saving ? t.review.saving : `${t.review.confirm} ${pendingAction === "return" ? t.review.return.toLowerCase() : t.review.reject.toLowerCase()}`}</button>
            </div>
          </div>}
          {saving && <p className="saving-note" role="status">{t.review.saving}</p>}
        </section>}
        <section className="card">
          <div className="card-head"><h2 className="card-title">{t.review.applicantDetails}</h2></div>
          <dl className="details-grid">
            <div><dt>{t.review.licence}</dt><dd>{t[a.licenceType]}</dd></div>
            <div><dt>{t.review.dateOfBirth}</dt><dd>{a.dateOfBirth}</dd></div>
            <div><dt>{t.review.phone}</dt><dd>{a.phone}</dd></div>
            <div><dt>{t.review.email}</dt><dd>{a.email}</dd></div>
            <div className="detail-wide"><dt>{t.review.address}</dt><dd>{a.address}</dd></div>
            <div><dt>{t.review.queueSince}</dt><dd>{date(a.queueSince)}</dd></div>
            <div><dt>{t.review.returns}</dt><dd>{a.returnCount}</dd></div>
          </dl>
        </section>
        <section className="card">
          <div className="card-head"><h2 className="card-title">{t.review.aiEvidence}</h2><p className="card-hint">{t.review.aiReminder}</p></div>
          {a.aiFlags.length ? <ul className="evidence-list">{a.aiFlags.map((flag, i) => <li key={i}>{flag}</li>)}</ul> : <p className="empty">{t.review.noFlags}</p>}
        </section>
        <section className="card">
          <div className="card-head"><h2 className="card-title">{t.review.documents}</h2></div>
          <div className="document-grid">
            <figure><img src={a.photoUrl} alt={t.review.applicantPhoto} /><figcaption>{t.review.applicantPhoto}</figcaption></figure>
            <figure><img src={a.aadhaarUrl} alt={t.review.aadhaar} /><figcaption>{t.review.aadhaar}</figcaption></figure>
          </div>
        </section>
        <section className="card">
          <div className="card-head"><h2 className="card-title">{t.review.history}</h2></div>
          <ol className="history-list">{a.events.map((event, i) => <li key={`${event.at}-${i}`}>
            <div className="history-top"><strong>{t.review.events[event.type as keyof typeof t.review.events] ?? event.type.replaceAll("_", " ")}</strong><time>{date(event.at)}</time></div>
            <div className="history-meta">{t.review.actors[event.actor]}{event.from ? ` · ${t.status[event.from]} → ` : " · "}{t.status[event.to]}</div>
            {event.aiSuggestion && <p><b>{t.review.aiSuggestion}:</b> {event.aiSuggestion}</p>}
            {event.officerChoice && <p><b>{t.review.officerChoice}:</b> {event.officerChoice}</p>}
            {event.reason && <p><b>{t.review.reason}:</b> {event.reason}</p>}
            {event.examScore !== undefined && <p><b>{t.review.examScore}:</b> {event.examScore} / 15</p>}
          </li>)}</ol>
        </section>
      </div>
    </main>
  </>;
}
