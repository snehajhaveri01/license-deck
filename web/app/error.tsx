"use client";

import { useEffect, useState } from "react";
import en from "../languages/en.json";
import gu from "../languages/gu.json";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [lang, setLang] = useState<"en" | "gu">("en");
  const t = lang === "gu" ? gu : en;
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return <main className="page"><section className="empty-state" role="alert">
    <div className="lang" role="group" aria-label={t.language}>
      <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
      <button type="button" aria-pressed={lang === "gu"} onClick={() => setLang("gu")}>ગુજરાતી</button>
    </div>
    <h1>{t.ui.errorTitle}</h1><p>{t.ui.errorMessage}</p>
    <button className="landing-primary" type="button" onClick={reset}>{t.ui.retry}</button>
  </section></main>;
}
