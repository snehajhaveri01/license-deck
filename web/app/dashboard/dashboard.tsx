"use client";

import { useMemo, useState } from "react";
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
  const { lang } = useOfficerLanguage();
  const t = dictionaries[lang];
  const [selectedStatus, setSelectedStatus] = useState<Status | "all">("all");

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
    () => selectedStatus === "all" ? apps : apps.filter((application) => application.status === selectedStatus),
    [apps, selectedStatus],
  );

  const locale = lang === "gu" ? "gu-IN" : "en-IN";
  const timeOf = (iso: string) =>
    new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const dateOf = (iso: string) =>
    new Date(iso).toLocaleDateString(locale, { dateStyle: "medium", timeZone: "Asia/Kolkata" });

  const dayText = (n: number) => (n === 0 ? t.today : `${n} ${n === 1 ? t.day : t.days}`);

  return (
    <>
      <main className="page">
        <p className="demo-note">{t.demoNote}</p>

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

        <div className="grid">
          <section className="card">
            <div className="card-head">
              <h2 className="card-title">{t.pending}</h2>
              <p className="card-hint">{t.pendingHint}</p>
            </div>
            {queue.length === 0 ? (
              <div className="empty">{t.noPending}</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t.colApplicant}</th>
                      <th>{t.colType}</th>
                      <th>{t.colStatus}</th>
                      <th>{t.colWaiting}</th>
                      <th>{t.colNotes}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queue.map((a) => {
                      const d = daysWaiting(a.queueSince, DEMO_NOW);
                      return (
                        <tr className="row" key={a.id}>
                          <td>
                            <Link className="applicant-link" href={`/dashboard/${a.id}`}>
                            <div className="name">{a.applicantName}</div>
                            <div className="id">#{a.id}</div>
                            </Link>
                          </td>
                          <td>{a.licenceType === "learner" ? t.learner : t.permanent}</td>
                          <td>
                            <StatusBadge status={a.status} label={t.status[a.status]} />
                          </td>
                          <td>
                            <span className={d >= OLD_AFTER_DAYS ? "waiting old" : "waiting"}>{dayText(d)}</span>
                          </td>
                          <td>
                            {a.aiFlags.length === 0 ? (
                              <span className="note-none">{t.none}</span>
                            ) : (
                              <div className="note">
                                {t.aiQueueNotes[a.aiFlags[0] as keyof typeof t.aiQueueNotes] ?? t.aiQueueNotes.unknown}
                                {a.aiFlags.length > 1 && (
                                  <span className="note-more"> {t.noteMany.replace("{n}", String(a.aiFlags.length - 1))}</span>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-head">
              <h2 className="card-title">{t.todaysTests}</h2>
            </div>
            {tests.length === 0 ? (
              <div className="empty">{t.noTests}</div>
            ) : (
              <ul className="test-list">
                {tests.map((a) => (
                  <li className="test" key={a.id}>
                    <div>
                      <div className="name">{a.applicantName}</div>
                      <div className="id">#{a.id}</div>
                    </div>
                    <div className="test-time">{timeOf(a.examSlot!)}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="card all-applications-card">
          <div className="card-head all-applications-head">
            <div><h2 className="card-title">{t.allApplications}</h2><p className="card-hint">{t.allApplicationsHint}</p></div>
            <div className="application-filter">
              <label htmlFor="application-status-filter">{t.statusFilter}</label>
              <select id="application-status-filter" value={selectedStatus} onChange={(event) => setSelectedStatus(event.target.value as Status | "all")}>
                <option value="all">{t.allStatuses}</option>
                {Object.entries(t.status).map(([status, label]) => <option key={status} value={status}>{status === "awaiting_slot" ? t.approvedAwaitingSlot : label}</option>)}
              </select>
              <span className="filter-count" role="status">{t.showingApplications.replace("{n}", String(allApplications.length))}</span>
            </div>
          </div>
          {allApplications.length === 0 ? <p className="empty">{t.noMatchingApplications}</p> : <div className="table-wrap">
            <table className="all-applications-table">
              <thead><tr><th>{t.colApplicant}</th><th>{t.colType}</th><th>{t.colStatus}</th><th>{t.colUpdated}</th></tr></thead>
              <tbody>{allApplications.map((application) => {
                const latestEvent = application.events[application.events.length - 1];
                return <tr className="row" key={application.id}>
                  <td><Link className="applicant-link" href={`/dashboard/${application.id}`}><span className="name">{application.applicantName}</span><span className="id">#{application.id}</span></Link></td>
                  <td>{application.licenceType === "learner" ? t.learner : t.permanent}</td>
                  <td><StatusBadge status={application.status} label={t.status[application.status]} /></td>
                  <td>{dateOf(latestEvent?.at ?? application.queueSince)}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>}
        </section>
      </main>
    </>
  );
}
