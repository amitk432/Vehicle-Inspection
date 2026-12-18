"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, setCsrf, useApi } from "@/lib/api";
import { carTitle, initials, plural } from "@/lib/format";
import type { CarListItem, Role, User } from "@/lib/types";
import { Icon, Logo, type IconName } from "./icons";
import { Modal } from "./ui";

type Session = { user: User; can: (r: Role) => boolean; refresh: () => Promise<void> };
const Ctx = createContext<Session | null>(null);
export const useSession = () => useContext(Ctx)!;
const RANK: Record<Role, number> = { viewer: 0, operator: 1, inspector: 2, admin: 3 };

export type Theme = "system" | "dark" | "light";
export function applyTheme(t: Theme) {
  localStorage.setItem("vi-theme", t);
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Dashboard", icon: "home" },
  { href: "/cars", label: "Cars", icon: "car" },
  { href: "/intake", label: "Intake", icon: "upload" },
  { href: "/review", label: "Review", icon: "inbox" },
  { href: "/settings", label: "Settings", icon: "settings" },
];
const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href.split("?")[0].split("#")[0]));

export function Shell({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const path = usePathname();
  const router = useRouter();
  const [online, setOnline] = useState(true);

  const refresh = async () => {
    const me = await api<{ user: User; csrf: string }>("/api/auth/me");
    setCsrf(me.csrf);
    setUser(me.user);
  };
  useEffect(() => {
    refresh().catch(() => router.replace("/login"));
    const on = () => setOnline(navigator.onLine);
    addEventListener("online", on); addEventListener("offline", on);
    return () => { removeEventListener("online", on); removeEventListener("offline", on); };
  }, [router]);

  const session = useMemo(() => user && { user, can: (r: Role) => RANK[user.role] >= RANK[r], refresh }, [user]);
  if (!session) return <div className="shell"><div className="state" aria-busy="true"><Logo size={48} /><div className="pulse">Opening studio…</div></div></div>;

  return (
    <Ctx.Provider value={session}>
      {!online && <div className="offline" role="status">Offline: showing last loaded data. Changes are disabled until the connection returns.</div>}
      <div className="shell">
        <header className="topbar">
          <div className="left">
            <Link href="/" className="icon-btn" aria-label="Vehicle Inspection Studio home"><Logo size={26} /></Link>
            <ThemeButton />
          </div>
          <nav className="nav" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} data-testid={`nav-link-${n.label.toLowerCase()}`} className={`pill ${isActive(path, n.href) ? "active" : ""}`} aria-current={isActive(path, n.href) ? "page" : undefined}>
                <Icon name={n.icon} size={19} />{n.label}
              </Link>
            ))}
          </nav>
          <div className="right">
            <QueueBell />
            <SearchButton />
            <UserMenu user={user!} />
          </div>
        </header>
        <main id="main">{children}</main>
      </div>
    </Ctx.Provider>
  );
}

function ThemeButton() {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => setTheme((localStorage.getItem("vi-theme") as Theme) || "system"), []);
  const next: Record<Theme, Theme> = { system: "dark", dark: "light", light: "system" };
  const icon: Record<Theme, IconName> = { system: "monitor", dark: "moon", light: "sun" };
  const cycle = () => {
    const t = next[theme];
    setTheme(t); applyTheme(t);
    api("/api/settings/profile", { method: "PUT", body: { theme: t } }).catch(() => {});
  };
  return <button className="icon-btn" onClick={cycle} aria-label={`Theme: ${theme}. Switch to ${next[theme]}`} title={`Theme: ${theme}`}><Icon name={icon[theme]} /></button>;
}

