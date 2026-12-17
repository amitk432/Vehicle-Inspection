"use client";

import { useCallback, useEffect, useRef, useState } from "react";

let csrf = "";
export const setCsrf = (t: string) => { csrf = t; };

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: { field: string; message: string }[]) { super(message); }
}

async function parse(res: Response) {
  const body = res.headers.get("content-type")?.includes("json") ? await res.json() : null;
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && !location.pathname.startsWith("/login")) location.href = "/login";
    throw new ApiError(res.status, typeof body?.detail === "string" ? body.detail : `Request failed (${res.status})`, body?.errors);
  }
  return body;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const method = init.method ?? (init.body || init.form ? "POST" : "GET");
  const headers: Record<string, string> = {};
  if (method !== "GET") headers["x-csrf-token"] = csrf;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(path, { method, headers, credentials: "same-origin", body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined) });
  } catch {
    throw new ApiError(0, "You appear to be offline, or the server is not reachable.");
  }
  return parse(res);
}

/** Multipart upload with genuine byte-level progress (fetch cannot report upload progress). */
export function uploadWithProgress<T>(path: string, form: FormData, onProgress: (sent: number, total: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", path);
    xhr.setRequestHeader("x-csrf-token", csrf);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded, e.total);
    xhr.onerror = () => reject(new ApiError(0, "Upload interrupted. Check the connection and retry."));
    xhr.onload = () => {
      let body: { detail?: string } | null = null;
      try { body = JSON.parse(xhr.responseText); } catch { /* non-JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as T);
      else reject(new ApiError(xhr.status, body?.detail ?? `Upload failed (${xhr.status})`));
    };
    xhr.send(form);
  });
}

/** GET with optional polling. Keeps last good data while refreshing; exposes error and reload. */
export function useApi<T>(path: string | null, opts: { every?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(!!path);
  const alive = useRef(true);
  const load = useCallback(async () => {
    if (!path) return;
    try {
      const d = await api<T>(path);
      if (alive.current) { setData(d); setError(null); }
    } catch (e) {
      if (alive.current) setError(e as ApiError);
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    alive.current = true;
    setLoading(!!path);
    load();
    const t = opts.every ? setInterval(() => document.visibilityState === "visible" && load(), opts.every) : undefined;
    return () => { alive.current = false; if (t) clearInterval(t); };
  }, [load, path, opts.every]);
  return { data, error, loading, reload: load, setData };
}
