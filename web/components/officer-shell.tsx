"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import en from "../languages/en.json";
import gu from "../languages/gu.json";
import { logoutOfficer } from "../app/login/actions";

export type UiLanguage = "en" | "gu";
const dictionaries = { en, gu };
const LanguageContext = createContext<{ lang: UiLanguage; setLang: (lang: UiLanguage) => void } | null>(null);

export function useOfficerLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useOfficerLanguage must be used inside OfficerShell");
  return context;
}

export default function OfficerShell({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<UiLanguage>("en");
  const t = dictionaries[lang];
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return <LanguageContext.Provider value={{ lang, setLang }}>
    <header className="topbar"><div className="topbar-inner">
      <div className="brand"><span className="brand-name">{t.appName}</span><span className="brand-sub">{t.subtitle}</span></div>
      <nav className="officer-nav" aria-label={t.officerNavigation}><a href="/dashboard">{t.dashboardNav}</a><a href="/dashboard/slots">{t.slots.nav}</a></nav>
      <div className="lang" role="group" aria-label={t.language}>
        <span className="lang-label">{t.language}</span>
        <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
        <button type="button" aria-pressed={lang === "gu"} onClick={() => setLang("gu")}>ગુજરાતી</button>
      </div>
      <form action={logoutOfficer}><button className="logout-button" type="submit">{t.auth.logout}</button></form>
    </div></header>
    {children}
  </LanguageContext.Provider>;
}
