"use client";

import { useEffect } from "react";
import en from "../../languages/en.json";
import gu from "../../languages/gu.json";

export default function DashboardError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { document.documentElement.lang = "en"; }, []);
  return <main className="page"><section className="empty-state" role="alert"><h1>{en.ui.errorTitle}</h1><p>{en.ui.errorMessage}</p><button className="landing-primary" type="button" onClick={reset}>{en.ui.retry}</button><p lang="gu">{gu.ui.errorTitle}: {gu.ui.errorMessage}</p></section></main>;
}
