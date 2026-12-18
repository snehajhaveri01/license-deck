"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import en from "../../languages/en.json";
import gu from "../../languages/gu.json";

const dictionaries = { en, gu };
type Lang = "en" | "gu";

export default function LoginPage() {
  const [lang, setLang] = useState<Lang>("en");
  const t = dictionaries[lang];
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  return <>
    <header className="topbar"><div className="topbar-inner">
      <Link className="brand brand-link" href="/"><span className="brand-name">{t.appName}</span><span className="brand-sub">{t.home.serviceLabel}</span></Link>
      <div className="lang" role="group" aria-label={t.language}>
        <span className="lang-label">{t.language}</span>
        <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
        <button type="button" aria-pressed={lang === "gu"} onClick={() => setLang("gu")}>ગુજરાતી</button>
      </div>
    </div></header>
    <main className="page role-page">
      <Link className="back-link" href="/">← {t.home.backHome}</Link>
      <p className="eyebrow">{t.auth.access}</p>
      <h1>{t.auth.chooseRole}</h1>
      <div className="role-grid">
        <Link className="role-card" href="/login/officer">
          <h2>{t.auth.officer}</h2><p>{t.auth.officerDescription}</p><span>{t.auth.continue} →</span>
        </Link>
        <Link className="role-card" href="/track">
          <h2>{t.auth.applicant}</h2><p>{t.auth.applicantDescription}</p><span>{t.auth.continue} →</span>
        </Link>
      </div>
    </main>
  </>;
}
