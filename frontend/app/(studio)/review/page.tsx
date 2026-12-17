"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { PageHead, useSession } from "@/components/shell";
import { Empty, ErrorState, Loading, Modal, ReasonField, useToast } from "@/components/ui";
import { api, ApiError, useApi } from "@/lib/api";
import { plural, cameraLabel, carTitle, STATUS_LABEL } from "@/lib/format";
import type { CarListItem, ImageRec } from "@/lib/types";

export default function Review() {
  const { can } = useSession();
  const toast = useToast();
  const cars = useApi<CarListItem[]>("/api/cars", { every: 8000 });
  const loose = useApi<ImageRec[]>("/api/images?unassigned=true", { every: 5000 });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [assigning, setAssigning] = useState(false);
  const [preview, setPreview] = useState<ImageRec | null>(null);

  const pending = cars.data?.filter((c) => c.status !== "approved") ?? [];
  const byId = useMemo(() => Object.fromEntries((cars.data ?? []).map((c) => [c.id, c])), [cars.data]);
  const done = loose.data?.filter((i) => i.status === "done") ?? [];
  const groups = useMemo(() => {
    const g: Record<string, ImageRec[]> = {};
    for (const i of done) (g[i.suggested_car_id ?? "none"] ??= []).push(i);
    return Object.entries(g).sort(([a], [b]) => (a === "none" ? 1 : b === "none" ? -1 : 0));
  }, [done]);
  const problems = loose.data?.filter((i) => i.status === "failed" || i.status === "no_vehicle") ?? [];
  const working = loose.data?.filter((i) => i.status === "queued").length ?? 0;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast(ok); setSel(new Set()); loose.reload(); cars.reload(); } catch (e) { toast((e as ApiError).message, "error"); }
  };

  return (
    <>
      <PageHead title="Review" sub="Decide AI proposals, confirm car grouping, and approve reports.">
        {working > 0 && <span className="pill"><span className="pulse">●</span>&nbsp;{working} analysing</span>}
      </PageHead>

      <div className="grid g-review">
        <section data-testid="review-cars-pending" className="glass card rise">
          <div className="card-head"><h2>Cars to approve</h2><span className="chip warn">{pending.length}</span></div>
          {cars.error && !cars.data ? <ErrorState error={cars.error} retry={cars.reload} /> : !cars.data ? <Loading /> : !pending.length ? <Empty icon="check" title="All caught up" /> : (
            <div className="stack" style={{ gap: 10 }}>
              {pending.map((c, i) => (
                <Link key={c.id} href={`/cars/${c.id}`} className={`list-row ${i === 0 ? "dark" : ""}`}>
                  <div className="dot-ic">{c.cover_image_id ? <img src={`/api/images/${c.cover_image_id}/file?variant=thumb`} alt="" style={{ width: 42, height: 42, borderRadius: "50%", objectFit: "cover" }} /> : <Icon name="car" size={18} />}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="value" style={{ fontSize: 15 }}>{carTitle(c)}</div>
                    <div className="small" style={{ opacity: .75 }}>{c.plate_text ?? "No plate"} · {c.findings.proposed ? `${c.findings.proposed} proposals` : STATUS_LABEL[c.status]} · {plural(c.cameras.length, "view")}</div>
                  </div>
                  <Icon name="chevron-right" size={18} />
                </Link>
              ))}
            </div>
          )}
        </section>

        <section data-testid="review-unassigned-panel" className="glass card rise" style={{ ["--i" as string]: 1 }}>
          <div className="card-head">
            <h2>Unassigned photos</h2><span className="chip">{done.length}</span><div className="spacer" />
            {can("operator") && sel.size > 0 && <><span className="small muted">{sel.size} selected</span><button data-testid="review-assign-selected" className="pill sm accent" onClick={() => setAssigning(true)}><Icon name="car" size={15} />Assign…</button><button className="pill sm" onClick={() => setSel(new Set())}>Clear</button></>}
          </div>
          <div className="small muted" style={{ marginBottom: 14 }}>Photos without a confident plate read are never grouped automatically. Suggestions come from a near-matching plate or appearance similarity. Check them, then assign.</div>
          {loose.error && !loose.data ? <ErrorState error={loose.error} retry={loose.reload} /> : !loose.data ? <Loading /> : !done.length ? <Empty icon="layers" title="Nothing to sort">Every analysed photo belongs to a car.</Empty> : (
            <div className="stack" style={{ gap: 22 }}>
              {groups.map(([cid, imgs]) => {
                const car = byId[cid];
                return (
                  <div key={cid}>
                    <div className="hstack" style={{ marginBottom: 10 }}>
                      {car ? <><Icon name="sparkles" size={16} /><b>Possibly {carTitle(car)}</b><span className="mono small muted">{car.plate_text}</span></> : <><Icon name="image" size={16} /><b>No suggestion</b></>}
                      <span className="chip">{imgs.length}</span><div style={{ flex: 1 }} />
                      <button className="pill sm" onClick={() => setSel((s) => new Set([...s, ...imgs.map((i) => i.id)]))}>Select group</button>
                      {car && can("operator") && <button className="pill sm accent" onClick={() => run(() => api("/api/images/accept-suggestions", { body: { image_ids: imgs.map((i) => i.id), reason: "Group suggestion accepted after visual check" } }), `Added ${imgs.length} photos to ${carTitle(car)}`)}>Accept group</button>}
                    </div>
                    <div className="thumbs">
                      {imgs.map((im) => (
                        <div key={im.id} className={`thumb ${sel.has(im.id) ? "sel" : ""}`} role="checkbox" aria-checked={sel.has(im.id)} tabIndex={0} aria-label={`${im.name}, ${cameraLabel(im.camera)}`}
                          onClick={() => toggle(im.id)} onKeyDown={(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), toggle(im.id))} onDoubleClick={() => setPreview(im)}>
                          <img src={`/api/images/${im.id}/file?variant=thumb`} alt="" loading="lazy" />
                          <span className="tick">{sel.has(im.id) && <Icon name="check" size={14} />}</span>
                          <div className="cap"><span className="chip">{cameraLabel(im.camera)}</span>{im.suggestion_score ? <span className="chip">sim {im.suggestion_score.toFixed(2)}</span> : im.plate_text ? <span className="chip">plate {im.plate_text}?</span> : null}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
              <div className="small faint">Tip: double-click a photo to enlarge it.</div>
            </div>
          )}
          {problems.length > 0 && <>
            <hr className="divider" />
            <div className="card-head"><h3>Needs attention</h3><span className="chip critical">{problems.length}</span></div>
            <div className="stack" style={{ gap: 8 }}>
              {problems.map((im) => (
                <div key={im.id} className="list-row small">
                  <img src={`/api/images/${im.id}/file?variant=thumb`} alt="" style={{ width: 72, height: 44, objectFit: "cover", borderRadius: 8 }} />
                  <div style={{ flex: 1 }}><b>{im.name}</b><div className="muted">{im.status === "no_vehicle" ? "No vehicle detected in this frame" : im.error}</div></div>
                  {can("operator") && <button className="pill sm" onClick={() => run(() => api(`/api/images/${im.id}/retry`, { method: "POST" }), "Re-queued")}><Icon name="refresh" size={15} />Retry</button>}
                </div>
              ))}
            </div>
          </>}
        </section>
      </div>

      {assigning && <AssignModal ids={[...sel]} cars={cars.data ?? []} onClose={() => setAssigning(false)} onDone={(n) => { setAssigning(false); run(async () => n, n); }} />}
      {preview && <Modal wide title={preview.name} description={cameraLabel(preview.camera)} onClose={() => setPreview(null)}><img src={`/api/images/${preview.id}/file?variant=original`} alt={preview.name} style={{ width: "100%", borderRadius: 16 }} /></Modal>}
    </>
  );
}

function AssignModal({ ids, cars, onClose, onDone }: { ids: string[]; cars: CarListItem[]; onClose: () => void; onDone: (msg: string) => void }) {
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const submit = async () => {
    try {
      const r = await api<{ car_id: string; assigned: number }>("/api/images/assign-bulk", { body: { image_ids: ids, car_id: target === "new" ? null : target, reason } });
      onDone(`${r.assigned} photos assigned`);
    } catch (e) { setErr((e as ApiError).message); }
  };
  return (
    <Modal title={`Assign ${ids.length} photo(s)`} description="Only assign photos you have checked show the same physical vehicle." onClose={onClose}>
      <div className="stack">
        <label className="field"><span>Car</span>
          <select className="select" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Choose…</option><option value="new">+ New car</option>
            {cars.map((c) => <option key={c.id} value={c.id}>{c.plate_text ?? "no plate"} · {carTitle(c)} · {c.image_count} images</option>)}
          </select>
        </label>
        <ReasonField value={reason} onChange={setReason} placeholder="e.g. Same white SUV, same wheels, consecutive frames" />
        {err && <div className="error-text" role="alert">{err}</div>}
        <button className="pill accent" onClick={submit} disabled={!target || reason.trim().length < 3} style={{ justifyContent: "center" }}>Assign</button>
      </div>
    </Modal>
  );
}
