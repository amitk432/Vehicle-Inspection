"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { Annotator, type NewFinding } from "@/components/annotator";
import { Car3D } from "@/components/car3d";
import { Icon } from "@/components/icons";
import { PageHead, useSession } from "@/components/shell";
import { PhotoCarousel } from "@/components/photo-carousel";
import { FindingReview, isFiltered, SCREEN_LABEL } from "@/components/finding-review";
import { Empty, ErrorState, Loading, Modal, ReasonField, Skeleton, useToast } from "@/components/ui";
import { api, ApiError, useApi } from "@/lib/api";
import { bodyLabel, CAMERA_PANEL, cameraLabel, carTitle, paintFor, PAINT, SEVERITY_TONE, shortDate, STATUS_LABEL, plural, timeAgo, titleCase } from "@/lib/format";
import type { BodyType, CarDetail, CarListItem, CatalogEntry, Dims, Finding, ImageRec, NimSettings } from "@/lib/types";

const BODIES: BodyType[] = ["suv", "sedan", "hatchback", "mpv", "pickup", "coupe"];
const DEFAULT_DIMS: Dims = { length: 4600, width: 1860, height: 1690, wheelbase: 2750 };

export default function CarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const toast = useToast();
  const { data: car, error, reload, setData } = useApi<CarDetail>(`/api/cars/${id}`, { every: 6000 });
  const { data: nim } = useApi<NimSettings>("/api/settings/nim");
  const [selected, setSelected] = useState<string | null>(null);
  const [openImage, setOpenImage] = useState<ImageRec | null>(null);
  const [camFilter, setCamFilter] = useState<string | null>(null);
  const [modal, setModal] = useState<null | "identity" | "approve" | "merge" | "nim">(null);
  const [dims, setDims] = useState<Dims | null>(null);
  const [review, setReview] = useState<{ list: Finding[]; start: string } | null>(null);
  const [carousel, setCarousel] = useState<string | null>(null);

  useEffect(() => { if (car && !dims) setDims(car.dims ?? DEFAULT_DIMS); }, [car, dims]);
  // Model proposals carry no panel; pin them on the side their photo's camera sees (display only).
  const pins = useMemo(() => car?.findings.filter((f) => !isFiltered(f)).map((f) => {
    if (f.panel !== "unspecified" || !f.image_id) return f;
    const cam = car.images.find((i) => i.id === f.image_id)?.camera;
    return { ...f, panel: CAMERA_PANEL[cam ?? ""] ?? "unspecified" };
  }) ?? [], [car]);
  const cameras = useMemo(() => [...new Set(car?.images.map((i) => i.camera).filter(Boolean) as string[])], [car]);

  if (error && !car) return <div className="glass card"><ErrorState error={error} retry={reload} /></div>;
  if (!car || !dims) return <><Skeleton h={60} w={420} /><div className="grid g-car" style={{ marginTop: 22 }}><Skeleton h={520} /><Skeleton h={520} /><Skeleton h={520} /></div></>;

  const proposed = car.findings.filter((f) => f.status === "proposed");
  const confirmed = car.findings.filter((f) => f.status === "confirmed");
  const rejected = car.findings.filter((f) => f.status === "rejected");
  const busyJobs = car.jobs.filter((j) => j.status === "queued" || j.status === "running");
  const filtered = proposed.filter(isFiltered);
  const toReview = proposed.filter((f) => !isFiltered(f)).sort((a, b) => a.kind.localeCompare(b.kind) || (b.score ?? 0) - (a.score ?? 0));
  const unscreened = proposed.filter((f) => f.origin !== "human" && f.box && !f.screen);
  const screening = busyJobs.some((j) => j.kind === "screen_findings");
  const where = (f: Finding) => f.panel !== "unspecified" ? titleCase(f.panel) : `${cameraLabel(car.images.find((i) => i.id === f.image_id)?.camera ?? null)} photo`;
  const bodyType = (car.body_type ?? "suv") as BodyType;
  const dimsDirty = JSON.stringify(dims) !== JSON.stringify(car.dims ?? DEFAULT_DIMS);
  // Duplicates and near-identical burst frames collapse to the sharpest frame of each group; every copy stays stored.
  const files = car.images.filter((i, k, all) => all.findIndex((j) => j.sha256 === i.sha256) === k);
  const scenes = car.images.filter((i) => !i.group || i.group === i.id);
  const images = camFilter ? scenes.filter((i) => i.camera === camFilter) : scenes;
  const findingsOn = (id: string) => car.findings.filter((f) => f.image_id === id && f.status !== "rejected").length;
  const decideMany = async (fs: Finding[], status: "confirmed" | "rejected") => {
    if (!confirm(`${status === "confirmed" ? "Confirm" : "Reject"} ${fs.length} proposal${fs.length > 1 ? "s" : ""}?`)) return;
    await act(async () => { for (const f of fs) await api(`/api/findings/${f.id}`, { method: "PATCH", body: { status, reason: `Bulk ${status === "confirmed" ? "confirmed" : "rejected"} on photo review` } }); },
      `${fs.length} proposal${fs.length > 1 ? "s" : ""} ${status}`);
  };

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast(ok); await reload(); } catch (e) { toast((e as ApiError).message, "error"); if ((e as ApiError).status === 409) reload(); }
  };
  const decide = (f: Finding, status: "confirmed" | "rejected") =>
    act(() => api(`/api/findings/${f.id}`, { method: "PATCH", body: { status, reason: status === "confirmed" ? "Confirmed on photo review" : "Rejected on photo review: not a real imperfection" } }), status === "confirmed" ? "Finding confirmed" : "Finding rejected");
  const addFinding = async (f: NewFinding) => {
    await api(`/api/cars/${car.id}/findings`, { body: f });
    toast("Finding added");
    reload();
  };

  return (
    <>
      <PageHead back="/cars" title={carTitle(car)} sub={<span className="hstack wrap" style={{ gap: 8, padding: "3px 6px 3px 10px", borderRadius: 999, background: "var(--glass-strong)", backdropFilter: "blur(10px)", width: "fit-content" }}>
        <span className="mono">{car.plate_text ?? "Plate not read"}</span>
        <span className={`chip ${car.status === "approved" ? "ok" : car.status === "amended" ? "info" : "warn"}`}>{STATUS_LABEL[car.status]}</span>
        {car.outcome && <span className={`chip ${car.outcome === "damage_found" ? "critical" : car.outcome === "incomplete" ? "info" : "ok"}`}>{titleCase(car.outcome)}</span>}
        {busyJobs.length > 0 && <span className="chip info pulse">{busyJobs.map((j) => titleCase(j.kind)).join(", ")} running</span>}
      </span>}>
        <button data-testid="car-local-scan-btn" className="pill" onClick={() => act(() => api(`/api/cars/${car.id}/damage-scan`, { method: "POST" }), "Local damage scan started")} disabled={!can("inspector")} title="Run the local damage model on every photo of this car"><Icon name="cpu" size={18} />Local scan</button>
        <button data-testid="car-nim-scan-btn" className="pill" onClick={() => setModal("nim")} disabled={!can("inspector")}><Icon name="sparkles" size={18} />NIM scan</button>
        <button data-testid="car-merge-btn" className="pill" onClick={() => setModal("merge")} disabled={!can("inspector")}><Icon name="merge" size={18} />Merge</button>
        <button data-testid="car-approve-btn" className="pill accent" onClick={() => setModal("approve")} disabled={!can("inspector")}><Icon name="shield" size={18} />Approve</button>
      </PageHead>

      <div className="grid g-car">
        {/* ---------- Left: identity + dimensions ---------- */}
        <div className="stack" style={{ gap: 22 }}>
          <section className="glass card rise">
            <div className="hstack" style={{ gap: 14, marginBottom: 18, alignItems: "center" }}>
              <div className="avatar xl" style={{ width: 60, height: 60, fontSize: 22, flexShrink: 0, background: `radial-gradient(circle at 30% 25%, rgba(255,255,255,.55), ${paintFor(car)} 65%)` }} aria-hidden="true">
                <Icon name="car" size={28} style={{ color: car.colour_name === "White" || car.colour_name === "Silver" ? "#2a2320" : "#fff" }} />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 20, fontWeight: 600, lineHeight: 1.2 }}>{carTitle(car)}</div>
                <div className="muted small">{bodyLabel(car.body_type)} · {car.colour_name ?? "colour unknown"}{car.colour_source === "estimate" ? " (est.)" : ""}</div>
              </div>
              {can("inspector") && <button data-testid="car-edit-identity-btn" className="icon-btn sm" onClick={() => setModal("identity")} aria-label="Edit identity"><Icon name="more" size={18} /></button>}
            </div>
            <div className="stack" style={{ gap: 10 }}>
              <InfoRow icon="hash" label="Plate" value={car.plate_text ?? "Not read"} note={car.plate_source === "human" ? "set by inspector" : car.plate_source === "ocr" ? "read from photo" : undefined} />
              <InfoRow icon="sparkles" label="Identity source" value={car.identity_source === "siglip" ? "Local SigLIP ranking" : car.identity_source === "nim" ? "NIM proposal" : car.identity_source === "human" ? "Inspector" : "Pending"}
                note={car.identity_source === "siglip" ? `similarity ${car.identity_score?.toFixed(3)} · uncalibrated` : car.identity_source !== "human" ? "confirm before approval" : undefined} />
              <InfoRow icon="calendar" label="First seen" value={shortDate(car.created_at)} note={`updated ${timeAgo(car.updated_at)}`} />
            </div>
            {car.model_candidates.length > 0 && <>
              <div className="label" style={{ margin: "16px 0 8px" }}>Candidates</div>
              <div className="stack" style={{ gap: 6 }}>
                {car.model_candidates.slice(0, 6).map((c, i) => (
                  <button key={i} className="list-row small" style={{ padding: "8px 12px", cursor: can("inspector") ? "pointer" : "default", textAlign: "left" }} disabled={!can("inspector") || !c.make}
                    onClick={() => act(() => api(`/api/cars/${car.id}`, { method: "PATCH", body: { version: car.version, reason: `Selected ${c.source} candidate`, make: c.make, model: c.model, ...(c.body_type && BODIES.includes(c.body_type as BodyType) ? { body_type: c.body_type } : {}) } }), "Identity updated")}>
                    <span className={`chip ${c.source === "nim" ? "info" : ""}`}>{c.source === "nim" ? "NIM" : "SigLIP"}</span>
                    <span style={{ flex: 1 }}>{c.make} {c.model}{c.years ? ` · ${c.years}` : ""}</span>
                    <span className="mono faint">{c.similarity !== undefined ? c.similarity.toFixed(3) : c.certainty ?? ""}</span>
                  </button>
                ))}
              </div>
            </>}
          </section>

          <section className="glass card rise" style={{ ["--i" as string]: 1 }}>
            <div className="card-head"><h3>3D body</h3><span className="chip">{car.dims_source === "human" ? "inspector-set" : car.dims_source === "catalogue" ? "catalogue dims" : "body default"}</span></div>
            <div className="field" style={{ marginBottom: 12 }}><span>Body type</span>
              <div className="hstack wrap" style={{ gap: 6 }}>{BODIES.map((b) => <button key={b} data-testid={`car-body-type-${b}`} className={`pill sm ${bodyType === b ? "active" : ""}`} disabled={!can("inspector")} onClick={() => act(() => api(`/api/cars/${car.id}`, { method: "PATCH", body: { version: car.version, reason: "Body type corrected", body_type: b } }), "Body type updated")}>{bodyLabel(b)}</button>)}</div>
            </div>
            {(["length", "width", "height", "wheelbase"] as const).map((k) => (
              <label key={k} className="field" style={{ marginBottom: 8 }}>
                <span className="hstack" style={{ justifyContent: "space-between" }}><span>{titleCase(k)}</span><span className="mono">{dims[k]} mm</span></span>
                <input type="range" min={{ length: 2800, width: 1400, height: 1200, wheelbase: 1900 }[k]} max={{ length: 6200, width: 2300, height: 2200, wheelbase: 3900 }[k]} step={5} value={dims[k]} disabled={!can("inspector")} onChange={(e) => setDims({ ...dims, [k]: Number(e.target.value) })} />
              </label>
            ))}
            {dimsDirty && <div className="hstack" style={{ marginTop: 8 }}>
              <button className="pill sm accent" onClick={() => act(() => api(`/api/cars/${car.id}`, { method: "PATCH", body: { version: car.version, reason: "Dimensions adjusted to match this vehicle", dims } }), "Dimensions saved")}>Save shape</button>
              <button className="pill sm" onClick={() => setDims(car.dims ?? DEFAULT_DIMS)}>Reset</button>
            </div>}
          </section>
        </div>

        {/* ---------- Middle: 3D + photos ---------- */}
        <div className="stack" style={{ gap: 22 }}>
          <section className="glass card rise" style={{ padding: 14, ["--i" as string]: 1 }}>
            <div className="card-head" style={{ padding: "2px 4px 10px" }}><h3>Where the imperfections are</h3><div className="spacer" /><span className="chip">{bodyLabel(car.body_type)} model</span></div>
            <Car3D dims={dims} bodyType={bodyType} paint={paintFor(car)} findings={pins} cameras={cameras} selected={selected} onSelect={(id) => { setSelected(id); setReview({ list: [...toReview, ...confirmed], start: id }); }}
              onCamera={(c) => { setCamFilter(c); document.getElementById("photos")?.scrollIntoView({ behavior: "smooth" }); }} />
            <div className="small faint" style={{ padding: "10px 6px 2px" }}>
              Generic {bodyLabel(car.body_type).toLowerCase()} model (CC0, realistic generic body) stretched to this car&apos;s dimensions and paint; change the body type on the left if it is wrong. Pins mark the panel, not the exact spot. Click a pin to review it.
            </div>
          </section>

          <section id="photos" className="glass card rise" style={{ ["--i" as string]: 2 }}>
            <div className="card-head"><h3>Photos</h3><span className="chip" title={`${car.images.length} uploads · ${files.length} distinct files · ${scenes.length} distinct views`}>{scenes.length} views</span><div className="spacer" />
              <div className="hstack wrap" style={{ gap: 6 }}>
                <button className={`pill sm ${!camFilter ? "active" : ""}`} onClick={() => setCamFilter(null)}>All</button>
                {cameras.map((c) => <button key={c} className={`pill sm ${camFilter === c ? "active" : ""}`} onClick={() => setCamFilter(c)}>{cameraLabel(c)}</button>)}
              </div>
            </div>
            {images.length ? (
              <div className="thumbs">
                {images.slice(0, 4).map((im) => {
                  const n = findingsOn(im.id);
                  return (
                    <button key={im.id} className="thumb" onClick={() => setCarousel(im.id)} aria-label={`Open ${im.name}`}>
                      <img src={`/api/images/${im.id}/file?variant=thumb`} alt="" loading="lazy" />
                      <div className="cap"><span className="chip">{cameraLabel(im.camera)}</span>{(im.group_size ?? 1) > 1 && <span className="chip" title="Duplicate or near-identical frames, analysed once">×{im.group_size}</span>}{n > 0 && <span className="chip">{n} finding{n > 1 ? "s" : ""}</span>}</div>
                    </button>
                  );
                })}
              </div>
            ) : <Empty icon="image" title="No photos for this view" />}
            {files.length > 4 && <button className="pill sm" style={{ marginTop: 12 }} onClick={() => setCarousel(images[0]?.id ?? files[0].id)}><Icon name="image" size={15} />Browse all {files.length} photos</button>}
          </section>

          {car.suggested_images.length > 0 && (
            <section className="glass card rise">
              <div className="card-head"><h3>Possibly this car</h3><span className="chip warn">{car.suggested_images.length} suggestions</span><div className="spacer" />
                {can("operator") && <button className="pill sm accent" onClick={() => act(() => api("/api/images/accept-suggestions", { body: { image_ids: car.suggested_images.map((i) => i.id), reason: "Suggestions accepted after visual check" } }), "Images added to this car")}>Accept all</button>}
              </div>
              <details><summary className="small" style={{ cursor: "pointer" }}>Show the {car.suggested_images.length} suggested photos</summary><div style={{ marginTop: 12 }}>
              <div className="small muted" style={{ marginBottom: 12 }}>Suggested from a near-matching plate read or appearance similarity. Check each photo before accepting.</div>
              <div className="thumbs">
                {car.suggested_images.map((im) => (
                  <div key={im.id} className="stack" style={{ gap: 6 }}>
                    <button className="thumb" onClick={() => setOpenImage(im)} aria-label={`Preview ${im.name}`}><img src={`/api/images/${im.id}/file?variant=thumb`} alt="" loading="lazy" />
                      <div className="cap"><span className="chip">{im.suggestion_score ? `sim ${im.suggestion_score.toFixed(2)}` : `plate ${im.plate_text ?? "?"}`}</span></div></button>
                    {can("operator") && <button className="pill sm" onClick={() => act(() => api(`/api/images/${im.id}/assign`, { body: { car_id: car.id, reason: "Suggestion accepted after visual check" } }), "Image assigned")}><Icon name="check" size={15} />Accept</button>}
                  </div>
                ))}
              </div>
              </div></details>
            </section>
          )}
        </div>

        {/* ---------- Right: findings + reports ---------- */}
        <div className="stack" style={{ gap: 22 }}>
          <section className="glass card rise" style={{ ["--i" as string]: 2 }}>
            <div className="card-head"><h3>Imperfections</h3><div className="spacer" />
              <span className="chip ok">{confirmed.length} confirmed</span>{toReview.length > 0 && <span className="chip warn">{toReview.length} to review</span>}</div>
            {car.last_nim_scan?.status === "failed" && <div className="banner critical small" style={{ marginBottom: 12 }}><Icon name="alert" size={16} />Last NIM scan failed: {car.last_nim_scan.error}</div>}
            {car.findings.length === 0 && <Empty icon="eye" title="No findings yet">Open a photo to mark scratches, dents or paint fade{nim?.enabled ? ", or run a NIM scan for proposals." : "."}</Empty>}
            {(toReview.length > 0 || unscreened.length > 0) && <div className="hstack wrap" style={{ gap: 8, marginBottom: 12 }}>
              {toReview.length > 0 && <button data-testid="car-review-proposals-btn" className="pill accent" onClick={() => setReview({ list: toReview, start: toReview[0].id })}><Icon name="eye" size={16} />Review {plural(toReview.length, "proposal")}</button>}
              {unscreened.length > 0 && can("inspector") && <button data-testid="car-ai-check-btn" className="pill" disabled={!nim?.enabled || screening}
                title={nim?.enabled ? "NIM takes a second look at each proposal and files reflections, shadows, badges and seams separately" : "Enable your NVIDIA NIM key in Settings"}
                onClick={() => act(() => api(`/api/cars/${car.id}/screen`, { method: "POST" }), "AI check started")}><Icon name="sparkles" size={16} />{screening ? "Checking…" : `AI check ${unscreened.length}`}</button>}
            </div>}
            <div className="stack" style={{ gap: 6, maxHeight: 420, overflowY: "auto" }}>
              {[...toReview, ...confirmed].map((f) => (
                <button key={f.id} className="f-row" onClick={() => { setSelected(f.id); setReview({ list: [...toReview, ...confirmed], start: f.id }); }} aria-pressed={selected === f.id}>
                  <Icon name={f.origin === "nim" ? "sparkles" : f.origin === "local" ? "cpu" : "user"} size={16} />
                  <span className="grow"><b>{titleCase(f.kind)}</b> <span className="muted small">· {where(f)}</span></span>
                  {f.status === "confirmed" ? <span className="chip ok">confirmed</span> : <span className={`chip ${SEVERITY_TONE[f.severity]}`}>{f.severity}</span>}
                </button>
              ))}
            </div>
            {filtered.length > 0 && <details className="small" style={{ marginTop: 12 }}>
              <summary style={{ cursor: "pointer" }}><b>{filtered.length} filtered by AI check</b> <span className="muted">({[...new Set(filtered.map((f) => SCREEN_LABEL[f.screen!]))].join(", ")})</span></summary>
              <div className="muted" style={{ margin: "8px 0" }}>Still proposals: an inspector rejects them, or opens one to confirm it if the check was wrong.</div>
              {can("inspector") && <button className="pill sm" style={{ marginBottom: 8 }} onClick={() => decideMany(filtered, "rejected")}><Icon name="x" size={15} />Reject all {filtered.length}</button>}
              <div className="stack" style={{ gap: 6, maxHeight: 260, overflowY: "auto" }}>{filtered.map((f) => (
                <button key={f.id} className="f-row" onClick={() => setReview({ list: filtered, start: f.id })}>
                  <span className="grow">{titleCase(f.kind)} · {where(f)}</span><span className="chip">{SCREEN_LABEL[f.screen!]}</span></button>))}</div>
            </details>}
            {rejected.length > 0 && <details className="small muted" style={{ marginTop: 10 }}><summary style={{ cursor: "pointer" }}>{rejected.length} rejected (kept for the record)</summary>
              <div className="stack" style={{ gap: 6, marginTop: 8, maxHeight: 200, overflowY: "auto" }}>{rejected.map((f) => <div key={f.id} className="row-tile">{titleCase(f.kind)} · {where(f)} · {f.origin}</div>)}</div></details>}
          </section>

          <section data-testid="car-reports-list" className="glass card rise" style={{ ["--i" as string]: 3 }}>
            <div className="card-head"><h3>Reports</h3><Icon name="report" size={18} /></div>
            {car.reports.length ? <div className="stack" style={{ gap: 8 }}>
              {car.reports.map((r) => (
                <Link key={r.id} href={`/cars/${car.id}/report/${r.version}`} className="list-row">
                  <div className="dot-ic"><b className="mono">v{r.version}</b></div>
                  <div style={{ flex: 1 }}><div className="value" style={{ fontSize: 14 }}>{titleCase(r.outcome)}</div><div className="small faint">{shortDate(r.approved_at)} · {r.reason}</div></div>
                  <Icon name="chevron-right" size={18} />
                </Link>
              ))}
            </div> : <div className="small muted">No approved report yet. Approval freezes an immutable snapshot; later edits need re-approval as a new version.</div>}
          </section>
        </div>
      </div>

      {openImage && (
        <Modal wide title={`${cameraLabel(openImage.camera)} · ${openImage.name}`} description={openImage.car_id === car.id ? "Draw a box and describe the imperfection." : "Suggested photo (not yet assigned to this car)."} onClose={() => setOpenImage(null)}>
          <Annotator image={openImage} findings={car.findings.filter((f) => f.image_id === openImage.id)} panels={car.panels} canEdit={can("inspector") && openImage.car_id === car.id} onSave={addFinding} />
        </Modal>
      )}
      {carousel && <PhotoCarousel images={files} start={carousel} findingsOn={findingsOn} onClose={() => setCarousel(null)} onAnnotate={(im) => { setCarousel(null); setOpenImage(im); }} />}
      {review && <FindingReview items={review.list} start={review.start} images={car.images} canDecide={can("inspector")}
        onDecide={async (f, status) => { await decide(f, status); }} onClose={() => setReview(null)} onOpenPhoto={(im) => { setReview(null); setOpenImage(im); }} />}
      {modal === "identity" && <IdentityModal car={car} onClose={() => setModal(null)} onDone={(c) => { setData({ ...car, ...c }); setDims(c.dims ?? dims); reload(); }} />}
      {modal === "approve" && <ApproveModal car={car} proposed={proposed.length} confirmed={confirmed.length} cameras={cameras} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
      {modal === "merge" && <MergeModal car={car} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
      {modal === "nim" && <NimModal car={car} nim={nim} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
    </>
  );
}

function InfoRow({ icon, label, value, note }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; value: string; note?: string }) {
  return (
    <div className="list-row" style={{ padding: "10px 14px" }}>
      <div className="dot-ic" style={{ width: 34, height: 34 }}><Icon name={icon} size={16} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="tiny muted">{label}</div>
        <div className="value" style={{ fontSize: 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{value}</div>
        {note && <div className="tiny faint">{note}</div>}
      </div>
    </div>
  );
}

function IdentityModal({ car, onClose, onDone }: { car: CarDetail; onClose: () => void; onDone: (c: CarDetail) => void }) {
  const { data: catalog } = useApi<CatalogEntry[]>("/api/catalog");
  const [f, setF] = useState({ make: car.make ?? "", model: car.model ?? "", plate_text: car.plate_text ?? "", colour_name: car.colour_name ?? "" });
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const toast = useToast();
  const makes = [...new Set(catalog?.map((c) => c.make))];
  const models = catalog?.filter((c) => c.make === f.make).map((c) => c.model) ?? [];
  const save = async () => {
    try {
      const body: Record<string, unknown> = { version: car.version, reason };
      if (f.make !== (car.make ?? "") || f.model !== (car.model ?? "")) Object.assign(body, { make: f.make || null, model: f.model || null });
      if (f.plate_text !== (car.plate_text ?? "")) body.plate_text = f.plate_text.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (f.colour_name !== (car.colour_name ?? "")) body.colour_name = f.colour_name || null;
      const c = await api<CarDetail>(`/api/cars/${car.id}`, { method: "PATCH", body });
      toast("Identity saved"); onDone(c); onClose();
    } catch (e) { setErr((e as ApiError).message); }
  };
  return (
    <Modal title="Edit vehicle identity" description="Catalogue matches also set approximate dimensions for the 3D body." onClose={onClose}>
      <div className="stack">
        <div className="grid g-2" style={{ gap: 12 }}>
          <label className="field"><span>Make</span><input className="input" list="makes" value={f.make} onChange={(e) => setF({ ...f, make: e.target.value })} /></label>
          <label className="field"><span>Model</span><input className="input" list="models" value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} /></label>
        </div>
        <datalist id="makes">{makes.map((m) => <option key={m} value={m} />)}</datalist>
        <datalist id="models">{models.map((m) => <option key={m} value={m} />)}</datalist>
        <div className="grid g-2" style={{ gap: 12 }}>
          <label className="field"><span>Plate (A–Z, 0–9)</span><input className="input mono" value={f.plate_text} onChange={(e) => setF({ ...f, plate_text: e.target.value })} maxLength={32} /></label>
          <label className="field"><span>Paint</span><select className="select" value={f.colour_name} onChange={(e) => setF({ ...f, colour_name: e.target.value })}><option value="">Unknown</option>{Object.keys(PAINT).map((p) => <option key={p}>{p}</option>)}</select></label>
        </div>
        <ReasonField value={reason} onChange={setReason} placeholder="e.g. Badge visible on rear photo" />
        {err && <div className="error-text" role="alert">{err}</div>}
        <button className="pill accent" onClick={save} disabled={reason.trim().length < 3} style={{ justifyContent: "center" }}>Save identity</button>
      </div>
    </Modal>
  );
}

function ApproveModal({ car, proposed, confirmed, cameras, onClose, onDone }: { car: CarDetail; proposed: number; confirmed: number; cameras: string[]; onClose: () => void; onDone: () => void }) {
  const [coverage, setCoverage] = useState(cameras.length >= 4);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const toast = useToast();
  const blocked = proposed > 0 ? `${proposed} AI proposal(s) still need a decision.` : !car.make || !car.model ? "Set the vehicle identity first." : null;
  const outcome = !coverage ? "Incomplete" : confirmed ? "Damage found" : "No damage found";
  const submit = async () => {
    try { const r = await api<{ version: number; outcome: string }>(`/api/cars/${car.id}/approve`, { body: { version: car.version, coverage_complete: coverage, reason } }); toast(`Report v${r.version} approved: ${titleCase(r.outcome)}`); onDone(); }
    catch (e) { setErr((e as ApiError).message); }
  };
  return (
    <Modal title="Approve inspection" description="Creates an immutable report version. Later corrections create a new version." onClose={onClose}>
      <div className="stack">
        {blocked && <div className="banner warn"><Icon name="alert" size={18} />{blocked}</div>}
        <div className="row-tile hstack" style={{ justifyContent: "space-between" }}>
          <div><b>All required views inspected</b><div className="small muted">{cameras.length} camera view(s) on file: {cameras.map(cameraLabel).join(", ") || "none"}</div></div>
          <button data-testid="approve-coverage-switch" type="button" role="switch" aria-checked={coverage} className="switch" onClick={() => setCoverage(!coverage)} aria-label="Coverage complete" />
        </div>
        <div className="banner info small"><Icon name="info" size={16} /><div>Outcome will be <b>{outcome}</b>. Incomplete coverage takes precedence, and the damage flag is still recorded ({confirmed} confirmed finding{confirmed === 1 ? "" : "s"}).</div></div>
        <ReasonField value={reason} onChange={setReason} placeholder="e.g. All four corners reviewed, findings confirmed" />
        {err && <div className="error-text" role="alert">{err}</div>}
        <button data-testid="approve-submit-btn" className="pill accent" onClick={submit} disabled={!!blocked || reason.trim().length < 3} style={{ justifyContent: "center" }}><Icon name="shield" size={18} />Approve report</button>
      </div>
    </Modal>
  );
}

function MergeModal({ car, onClose, onDone }: { car: CarDetail; onClose: () => void; onDone: () => void }) {
  const { data: cars, error } = useApi<CarListItem[]>("/api/cars");
  const [other, setOther] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const toast = useToast();
  const submit = async () => {
    try { await api(`/api/cars/${car.id}/merge`, { body: { other_id: other, version: car.version, reason } }); toast("Cars merged"); onDone(); }
    catch (e) { setErr((e as ApiError).message); }
  };
  return (
    <Modal title="Merge another car into this one" description="Use when one vehicle was split, e.g. by a misread plate. Photos and findings move here." onClose={onClose}>
      {error ? <ErrorState error={error} /> : !cars ? <Loading rows={2} /> : (
        <div className="stack">
          <label className="field"><span>Car to merge in</span>
            <select className="select" value={other} onChange={(e) => setOther(e.target.value)}>
              <option value="">Choose…</option>
              {cars.filter((c) => c.id !== car.id).map((c) => <option key={c.id} value={c.id}>{c.plate_text ?? "no plate"} · {carTitle(c)} · {c.image_count} images</option>)}
            </select>
          </label>
          <ReasonField value={reason} onChange={setReason} placeholder="e.g. Plate UG95441 is a misread of 8095441" />
          {err && <div className="error-text" role="alert">{err}</div>}
          <button className="pill accent" onClick={submit} disabled={!other || reason.trim().length < 3} style={{ justifyContent: "center" }}><Icon name="merge" size={18} />Merge</button>
        </div>
      )}
    </Modal>
  );
}

function NimModal({ car, nim, onClose, onDone }: { car: CarDetail; nim: NimSettings | null; onClose: () => void; onDone: () => void }) {
  const [model, setModel] = useState(nim?.model ?? "");
  const [max, setMax] = useState(8);
  const [err, setErr] = useState("");
  const toast = useToast();
  const ready = car.images.filter((i) => i.plates_checked && i.vehicle_box).length;
  if (!nim?.enabled) return (
    <Modal title="NVIDIA NIM scan" onClose={onClose}>
      <div className="stack">
        <div className="banner info"><Icon name="key" size={18} /><div>NIM is off for your account. Add your <b>build.nvidia.com</b> API key in Settings to get AI identity and damage proposals. Without it, mark findings manually on the photos.</div></div>
        <Link href="/settings?tab=nim" className="pill accent" style={{ justifyContent: "center" }}>Open NIM settings</Link>
      </div>
    </Modal>
  );
  const submit = async () => {
    try { await api(`/api/cars/${car.id}/nim-scan`, { body: { model, max_images: max } }); toast("NIM scan queued. Proposals will appear for review."); onDone(); }
    catch (e) { setErr((e as ApiError).message); }
  };
  return (
    <Modal title="NVIDIA NIM scan" description={nim.policy} onClose={onClose}>
      <div className="stack">
        <div className="banner warn small"><Icon name="shield" size={16} /><div>Up to {Math.min(max, ready)} vehicle crops will be sent to NVIDIA with every detected plate blurred. Images where plate detection didn&apos;t run are never sent. Results are proposals only.</div></div>
        <label className="field"><span>Model</span><select className="select" value={model} onChange={(e) => setModel(e.target.value)}>{nim.models.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label className="field"><span className="hstack" style={{ justifyContent: "space-between" }}><span>Photos to send (best per camera first)</span><span className="mono">{max}</span></span><input type="range" min={1} max={16} value={max} onChange={(e) => setMax(Number(e.target.value))} /></label>
        {err && <div className="error-text" role="alert">{err}</div>}
        <button className="pill accent" onClick={submit} disabled={!ready} style={{ justifyContent: "center" }}><Icon name="sparkles" size={18} />{ready ? "Start scan" : "No analysed photos yet"}</button>
      </div>
    </Modal>
  );
}
