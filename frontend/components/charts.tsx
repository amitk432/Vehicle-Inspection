"use client";

import { useState } from "react";
import { titleCase } from "@/lib/format";

type Day = { day: string; images: number; findings: number; approvals: number };
const SERIES = [
  { key: "images", label: "Images received", color: "var(--chart-1)" },
  { key: "findings", label: "Findings logged", color: "var(--chart-2)" },
  { key: "approvals", label: "Reports approved", color: "var(--chart-3)" },
] as const;

/** 30-day activity as small multiples: one series per row, each on its own axis (never a dual axis). */
export function ActivityMultiples({ data }: { data: Day[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const W = 560, H = 62, gap = 2, bw = (W - gap * (data.length - 1)) / data.length;
  if (table) {
    return (
      <div>
        <button className="pill sm" onClick={() => setTable(false)}>Show chart</button>
        <div style={{ maxHeight: 260, overflow: "auto", marginTop: 10 }}>
          <table className="table"><thead><tr><th>Day</th>{SERIES.map((s) => <th key={s.key}>{s.label}</th>)}</tr></thead>
            <tbody>{data.filter((d) => d.images + d.findings + d.approvals).map((d) => <tr key={d.day}><td>{d.day}</td>{SERIES.map((s) => <td key={s.key} className="mono">{d[s.key]}</td>)}</tr>)}</tbody></table>
        </div>
      </div>
    );
  }
  return (
    <div onMouseLeave={() => setHover(null)}>
      {SERIES.map((s) => {
        const max = Math.max(1, ...data.map((d) => d[s.key]));
        const total = data.reduce((a, d) => a + d[s.key], 0);
        return (
          <div key={s.key} style={{ marginBottom: 12 }}>
            <div className="hstack small" style={{ justifyContent: "space-between", marginBottom: 4 }}>
              <span className="hstack" style={{ gap: 6 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: s.color, display: "inline-block" }} />{s.label}</span>
              <span className="muted mono">{hover !== null ? `${data[hover].day}: ${data[hover][s.key]}` : `${total} in 30 days · peak ${max === 1 && !total ? 0 : max}`}</span>
            </div>
            <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`${s.label}, last 30 days, total ${total}`}>
              <line className="gridline" x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} />
              {data.map((d, i) => {
                const h = d[s.key] ? Math.max(3, (d[s.key] / max) * (H - 6)) : 0;
                return (
                  <g key={d.day} onMouseEnter={() => setHover(i)}>
                    <rect className="hit" x={i * (bw + gap)} y={0} width={bw + gap} height={H} />
                    <path className="mark" d={bar(i * (bw + gap), H - h, bw, h)} fill={s.color} opacity={hover === null || hover === i ? 1 : 0.45} />
                  </g>
                );
              })}
            </svg>
          </div>
        );
      })}
      <div className="hstack small muted" style={{ justifyContent: "space-between" }}>
        <span>{data[0]?.day}</span><button className="pill sm" onClick={() => setTable(true)}>View as table</button><span>{data.at(-1)?.day}</span>
      </div>
    </div>
  );
}

// Bar with 4px rounded data-end, square at the baseline.
function bar(x: number, y: number, w: number, h: number) {
  if (h <= 0) return "";
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** Magnitude by category: single hue, labelled values (identity never colour-alone). */
export function HBars({ data, color = "var(--chart-1)", empty, labeller = titleCase }: { data: Record<string, number>; color?: string; empty: string; labeller?: (k: string) => string }) {
  const rows = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  if (!rows.length) return <div className="muted small" style={{ padding: "12px 0" }}>{empty}</div>;
  return (
    <div className="stack" style={{ gap: 10 }} role="list">
      {rows.map(([k, v], i) => (
        <div key={k} className="hbar" role="listitem" aria-label={`${labeller(k)}: ${v}`} title={`${labeller(k)}: ${v}`}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{labeller(k)}</span>
          <span className="track"><i style={{ width: `${(v / max) * 100}%`, background: color, animationDelay: `${i * 60}ms` }} /></span>
          <span className="mono" style={{ textAlign: "right" }}>{v}</span>
        </div>
      ))}
    </div>
  );
}
