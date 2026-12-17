"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { PageHead, useSession } from "@/components/shell";
import { Empty, ErrorState, Loading, useToast } from "@/components/ui";
import { ApiError, uploadWithProgress, useApi } from "@/lib/api";
import { bytes, shortDate, timeAgo } from "@/lib/format";
import type { Batch } from "@/lib/types";

const CHUNK = 8;
const OK = ["image/jpeg", "image/png", "image/webp"];
type Result = { name: string; image_id?: string; error?: string };

export default function Intake() {
  const { can } = useSession();
  const toast = useToast();
  const { data: batches, error, reload } = useApi<Batch[]>("/api/batches", { every: 3000 });
  const [files, setFiles] = useState<File[]>([]);
  const [label, setLabel] = useState("");
  const [over, setOver] = useState(false);
  const [sent, setSent] = useState({ bytes: 0, total: 0, files: 0 });
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const input = useRef<HTMLInputElement>(null);

  const add = (list: FileList | null) => {
    if (!list) return;
    const picked = [...list].filter((f) => OK.includes(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name));
    const skipped = list.length - picked.length;
    if (skipped) toast(`${skipped} file(s) skipped: only JPEG, PNG and WebP are accepted.`, "error");
    setFiles((f) => [...f, ...picked]);
  };

  const start = async () => {
    setBusy(true); setResults([]);
    const total = files.reduce((a, f) => a + f.size, 0);
    let batchId = "", done = 0, doneFiles = 0;
    const out: Result[] = [];
    try {
      for (let i = 0; i < files.length; i += CHUNK) {
        const chunk = files.slice(i, i + CHUNK);
        const form = new FormData();
        chunk.forEach((f) => form.append("files", f, f.name));
        form.append("label", label);
        if (batchId) form.append("batch_id", batchId);
        const res = await uploadWithProgress<{ batch_id: string; results: Result[] }>("/api/batches", form, (s) => setSent({ bytes: done + Math.min(s, chunk.reduce((a, f) => a + f.size, 0)), total, files: doneFiles }));
        batchId = res.batch_id;
        out.push(...res.results);
        done += chunk.reduce((a, f) => a + f.size, 0); doneFiles += chunk.length;
        setSent({ bytes: done, total, files: doneFiles });
        setResults([...out]);
      }
      const ok = out.filter((r) => r.image_id).length;
      toast(`${ok} of ${out.length} images accepted. Analysis has started.`);
      setFiles([]); setLabel("");
    } catch (e) {
      toast((e as ApiError).message, "error");
    } finally {
      setBusy(false); reload();
    }
  };

  const totalBytes = files.reduce((a, f) => a + f.size, 0);
  return (
    <>
      <PageHead title="Bulk intake" sub="Upload booth photos. Originals are hashed and stored unchanged; analysis runs in the worker.">
        <Link href="/settings?tab=connectors" className="pill"><Icon name="folder" size={18} />Live folder sources</Link>
      </PageHead>

      <div className="grid g-2">
        <section className="glass card rise">
          <div className="card-head"><h2>Upload images</h2></div>
          {!can("operator") ? <div className="banner info"><Icon name="lock" size={18} />Your role is view-only. Ask an administrator for operator access to upload.</div> : (
            <>
              <div
                data-testid="intake-dropzone"
                className={`drop ${over ? "over" : ""}`} role="button" tabIndex={0} aria-label="Choose images or drop them here"
                onClick={() => input.current?.click()} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
              >
                <div className="state" style={{ padding: 0 }}>
                  <div className="ic" style={{ width: 72, height: 72 }}><Icon name="upload" size={30} /></div>
                  <h4>Drop booth photos here, or choose files</h4>
                  <div className="small">JPEG, PNG, WebP · up to 40 MB each · name files like <span className="mono">FrontLeft-03.jpg</span> so the camera is recorded</div>
                </div>
                <input data-testid="intake-file-input" ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
              </div>
              {files.length > 0 && (
                <div className="stack" style={{ marginTop: 18 }}>
                  <div className="hstack" style={{ justifyContent: "space-between" }}>
                    <span><b>{files.length}</b> files · {bytes(totalBytes)}</span>
                    <button className="pill sm" onClick={() => setFiles([])} disabled={busy}><Icon name="trash" size={16} />Clear</button>
                  </div>
                  <label className="field"><span>Batch label (optional)</span><input data-testid="intake-batch-label" className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Lane 2 · morning shift" maxLength={200} /></label>
                  {busy && (
                    <div aria-live="polite">
                      <div className="hstack small" style={{ justifyContent: "space-between", marginBottom: 6 }}><span>Uploading {sent.files}/{files.length} files</span><span className="mono">{bytes(sent.bytes)} / {bytes(sent.total)}</span></div>
                      <div className="progress"><i style={{ width: `${sent.total ? (sent.bytes / sent.total) * 100 : 0}%` }} /></div>
                    </div>
                  )}
                  <button data-testid="intake-submit" className="pill accent" onClick={start} disabled={busy} style={{ justifyContent: "center" }}>
                    <Icon name="upload" size={18} />{busy ? "Uploading…" : `Upload and analyse ${files.length} images`}
                  </button>
                </div>
              )}
              {results.some((r) => r.error) && (
                <div className="stack" style={{ marginTop: 16 }}>
                  <div className="label">Rejected files</div>
                  {results.filter((r) => r.error).map((r, i) => <div key={i} className="banner critical small"><Icon name="alert" size={16} /><div><b>{r.name}</b>: {r.error}</div></div>)}
                </div>
              )}
            </>
          )}
          <hr className="divider" />
          <div className="stack small muted">
            <div className="hstack"><Icon name="shield" size={16} />Originals never leave this machine unless you run an NVIDIA NIM scan, which only sends plate-blurred crops.</div>
            <div className="hstack"><Icon name="layers" size={16} />Identical files are stored once but every upload is kept as its own capture event.</div>
          </div>
        </section>

        <section className="glass card rise" style={{ ["--i" as string]: 1 }}>
          <div className="card-head"><h2>Batches</h2><span className="chip">refreshes live</span></div>
          {error && !batches ? <ErrorState error={error} retry={reload} /> : !batches ? <Loading /> : !batches.length ? <Empty icon="image" title="No batches yet">Uploads and folder scans appear here.</Empty> : (
            <div className="stack">
              {batches.map((b) => {
                const total = Object.values(b.counts).reduce((a, n) => a + n, 0);
                const done = (b.counts.done ?? 0) + (b.counts.no_vehicle ?? 0) + (b.counts.failed ?? 0);
                const pct = total ? (done / total) * 100 : 0;
                return (
                  <div key={b.id} className="row-tile">
                    <div className="hstack" style={{ justifyContent: "space-between" }}>
                      <div className="hstack"><Icon name={b.source === "folder" ? "folder" : "upload"} size={18} /><b>{b.label}</b></div>
                      <span className="small faint" title={shortDate(b.created_at)}>{timeAgo(b.created_at)}</span>
                    </div>
                    <div className="progress" style={{ margin: "10px 0 8px" }}><i style={{ width: `${pct}%` }} /></div>
                    <div className="hstack wrap small" style={{ gap: 6 }}>
                      <span className="chip">{total} images</span>
                      {b.counts.queued ? <span className="chip info pulse">{b.counts.queued} analysing</span> : null}
                      {b.counts.done ? <span className="chip ok">{b.counts.done} analysed</span> : null}
                      {b.counts.no_vehicle ? <span className="chip warn">{b.counts.no_vehicle} no vehicle</span> : null}
                      {b.counts.failed ? <span className="chip critical">{b.counts.failed} failed</span> : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
