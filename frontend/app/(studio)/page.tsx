"use client";

import Link from "next/link";
import { useState } from "react";
import { ActivityMultiples, HBars } from "@/components/charts";
import { CarTile } from "@/components/car-tile";
import { Icon, type IconName } from "@/components/icons";
import { PageHead, useSession } from "@/components/shell";
import { Empty, ErrorState, Num, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { bytes, carTitle, initials, plural, timeAgo, titleCase } from "@/lib/format";
import type { Dashboard } from "@/lib/types";

const SEV_COLOR: Record<string, string> = { minor: "var(--sev-warn)", moderate: "var(--sev-serious)", severe: "var(--sev-critical)" };
const CAP_CHIP: Record<string, string> = { available: "ok", enabled: "ok", off: "info", missing: "critical", unavailable: "warn" };

export default function DashboardPage() {
  const { user } = useSession();
  const { data: d, error, reload } = useApi<Dashboard>("/api/dashboard", { every: 8000 });
  const month = new Date().toLocaleDateString(undefined, { month: "long", year: "numeric" });

  return (
    <>
      <PageHead title="Inspection overview" sub={d ? `Live from the local database · updated ${timeAgo(d.generated_at)}` : "Loading live data…"}>
        <Link href="/review" className="pill">{d ? <><Num value={d.totals.pending_review} />&nbsp;pending</> : "Pending"}</Link>
        <span className="pill" aria-label="Current month">{month}</span>
        <Link href="/intake" className="icon-btn" aria-label="Upload images"><Icon name="upload" /></Link>
      </PageHead>
      {error && !d && <div className="glass card"><ErrorState error={error} retry={reload} /></div>}

      <div className="grid g-dash-top">
        {/* Profile-style operator card */}
        <section className="glass card rise" style={{ ["--i" as string]: 0 }}>
          <div className="hstack" style={{ gap: 22, alignItems: "center" }}>
            <div className="avatar xl" aria-hidden="true">{initials(user.display_name)}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-.01em" }}>{user.display_name}</div>
              <div className="muted">{titleCase(user.role)} · this site</div>
            </div>
          </div>
          <div className="hstack" style={{ margin: "22px 0 18px", gap: 12 }}>
            <Link href="/intake" className="icon-btn ink" aria-label="Upload"><Icon name="upload" /></Link>
            <Link href="/review" className="icon-btn" aria-label="Review queue"><Icon name="inbox" /></Link>
            <Link href="/cars" className="icon-btn" aria-label="All cars"><Icon name="car" /></Link>
            <Link href="/settings?tab=nim" className="icon-btn" aria-label="NVIDIA NIM settings"><Icon name="sparkles" /></Link>
          </div>
          <div className="label" style={{ marginBottom: 10 }}>Today at a glance</div>
          <div className="hstack wrap">
            <span className="pill">{d ? <Num value={d.totals.images} /> : "–"}&nbsp;images</span>
            <Link href="/review" className="pill" style={{ gap: 10 }}>Unassigned <span className="badge-dot" style={{ position: "static", boxShadow: "none", background: "#fff", color: "#1c1b20" }}>{d?.totals.unassigned ?? 0}</span></Link>
          </div>
        </section>

        {/* Recent cars: tinted tiles */}
        <section className="glass card rise" style={{ ["--i" as string]: 1 }}>
          <div className="card-head">
            <span className="pill ink" style={{ minWidth: "min(240px, 100%)" }}>Recent inspections</span>
            <div className="spacer" />
            <Link href="/intake" className="icon-btn" aria-label="Add images"><Icon name="plus" /></Link>
            <Link href="/cars" className="icon-btn" aria-label="Filter cars"><Icon name="filter" /></Link>
            <Link href="/cars?status=approved" className="icon-btn" aria-label="Approved cars"><Icon name="bookmark" /></Link>
          </div>
          {!d ? <div className="grid g-3"><Skeleton h={250} /><Skeleton h={250} /><Skeleton h={250} /></div>
            : d.recent_cars.length ? <div className="grid g-3">{d.recent_cars.slice(0, 3).map((c, i) => <CarTile key={c.id} car={c} index={i} />)}</div>
            : <Empty icon="car" title="No cars yet">Upload booth images and the worker will isolate, read plates and group them into cars.<br /><Link href="/intake" className="pill sm accent" style={{ marginTop: 10 }}>Upload images</Link></Empty>}
        </section>
      </div>

      <div className="grid g-dash-mid" style={{ marginTop: 22 }}>
        <section className="glass card rise" style={{ ["--i" as string]: 2 }}>
          <div className="card-head"><h2>Detailed totals</h2></div>
          <div className="stack">
            {d ? ([
              ["car", "Unique cars", d.totals.cars, `${d.totals.approved} approved`, "/cars"],
              ["image", "Images (capture events)", d.totals.images, `${d.totals.unique_blobs} unique files`, "/intake"],
              ["check", "Confirmed findings", d.totals.confirmed, `${d.findings_by_origin.human ?? 0} human · ${d.findings_by_origin.nim ?? 0} NIM`, "/cars"],
              ["sparkles", "Proposals to review", d.totals.proposed, "AI proposals need a decision", "/review"],
              ["layers", "Unassigned images", d.totals.unassigned, `${d.totals.with_suggestion} with a suggestion`, "/review"],
              ["report", "Approved reports", d.totals.reports, "Immutable snapshots", "/cars?status=approved"],
            ] as [IconName, string, number, string, string][]).map(([ic, label, v, sub, href], i) => (
              <Link key={label} href={href} className={`list-row ${i === 0 ? "" : ""}`}>
                <div className="dot-ic"><Icon name={ic} size={18} /></div>
                <div style={{ flex: 1 }}><div className="label">{label}</div><div className="small faint">{sub}</div></div>
                <div className="value"><Num value={v} /></div>
              </Link>
            )) : <Skeleton h={360} />}
          </div>
        </section>

        <section id="calendar" className="glass card rise" style={{ ["--i" as string]: 3 }}>
          <div className="card-head"><h2>Calendar</h2><span className="chip">New cars per day</span></div>
          <div className="hstack" style={{ justifyContent: "center", marginBottom: 14 }}><div className="value">{new Date().toLocaleDateString(undefined, { month: "long" })}</div></div>
          {d ? <Calendar cal={d.calendar} /> : <Skeleton h={300} />}
          <div className="hstack small muted wrap" style={{ marginTop: 14, gap: 12 }}>
            <span className="hstack" style={{ gap: 6 }}><i className="swatch" style={{ background: "rgba(28,27,32,.7)" }} />1</span>
            <span className="hstack" style={{ gap: 6 }}><i className="swatch" style={{ background: "rgba(111,143,206,.9)" }} />2–4</span>
            <span className="hstack" style={{ gap: 6 }}><i className="swatch" style={{ background: "rgba(107,92,240,.9)" }} />5+</span>
            <span className="hstack" style={{ gap: 6 }}><i className="swatch" style={{ background: "#ec5f5f" }} />today</span>
          </div>
        </section>

        <section className="glass card rise" style={{ ["--i" as string]: 4 }}>
          <div className="card-head"><h2>Review inbox</h2><Icon name="inbox" size={18} /></div>
          <div className="stack">
            {!d ? <Skeleton h={300} /> : d.review_queue.length ? d.review_queue.map((c, i) => (
              <Link key={c.id} href={`/cars/${c.id}`} className={`list-row ${i === 0 ? "dark" : ""}`}>
                <div className="avatar md" style={{ background: ["linear-gradient(135deg,#46c8e8,#2a8bd6)", "linear-gradient(135deg,#7fb2ff,#4a78d8)", "linear-gradient(135deg,#c48bff,#8b5cf6)"][i % 3] }}>{initials(carTitle(c))}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="value" style={{ fontSize: 15 }}>{carTitle(c)}</div>
                  <div className="small" style={{ opacity: .75 }}>{c.plate_text ?? "No plate"} · {c.findings.proposed ? `${c.findings.proposed} proposals waiting` : `${plural(c.image_count, "image")}, ${c.status === "amended" ? "re-approval needed" : "awaiting approval"}`}</div>
                </div>
                <Icon name="chevron-right" size={18} />
              </Link>
            )) : <Empty icon="check" title="Nothing waiting">Every car is approved.</Empty>}
          </div>
        </section>
      </div>

      <div className="grid g-dash-mid" style={{ marginTop: 22 }}>
        <section className="glass card rise" style={{ ["--i" as string]: 5 }}>
          <div className="card-head"><h2>Activity · 30 days</h2></div>
          {d ? <ActivityMultiples data={d.activity} /> : <Skeleton h={240} />}
        </section>
        <section className="glass card rise" style={{ ["--i" as string]: 6 }}>
          <div className="card-head"><h2>Imperfections</h2><span className="chip">excl. rejected</span></div>
          {d ? <BreakdownTabs d={d} /> : <Skeleton h={240} />}
        </section>
        <section className="glass card rise" style={{ ["--i" as string]: 7 }}>
          <div className="card-head"><h2>System</h2><Link href="/settings?tab=models" className="icon-btn sm" aria-label="Model details"><Icon name="cpu" size={18} /></Link></div>
          {d ? (
            <div className="stack" style={{ gap: 10 }}>
              {d.capabilities.map((c) => (
                <div key={c.key} className="hstack small" title={c.reason ?? undefined} style={{ justifyContent: "space-between" }}>
                  <span>{c.label}</span><span className={`chip ${CAP_CHIP[c.state]}`}>{c.state}</span>
                </div>
              ))}
              <hr className="divider" style={{ margin: "6px 0" }} />
              <div className="hstack small" style={{ justifyContent: "space-between" }}><span>Queue</span><span className="mono muted">{Object.entries(d.queue).map(([k, v]) => `${v} ${k}`).join(" · ") || "idle"}</span></div>
              <div className="hstack small" style={{ justifyContent: "space-between" }}><span>Evidence stored</span><span className="mono muted">{bytes(d.storage.evidence_bytes)}</span></div>
              <div>
                <div className="hstack small" style={{ justifyContent: "space-between", marginBottom: 6 }}><span>Disk free</span><span className="mono muted">{bytes(d.storage.free_bytes)} of {bytes(d.storage.total_bytes)}</span></div>
                <div className={`progress ${d.storage.free_bytes < 30 * 2 ** 30 ? "bad" : "ok"}`}><i style={{ width: `${(1 - d.storage.free_bytes / d.storage.total_bytes) * 100}%` }} /></div>
                {d.storage.free_bytes < 30 * 2 ** 30 && <div className="small error-text" style={{ marginTop: 6 }}>Below the 30 GiB reserve.</div>}
              </div>
            </div>
          ) : <Skeleton h={240} />}
        </section>
      </div>

      <section className="glass card rise" style={{ marginTop: 22, ["--i" as string]: 8 }}>
        <div className="card-head"><h2>Recent activity</h2><span className="chip">audit log</span></div>
        {d?.activity_feed.length ? (
          <div className="grid g-2" style={{ gap: 10 }}>
            {d.activity_feed.map((a, i) => (
              <div key={i} className="list-row small">
                <div className="dot-ic"><Icon name="clock" size={16} /></div>
                <div style={{ flex: 1, minWidth: 0 }}><b>{titleCase(a.action)}</b> <span className="muted">· {a.by}</span>{a.reason && <div className="faint" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>“{a.reason}”</div>}</div>
                <span className="faint">{timeAgo(a.at)}</span>
              </div>
            ))}
          </div>
        ) : <Empty icon="clock" title="No activity yet" />}
      </section>
    </>
  );
}

function Calendar({ cal }: { cal: Dashboard["calendar"] }) {
  const [y, mo] = cal.month.split("-").map(Number);
  const first = (new Date(y, mo - 1, 1).getDay() + 6) % 7; // Monday-first
  const days = new Date(y, mo, 0).getDate();
  const lvl = (n: number) => (n >= 5 ? "l3" : n >= 2 ? "l2" : n >= 1 ? "l1" : "");
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  return (
    <div className="cal" role="grid" aria-label={`New cars per day, ${cal.month}`}>
      <div role="row" style={{ display: "contents" }}>
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <div key={d} role="columnheader" className="dow">{d}</div>)}
      </div>
      {weeks.map((week, wi) => (
        <div key={`w${wi}`} role="row" style={{ display: "contents" }}>
          {week.map((day, di) => {
            if (day === null) return <div key={`b${wi}-${di}`} role="gridcell" aria-hidden="true" />;
            const n = cal.cars_by_day[String(day)] ?? 0;
            return (
              <div key={day} role="gridcell" className={`day ${day === cal.today ? "today" : lvl(n)}`} aria-label={`${day}: ${n} new cars`} title={`${n} new car${n === 1 ? "" : "s"}`}>
                {day}{n > 0 && day !== cal.today && <b>{n}</b>}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function BreakdownTabs({ d }: { d: Dashboard }) {
  const [tab, setTab] = useState<"kind" | "severity" | "panel" | "make">("kind");
  const tabs = { kind: "Type", severity: "Severity", panel: "Panel", make: "Make" } as const;
  return (
    <>
      <div className="hstack wrap" role="tablist" style={{ marginBottom: 16, gap: 6 }}>
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={`pill sm ${tab === t ? "active" : ""}`} onClick={() => setTab(t)}>{tabs[t]}</button>)}
      </div>
      {tab === "kind" && <HBars data={d.findings_by_kind} empty="No findings recorded yet." />}
      {tab === "panel" && <HBars data={d.findings_by_panel} color="var(--chart-3)" empty="No findings recorded yet." />}
      {tab === "make" && <HBars data={d.makes} color="var(--chart-2)" empty="No identified cars yet." labeller={(k) => k} />}
      {tab === "severity" && (
        Object.keys(d.findings_by_severity).length ? (
          <div className="stack" style={{ gap: 10 }}>
            {(["severe", "moderate", "minor"] as const).map((s) => (
              <div key={s} className="hbar">
                <span className="hstack" style={{ gap: 6 }}><Icon name={s === "minor" ? "info" : "alert"} size={15} style={{ color: SEV_COLOR[s] }} />{titleCase(s)}</span>
                <span className="track"><i style={{ width: `${((d.findings_by_severity[s] ?? 0) / Math.max(1, ...Object.values(d.findings_by_severity))) * 100}%`, background: SEV_COLOR[s] }} /></span>
                <span className="mono" style={{ textAlign: "right" }}>{d.findings_by_severity[s] ?? 0}</span>
              </div>
            ))}
          </div>
        ) : <div className="muted small">No findings recorded yet.</div>
      )}
    </>
  );
}
