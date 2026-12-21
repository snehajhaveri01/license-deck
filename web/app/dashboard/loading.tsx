import en from "../../languages/en.json";

export default function LoadingDashboard() {
  return <main className="page" aria-busy="true" aria-label={en.pending}>
    <p className="sr-only">{en.ui.loading}</p>
    <div className="skeleton skeleton-note" />
    <div className="stats">{Array.from({ length: 4 }, (_, i) => <div className="stat skeleton-card" key={i}><div className="skeleton skeleton-number" /><div className="skeleton skeleton-line" /></div>)}</div>
    <div className="grid"><section className="card"><div className="card-head"><div className="skeleton skeleton-line skeleton-title" /></div>{Array.from({ length: 5 }, (_, i) => <div className="skeleton-row" key={i}><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line" /></div>)}</section><section className="card"><div className="card-head"><div className="skeleton skeleton-line skeleton-title" /></div><div className="skeleton-row"><div className="skeleton skeleton-line" /></div></section></div>
  </main>;
}
