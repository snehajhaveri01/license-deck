"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import en from "../../../languages/en.json";
import gu from "../../../languages/gu.json";
import { loginOfficer } from "../actions";

const dictionaries = { en, gu };
type Lang = "en" | "gu";
const initialState = { error: null as string | null };

export default function OfficerLoginPage() {
  const [lang, setLang] = useState<Lang>("en");
  const [showPassword, setShowPassword] = useState(false);
  const [state, formAction, pending] = useActionState(loginOfficer, initialState);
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
    <main className="page login-page">
      <Link className="back-link" href="/login">← {t.auth.chooseRole}</Link>
      <section className="login-card">
        <p className="eyebrow">{t.auth.officer}</p>
        <h1>{t.auth.officerLogin}</h1>
        <p className="card-hint">{t.auth.demoLoginNote}</p>
        <form action={formAction} className="login-form">
          <label htmlFor="officer-username">{t.auth.username}</label>
          <input id="officer-username" name="username" type="text" autoComplete="username" placeholder={t.auth.usernamePlaceholder} required />
          <label htmlFor="officer-password">{t.auth.password}</label>
          <div className="password-field">
            <input id="officer-password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder={t.auth.passwordPlaceholder} required />
            <button type="button" className="password-toggle" aria-pressed={showPassword} aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword} onClick={() => setShowPassword((visible) => !visible)}>
              {showPassword ? t.auth.hidePassword : t.auth.showPassword}
            </button>
          </div>
          {state.error && <p className="decision-error" role="alert">{t.auth.errors[state.error as keyof typeof t.auth.errors]}</p>}
          <button className="landing-primary" type="submit" disabled={pending}>{pending ? t.auth.signingIn : t.auth.signIn}</button>
        </form>
      </section>
    </main>
  </>;
}
