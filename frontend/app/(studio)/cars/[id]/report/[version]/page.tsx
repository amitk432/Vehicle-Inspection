"use client";

import { use } from "react";
import { Icon } from "@/components/icons";
import { PageHead } from "@/components/shell";
import { ErrorState, Loading } from "@/components/ui";
import { useApi } from "@/lib/api";
import { bodyLabel, cameraLabel, carTitle, shortDate, titleCase } from "@/lib/format";
import type { Car, Finding } from "@/lib/types";

type Report = {
  version: number; outcome: string; reason: string; approved_at: string;
  snapshot: { car: Car; findings: Finding[]; images: { id: string; sha256: string; camera: string | null; name: string }[]; damage_found: boolean; coverage_complete: boolean; approved_by: { name: string }; disclaimer: string };
};

export default function ReportPage({ params }: { params: Promise<{ id: string; version: string }> }) {
  const { id, version } = use(params);
  const { data: r, error, reload } = useApi<Report>(`/api/cars/${id}/reports/${version}`);
  if (error) return <div className="glass card"><ErrorState error={error} retry={reload} /></div>;
  if (!r) return <Loading />;
  const s = r.snapshot;
  return (
    <>
      <PageHead back={`/cars/${id}`} title={`Inspection report v${r.version}`} sub={`${carTitle(s.car)} · ${s.car.plate_text ?? "no plate"} · approved ${shortDate(r.approved_at)} by ${s.approved_by.name}`}>
        <button data-testid="report-print-btn" className="pill no-print" onClick={() => print()}><Icon name="download" size={18} />Print / PDF</button>
      </PageHead>
      <div className="grid g-2">
        <section className="glass card rise">
          <div className="card-head"><h2>Outcome</h2></div>
          <div className="hstack wrap" style={{ gap: 8, marginBottom: 14 }}>
            <span data-testid="report-outcome-chip" className={`chip ${r.outcome === "damage_found" ? "critical" : r.outcome === "incomplete" ? "info" : "ok"}`}>{titleCase(r.outcome)}</span>
            <span className="chip">{s.damage_found ? "Damage recorded" : "No damage recorded"}</span>
            <span className="chip">{s.coverage_complete ? "Coverage complete" : "Coverage incomplete"}</span>
          </div>
          <table className="table"><tbody>
            {[["Vehicle", carTitle(s.car)], ["Body", bodyLabel(s.car.body_type)], ["Paint", s.car.colour_name ?? "unknown"], ["Plate", s.car.plate_text ?? "not read"], ["Identity source", titleCase(s.car.identity_source ?? "")], ["Approval reason", r.reason]].map(([k, v]) => <tr key={k}><td className="muted">{k}</td><td>{v}</td></tr>)}
          </tbody></table>
          <p className="small faint">{s.disclaimer}</p>
        </section>
        <section className="glass card rise" style={{ ["--i" as string]: 1 }}>
          <div className="card-head"><h2>Confirmed imperfections</h2><span className="chip">{s.findings.length}</span></div>
          {s.findings.length ? <table className="table"><thead><tr><th>Type</th><th>Severity</th><th>Panel</th><th>Origin</th><th>Note</th></tr></thead>
            <tbody>{s.findings.map((f) => <tr key={f.id}><td>{titleCase(f.kind)}</td><td>{f.severity}</td><td>{titleCase(f.panel)}</td><td>{f.origin}</td><td className="small">{f.note}</td></tr>)}</tbody></table>
            : <div className="muted">None.</div>}
        </section>
      </div>
      <section className="glass card rise" style={{ marginTop: 22 }}>
        <div className="card-head"><h2>Evidence</h2><span className="chip">{s.images.length} images · SHA-256 of originals</span></div>
        <table data-testid="report-evidence-table" className="table"><thead><tr><th>Camera</th><th>File</th><th>SHA-256</th></tr></thead>
          <tbody>{s.images.map((i) => <tr key={i.id}><td>{cameraLabel(i.camera)}</td><td>{i.name}</td><td className="mono tiny">{i.sha256}</td></tr>)}</tbody></table>
      </section>
    </>
  );
}
