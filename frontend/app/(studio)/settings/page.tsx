"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { applyTheme, PageHead, useSession, type Theme } from "@/components/shell";
import { Empty, ErrorState, Loading, Skeleton, Switch, useToast } from "@/components/ui";
import { api, ApiError, useApi } from "@/lib/api";
import { bytes, timeAgo, titleCase } from "@/lib/format";
import type { Capability, Connector, NimSettings, User } from "@/lib/types";

const TABS: { key: string; label: string; icon: IconName; role?: "admin" }[] = [
  { key: "profile", label: "Profile", icon: "user" }, { key: "nim", label: "NVIDIA NIM", icon: "sparkles" },
  { key: "connectors", label: "Live sources", icon: "folder" }, { key: "models", label: "Models", icon: "cpu" },
  { key: "users", label: "Users", icon: "shield", role: "admin" }, { key: "data", label: "Data", icon: "download", role: "admin" },
];

function Settings() {
  const { can } = useSession();
  const tab = useSearchParams().get("tab") ?? "profile";
  const router = useRouter();
  return (
    <>
      <PageHead title="Settings" sub="Your profile, keys, live sources and models." />
      <div className="grid g-settings">
        <nav className="glass card rise stack" style={{ padding: 12, gap: 6 }} aria-label="Settings sections">
          {TABS.filter((t) => !t.role || can(t.role)).map((t) => (
            <button key={t.key} data-testid={`settings-tab-${t.key}`} className={`pill ${tab === t.key ? "active" : ""}`} style={{ justifyContent: "flex-start", width: "100%" }} aria-current={tab === t.key ? "page" : undefined} onClick={() => router.replace(`/settings?tab=${t.key}`)}>
              <Icon name={t.icon} size={18} />{t.label}
            </button>
          ))}
        </nav>
        <div className="rise" style={{ ["--i" as string]: 1 }} key={tab}>
          {tab === "profile" && <Profile />}
          {tab === "nim" && <Nim />}
          {tab === "connectors" && <Connectors />}
          {tab === "models" && <Models />}
          {tab === "users" && can("admin") && <Users />}
          {tab === "data" && can("admin") && <DataTab />}
        </div>
      </div>
    </>
  );
}

function Profile() {
  const { user, refresh } = useSession();
  const toast = useToast();
  const [name, setName] = useState(user.display_name);
  const [pw, setPw] = useState({ current: "", new: "" });
  const [theme, setTheme] = useState<Theme>(() => (typeof window !== "undefined" ? (localStorage.getItem("vi-theme") as Theme) : null) || "system");
  const save = async () => { try { await api("/api/settings/profile", { method: "PUT", body: { display_name: name, theme } }); applyTheme(theme); await refresh(); toast("Profile saved"); } catch (e) { toast((e as ApiError).message, "error"); } };
  const changePw = async () => { try { await api("/api/auth/password", { body: pw }); setPw({ current: "", new: "" }); toast("Password changed"); } catch (e) { toast((e as ApiError).message, "error"); } };
  return (
    <div className="stack" style={{ gap: 22 }}>
      <section className="glass card">
        <div className="card-head"><h2>Profile</h2></div>
        <div className="grid g-2" style={{ gap: 14 }}>
          <label className="field"><span>Display name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} /></label>
          <label className="field"><span>Username · role</span><input className="input" value={`${user.username} · ${user.role}`} disabled /></label>
        </div>
        <div className="field" style={{ marginTop: 14 }}><span>Theme</span>
          <div className="hstack wrap" role="radiogroup">{(["system", "dark", "light"] as Theme[]).map((t) => <button key={t} role="radio" aria-checked={theme === t} className={`pill sm ${theme === t ? "active" : ""}`} onClick={() => { setTheme(t); applyTheme(t); }}><Icon name={t === "system" ? "monitor" : t === "dark" ? "moon" : "sun"} size={15} />{titleCase(t)}</button>)}</div>
        </div>
        <button className="pill accent" style={{ marginTop: 18 }} onClick={save}>Save profile</button>
      </section>
      <section className="glass card">
        <div className="card-head"><h2>Password</h2></div>
        <div className="grid g-2" style={{ gap: 14 }}>
          <label className="field"><span>Current password</span><input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></label>
          <label className="field"><span>New password (10+ characters)</span><input className="input" type="password" autoComplete="new-password" minLength={10} value={pw.new} onChange={(e) => setPw({ ...pw, new: e.target.value })} /></label>
        </div>
        <button className="pill" style={{ marginTop: 18 }} onClick={changePw} disabled={!pw.current || pw.new.length < 10}><Icon name="lock" size={16} />Change password</button>
      </section>
    </div>
  );
}

