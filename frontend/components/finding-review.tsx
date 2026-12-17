"use client";

import { useEffect, useState } from "react";
import { Icon } from "./icons";
import { Modal } from "./ui";
import { cameraLabel, SEVERITY_TONE, titleCase } from "@/lib/format";
import type { Finding, ImageRec } from "@/lib/types";

/** A model proposal the second-look check called something other than damage. */
export const isFiltered = (f: Finding) => f.status === "proposed" && !!f.screen && f.screen !== "damage" && f.screen !== "unclear";

export const SCREEN_LABEL: Record<string, string> = {
  reflection: "reflection", shadow: "shadow", badge_or_decal: "badge or decal", panel_gap_or_design_line: "panel gap or body line",
  trim_handle_or_light: "trim, handle or lamp", dirt_or_water: "dirt or water", background: "background", unclear: "unclear", damage: "looks like damage",
};

export function origin(f: Finding) {
  return f.origin === "nim" ? `NIM ${f.model_ref?.replace("nvidia-nim:", "") ?? ""}` : f.origin === "local" ? `Local model · score ${f.score?.toFixed(2)} (uncalibrated)` : "Inspector";
}

/** Zoomed view of the box with 1.5x its size of context around it; percentages keep it responsive. */
function Zoom({ image, box }: { image: ImageRec; box: number[] }) {
  const W = image.quality?.width ?? 1920, H = image.quality?.height ?? 1080;
  const [x1, y1, x2, y2] = box;
  const ar = 16 / 10;
  let rw = Math.max(360, (x2 - x1) * 4, (y2 - y1) * 4 * ar);
  rw = Math.min(rw, W, H * ar);
  const rh = rw / ar;
  const rx = Math.min(Math.max(0, (x1 + x2) / 2 - rw / 2), W - rw), ry = Math.min(Math.max(0, (y1 + y2) / 2 - rh / 2), H - rh);
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <div style={{ position: "relative", aspectRatio: `${ar}`, overflow: "hidden", borderRadius: 16, background: "#000" }}>
      <img src={`/api/images/${image.id}/file?variant=original`} alt="" style={{ position: "absolute", maxWidth: "none", width: pct(W, rw), left: pct(-rx, rw), top: pct(-ry, rh) }} />
      <div style={{ position: "absolute", left: pct(x1 - rx, rw), top: pct(y1 - ry, rh), width: pct(x2 - x1, rw), height: pct(y2 - y1, rh), border: "2px solid #ff4d4f", borderRadius: 4, boxShadow: "0 0 0 9999px rgba(0,0,0,.25)" }} />
    </div>
  );
}

function Frame({ image, box }: { image: ImageRec; box: number[] | null }) {
  const W = image.quality?.width ?? 1920, H = image.quality?.height ?? 1080;
  return (
    <div style={{ position: "relative", borderRadius: 12, overflow: "hidden" }}>
      <img src={`/api/images/${image.id}/file?variant=thumb`} alt={`${cameraLabel(image.camera)} photo`} style={{ width: "100%", display: "block" }} />
      {box && <div style={{ position: "absolute", left: `${(box[0] / W) * 100}%`, top: `${(box[1] / H) * 100}%`, width: `${((box[2] - box[0]) / W) * 100}%`, height: `${((box[3] - box[1]) / H) * 100}%`, border: "2px solid #ff4d4f" }} />}
    </div>
  );
}

export function FindingReview({ items, start, images, canDecide, onDecide, onClose, onOpenPhoto }: {
  items: Finding[]; start: string; images: ImageRec[]; canDecide: boolean;
  onDecide: (f: Finding, status: "confirmed" | "rejected") => Promise<void>; onClose: () => void; onOpenPhoto: (im: ImageRec) => void;
}) {
  const [i, setI] = useState(Math.max(0, items.findIndex((f) => f.id === start)));
  const [busy, setBusy] = useState(false);
  const f = items[Math.min(i, items.length - 1)];
  const image = f && images.find((im) => im.id === f.image_id);
  const go = (d: number) => setI((k) => Math.min(items.length - 1, Math.max(0, k + d)));
  const decide = async (status: "confirmed" | "rejected") => {
    if (!f || busy || f.status !== "proposed") return;
    setBusy(true);
    try { await onDecide(f, status); go(1); } finally { setBusy(false); }
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1);
      else if (canDecide && e.key.toLowerCase() === "c") decide("confirmed"); else if (canDecide && e.key.toLowerCase() === "r") decide("rejected");
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });
  if (!f) return null;
  return (
    <Modal wide title={`${titleCase(f.kind)} · ${i + 1} of ${items.length}`} description="← → to move, C to confirm, R to reject. Decisions are audited." onClose={onClose}>
      <div className="review-grid">
        <div className="stack" style={{ gap: 10 }}>
          {image && f.box ? <Zoom image={image} box={f.box} /> : image ? <Frame image={image} box={null} /> : <div className="state">No photo for this finding.</div>}
        </div>
        <div className="stack" style={{ gap: 12 }}>
          <div className="hstack wrap" style={{ gap: 6 }}>
            <span className={`chip ${SEVERITY_TONE[f.severity]}`}>{f.severity}</span>
            <span className={`chip ${f.status === "confirmed" ? "ok" : f.status === "rejected" ? "" : "info"}`}>{f.status === "proposed" ? "proposal" : f.status}</span>
            {isFiltered(f) && <span className="chip warn">AI check: {SCREEN_LABEL[f.screen!]}</span>}
            {f.screen === "damage" && <span className="chip ok">AI check: looks like damage</span>}
          </div>
          <div className="small">
            <div><b>Where</b> · {f.panel !== "unspecified" ? titleCase(f.panel) : `${cameraLabel(image?.camera ?? null)} photo (panel not set)`}</div>
            <div><b>Source</b> · {origin(f)}</div>
            {f.note && <div style={{ marginTop: 6 }}>{f.note}</div>}
            {f.screen_note && <div className="muted" style={{ marginTop: 6 }}>Second look: {f.screen_note}</div>}
          </div>
          {image && <Frame image={image} box={f.box} />}
          <div className="hstack wrap" style={{ gap: 8 }}>
            {canDecide && f.status === "proposed" && <>
              <button data-testid="finding-confirm-btn" className="pill accent" disabled={busy} onClick={() => decide("confirmed")}><Icon name="check" size={16} />Confirm</button>
              <button data-testid="finding-reject-btn" className="pill" disabled={busy} onClick={() => decide("rejected")}><Icon name="x" size={16} />Reject</button>
            </>}
            {image && <button className="pill" onClick={() => onOpenPhoto(image)}><Icon name="eye" size={16} />Full photo</button>}
          </div>
          <div className="hstack" style={{ gap: 8, marginTop: "auto" }}>
            <button data-testid="finding-prev-btn" className="pill sm" disabled={i === 0} onClick={() => go(-1)} aria-label="Previous"><Icon name="arrow-left" size={15} />Prev</button>
            <div style={{ flex: 1 }} />
            <button data-testid="finding-next-btn" className="pill sm" disabled={i >= items.length - 1} onClick={() => go(1)} aria-label="Next">Next<Icon name="arrow-left" size={15} style={{ transform: "scaleX(-1)" }} /></button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
