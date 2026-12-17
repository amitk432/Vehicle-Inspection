"use client";

import { useRef, useState } from "react";
import { cameraLabel, titleCase, CAMERA_PANEL } from "@/lib/format";
import type { Finding, FindingKind, ImageRec, Severity } from "@/lib/types";
import { Icon } from "./icons";

const KINDS: FindingKind[] = ["scratch", "dent", "paint_fade", "chip", "crack", "scuff", "rust", "misalignment", "other"];
const SEVS: Severity[] = ["minor", "moderate", "severe"];
const SEV_STROKE: Record<string, string> = { minor: "#f2a600", moderate: "#f47230", severe: "#ec4647" };

// Suggest a panel from the camera position (the inspector can change it).

export type NewFinding = { image_id: string; kind: FindingKind; severity: Severity; panel: string; box: number[] | null; note: string };

export function Annotator({ image, findings, panels, canEdit, onSave, showPlates = true }: {
  image: ImageRec; findings: Finding[]; panels: string[]; canEdit: boolean; onSave: (f: NewFinding) => Promise<void>; showPlates?: boolean;
}) {
  const W = image.quality?.width ?? 1920, H = image.quality?.height ?? 1080;
  const svg = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState<number[] | null>(null);
  const [drag, setDrag] = useState<number[] | null>(null);
  const [form, setForm] = useState({ kind: "scratch" as FindingKind, severity: "minor" as Severity, panel: CAMERA_PANEL[image.camera ?? ""] ?? "unspecified", note: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const toSrc = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * W), Math.round(((e.clientY - r.top) / r.height) * H)].map((v, i) => Math.max(0, Math.min(i ? H : W, v)));
  };
  const norm = (b: number[]) => [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
  const current = drag ? norm(drag) : box;

  const save = async () => {
    setBusy(true); setErr("");
    try {
      await onSave({ image_id: image.id, ...form, box: box && box[2] - box[0] > 2 && box[3] - box[1] > 2 ? box : null });
      setBox(null); setForm((f) => ({ ...f, note: "" }));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const setCoord = (i: number, v: string) => { const b = [...(box ?? [0, 0, 0, 0])]; b[i] = Math.max(0, Math.min(i % 2 ? H : W, Number(v) || 0)); setBox(b); };

  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0, 2.2fr) minmax(260px, 1fr)", gap: 20 }}>
      <div>
        <div className="annot">
          <img src={`/api/images/${image.id}/file?variant=original`} alt={`${cameraLabel(image.camera)} photo ${image.name}`} draggable={false} />
          <svg data-testid="annotator-svg" ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Annotation layer. Drag to draw a box around an imperfection."
            onPointerDown={(e) => { if (!canEdit) return; (e.target as Element).setPointerCapture?.(e.pointerId); const p = toSrc(e); setDrag([...p, ...p]); }}
            onPointerMove={(e) => drag && setDrag([drag[0], drag[1], ...toSrc(e)])}
            onPointerUp={() => { if (drag) { setBox(norm(drag)); setDrag(null); } }}
            style={{ cursor: canEdit ? "crosshair" : "default" }}>
            {image.vehicle_box && <rect x={image.vehicle_box[0]} y={image.vehicle_box[1]} width={image.vehicle_box[2] - image.vehicle_box[0]} height={image.vehicle_box[3] - image.vehicle_box[1]} fill="none" stroke="#7fb2ff" strokeWidth={3} strokeDasharray="14 10" />}
            {showPlates && image.plates?.map((p, i) => <rect key={i} x={p[0]} y={p[1]} width={p[2] - p[0]} height={p[3] - p[1]} fill="rgba(63,207,127,.15)" stroke="#3fcf7f" strokeWidth={3} />)}
            {findings.filter((f) => f.box && f.status !== "rejected").map((f) => (
              <g key={f.id}>
                <rect x={f.box![0]} y={f.box![1]} width={f.box![2] - f.box![0]} height={f.box![3] - f.box![1]} fill="none" stroke={SEV_STROKE[f.severity]} strokeWidth={4} strokeDasharray={f.status === "proposed" ? "10 8" : undefined} />
                <text x={f.box![0]} y={Math.max(24, f.box![1] - 8)} fill="#fff" fontSize={26} fontWeight={700} stroke="#000" strokeWidth={4} paintOrder="stroke">{titleCase(f.kind)}{f.status === "proposed" ? " ?" : ""}</text>
              </g>
            ))}
            {current && <rect x={current[0]} y={current[1]} width={current[2] - current[0]} height={current[3] - current[1]} fill="rgba(242,134,43,.18)" stroke="#f2862b" strokeWidth={4} />}
          </svg>
        </div>
        <div className="hstack wrap small muted" style={{ marginTop: 10, gap: 12 }}>
          <span className="hstack" style={{ gap: 6 }}><i className="swatch" style={{ background: "#7fb2ff" }} />booth vehicle {image.vehicle_score ? `(${Math.round(image.vehicle_score * 100)}%)` : ""}</span>
          <span className="hstack" style={{ gap: 6 }}><i className="swatch" style={{ background: "#3fcf7f" }} />plates ({image.plates?.length ?? 0})</span>
          {image.other_vehicles ? <span>{image.other_vehicles} background vehicle(s) ignored</span> : null}
          <span className="mono">{image.name} · {W}×{H}</span>
        </div>
      </div>
      <div className="stack">
        {!canEdit ? <div className="banner info small"><Icon name="lock" size={16} />Inspector role required to add findings.</div> : (
          <>
            <div className="label">{box ? "Box drawn: describe it" : "Drag on the photo to draw a box (optional), or type coordinates."}</div>
            <div className="grid" style={{ gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
              {["x1", "y1", "x2", "y2"].map((k, i) => <label key={k} className="field"><span className="tiny">{k}</span><input className="input mono" style={{ height: 38, padding: "0 8px" }} type="number" min={0} max={i % 2 ? H : W} value={box?.[i] ?? ""} onChange={(e) => setCoord(i, e.target.value)} /></label>)}
            </div>
            <label className="field"><span>Type</span><select className="select" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as FindingKind })}>{KINDS.map((k) => <option key={k} value={k}>{titleCase(k)}</option>)}</select></label>
            <div className="field"><span>Severity</span>
              <div className="hstack" role="radiogroup" aria-label="Severity">{SEVS.map((s) => <button key={s} type="button" role="radio" aria-checked={form.severity === s} className={`pill sm ${form.severity === s ? "active" : ""}`} onClick={() => setForm({ ...form, severity: s })}><i className="swatch" style={{ background: SEV_STROKE[s], borderColor: "transparent" }} />{titleCase(s)}</button>)}</div>
            </div>
            <label className="field"><span>Panel</span><select className="select" value={form.panel} onChange={(e) => setForm({ ...form, panel: e.target.value })}>{panels.map((p) => <option key={p} value={p}>{titleCase(p)}</option>)}</select></label>
            <label className="field"><span>Note</span><textarea className="textarea" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={1000} placeholder="What you see, e.g. 5 cm hairline scratch below the handle" /></label>
            {err && <div className="error-text" role="alert">{err}</div>}
            <div className="hstack">
              <button data-testid="annotator-add-finding-btn" className="pill accent" onClick={save} disabled={busy}><Icon name="check" size={18} />{busy ? "Saving…" : "Add finding"}</button>
              {box && <button data-testid="annotator-clear-box-btn" className="pill sm" onClick={() => setBox(null)}>Clear box</button>}
            </div>
            <div className="small faint">Manual findings are recorded as human-origin and confirmed. They carry no AI confidence. Sizes are not measured.</div>
          </>
        )}
      </div>
    </div>
  );
}
