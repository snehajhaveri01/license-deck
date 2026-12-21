"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import en from "../../languages/en.json";
import gu from "../../languages/gu.json";
import { submitApplication, type ApplicationFormState } from "./actions";
import { isFileWithinUploadLimit } from "../../lib/upload-limits";

const dictionaries = { en, gu };
const initial: ApplicationFormState = { error: null };

export default function ApplicationForm({ enabled }: { enabled: boolean }) {
  const [lang, setLang] = useState<"en" | "gu">("en");
  const [state, formAction, pending] = useActionState(submitApplication, initial);
  const t = dictionaries[lang];
  const f = t.applicationForm;
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return <>
    <header className="topbar"><div className="topbar-inner">
      <Link className="brand brand-link" href="/"><span className="brand-name">{t.appName}</span><span className="brand-sub">{t.home.serviceLabel}</span></Link>
      <div className="lang" role="group" aria-label={t.language}><span className="lang-label">{t.language}</span><button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button><button type="button" aria-pressed={lang === "gu"} onClick={() => setLang("gu")}>ગુજરાતી</button></div>
    </div></header>
    <main className="page apply-page">
      <Link className="back-link" href="/">← {t.home.backHome}</Link>
      {!enabled ? <section className="login-card application-card"><p className="eyebrow">{f.eyebrow}</p><h1>{f.disabledTitle}</h1><p>{f.disabledText}</p><Link className="landing-secondary" href="/track">{t.home.trackApplication}</Link></section> : <>
      <section className="login-card application-card">
        <p className="eyebrow">{f.eyebrow}</p><h1>{f.title}</h1><p className="card-hint">{f.description}</p>
        <form action={formAction} className="application-form">
          <label>{f.name}<input name="name" type="text" autoComplete="name" maxLength={160} required /></label>
          <div className="application-form-row">
            <label>{f.dob}<input name="dateOfBirth" type="date" max={new Date().toISOString().slice(0, 10)} required /></label>
            <label>{f.gender}<select name="gender" defaultValue="" required><option value="" disabled>{f.choose}</option><option value="Male">{f.genders.male}</option><option value="Female">{f.genders.female}</option><option value="Other">{f.genders.other}</option><option value="Prefer not to say">{f.genders.preferNotToSay}</option></select></label>
          </div>
          <div className="application-form-row">
            <label>{f.phone}<input name="phone" type="tel" autoComplete="tel" maxLength={32} required /></label>
            <label>{f.email}<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
          </div>
          <label>{f.address}<textarea name="address" autoComplete="street-address" rows={3} maxLength={1000} required /></label>
          <label>{f.licence}<select name="licenceType" defaultValue="learner" required><option value="learner">{t.learner}</option><option value="permanent">{t.permanent}</option></select></label>
          <label>{f.photo}<span className="field-help">{f.photoHelp}</span><input name="photo" type="file" accept="image/jpeg,image/png" required onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.setCustomValidity(file && !isFileWithinUploadLimit(file, "photo") ? f.errors.photo : ""); }} /></label>
          <label>{f.aadhaar}<span className="field-help">{f.aadhaarHelp}</span><input name="aadhaar" type="file" accept="image/jpeg,image/png,application/pdf" required onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.setCustomValidity(file && !isFileWithinUploadLimit(file, "aadhaar") ? f.errors.aadhaar : ""); }} /></label>
          {state.error && <p className="decision-error" role="alert">{f.errors[state.error as keyof typeof f.errors] ?? f.errors.save_failed}</p>}
          <p className="application-privacy">{f.privacy}</p>
          <button className="landing-primary" type="submit" disabled={pending}>{pending ? f.saving : f.submit}</button>
        </form>
      </section>
      </>}
    </main>
  </>;
}
