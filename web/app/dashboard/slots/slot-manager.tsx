"use client";

import { useState } from "react";
import Link from "next/link";
import en from "../../../languages/en.json";
import gu from "../../../languages/gu.json";
import type { ExamSlot } from "../../../lib/database";
import { useOfficerLanguage } from "../../../components/officer-shell";
import { addExamSlot, closeExamSlot, reopenExamSlot } from "./actions";

const dictionaries = { en, gu };

export default function SlotManager({ slots }: { slots: ExamSlot[] }) {
  const { lang } = useOfficerLanguage();
  const t = dictionaries[lang].slots;
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const format = (value: string) => new Date(value).toLocaleString(lang === "gu" ? "gu-IN" : "en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
  return <main className="page slots-page">
    <Link className="back-link" href="/dashboard">← {dictionaries[lang].review.back}</Link>
    <div className="review-heading"><div><p className="eyebrow">{dictionaries[lang].subtitle}</p><h1>{t.title}</h1><p className="card-hint">{t.description}</p></div></div>
    <section className="card slot-create-card">
      <div className="card-head"><h2 className="card-title">{t.addTitle}</h2></div>
      <form action={async (data) => { setPending(true); setMessage(null); try { const result = await addExamSlot(data); setMessage(result === "ok" ? t.saved : result === "duplicate" ? t.duplicate : t.invalid); } finally { setPending(false); } }} className="slot-form">
        <label>{t.licence}<select name="licenceType" defaultValue="learner"><option value="learner">{dictionaries[lang].learner}</option><option value="permanent">{dictionaries[lang].permanent}</option></select></label>
        <label>{t.dateTime}<input name="startsAt" type="datetime-local" required /></label>
        <label>{t.capacity}<input name="capacity" type="number" min="1" max="500" defaultValue="10" required /></label>
        <button className="decision-button approve" type="submit" disabled={pending}>{pending ? t.saving : t.add}</button>
      </form>
      {message && <p className={message === t.saved ? "decision-sent" : "decision-error"} role="status">{message}</p>}
    </section>
    <section className="card slot-list-card">
      <div className="card-head"><h2 className="card-title">{t.listTitle}</h2><p className="card-hint">{t.description}</p></div>
      {slots.length === 0 ? <p className="empty">{t.empty}</p> : <div className="table-wrap"><table className="slot-table">
        <thead><tr><th>{t.dateTime}</th><th>{t.licence}</th><th>{t.capacity}</th><th>{t.status}</th><th>{t.action}</th></tr></thead>
        <tbody>{slots.map((slot) => <tr key={slot.id}>
          <td data-label={t.dateTime}>{format(slot.startsAt)}</td><td data-label={t.licence}>{dictionaries[lang][slot.licenceType]}</td><td data-label={t.capacity}>{slot.booked} / {slot.capacity}</td>
          <td data-label={t.status}><span className={slot.isOpen ? "slot-state open" : "slot-state closed"}>{slot.isOpen ? t.open : t.closed}</span>{slot.isDemo && <span className="slot-demo-label">{t.demoSlot}</span>}</td><td data-label={t.action}>{slot.isOpen ? <form action={async (data) => { const updated = await closeExamSlot(data); setMessage(updated ? t.closedMessage : t.updateFailed); }}><input type="hidden" name="slotId" value={slot.id} /><button className="decision-button secondary" type="submit">{t.close}</button></form> : <form action={async (data) => { const updated = await reopenExamSlot(data); setMessage(updated ? t.reopenedMessage : t.updateFailed); }}><input type="hidden" name="slotId" value={slot.id} /><button className="decision-button secondary" type="submit">{t.reopen}</button></form>}</td>
        </tr>)}</tbody>
      </table></div>}
    </section>
  </main>;
}
