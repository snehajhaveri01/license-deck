import en from "../languages/en.json";

export default function LoadingPage() {
  return <main className="page login-page" aria-busy="true" aria-label={en.ui.loading}>
    <p className="sr-only">{en.ui.loading}</p>
    <section className="login-card loading-card" aria-hidden="true">
      <div className="skeleton skeleton-line skeleton-title" />
      <div className="skeleton skeleton-line loading-copy" />
      <div className="skeleton skeleton-line loading-copy" />
      <div className="skeleton skeleton-line loading-control" />
      <div className="skeleton skeleton-line loading-control" />
    </section>
  </main>;
}
