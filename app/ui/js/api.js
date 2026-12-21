import { useState, useEffect } from "./lib.js";
import { ui, toast } from "./store.js";

// Cuántos valores ha releído el router tras escribirlos (cabecera X-Router-Verified)
let verifiedTotal = 0;

export async function api(path, { method = "GET", body, signal } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw Object.assign(new Error("No se puede contactar con el panel. ¿Está el servidor encendido?"), { status: 0 });
  }
  // Sesión caducada o cerrada: volver a la pantalla de entrada
  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    if (location.pathname !== "/entrar") location.assign("/entrar?next=" + encodeURIComponent(location.pathname + location.search));
    throw Object.assign(new Error("Sesión no iniciada"), { status: 401 });
  }
  // Mientras no exista el backend de NextDNS, esas rutas usan datos de ejemplo (claramente marcados)
  if (res.status === 404 && path.startsWith("/api/dns") && (method === "GET" || ui.get().demoDns)) { // una escritura nunca se simula si NextDNS es real
    const demo = await import("./dns-demo.js");
    if (!ui.get().demoDns) ui.set({ demoDns: true });
    return demo.handle(path, method, body);
  }
  verifiedTotal += Number(res.headers.get("X-Router-Verified") || 0);
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("json") ? await res.json().catch(() => ({})) : await res.text();
  if (!res.ok) {
    const d = data && data.detail;
    const msg = Array.isArray(d) ? d.map((e) => e.msg).join(", ") : d || `Error ${res.status}`;
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return data;
}

// Ejecuta una acción de escritura y cuenta el resultado: toast de éxito (con «comprobado» si lo hubo) o de error
export async function act(fn, okMsg, { quiet = false } = {}) {
  const before = verifiedTotal;
  try {
    const r = await fn();
    if (!quiet && okMsg) toast(okMsg, { detail: verifiedTotal > before ? "Comprobado en el router" : undefined });
    return r === undefined ? true : r;
  } catch (e) {
    toast(e.message, { kind: "bad" });
    return undefined;
  }
}

// ---- lecturas con caché y revalidación (stale-while-revalidate) ----
const cache = new Map();      // clave → { data, error, ts, loading }
const inflight = new Map();
const subs = new Map();       // clave → Set(fn)
const notify = (k) => subs.get(k)?.forEach((f) => f());

export function load(key, { force = false } = {}) {
  const e = cache.get(key);
  if (!force && e && e.loading) return inflight.get(key);
  cache.set(key, { ...(e || {}), loading: true });
  notify(key);
  const p = api(key)
    .then((data) => cache.set(key, { data, error: null, ts: Date.now(), loading: false }))
    .catch((error) => cache.set(key, { ...(cache.get(key) || {}), error, loading: false, ts: Date.now() }))
    .finally(() => { inflight.delete(key); notify(key); });
  inflight.set(key, p);
  return p;
}

export function invalidate(prefix) {
  for (const [k, e] of cache) {
    if (k.startsWith(prefix)) { cache.set(k, { ...e, ts: 0 }); if (subs.get(k)?.size) load(k, { force: true }); }
  }
}

export function useApi(path, { every = 0, enabled = true } = {}) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!enabled || !path) return;
    const f = () => tick((n) => n + 1);
    if (!subs.has(path)) subs.set(path, new Set());
    subs.get(path).add(f);
    const e = cache.get(path);
    if (!e || !e.ts || (every && Date.now() - e.ts > every)) load(path);
    let timer;
    if (every) {
      timer = setInterval(() => { if (!document.hidden) load(path, { force: true }); }, every);
    }
    const onVis = () => { if (!document.hidden && every) { const c = cache.get(path); if (!c || Date.now() - c.ts > every) load(path, { force: true }); } };
    document.addEventListener("visibilitychange", onVis);
    f();
    return () => { subs.get(path)?.delete(f); clearInterval(timer); document.removeEventListener("visibilitychange", onVis); };
  }, [path, enabled, every]);
  const e = (path && cache.get(path)) || {};
  return {
    data: e.data, error: e.error, ts: e.ts,
    loading: enabled && !!path && e.data === undefined && !e.error,
    refreshing: !!e.loading,
    reload: () => load(path, { force: true }),
  };
}
