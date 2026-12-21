
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import en from "../languages/en.json";
import gu from "../languages/gu.json";

const dictionaries = { en, gu };
type Lang = "en" | "gu";

export default function Home() {
  const [lang, setLang] = useState<Lang>("en");
  const t = dictionaries[lang];

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  return <>
    <header className="topbar"><div className="topbar-inner">
      <Link className="brand brand-link" href="/"><span className="brand-name">{t.appName}</span><span className="brand-sub">{t.home.serviceLabel}</span></Link>
      <div className="public-nav">
        <Link href="/track">{t.home.track}</Link>
        <Link href="/login">{t.home.login}</Link>
      </div>
      <div className="lang" role="group" aria-label={t.language}>
        <span className="lang-label">{t.language}</span>
        <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
        <button type="button" aria-pressed={lang === "gu"} onClick={() => setLang("gu")}>ગુજરાતી</button>
      </div>
    </div></header>
    <main className="public-page">
      <section className="landing-hero">
        <div className="landing-copy">
          <p className="eyebrow">{t.home.serviceLabel}</p>
          <h1>{t.home.title}</h1>
          <p className="landing-lede">{t.home.description}</p>
          <div className="landing-actions">
            <Link className="landing-secondary" href="/track">{t.home.trackApplication}</Link>
          </div>
        </div>
        <aside className="process-card">
          <h2>{t.home.processTitle}</h2>
          <ol>
            <li>{t.home.processSteps.submit}</li>
            <li>{t.home.processSteps.review}</li>
            <li>{t.home.processSteps.next}</li>
          </ol>
        </aside>
      </section>
      <section className="landing-info">
        <div><h2>{t.home.applicantsTitle}</h2><p>{t.home.applicantsText}</p></div>
        <div><h2>{t.home.officersTitle}</h2><p>{t.home.officersText}</p></div>
      </section>
      <section className="landing-trust">
        <div><p className="eyebrow">{t.home.trustTitle}</p><p>{t.home.trustText}</p></div>
        <Link className="landing-primary" href="/login/officer">{t.auth.officerLogin}</Link>
      </section>
    </main>
    <footer className="public-footer"><div>{t.home.footerNote}</div><Link href="/track">{t.home.trackApplication}</Link></footer>
  </>;
}
