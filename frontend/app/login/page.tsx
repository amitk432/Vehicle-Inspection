"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { Icon, Logo } from "@/components/icons";

export default function Login() {
  const [setup, setSetup] = useState<boolean | null>(null);
  const [form, setForm] = useState({ username: "", password: "", display_name: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { api<{ needs_setup: boolean }>("/api/auth/state").then((s) => setSetup(s.needs_setup)).catch((e: ApiError) => setErr(e.message)); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      await api(setup ? "/api/auth/setup" : "/api/auth/login", { body: setup ? form : { username: form.username, password: form.password } });
      location.href = "/";
    } catch (e) {
      setErr((e as ApiError).message);
    } finally { setBusy(false); }
  };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <main id="main" style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
      <form onSubmit={submit} className="glass card rise" style={{ width: "min(440px, 100%)", padding: 34 }} aria-busy={busy}>
        <div className="hstack" style={{ marginBottom: 22 }}>
          <Logo size={44} />
          <div><div className="value" style={{ fontSize: 22 }}>Vehicle Inspection Studio</div><div className="small muted">On-premise · human-reviewed</div></div>
        </div>
        <h1 style={{ fontSize: 28, margin: "0 0 4px", fontWeight: 600 }}>{setup ? "Create the first administrator" : "Welcome back"}</h1>
        <p className="muted small" style={{ marginTop: 0 }}>{setup ? "This account manages users, sources and keys. Use at least 10 characters." : "Sign in with your local account."}</p>
        <div className="stack" style={{ marginTop: 18 }}>
          {setup && <label className="field"><span>Display name</span><input data-testid="login-display-name" className="input" value={form.display_name} onChange={set("display_name")} required autoComplete="name" /></label>}
          <label className="field"><span>Username</span><input data-testid="login-username" className="input" value={form.username} onChange={set("username")} required autoComplete="username" pattern="[a-zA-Z0-9_.\-]{3,64}" /></label>
          <label className="field"><span>Password</span><input data-testid="login-password" className="input" type="password" value={form.password} onChange={set("password")} required minLength={setup ? 10 : 1} autoComplete={setup ? "new-password" : "current-password"} /></label>
          {err && <div data-testid="login-error" className="error-text" role="alert">{err}</div>}
          <button data-testid="login-submit" className="pill accent" disabled={busy || setup === null} style={{ justifyContent: "center", marginTop: 6 }}>
            {busy ? "Please wait…" : setup ? "Create account" : "Sign in"}<Icon name="arrow-right" size={18} />
          </button>
        </div>
      </form>
    </main>
  );
}
