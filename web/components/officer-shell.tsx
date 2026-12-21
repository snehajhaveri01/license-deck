"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
  const pathname = usePathname();
  const t = dictionaries[lang];
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return <LanguageContext.Provider value={{ lang, setLang }}>
    <div className="officer-layout">
      <aside className="officer-sidebar">
        <Link className="officer-brand" href="/dashboard" aria-label={t.appName}>
          <span className="officer-brand-mark" aria-hidden="true">LD</span>
          <span><strong>{t.appName}</strong><small>{t.subtitle}</small></span>
        </Link>
        <p className="sidebar-label">{t.officerNavigation}</p>
        <nav className="officer-nav" aria-label={t.officerNavigation}>
          <Link href="/dashboard" aria-current={pathname === "/dashboard" ? "page" : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/></svg>{t.dashboardNav}
          </Link>
          <Link href="/dashboard/slots" aria-current={pathname.startsWith("/dashboard/slots") ? "page" : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h3M8 17h6"/></svg>{t.slots.nav}
          </Link>
        </nav>
        <div className="sidebar-bottom">
          <p>{t.auth.officer}</p>
          <span className="officer-profile"><span className="profile-initials" aria-hidden="true">{lang === "gu" ? "અ" : "O"}</span><span><strong>{t.auth.officer}</strong><small>{t.subtitle}</small></span></span>
        </div>
      </aside>
      <div className="officer-main">
        <header className="officer-toolbar">
          <div className="toolbar-context"><span className="toolbar-dot" aria-hidden="true" />{pathname.startsWith("/dashboard/slots") ? t.slots.nav : t.dashboardNav}</div>
          <div className="toolbar-actions">
            <div className="lang" role="group" aria-label={t.language}>
              <span className="lang-label">{t.language}</span>
              <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
              <button type="button" aria-pressed={lang === "gu"} onClick={() => setLang("gu")}>ગુજરાતી</button>
            </div>
            <form action={logoutOfficer}><button className="logout-button" type="submit">{t.auth.logout}</button></form>
          </div>
        </header>
        {children}
      </div>
    </div>
  </LanguageContext.Provider>;
}
