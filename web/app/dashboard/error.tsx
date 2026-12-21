"use client";

import en from "../../languages/en.json";
import gu from "../../languages/gu.json";
import { useOfficerLanguage } from "../../components/officer-shell";

export default function DashboardError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { lang } = useOfficerLanguage();
  const t = lang === "gu" ? gu : en;
  return <main className="page"><section className="empty-state" role="alert"><h1>{t.ui.errorTitle}</h1><p>{t.ui.errorMessage}</p><button className="landing-primary" type="button" onClick={reset}>{t.ui.retry}</button></section></main>;
}