function QueueBell() {
  const { data } = useApi<{ counts: { kind: string; status: string; count: number }[]; recent_failures: { kind: string; error: string; ref: string }[] }>("/api/jobs", { every: 4000 });
  const [open, setOpen] = useState(false);
  const active = data?.counts.filter((c) => c.status === "queued" || c.status === "running").reduce((a, c) => a + c.count, 0) ?? 0;
  const failed = data?.counts.filter((c) => c.status === "failed").reduce((a, c) => a + c.count, 0) ?? 0;
  return (
    <>
      <button className="icon-btn" onClick={() => setOpen(true)} aria-label={`Processing queue: ${active} active, ${failed} failed`}>
        <Icon name="bell" />{active + failed > 0 && <span className={`badge-dot ${active ? "pulse" : ""}`}>{active || failed}</span>}
      </button>
      {open && (
        <Modal title="Processing queue" description="Live from the worker's job table." onClose={() => setOpen(false)}>
          <table className="table"><thead><tr><th>Task</th><th>Status</th><th>Jobs</th></tr></thead>
            <tbody>{data?.counts.length ? data.counts.map((c) => <tr key={c.kind + c.status}><td>{c.kind.replace("_", " ")}</td><td>{c.status}</td><td className="mono">{c.count}</td></tr>) : <tr><td colSpan={3}>No jobs yet.</td></tr>}</tbody>
          </table>
          {!!data?.recent_failures.length && <><hr className="divider" /><h3 style={{ margin: "0 0 8px", fontSize: 15 }}>Recent failures</h3>
            <div className="stack">{data.recent_failures.map((f, i) => <div key={i} className="banner critical small"><Icon name="alert" size={16} /><div><b>{f.kind}</b> · {f.error}</div></div>)}</div></>}
        </Modal>
      )}
    </>
  );
}

function SearchButton() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const { data } = useApi<CarListItem[]>(open ? `/api/cars?q=${encodeURIComponent(q)}` : null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(true); } };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);
  return (
    <>
      <button className="icon-btn" onClick={() => setOpen(true)} aria-label="Search cars (Ctrl+K)"><Icon name="search" /></button>
      {open && (
        <Modal title="Find a car" description="Search by plate, make or model." onClose={() => setOpen(false)}>
          <input className="input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. 8095441 or BMW" aria-label="Search" />
          <div className="stack" style={{ marginTop: 14 }}>
            {data?.slice(0, 8).map((c) => (
              <Link key={c.id} href={`/cars/${c.id}`} className="list-row" onClick={() => setOpen(false)}>
                <div className="dot-ic"><Icon name="car" size={18} /></div>
                <div style={{ flex: 1 }}><div className="value" style={{ fontSize: 15 }}>{carTitle(c)}</div><div className="small muted">{c.plate_text ?? "No plate read"} · {plural(c.image_count, "image")}</div></div>
                <Icon name="chevron-right" size={18} />
              </Link>
            ))}
            {data && !data.length && <div className="muted small">No cars match.</div>}
          </div>
        </Modal>
      )}
    </>
  );
}

function UserMenu({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("pointerdown", onDown);
    addEventListener("keydown", onKey);
    return () => { removeEventListener("pointerdown", onDown); removeEventListener("keydown", onKey); };
  }, [open]);
  const logout = async () => { await api("/api/auth/logout", { method: "POST" }).catch(() => {}); location.href = "/login"; };
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button data-testid="account-menu-trigger" className="avatar" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Account: ${user.display_name}`}>{initials(user.display_name)}<span className="online" /></button>
      {open && (
        <div data-testid="account-menu" className="glass" style={{ position: "absolute", right: 0, top: 62, width: 240, padding: 10, borderRadius: 22, animation: "pop .3s var(--spring) both" }} role="menu">
          <div style={{ padding: "8px 10px 12px" }}><div className="value">{user.display_name}</div><div className="small muted">@{user.username} · {user.role}</div></div>
          <Link href="/settings" className="list-row" role="menuitem" onClick={() => setOpen(false)}><Icon name="user" size={18} />Profile & keys</Link>
          <button data-testid="sign-out-button" className="list-row" role="menuitem" onClick={logout} style={{ width: "100%", marginTop: 6, cursor: "pointer" }}><Icon name="logout" size={18} />Sign out</button>
        </div>
      )}
    </div>
  );
}

export function PageHead({ title, sub, back, children }: { title: string; sub?: React.ReactNode; back?: string; children?: React.ReactNode }) {
  return (
    <div className="page-head rise">
      {back && <Link href={back} className="icon-btn" aria-label="Back"><Icon name="arrow-left" /></Link>}
      <div><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div>
      <div className="spacer" />
      <div className="actions">{children}</div>
    </div>
  );
}
