"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "./icons";

/* ---------- States ---------- */
export function Empty({ icon = "inbox", title, children }: { icon?: IconName; title: string; children?: React.ReactNode }) {
  return <div className="state"><div className="ic"><Icon name={icon} /></div><h4>{title}</h4>{children && <div className="small">{children}</div>}</div>;
}

export function ErrorState({ error, retry }: { error: { message: string; status?: number }; retry?: () => void }) {
  return (
    <div className="state" role="alert">
      <div className="ic"><Icon name="alert" /></div>
      <h4>{error.status === 0 ? "Can't reach the server" : "Something went wrong"}</h4>
      <div className="small">{error.message}</div>
      {retry && <button className="pill sm" onClick={retry}><Icon name="refresh" size={16} />Try again</button>}
    </div>
  );
}

export function Skeleton({ h = 120, w = "100%" }: { h?: number; w?: number | string }) {
  return <div className="skeleton" style={{ height: h, width: w }} aria-hidden="true" />;
}

export function Loading({ rows = 3 }: { rows?: number }) {
  return <div className="stack" aria-busy="true" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} h={64} />)}</div>;
}

/* ---------- Count-up for real numbers (animates from previous value) ---------- */
export function Num({ value, format = (n: number) => n.toLocaleString() }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now(), a = from.current, b = value;
    if (a === b || matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(b); from.current = b; return; }
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 700), e = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(a + (b - a) * e));
      if (k < 1) raf = requestAnimationFrame(tick); else from.current = b;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className="mono">{format(shown)}</span>;
}

/* ---------- Switch ---------- */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" disabled={disabled} onClick={() => onChange(!checked)} />;
}

/* ---------- Modal (focus-trapped, Esc to close) ---------- */
export function Modal({ title, onClose, children, wide, description }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; description?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input, select, textarea, button:not([data-close])")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href], [tabindex]:not([tabindex='-1'])")].filter((x) => !x.hasAttribute("disabled"));
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); prev?.focus(); };
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`glass modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="hstack" style={{ marginBottom: 14 }}>
          <div style={{ flex: 1 }}><h2>{title}</h2>{description && <div className="muted small">{description}</div>}</div>
          <button className="icon-btn sm" data-close onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ---------- Toasts ---------- */
type Toast = { id: number; text: string; kind: "ok" | "error" };
const ToastCtx = createContext<(text: string, kind?: Toast["kind"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, kind }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => <div key={t.id} className={`toast ${t.kind}`}><Icon name={t.kind === "ok" ? "check" : "alert"} size={18} />{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Reason prompt: every audited change asks why ---------- */
export function ReasonField({ value, onChange, placeholder = "Why are you making this change?" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="field">
      <span>Reason (recorded in the audit log)</span>
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} minLength={3} required />
    </label>
  );
}