function Nim() {
  const toast = useToast();
  const { data: s, error, reload, setData } = useApi<NimSettings>("/api/settings/nim");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const call = async (fn: () => Promise<NimSettings>, ok: string) => {
    setBusy(true);
    try { const r = await fn(); setData(r); toast(ok); } catch (e) { toast((e as ApiError).message, "error"); } finally { setBusy(false); }
  };
  if (error && !s) return <div className="glass card"><ErrorState error={error} retry={reload} /></div>;
  if (!s) return <Skeleton h={420} />;
  return (
    <div className="stack" style={{ gap: 22 }}>
      <section className="glass card">
        <div className="card-head"><h2>NVIDIA NIM API key</h2><div className="spacer" /><span className={`chip ${s.enabled ? "ok" : "info"}`}>{s.enabled ? "Enabled" : s.configured ? "Saved · off" : "Not configured"}</span></div>
        <p className="muted small" style={{ marginTop: 0 }}>
          Get a key at <b>build.nvidia.com</b> → your profile → API keys. It is encrypted in the local database (never written to <span className="mono">.env</span>), shown only as a hint, and used only for scans you start.
        </p>
        <div className="hstack wrap" style={{ alignItems: "flex-end" }}>
          <label className="field" style={{ flex: 1, minWidth: 260 }}><span>{s.configured ? `Replace key (current ${s.hint})` : "API key"}</span>
            <input data-testid="nim-api-key-input" className="input mono" type="password" autoComplete="off" spellCheck={false} placeholder="nvapi-…" value={key} onChange={(e) => setKey(e.target.value.trim())} />
          </label>
          <button data-testid="nim-save-key-btn" className="pill accent" disabled={busy || !/^nvapi-[\w-]{14,}$/.test(key)} onClick={() => call(async () => { const r = await api<NimSettings>("/api/settings/nim", { method: "PUT", body: { api_key: key } }); setKey(""); return r; }, "Key saved")}><Icon name="key" size={18} />Save key</button>
        </div>
        <hr className="divider" />
        <div className="grid g-2" style={{ gap: 14 }}>
          <div className="row-tile hstack" style={{ justifyContent: "space-between" }}>
            <div><b>Use NIM for scans</b><div className="small muted">Identity + damage proposals</div></div>
            <Switch label="Enable NIM" checked={s.enabled} disabled={!s.configured || busy} onChange={(v) => call(() => api("/api/settings/nim", { method: "PUT", body: { enabled: v } }), v ? "NIM enabled" : "NIM disabled")} />
          </div>
          <label className="field"><span>Vision model</span>
            <select className="select" value={s.model} disabled={busy} onChange={(e) => call(() => api("/api/settings/nim", { method: "PUT", body: { model: e.target.value } }), "Model saved")}>{s.models.map((m) => <option key={m} value={m}>{m}{m === s.recommended ? "  (recommended)" : ""}</option>)}</select>
          </label>
        </div>
        <div className="hstack wrap" style={{ marginTop: 16 }}>
          <button data-testid="nim-test-btn" className="pill" disabled={!s.configured || busy} onClick={() => call(() => api("/api/settings/nim/test", { method: "POST" }), "Connection tested")}><Icon name="refresh" size={16} />{busy ? "Testing models… up to a minute" : "Test & find vision models"}</button>
          <button data-testid="nim-remove-btn" className="pill" disabled={!s.configured || busy} onClick={() => call(() => api("/api/settings/nim", { method: "DELETE" }), "Key removed")}><Icon name="trash" size={16} />Remove key</button>
          {s.last_test && <span className={`chip ${s.last_test.ok ? "ok" : "critical"}`}>{s.last_test.ok ? `Last test passed${s.last_test.vision_models ? ` · ${s.last_test.vision_models.length} vision models` : ""}` : `Last test failed: ${s.last_test.error}`}{s.last_test.at ? ` · ${timeAgo(s.last_test.at)}` : ""}</span>}
        </div>
      </section>
      <section className="glass card">
        <div className="card-head"><h3>What is sent, and what you get</h3></div>
        <div className="stack small">
          <div className="hstack"><Icon name="shield" size={18} />Only vehicle crops from images where plate detection ran; every detected plate is pixelated and blurred first.</div>
          <div className="hstack"><Icon name="sparkles" size={18} />Make/model proposals and imperfection boxes come back as <b>proposals</b>, with no confidence score. An inspector must confirm or reject each one.</div>
          <div className="hstack"><Icon name="info" size={18} />The free developer tier is rate-limited and meant for prototyping. Check NVIDIA&apos;s terms before production use.</div>
        </div>
      </section>
    </div>
  );
}

