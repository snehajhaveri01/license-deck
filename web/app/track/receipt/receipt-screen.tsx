"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import en from "../../../languages/en.json";
import gu from "../../../languages/gu.json";
import type { SampleApplication } from "../../../data/sample-application";

const dictionaries = { en, gu };

export default function ReceiptScreen({ application }: { application: SampleApplication }) {
  const [lang, setLang] = useState<"en" | "gu">("en");
  const t = dictionaries[lang];
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const submittedAt = application.events.find((event) => event.type === "submitted")?.at ?? application.queueSince;
  const date = new Date(submittedAt).toLocaleString(lang === "gu" ? "gu-IN" : "en-IN", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kolkata" });
  const genderLabel = application.gender ? t.applicationForm.genders[application.gender === "Male" ? "male" : application.gender === "Female" ? "female" : application.gender === "Other" ? "other" : "preferNotToSay"] : t.receipt.notProvided;
  return <>
    <header className="topbar receipt-actions"><div className="topbar-inner">
      <Link className="brand brand-link" href="/track"><span className="brand-name">{t.appName}</span><span className="brand-sub">{t.receipt.title}</span></Link>
      <div className="lang" role="group" aria-label={t.language}><span className="lang-label">{t.language}</span><button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button><button type="button" aria-pressed={lang === "gu"} onClick={() => setLang("gu")}>ગુજરાતી</button></div>
      <button className="landing-primary" type="button" onClick={() => window.print()}>{t.receipt.print}</button>
    </div></header>
    <main className="receipt-page">
      <article className="receipt-sheet">
        <p className="eyebrow">{t.home.serviceLabel}</p>
        <h1>{t.receipt.title}</h1>
        <p className="receipt-lede">{t.receipt.confirmed}</p>
        <div className="receipt-code"><span>{t.applicant.applicationCode}</span><strong>{application.applicationCode}</strong></div>
        <dl className="receipt-details">
          <div><dt>{t.applicationForm.name}</dt><dd>{application.applicantName}</dd></div>
          <div><dt>{t.applicationForm.dob}</dt><dd>{application.dateOfBirth}</dd></div>
          <div><dt>{t.applicationForm.gender}</dt><dd>{genderLabel}</dd></div>
          <div><dt>{t.applicationForm.phone}</dt><dd>{application.phone}</dd></div>
          <div><dt>{t.applicationForm.email}</dt><dd>{application.email}</dd></div>
          <div><dt>{t.applicationForm.licence}</dt><dd>{t[application.licenceType]}</dd></div>
          <div><dt>{t.receipt.submittedAt}</dt><dd>{date}</dd></div>
        </dl>
        <p className="receipt-note">{t.receipt.keep}</p>
      </article>
    </main>
  </>;
}
