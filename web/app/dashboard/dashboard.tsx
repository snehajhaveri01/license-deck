"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import en from "../../languages/en.json";
import gu from "../../languages/gu.json";
import type { SampleApplication } from "../../data/sample-application";
import Link from "next/link";
import { DEMO_NOW, daysWaiting, officerQueue, todaysDrivingTests, waitingOnApplicant } from "../../lib/queue";
import { isFinished, type Status } from "../../lib/workflow";
import StatusBadge from "../../components/status-badge";
import AnimatedCounter from "../../components/animated-counter";
import { useOfficerLanguage } from "../../components/officer-shell";

const dictionaries = { en, gu };
const OLD_AFTER_DAYS = 7; // waiting a week or more gets highlighted

export default function Dashboard({ apps }: { apps: SampleApplication[] }) {
  const router = useRouter();
  const { lang } = useOfficerLanguage();
  const t = dictionaries[lang];
  const [selectedStatus, setSelectedStatus] = useState<Status | "all">("all");
  const [applicationView, setApplicationView] = useState<"queue" | "all">("queue");
  const [query, setQuery] = useState("");
  const [licenceType, setLicenceType] = useState<"all" | "learner" | "permanent">("all");
  const [sortOrder, setSortOrder] = useState<"oldest" | "newest">("oldest");

  const queue = useMemo(() => officerQueue(apps), [apps]);
  const tests = useMemo(() => todaysDrivingTests(apps), [apps]);
  const waiting = useMemo(() => waitingOnApplicant(apps), [apps]);
  const finished = useMemo(
  () =>
    apps.filter((a) =>
      isFinished(a.status, a.events[a.events.length - 1])
    ),
  [apps]
);
  const allApplications = useMemo(
    () => {
      const needle = query.trim().toLocaleLowerCase();
      return apps
        .filter((application) => selectedStatus === "all" || application.status === selectedStatus)
        .filter((application) => licenceType === "all" || application.licenceType === licenceType)
        .filter((application) => !needle || application.applicantName.toLocaleLowerCase().includes(needle) || application.applicationCode.toLocaleLowerCase().includes(needle))
        .sort((a, b) => {
          const aUpdated = a.events[a.events.length - 1]?.at ?? a.queueSince;
          const bUpdated = b.events[b.events.length - 1]?.at ?? b.queueSince;
          return (new Date(aUpdated).getTime() - new Date(bUpdated).getTime()) * (sortOrder === "oldest" ? 1 : -1);
        });
    },
    [apps, selectedStatus, query, licenceType, sortOrder],
  );

  const locale = lang === "gu" ? "gu-IN" : "en-IN";
  const timeOf = (iso: string) =>
    new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const dateOf = (iso: string) =>
    new Date(iso).toLocaleDateString(locale, { dateStyle: "medium", timeZone: "Asia/Kolkata" });

  const dayText = (n: number) => (n === 0 ? t.today : `${n} ${n === 1 ? t.day : t.days}`);
  const openApplicationRow = (event: React.MouseEvent<HTMLTableRowElement>, applicationId: number) => {
    const target = event.target;
    if (target instanceof Element && target.closest("a, button, input, select, textarea, [role='button']")) return;
    router.push(`/dashboard/${applicationId}`);
  };

  return (
    <>
      <main className="page">
        <header className="page-heading">
          <div><p className="eyebrow">{t.subtitle}</p><h1>{t.dashboardNav}</h1><p className="page-lede">{t.demoNote}</p></div>
        </header>

        <section className="stats">
          <div className="stat primary">
            <div className="stat-number"><AnimatedCounter value={queue.length} /></div>
            <div className="stat-label">{t.pending}</div>
          </div>
          <div className="stat">
            <div className="stat-number"><AnimatedCounter value={tests.length} /></div>
            <div className="stat-label">{t.todaysTests}</div>
          </div>
          <div className="stat">
            <div className="stat-number"><AnimatedCounter value={waiting.length} /></div>
            <div className="stat-label">{t.waitingApplicant}</div>
          </div>
          <div className="stat">
            <div className="stat-number"><AnimatedCounter value={finished.length} /></div>
            <div className="stat-label">{t.finished}</div>
          </div>
        </section>

        <div className="grid dashboard-content-grid">
          <section className="card application-panel">
            <div className="application-panel-top">
              <div className="card-head">
                <h2 className="card-title">{t.applicationsTitle}</h2>
                <p className="card-hint">{applicationView === "queue" ? t.pendingHint : t.allApplicationsHint}</p>
              </div>
              <div className="application-tabs" role="group" aria-label={t.applicationsTitle}>
                <button type="button" aria-pressed={applicationView === "queue"} className={applicationView === "queue" ? "application-tab active" : "application-tab"} onClick={() => setApplicationView("queue")}>
                  {t.queueTab}<span className="application-tab-count">{queue.length}</span>
                </button>
                <button type="button" aria-pressed={applicationView === "all"} className={applicationView === "all" ? "application-tab active" : "application-tab"} onClick={() => setApplicationView("all")}>
                  {t.allTab}<span className="application-tab-count">{apps.length}</span>
                </button>
              </div>
            </div>
            <div className="applications-view-panel">
              {applicationView === "queue" ? (
                queue.length === 0 ? <div className="empty application-empty">{t.noPending}</div> :
                <div className="table-wrap">
                  <table className="queue-applications-table">
                    <thead><tr><th>{t.colApplicant}</th><th>{t.colType}</th><th>{t.colStatus}</th><th>{t.colWaiting}</th><th>{t.colNotes}</th></tr></thead>
                    <tbody>{queue.map((a) => {
                      const d = daysWaiting(a.queueSince, DEMO_NOW);
                      return <tr className="row" key={a.id} onClick={(event) => openApplicationRow(event, a.id)}>
                        <td data-label={t.colApplicant}><Link className="applicant-link" href={`/dashboard/${a.id}`}><span className="name">{a.applicantName}</span><span className="id">{a.applicationCode ?? `#${a.id}`}</span></Link></td>
                        <td data-label={t.colType}>{a.licenceType === "learner" ? t.learner : t.permanent}</td>
                        <td data-label={t.colStatus}><StatusBadge status={a.status} label={t.status[a.status]} /></td>
                        <td data-label={t.colWaiting}><span className={d >= OLD_AFTER_DAYS ? "waiting old" : "waiting"}>{dayText(d)}</span></td>
                        <td data-label={t.colNotes}>{a.aiFlags.length === 0 ? <span className="note-none">{t.none}</span> : <div className="note">{t.aiQueueNotes[a.aiFlags[0] as keyof typeof t.aiQueueNotes] ?? t.aiQueueNotes.unknown}{a.aiFlags.length > 1 && <span className="note-more"> {t.noteMany.replace("{n}", String(a.aiFlags.length - 1))}</span>}</div>}</td>
                      </tr>;
                    })}</tbody>
                  </table>
                </div>
              ) : <>
                <div className="application-filter-bar">
                  <label className="application-search-field"><span>{t.searchApplications}</span><input id="application-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.searchPlaceholder} /></label>
                  <label><span>{t.statusFilter}</span><select id="application-status-filter" value={selectedStatus} onChange={(event) => setSelectedStatus(event.target.value as Status | "all")}>
                    <option value="all">{t.allStatuses}</option>
                    {Object.entries(t.status).map(([status, label]) => <option key={status} value={status}>{status === "awaiting_slot" ? t.approvedAwaitingSlot : label}</option>)}
                  </select></label>
                  <label><span>{t.licenceFilter}</span><select id="application-licence-filter" value={licenceType} onChange={(event) => setLicenceType(event.target.value as "all" | "learner" | "permanent")}>
                    <option value="all">{t.allLicenceTypes}</option><option value="learner">{t.learner}</option><option value="permanent">{t.permanent}</option>
                  </select></label>
                  <label><span>{t.sortBy}</span><select id="application-sort" value={sortOrder} onChange={(event) => setSortOrder(event.target.value as "oldest" | "newest")}>
                    <option value="oldest">{t.sortOldest}</option><option value="newest">{t.sortNewest}</option>
                  </select></label>
                  <span className="filter-count" role="status">{t.showingApplications.replace("{n}", String(allApplications.length))}</span>
                </div>
                {allApplications.length === 0 ? <p className="empty application-empty">{t.noMatchingApplications}</p> : <div className="table-wrap">
                  <table className="all-applications-table">
                    <thead><tr><th>{t.colApplicant}</th><th>{t.colType}</th><th>{t.colStatus}</th><th>{t.colUpdated}</th></tr></thead>
                    <tbody>{allApplications.map((application) => {
                      const latestEvent = application.events[application.events.length - 1];
                      return <tr className="row" key={application.id} onClick={(event) => openApplicationRow(event, application.id)}>
                        <td data-label={t.colApplicant}><Link className="applicant-link" href={`/dashboard/${application.id}`}><span className="name">{application.applicantName}</span><span className="id">{application.applicationCode ?? `#${application.id}`}</span></Link></td>
                        <td data-label={t.colType}>{application.licenceType === "learner" ? t.learner : t.permanent}</td>
                        <td data-label={t.colStatus}><StatusBadge status={application.status} label={t.status[application.status]} /></td>
                        <td data-label={t.colUpdated}>{dateOf(latestEvent?.at ?? application.queueSince)}</td>
                      </tr>;
                    })}</tbody>
                  </table>
                </div>}
              </>}
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h2 className="card-title">{t.todaysTests}</h2></div>
            {tests.length === 0 ? <div className="empty">{t.noTests}</div> : <ul className="test-list">
              {tests.map((a) => <li className="test" key={a.id}>
                <div><div className="name">{a.applicantName}</div><div className="id">#{a.id}</div></div>
                <div className="test-time">{timeOf(a.examSlot!)}</div>
              </li>)}
            </ul>}
          </section>
        </div>
      </main>
    </>
  );
}