function Connectors() {
  const { can } = useSession();
  const toast = useToast();
  const { data, error, reload } = useApi<{ kinds: Record<string, string>; items: Connector[] }>("/api/connectors", { every: 5000 });
  const [form, setForm] = useState({ name: "", path: "" });
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); reload(); } catch (e) { toast((e as ApiError).message, "error"); } };
  if (error && !data) return <div className="glass card"><ErrorState error={error} retry={reload} /></div>;
  if (!data) return <Loading />;
  return (
    <div className="stack" style={{ gap: 22 }}>
      <section className="glass card">
        <div className="card-head"><h2>Live sources</h2></div>
        <p className="muted small" style={{ marginTop: 0 }}>A watch folder is read-only: files are copied in only after they stop changing, and each file is ingested once. The worker scans enabled folders every few seconds.</p>
        {data.items.length ? <div className="stack" style={{ gap: 10 }}>{data.items.map((c) => (
          <div key={c.id} className="row-tile hstack wrap" style={{ gap: 14 }}>
            <div className="dot-ic"><Icon name="folder" size={18} /></div>
            <div style={{ flex: 1, minWidth: 220 }}><b>{c.name}</b><div className="small muted mono">{c.config.path}</div>
              <div className="small faint">{c.last_scan_at ? `Last scan ${timeAgo(c.last_scan_at)} · ${Object.entries(c.last_result ?? {}).map(([k, v]) => `${v} ${k}`).join(" · ")}` : "Never scanned"}</div></div>
            {can("operator") && <button className="pill sm" onClick={() => run(() => api(`/api/connectors/${c.id}/scan`, { method: "POST" }), "Scan finished")}><Icon name="refresh" size={15} />Scan now</button>}
            {can("admin") && <Switch label={`Enable ${c.name}`} checked={c.enabled} onChange={(v) => run(() => api(`/api/connectors/${c.id}?enabled=${v}`, { method: "PATCH" }), v ? "Watching" : "Paused")} />}
          </div>
        ))}</div> : <Empty icon="folder" title="No sources yet" />}
        {can("admin") && <>
          <hr className="divider" />
          <div className="hstack wrap" style={{ alignItems: "flex-end" }}>
            <label className="field" style={{ flex: 1, minWidth: 180 }}><span>Name</span><input data-testid="connector-name-input" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Lane 1 cameras" /></label>
            <label className="field" style={{ flex: 2, minWidth: 260 }}><span>Folder path (inside an allowed watch root)</span><input data-testid="connector-path-input" className="input mono" value={form.path} onChange={(e) => setForm({ ...form, path: e.target.value })} placeholder="/watch/lane1" /></label>
            <button data-testid="connector-add-btn" className="pill accent" disabled={!form.name || !form.path} onClick={() => run(() => api("/api/connectors", { body: { kind: "folder", name: form.name, config: { path: form.path }, enabled: true } }), "Source added")}><Icon name="plus" size={18} />Add folder</button>
          </div>
        </>}
      </section>
      <section className="glass card">
        <div className="card-head"><h3>Coming with your APIs</h3></div>
        <div className="grid g-2" style={{ gap: 12 }}>
          {[["link", "REST / webhook push", "Cameras or your server POST images to the intake API."], ["layers", "S3 / MinIO bucket", "Poll a bucket where images are already stored."]].map(([ic, t, d]) => (
            <div key={t} className="row-tile" aria-disabled="true" style={{ opacity: .75 }}>
              <div className="hstack"><Icon name={ic as IconName} size={18} /><b>{t}</b><span className="chip info">planned</span></div>
              <div className="small muted" style={{ marginTop: 6 }}>{d} Share the endpoint and auth details to enable it. Until then, use a watch folder or the existing upload API (POST /api/batches).</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Models() {
  const { data, error, reload } = useApi<{ models: { task: string; file: string; license: string; source: string; installed: boolean; bytes: number | null }[]; capabilities: Capability[]; runtime: string }>("/api/system");
  if (error && !data) return <div className="glass card"><ErrorState error={error} retry={reload} /></div>;
  if (!data) return <Loading />;
  return (
    <div className="stack" style={{ gap: 22 }}>
      <section className="glass card">
        <div className="card-head"><h2>Capabilities</h2><span className="chip">{data.runtime}</span></div>
        <div className="stack" style={{ gap: 8 }}>{data.capabilities.map((c) => (
          <div key={c.key} className="row-tile hstack" style={{ justifyContent: "space-between" }}>
            <div><b>{c.label}</b>{c.reason && <div className="small muted">{c.reason}</div>}</div>
            <span className={`chip ${c.state === "available" || c.state === "enabled" ? "ok" : c.state === "missing" ? "critical" : c.state === "off" ? "info" : "warn"}`}>{c.state}</span>
          </div>
        ))}</div>
      </section>
      <section className="glass card">
        <div className="card-head"><h2>Installed models</h2></div>
        <table className="table"><thead><tr><th>Task</th><th>File</th><th>License</th><th>Size</th></tr></thead>
          <tbody>{data.models.map((m) => <tr key={m.file}><td>{m.task}</td><td className="mono tiny">{m.file}</td><td className="small">{m.license}</td><td>{m.installed ? bytes(m.bytes ?? 0) : <span className="chip critical">missing</span>}</td></tr>)}</tbody></table>
        <div className="small faint" style={{ marginTop: 10 }}>SHA-256 of each file used is stored with every analysed image. Run <span className="mono">make models</span> to install missing files.</div>
      </section>
    </div>
  );
}

function Users() {
  const toast = useToast();
  const { user: me } = useSession();
  const { data, error, reload } = useApi<User[]>("/api/users");
  const [f, setF] = useState({ username: "", display_name: "", role: "inspector", password: "" });
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); reload(); } catch (e) { toast((e as ApiError).message, "error"); } };
  if (error && !data) return <div className="glass card"><ErrorState error={error} retry={reload} /></div>;
  if (!data) return <Loading />;
  return (
    <section className="glass card">
      <div className="card-head"><h2>Users & roles</h2></div>
      <div className="small muted" style={{ marginBottom: 12 }}>Viewer reads · Operator uploads and groups photos · Inspector reviews, edits and approves · Admin manages users, sources and exports.</div>
      <table className="table"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Active</th></tr></thead>
        <tbody>{data.map((u) => (
          <tr key={u.id}><td>{u.display_name}</td><td className="mono">{u.username}</td>
            <td><select className="select" style={{ height: 36 }} value={u.role} disabled={u.id === me.id} onChange={(e) => run(() => api(`/api/users/${u.id}`, { method: "PATCH", body: { role: e.target.value } }), "Role updated")}>{["viewer", "operator", "inspector", "admin"].map((r) => <option key={r}>{r}</option>)}</select></td>
            <td><Switch label={`Active ${u.username}`} checked={!!u.active} disabled={u.id === me.id} onChange={(v) => run(() => api(`/api/users/${u.id}`, { method: "PATCH", body: { active: v } }), v ? "Activated" : "Deactivated")} /></td></tr>
        ))}</tbody></table>
      <hr className="divider" />
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, alignItems: "end" }}>
        <label className="field"><span>Username</span><input data-testid="user-username-input" className="input" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></label>
        <label className="field"><span>Display name</span><input data-testid="user-display-input" className="input" value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} /></label>
        <label className="field"><span>Role</span><select data-testid="user-role-select" className="select" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{["viewer", "operator", "inspector", "admin"].map((r) => <option key={r}>{r}</option>)}</select></label>
        <label className="field"><span>Temporary password</span><input data-testid="user-password-input" className="input" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        <button data-testid="user-add-btn" className="pill accent" disabled={!f.username || !f.display_name || f.password.length < 10} onClick={() => run(async () => { await api("/api/users", { body: f }); setF({ username: "", display_name: "", role: "inspector", password: "" }); }, "User created")}><Icon name="plus" size={18} />Add user</button>
      </div>
    </section>
  );
}

function DataTab() {
  const toast = useToast();
  const exportSet = async () => {
    try {
      const d = await api<{ annotations: unknown[] }>("/api/datasets/findings");
      const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }));
      Object.assign(document.createElement("a"), { href: url, download: `confirmed-findings-coco-${new Date().toISOString().slice(0, 10)}.json` }).click();
      URL.revokeObjectURL(url);
      toast(`Exported ${d.annotations.length} boxed findings`);
    } catch (e) { toast((e as ApiError).message, "error"); }
  };
  return (
    <section className="glass card">
      <div className="card-head"><h2>Training data</h2></div>
      <p className="muted small" style={{ marginTop: 0 }}>Every confirmed finding with a box is a labelled example. Export them in COCO format to train a local damage detector later (for example RF-DETR, Apache-2.0). This replaces the “unavailable” local damage capability once trained and evaluated. Only reuse images you have the authority to train on.</p>
      <button data-testid="export-coco-btn" className="pill accent" onClick={exportSet}><Icon name="download" size={18} />Export confirmed findings (COCO JSON)</button>
    </section>
  );
}

export default function SettingsPage() {
  return <Suspense fallback={<Skeleton h={400} />}><Settings /></Suspense>;
}
