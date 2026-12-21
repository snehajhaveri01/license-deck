"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import en from "../../../languages/en.json";
import gu from "../../../languages/gu.json";
import type { SampleApplication } from "../../../data/sample-application";
import { recordOfficerDecision, runAiChecks, startOfficerReview, submitDrivingTestResult } from "./actions";
import StatusBadge from "../../../components/status-badge";
import PhotoCompare from "../../../components/photo-compare";
import ZoomableImage from "../../../components/zoomable-image";
import { useOfficerLanguage } from "../../../components/officer-shell";

const dictionaries = { en, gu };

export default function ReviewScreen({ application: a }: { application: SampleApplication }) {
  const router = useRouter();
  const { lang } = useOfficerLanguage();
  const [pendingAction, setPendingAction] = useState<"return" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const [corrections, setCorrections] = useState<Array<{ fieldKey: string; issue: string; instruction: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [startingReview, setStartingReview] = useState(false);
  const [testSaving, setTestSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [aiRunning, setAiRunning] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [decisionSent, setDecisionSent] = useState<"return" | "reject" | null>(null);
  const reduceMotion = useReducedMotion();
  const t = dictionaries[lang];
  const applicantText = dictionaries[a.applicantLanguage ?? "en"];
  const date = (value: string) => new Date(value).toLocaleString(lang === "gu" ? "gu-IN" : "en-IN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
  });
  const latestAnalysis = [...a.events].reverse().find((event) => event.type === "ai_analysis")?.aiEvidence;

  const draftReason = (action: "return" | "reject") => {
    const issues = latestAnalysis?.issue_codes ?? [];
    if (action === "return") {
      if (issues.includes("photo_blurry")) return applicantText.review.drafts.returnPhoto;
      if (issues.includes("name_minor_mismatch")) return applicantText.review.drafts.returnName;
      return applicantText.review.drafts.returnGeneric;
    }
    if (issues.includes("dob_mismatch")) return applicantText.review.drafts.rejectDob;
    if (issues.includes("name_mismatch")) return applicantText.review.drafts.rejectName;
    return applicantText.review.drafts.rejectGeneric;
  };

  const runChecks = async () => {
    if (aiRunning) return;
    setAiRunning(true);
    setAiError(null);
    try {
      const result = await runAiChecks(a.id);
      if (result.ok === false) {
        setAiError(result.error);
        return;
      }
      router.refresh();
    } catch {
      setAiError("unavailable");
    } finally {
      setAiRunning(false);
    }
  };

  const applyDecision = async (action: "approve" | "return" | "reject") => {
    if (saving || (action !== "approve" && !reason.trim())) return;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await recordOfficerDecision(a.id, action, reason, action === "return" ? corrections : []);
      if (result.ok === false) {
        setSaveError(result.error);
        return;
      }
      if (action !== "approve") setDecisionSent(action);
      setPendingAction(null);
      setReason("");
      setCorrections([]);
      router.refresh();
    } catch {
      setSaveError("save_failed");
    } finally {
      setSaving(false);
    }
  };

  const beginReview = async () => {
    if (startingReview) return;
    setStartingReview(true);
    setSaveError(null);
    try {
      const result = await startOfficerReview(a.id);
      if (result.ok === false) {
        setSaveError(result.error === "invalid_input" ? "invalid_input" : result.error);
        return;
      }
      router.refresh();
    } catch {
      setSaveError("save_failed");
    } finally {
      setStartingReview(false);
    }
  };

  const submitTestResult = async (result: "passed" | "failed" | "did_not_attend") => {
    if (testSaving) return;
    setTestSaving(true);
    setSaveError(null);
    try {
      const saved = await submitDrivingTestResult(a.id, result);
      if (saved.ok === false) { setSaveError(saved.error); return; }
      router.refresh();
    } catch { setSaveError("save_failed"); }
    finally { setTestSaving(false); }
  };

  return <>
    <main className="page review-page">
      <Link className="back-link" href="/dashboard">← {t.review.back}</Link>
      <div className="review-heading">
          <div><p className="eyebrow">{t.review.application} · {a.applicationCode ?? `#${a.id}`}</p><h1>{a.applicantName}</h1></div>
        <StatusBadge status={a.status} label={t.status[a.status]} />
      </div>
      {saveError && <p className="decision-error" role="alert">{t.review.errors[saveError as keyof typeof t.review.errors]}</p>}
      {decisionSent && <motion.p className="decision-sent" role="status" initial={reduceMotion ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.18 }}>{t.review.sentMessage}</motion.p>}
      <div className="review-grid">
        {a.status === "submitted" && <section className="card decision-card">
          <div className="card-head"><h2 className="card-title">{t.review.decision}</h2><p className="card-hint">{t.review.startHint}</p></div>
          <div className="decision-actions">
            <button type="button" className="decision-button approve" disabled={startingReview} onClick={beginReview}>
              {startingReview ? t.review.starting : t.review.startReview}
            </button>
          </div>
        </section>}
        {a.status === "scheduled" && a.licenceType === "permanent" && <section className="card decision-card">
          <div className="card-head"><h2 className="card-title">{t.review.drivingTest.title}</h2><p className="card-hint">{a.examSlot ? date(a.examSlot) : t.review.drivingTest.noSlotDate}</p></div>
          <div className="decision-actions">
            <button type="button" className="decision-button approve" disabled={testSaving} onClick={() => submitTestResult("passed")}>{t.review.drivingTest.pass}</button>
            <button type="button" className="decision-button reject" disabled={testSaving} onClick={() => submitTestResult("failed")}>{t.review.drivingTest.fail}</button>
            <button type="button" className="decision-button secondary" disabled={testSaving} onClick={() => submitTestResult("did_not_attend")}>{t.review.drivingTest.noShow}</button>
          </div>
          {testSaving && <p className="saving-note" role="status">{t.review.saving}</p>}
        </section>}
        {a.status === "processing" && <section className="card decision-card">
          <div className="card-head"><h2 className="card-title">{t.review.decision}</h2><p className="card-hint">{t.review.decisionHint}</p></div>
          <div className="decision-actions">
            <button type="button" className="decision-button approve" disabled={saving} onClick={() => applyDecision("approve")}>{saving ? t.review.saving : t.review.approve}</button>
            <button type="button" className="decision-button secondary" disabled={saving} onClick={() => { setSaveError(null); setPendingAction("return"); setReason(draftReason("return")); setCorrections([{ fieldKey: "photo", issue: "", instruction: "" }]); }}>{t.review.return}</button>
            <button type="button" className="decision-button reject" disabled={saving} onClick={() => { setSaveError(null); setPendingAction("reject"); setReason(draftReason("reject")); setCorrections([]); }}>{t.review.reject}</button>
          </div>
          {pendingAction && <div className="reason-form">
            <label htmlFor="decision-reason">{t.review.reasonRequired}</label>
            <textarea id="decision-reason" value={reason} onChange={(event) => setReason(event.target.value)} rows={3} />
            {pendingAction === "return" && <div className="correction-editor">
              <h3>{t.review.correctionRequests}</h3>
              {corrections.map((correction, index) => <fieldset className="correction-row" key={index}>
                <legend>{t.review.correctionItem} {index + 1}</legend>
                <label>{t.review.field}<select value={correction.fieldKey} onChange={(event) => setCorrections((items) => items.map((item, i) => i === index ? { ...item, fieldKey: event.target.value } : item))}>
                  {Object.entries(t.review.fields).filter(([key]) => key === correction.fieldKey || !corrections.some((item, i) => i !== index && item.fieldKey === key)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select></label>
                <label>{t.review.issue}<input value={correction.issue} maxLength={500} onChange={(event) => setCorrections((items) => items.map((item, i) => i === index ? { ...item, issue: event.target.value } : item))} /></label>
                <label>{t.review.instruction}<textarea rows={2} maxLength={1000} value={correction.instruction} onChange={(event) => setCorrections((items) => items.map((item, i) => i === index ? { ...item, instruction: event.target.value } : item))} /></label>
                {corrections.length > 1 && <button type="button" className="decision-button secondary" onClick={() => setCorrections((items) => items.filter((_, i) => i !== index))}>{t.review.removeCorrection}</button>}
              </fieldset>)}
              {corrections.length < 9 && <button type="button" className="decision-button secondary" onClick={() => setCorrections((items) => [...items, { fieldKey: "applicant_name", issue: "", instruction: "" }])}>{t.review.addCorrection}</button>}
            </div>}
            <div className="reason-controls">
              <button type="button" className="decision-button secondary" disabled={saving} onClick={() => { setPendingAction(null); setReason(""); setSaveError(null); }}>{t.review.cancel}</button>
              <button type="button" className={`decision-button ${pendingAction === "reject" ? "reject" : "approve"}`} disabled={!reason.trim() || saving || (pendingAction === "return" && corrections.some((correction) => !correction.issue.trim() || !correction.instruction.trim()))} onClick={() => applyDecision(pendingAction)}>{saving ? t.review.saving : `${t.review.confirm} ${pendingAction === "return" ? t.review.return.toLowerCase() : t.review.reject.toLowerCase()}`}</button>
            </div>
          </div>}
          {saving && <p className="saving-note" role="status">{t.review.saving}</p>}
        </section>}
        <section className="card review-details-card">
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
        <section className="card review-ai-card">
          <div className="card-head"><h2 className="card-title">{t.review.aiEvidence}</h2><p className="card-hint">{t.review.aiReminder}</p></div>
          {(a.status === "submitted" || a.status === "processing") && <div className="ai-actions">
            <button type="button" className="decision-button secondary" disabled={aiRunning} onClick={runChecks}>{aiRunning ? t.review.ai.running : t.review.ai.run}</button>
            {aiRunning && <div className="ai-progress" role="status" aria-live="polite"><p className="ai-waking">{t.review.ai.waking}</p><div className="progress-track" aria-hidden="true"><span /></div></div>}
            {aiError && <p className="decision-error" role="alert">{t.review.ai.errors[aiError as keyof typeof t.review.ai.errors] ?? t.review.ai.errors.unavailable}</p>}
          </div>}
          {a.aiFlags.length ? <ul className="evidence-list">{a.aiFlags.map((flag, i) => <li key={i}>{t.review.aiFlags[flag as keyof typeof t.review.aiFlags] ?? t.aiQueueNotes[flag as keyof typeof t.aiQueueNotes] ?? t.aiQueueNotes.unknown}</li>)}</ul> : <p className="empty">{t.review.noFlags}</p>}
          {latestAnalysis && <div className="ai-results">
            <p><strong>{t.review.ai.suggestion}:</strong> {t.review.ai.suggestions[latestAnalysis.suggestion]}</p>
            <p><strong>{t.review.ai.photoSharpness}:</strong> {latestAnalysis.photo.sharpness_score} / 100 · {t.review.ai.photoVerdicts[latestAnalysis.photo.verdict]}</p>
            <p>{t.review.ai.photoReasons[latestAnalysis.photo.verdict]}</p>
            <p><strong>{t.review.ai.nameCheck}:</strong> {t.review.ai.checks[latestAnalysis.checks.name_match]}</p>
            <p><strong>{t.review.ai.dobCheck}:</strong> {t.review.ai.checks[latestAnalysis.checks.dob_match]}</p>
            {latestAnalysis.aadhaar.name && <p><strong>{t.review.ai.aadhaarName}:</strong> {latestAnalysis.aadhaar.name}</p>}
            {latestAnalysis.aadhaar.dob && <p><strong>{t.review.ai.aadhaarDob}:</strong> {latestAnalysis.aadhaar.dob}</p>}
            <p><strong>{t.review.ai.aadhaarConfidence}:</strong> {Math.round(latestAnalysis.aadhaar.confidence * 100)}%</p>
            {latestAnalysis.aadhaar.number_last4 && <p><strong>{t.review.ai.aadhaarLast4}:</strong> •••• {latestAnalysis.aadhaar.number_last4}</p>}
            <p><strong>{t.review.ai.faceMatch}:</strong> {latestAnalysis.face_match.available ? `${Math.round(latestAnalysis.face_match.score * 100)}% · ${t.review.ai.faceVerdicts[latestAnalysis.face_match.verdict]}` : t.review.ai.faceUnavailable}</p>
            {latestAnalysis.photo_comparison && "verdict" in latestAnalysis.photo_comparison && <p><strong>{t.review.ai.resubmissionPhoto}:</strong> {latestAnalysis.photo_comparison.previous_score} → {latestAnalysis.photo_comparison.new_score} · {t.review.ai.comparisons[latestAnalysis.photo_comparison.verdict]}</p>}
          </div>}
        </section>
        <section className="card review-documents-card">
          <div className="card-head"><h2 className="card-title">{t.review.documents}</h2></div>
          {a.previousPhotoUrl && <PhotoCompare oldSrc={a.previousPhotoUrl} newSrc={a.photoUrl} oldLabel={t.review.ai.previousPhoto} newLabel={t.review.applicantPhoto} oldShortLabel={t.review.ai.oldPhotoShort} newShortLabel={t.review.ai.newPhotoShort} help={t.review.ai.compareHelp} oldScore={latestAnalysis?.photo_comparison && "previous_score" in latestAnalysis.photo_comparison ? latestAnalysis.photo_comparison.previous_score : undefined} newScore={latestAnalysis?.photo_comparison && "new_score" in latestAnalysis.photo_comparison ? latestAnalysis.photo_comparison.new_score : undefined} />}
          <div className="document-grid">
            <figure><ZoomableImage src={a.photoUrl} alt={t.review.applicantPhoto} zoomLabel={t.review.ai.zoomImage} closeLabel={t.review.ai.closeZoom} /><figcaption>{t.review.applicantPhoto}</figcaption></figure>
            {a.previousPhotoUrl && <figure><ZoomableImage src={a.previousPhotoUrl} alt={t.review.ai.previousPhoto} zoomLabel={t.review.ai.zoomImage} closeLabel={t.review.ai.closeZoom} /><figcaption>{t.review.ai.previousPhoto}</figcaption></figure>}
            <figure><ZoomableImage src={a.aadhaarUrl} alt={t.review.aadhaar} zoomLabel={t.review.ai.zoomImage} closeLabel={t.review.ai.closeZoom} /><figcaption>{t.review.aadhaar}</figcaption></figure>
          </div>
        </section>
        <section className="card review-history-card">
          <div className="card-head"><h2 className="card-title">{t.review.history}</h2></div>
          <ol className="history-list">{a.events.map((event, i) => <li key={`${event.at}-${i}`}>
            <div className="history-top"><strong>{t.review.events[event.type as keyof typeof t.review.events] ?? event.type.replaceAll("_", " ")}</strong><time>{date(event.at)}</time></div>
            <div className="history-meta">{t.review.actors[event.actor]}{event.from ? ` · ${t.status[event.from]} → ` : " · "}{t.status[event.to]}</div>
            {event.aiSuggestion && <p><b>{t.review.aiSuggestion}:</b> {t.review.ai.suggestions[event.aiSuggestion as keyof typeof t.review.ai.suggestions] ?? t.review.ai.legacySuggestions[event.aiSuggestion as keyof typeof t.review.ai.legacySuggestions] ?? t.review.ai.suggestions.review}</p>}
            {event.officerChoice && <p><b>{t.review.officerChoice}:</b> {t.review.ai.officerChoices[event.officerChoice as keyof typeof t.review.ai.officerChoices] ?? event.officerChoice}</p>}
            {event.reason && <p><b>{t.review.reason}:</b> {event.reason}</p>}
            {event.examScore !== undefined && <p><b>{t.review.examScore}:</b> {event.examScore} / 15</p>}
          </li>)}</ol>
        </section>
      </div>
    </main>
  </>;
}
