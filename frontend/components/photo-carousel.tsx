"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { Modal } from "./ui";
import { cameraLabel } from "@/lib/format";
import type { ImageRec } from "@/lib/types";

/** Full-size photo carousel: ← → keys, thumbnail strip, and a hand-off to the annotator. */
export function PhotoCarousel({ images, start, findingsOn, onAnnotate, onClose }: {
  images: ImageRec[]; start: string; findingsOn: (id: string) => number; onAnnotate: (im: ImageRec) => void; onClose: () => void;
}) {
  const [i, setI] = useState(Math.max(0, images.findIndex((x) => x.id === start)));
  const strip = useRef<HTMLDivElement>(null);
  const im = images[i];
  const go = (d: number) => setI((k) => (k + d + images.length) % images.length);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest("input, textarea, select")) return;
      if (e.key === "ArrowRight") setI((idx) => (idx + 1) % images.length);
      else if (e.key === "ArrowLeft") setI((idx) => (idx - 1 + images.length) % images.length);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [images.length]);
  useEffect(() => { strip.current?.children[i]?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" }); }, [i]);
  if (!im) return null;
  const n = findingsOn(im.id);
  return (
    <Modal wide title={`${cameraLabel(im.camera)} · ${im.name}`} description={`${i + 1} of ${images.length} · ← → to move`} onClose={onClose}>
      <div style={{ position: "relative", borderRadius: 16, overflow: "hidden", background: "#000", aspectRatio: "16 / 9" }}>
        <img key={im.id} src={`/api/images/${im.id}/file?variant=original`} alt={`${cameraLabel(im.camera)} photo ${im.name}`} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
        <button className="icon-btn" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} onClick={() => go(-1)} aria-label="Previous photo"><Icon name="arrow-left" /></button>
        <button className="icon-btn" style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%) scaleX(-1)" }} onClick={() => go(1)} aria-label="Next photo"><Icon name="arrow-left" /></button>
      </div>
      <div className="hstack wrap" style={{ gap: 8, margin: "12px 0" }}>
        {(im.group_size ?? 1) > 1 && <span className="chip">{im.group_size} similar frames, analysed once</span>}
        {n > 0 && <span className="chip warn">{n} finding{n > 1 ? "s" : ""}</span>}
        <div style={{ flex: 1 }} />
        <button className="pill sm accent" onClick={() => onAnnotate(im)}><Icon name="eye" size={15} />Open to mark imperfections</button>
      </div>
      <div ref={strip} className="hstack" style={{ gap: 8, overflowX: "auto", paddingBottom: 6 }}>
        {images.map((x, k) => (
          <button key={x.id} onClick={() => setI(k)} aria-label={`Show ${x.name}`} aria-current={k === i}
            style={{ flex: "0 0 112px", height: 64, padding: 0, borderRadius: 10, overflow: "hidden", border: k === i ? "2px solid var(--amber)" : "2px solid transparent", opacity: k === i ? 1 : 0.7, cursor: "pointer", background: "#000" }}>
            <img src={`/api/images/${x.id}/file?variant=thumb`} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
          </button>
        ))}
      </div>
    </Modal>
  );
}
