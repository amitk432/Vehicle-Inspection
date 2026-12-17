import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { ConsolidatedReportData } from "./aggregateResults";

export interface GeneratedCharts {
  overviewInfographicPng: string;
  telemetryInfographicPng: string;
  suiteChartPng: string;
  priorityChartPng: string;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180.0;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function arcPath(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const clamped = Math.min(359.9, Math.max(0.1, endAngle - startAngle));
  const [x1, y1] = polarToCartesian(cx, cy, r, startAngle + clamped);
  const [x2, y2] = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = clamped <= 180 ? "0" : "1";
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/**
 * Generates Studio v2.0 Dark Glass high-resolution PNG infographics via SVG + sharp
 * for seamless inline CID embedding in Gmail and direct viewing in HTML reports.
 */
export async function generateStaticCharts(data: ConsolidatedReportData, outDir: string): Promise<GeneratedCharts> {
  fs.mkdirSync(outDir, { recursive: true });

  // 1. Overview Infographic: Radial Donut + Risk Gates + G0-G4 Pipeline Stepper (1200 x 285)
  const pct = data.totals.passRatePct;
  const ringColor = data.totals.failed > 0 ? "#ec4647" : "#3fcf7f";
  const ringAngle = (pct / 100) * 360;
  const ringArc =
    pct >= 99.9
      ? `<circle cx="132" cy="148" r="68" fill="none" stroke="${ringColor}" stroke-width="14"/>`
      : pct > 0
        ? `<path d="${arcPath(132, 148, 68, 0, ringAngle)}" fill="none" stroke="${ringColor}" stroke-width="14" stroke-linecap="round"/>`
        : "";

  const prioCards = ["P0", "P1", "P2", "P3"]
    .map((p, idx) => {
      const st = data.byPriority[p] ?? { total: 0, passed: 0, failed: 0, skipped: 0 };
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 290 + col * 195;
      const y = 70 + row * 94;
      const accent = st.failed > 0 ? "#ec4647" : st.total > 0 ? "#3fcf7f" : "#64748b";
      const ratio = st.total > 0 ? Math.round((st.passed / st.total) * 145) : 0;
      return `
        <rect x="${x}" y="${y}" width="180" height="80" rx="14" fill="#251f1b" stroke="#473c35" stroke-width="1.2"/>
        <text x="${x + 14}" y="${y + 26}" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#f7f3ee">${p} Risk Gate</text>
        <text x="${x + 164}" y="${y + 26}" text-anchor="end" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${accent}">${st.passed}/${st.total}</text>
        <rect x="${x + 14}" y="${y + 42}" width="150" height="8" rx="4" fill="#14100e"/>
        <rect x="${x + 14}" y="${y + 42}" width="${ratio}" height="8" rx="4" fill="${accent}"/>
        <text x="${x + 14}" y="${y + 66}" font-family="Arial, sans-serif" font-size="11" fill="#b8afa6">${st.failed} failed · ${st.skipped} skipped</text>
      `;
    })
    .join("\n");

  const gates = [
    { id: "G0", label: "Eng. Gate", ok: data.qualityGate.softwareGatesPassed, sub: data.qualityGate.softwareGatesPassed ? "PASSED" : "FAIL" },
    { id: "G1", label: "Data", ok: false, sub: "PENDING" },
    { id: "G2", label: "Model", ok: false, sub: "EVAL-ONLY" },
    { id: "G3", label: "Pilot", ok: false, sub: "OPEN" },
    { id: "G4", label: "Prod", ok: false, sub: "BLOCKED" },
  ];
  const gateNodes = gates
    .map((g, i) => {
      const cx = 745 + i * 94;
      const cy = 148;
      const stroke = g.ok ? "#3fcf7f" : i === 0 ? "#ec4647" : "#f2a600";
      const fill = g.ok ? "rgba(63,207,127,0.16)" : i === 0 ? "rgba(236,70,71,0.16)" : "rgba(242,166,0,0.14)";
      const connector = i < gates.length - 1 ? `<line x1="${cx + 26}" y1="${cy}" x2="${cx + 68}" y2="${cy}" stroke="#4e433c" stroke-width="2" stroke-dasharray="4,3"/>` : "";
      return `
        ${connector}
        <circle cx="${cx}" cy="${cy}" r="25" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>
        <text x="${cx}" y="${cy + 5}" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#f7f3ee">${g.id}</text>
        <text x="${cx}" y="${cy + 44}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#e5ded8">${g.label}</text>
        <text x="${cx}" y="${cy + 60}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" fill="${stroke}">${g.sub}</text>
      `;
    })
    .join("\n");

  const overviewSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="280">
    <defs>
      <linearGradient id="bgGlass" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#221c18"/>
        <stop offset="100%" stop-color="#14100e"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="280" rx="18" fill="url(#bgGlass)" stroke="#473c35" stroke-width="1.5"/>
    <text x="26" y="34" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#f2c26b">RELEASE QUALITY PULSE &amp; RISK GATE TELEMETRY</text>
    <!-- Radial Donut -->
    <rect x="24" y="54" width="236" height="202" rx="16" fill="#1b1613" stroke="#3c322c"/>
    <circle cx="132" cy="148" r="68" fill="none" stroke="#2c241f" stroke-width="14"/>
    ${ringArc}
    <text x="132" y="146" text-anchor="middle" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#f7f3ee">${pct}%</text>
    <text x="132" y="168" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#b8afa6">${data.totals.passed} / ${data.totals.discovered} Passed</text>
    <!-- Priority Cards -->
    ${prioCards}
    <!-- Gate Stepper -->
    <rect x="692" y="54" width="484" height="202" rx="16" fill="#1b1613" stroke="#3c322c"/>
    <text x="712" y="84" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#f7f3ee">Official Gate Progression (G0–G4)</text>
    <text x="712" y="102" font-family="Arial, sans-serif" font-size="11" fill="#a89e95">Software Verification (G0) vs Commercial &amp; Pilot Gates (G1–G4)</text>
    ${gateNodes}
  </svg>`;

  const overviewInfographicPng = path.join(outDir, "overview_infographic.png");
  await sharp(Buffer.from(overviewSvg)).png().toFile(overviewInfographicPng);

  // 2. Telemetry Infographic: Read-API P50/P95/P99 Bars vs 500ms + Safety Scorecard (1200 x 270)
  const perfItems = data.performance?.results ?? [];
  const maxLat = Math.max(80, ...perfItems.map((r) => r.latencyP99Ms ?? r.latencyP95Ms));
  const perfBars = perfItems.length
    ? perfItems
        .slice(0, 4)
        .map((r, i) => {
          const y = 92 + i * 42;
          const barW = Math.max(10, Math.round((r.latencyP95Ms / maxLat) * 205));
          const color = r.latencyP95Ms <= 100 ? "#3fcf7f" : r.latencyP95Ms <= 500 ? "#f2a600" : "#ec4647";
          return `
            <text x="42" y="${y + 15}" font-family="monospace" font-size="12" fill="#e5ded8">${escapeXml(r.endpoint)}</text>
            <rect x="168" y="${y + 2}" width="205" height="14" rx="7" fill="#14100e" stroke="#3a302b"/>
            <rect x="168" y="${y + 2}" width="${barW}" height="14" rx="7" fill="${color}"/>
            <text x="388" y="${y + 14}" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${color}">P95 ${r.latencyP95Ms}ms</text>
            <text x="564" y="${y + 14}" text-anchor="end" font-family="Arial, sans-serif" font-size="11.5" fill="#b8afa6">${Math.round(r.requestsPerSecMean)} RPS</text>
          `;
        })
        .join("\n")
    : `<text x="42" y="140" font-family="Arial, sans-serif" font-size="13" fill="#a89e95">No read-API benchmark metrics present in this run.</text>`;

  const domains = [
    ["Privacy P0", "privacy"],
    ["Evidence P0", "evidence_integrity"],
    ["Approval P0", "approval"],
    ["Security", "security"],
    ["AI / ONNX", "ai"],
    ["Database", "database"],
    ["E2E Journeys", "e2e"],
    ["Image CV", "image_processing"],
  ] as const;

  const scoreBars = domains
    .map(([label, tag], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const st = data.bySuite[tag] ?? { total: 0, passed: 0, failed: 0 };
      const x = 626 + col * 276;
      const y = 84 + row * 44;
      const color = st.failed > 0 ? "#ec4647" : st.total > 0 ? "#3fcf7f" : "#64748b";
      const bar = st.total > 0 ? Math.round((st.passed / st.total) * 238) : 0;
      return `
        <text x="${x}" y="${y}" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#f7f3ee">${label}</text>
        <text x="${x + 238}" y="${y}" text-anchor="end" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${color}">${st.passed}/${st.total}</text>
        <rect x="${x}" y="${y + 8}" width="238" height="8" rx="4" fill="#14100e"/>
        <rect x="${x}" y="${y + 8}" width="${bar}" height="8" rx="4" fill="${color}"/>
      `;
    })
    .join("\n");

  const telemetrySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="270">
    <defs>
      <linearGradient id="bgTel" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#221c18"/>
        <stop offset="100%" stop-color="#14100e"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="270" rx="18" fill="url(#bgTel)" stroke="#473c35" stroke-width="1.5"/>
    <rect x="24" y="24" width="560" height="222" rx="16" fill="#1b1613" stroke="#3c322c"/>
    <text x="42" y="52" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#6f8fce">AUTOCANNON READ-API LATENCY VS 500ms TARGET</text>
    <text x="42" y="70" font-family="Arial, sans-serif" font-size="11" fill="#a89e95">Local Apple Silicon M2 dev measurement (6 concurrent connections)</text>
    ${perfBars}
    <rect x="604" y="24" width="572" height="222" rx="16" fill="#1b1613" stroke="#3c322c"/>
    <text x="626" y="52" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#f2c26b">CRITICAL PILLAR SCORECARD</text>
    ${scoreBars}
  </svg>`;

  const telemetryInfographicPng = path.join(outDir, "telemetry_infographic.png");
  await sharp(Buffer.from(telemetrySvg)).png().toFile(telemetryInfographicPng);

  // 3. Two-Column Module Breakdown Infographic (1200px wide) — Pass Health Bar + Count + Duration
  const modEntries = Object.entries(data.byModule).sort((a, b) => a[0].localeCompare(b[0]));
  const rowsPerCol = Math.max(1, Math.ceil(modEntries.length / 2));
  const modH = Math.max(220, 82 + rowsPerCol * 30);

  const modBars = modEntries
    .map(([name, counts], idx) => {
      const col = idx < rowsPerCol ? 0 : 1;
      const row = col === 0 ? idx : idx - rowsPerCol;
      const baseX = col === 0 ? 32 : 616;
      const y = 62 + row * 30;
      const trackW = 215;
      const passW = counts.total > 0 ? Math.round((counts.passed / counts.total) * trackW) : 0;
      const failW = counts.total > 0 ? Math.round((counts.failed / counts.total) * trackW) : 0;
      const durTxt = counts.durationMs !== undefined ? `${(counts.durationMs / 1000).toFixed(1)}s` : "—";
      const countColor = counts.failed > 0 ? "#ec4647" : "#3fcf7f";
      return `
        <text x="${baseX}" y="${y + 14}" font-family="Arial, sans-serif" font-size="12" fill="#f7f3ee">${escapeXml(name.slice(0, 20))}</text>
        <rect x="${baseX + 165}" y="${y + 2}" width="${trackW}" height="12" rx="6" fill="#14100e" stroke="#332a25"/>
        <rect x="${baseX + 165}" y="${y + 2}" width="${passW}" height="12" rx="6" fill="#3fcf7f"/>
        ${failW > 0 ? `<rect x="${baseX + 165 + passW}" y="${y + 2}" width="${failW}" height="12" rx="4" fill="#ec4647"/>` : ""}
        <text x="${baseX + 462}" y="${y + 14}" text-anchor="end" font-family="monospace" font-size="12" font-weight="bold" fill="${countColor}">${counts.passed}/${counts.total}</text>
        <text x="${baseX + 546}" y="${y + 14}" text-anchor="end" font-family="monospace" font-size="11.5" fill="#a89e95">${durTxt}</text>
      `;
    })
    .join("\n");

  const suiteSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${modH}">
    <rect width="1200" height="${modH}" rx="18" fill="#191412" stroke="#473c35" stroke-width="1.5"/>
    <text x="32" y="34" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#f2c26b">MODULE PASS HEALTH, COVERAGE &amp; DURATION (${modEntries.length} MODULES)</text>
    ${modBars}
  </svg>`;

  const suiteChartPng = path.join(outDir, "suite_breakdown.png");
  await sharp(Buffer.from(suiteSvg)).png().toFile(suiteChartPng);

  // Keep alias file priority_breakdown.png pointing to overview for any downstream caller compatibility
  const priorityChartPng = overviewInfographicPng;

  return { overviewInfographicPng, telemetryInfographicPng, suiteChartPng, priorityChartPng };
}
