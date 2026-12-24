import { html, useState, useEffect, useRef, useMemo } from "./lib.js";
import { Icon } from "./icons.js";
import { GROUPS, PAGES, go, href } from "./nav.js";
import { useApi } from "./api.js";
import { ui, setTheme, setDensity, toast } from "./store.js";
import { Button, IconButton, Pill, Segmented, Dialog, Kbd, Status, Field, Banner, PasswordInput } from "./ui.js";
import { fmtUptime, norm } from "./format.js";
import { useMe } from "./auth.js";

// Acción que hace falta para ver cada pantalla (si no la tienes, no aparece en el menú)
const PAGE_NEEDS = { inicio: "red.ver", dispositivos: "dispositivos.ver", actividad: "actividad.ver_todo", conexion: "red.ver", dns: "dns.ver_config",
  wifi: "wifi.ver", seguridad: "red.ver", telefono: "telefono.ver", avisos: "avisos.ver", automatizaciones: "auto.ver", diagnostico: "diagnostico.ejecutar", mantenimiento: "diagnostico.ver", usuarios: "usuarios.admin" };
export const pageAllowed = (can, id) => can(PAGE_NEEDS[id]);

export function Rail({ page }) {
  const { can, ready } = useMe();
  const status = useApi("/api/status", { every: 10000 });
  const hosts = useApi("/api/hosts", { every: 30000 });
  const health = useApi("/api/dns/health", { every: 60000, enabled: ready && can("dns.ver_config") });
  const active = (hosts.data || []).filter((h) => h.active).length;
  const warns = (health.data?.checks || []).filter((c) => c.tone === "warn" || c.tone === "bad").length;
  const badge = { dispositivos: hosts.data ? { n: active, tip: `${active} conectados` } : null, dns: warns ? { n: warns, tone: "warn", tip: `${warns} avisos de salud` } : null };
  const close = () => ui.set({ navOpen: false });
  return html`<aside class="rail" aria-label="Navegación principal">
    <a class="rail-brand" href=${href("inicio")} onClick=${close}><${Icon} name="logo" size=${22} />
      <span><b>Router</b><small>${status.data?.device?.model?.replace("_GPON", "") || "Sagemcom"}</small></span></a>
    <nav>${GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => pageAllowed(can, i.id)) })).filter((g) => g.items.length).map((g) => html`<p class="rail-group">${g.title}</p>${g.items.map((i) => {
      const b = badge[i.id];
      return html`<a class="link" href=${href(i.id)} aria-current=${page === i.id ? "page" : undefined} onClick=${close}>
        <${Icon} name=${i.icon} />${i.label}${b && html`<span class=${`badge-n ${b.tone || ""}`} title=${b.tip}>${b.n}</span>`}</a>`;
    })}`)}</nav>
    <div class="rail-foot">
      <div class="row"><span>Router activo</span><b>${status.data ? fmtUptime(status.data.device.uptime) : "—"}</b></div>
      <div class="row"><span>NextDNS</span><b>${health.data?.profile || "—"}</b></div>
      ${status.data?.mock && html`<div class="row only-sm"><span>Router</span><b>Simulado</b></div>`}
      ${ui.use().demoDns && html`<div class="row only-sm"><span>NextDNS</span><b>Datos de ejemplo</b></div>`}
    </div></aside>`;
}

export function Topbar() {
  const status = useApi("/api/status", { every: 10000 });
  const me = useApi("/api/auth/me");
  const s = ui.use();
  const online = status.data?.wan?.up;
  return html`<div class="topbar">
    <${IconButton} icon="menu" label="Abrir menú" class="menu-btn" onClick=${() => ui.set({ navOpen: true })} />
    ${status.data
      ? html`<${Status} tone=${online ? "ok" : "bad"}>${online ? "Internet conectado" : "Sin Internet"}<//>
          <span class="faint hide-sm">${status.data.host}</span>`
      : status.error ? html`<${Status} tone="bad">Router sin respuesta<//>` : html`<span class="faint">Conectando…</span>`}
    ${status.data?.mock && html`<${Pill} tone="warn">Router simulado<//>`}
    ${s.demoDns && html`<${Pill} tone="warn">NextDNS: datos de ejemplo<//>`}
    <span class="right"></span>
    <${Button} size="sm" icon="search" onClick=${() => ui.set({ palette: true })} aria-label="Buscar o ir a… (Control K)"><span class="hide-sm">Buscar o ir a… <${Kbd}>Ctrl K<//></span><//>
    <${IconButton} icon="users" label=${me.data ? `Cuenta de ${me.data.user.display}` : "Cuenta"} onClick=${() => ui.set({ account: true })} />
    <${IconButton} icon=${s.theme === "dark" ? "moon" : s.theme === "light" ? "sun" : "sliders"} label="Apariencia" onClick=${() => ui.set({ appearance: true })} />
  </div>`;
}

export function Account() {
  const s = ui.use();
  const me = useApi("/api/auth/me", { enabled: s.account });
  const pol = useApi("/api/auth/policy", { enabled: s.account && me.data?.auth !== false });
  const rules = pol.data?.rules?.join(" · ") || "Al menos 10 caracteres";
  const [v, setV] = useState({ current: "", next: "", again: "" });
  const [err, setErr] = useState("");
  if (!s.account) return null;
  const forced = !!me.data?.user?.must_change;  // contraseña provisional: no se puede cerrar hasta cambiarla
  const close = () => { if (forced) return; ui.set({ account: false }); setV({ current: "", next: "", again: "" }); setErr(""); };
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const logout = async () => { await fetch("/api/auth/logout", { method: "POST" }); location.assign("/entrar"); };
  const change = async () => {
    setErr("");
    if (v.next !== v.again) return setErr("Las dos contraseñas no coinciden");
    const res = await fetch("/api/auth/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current: v.current, new: v.next }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return setErr(d.detail || `Error ${res.status}`);
    toast("Contraseña cambiada; se han cerrado tus otras sesiones");
    if (forced) return location.reload();
    close();
  };
  const u = me.data?.user;
  return html`<${Dialog} title="Tu cuenta" onClose=${close} actions=${html`${!forced && html`<${Button} onClick=${close}>Cerrar<//>`}${me.data?.auth !== false && html`<${Button} onClick=${logout}>Cerrar sesión<//>`}`}>
    <dl class="kv"><dt>Usuario</dt><dd>${u ? `${u.display} (${u.name})` : "—"}</dd><dt>Rol</dt><dd>${u?.role === "admin" ? "Administrador" : u?.role || "—"}</dd></dl>
    ${me.data?.auth === false ? html`<${Banner} tone="warn">El acceso con contraseña está desactivado (AUTH_DISABLED).<//>` : html`
      <b>Cambiar contraseña</b>
      <${Field} label="Contraseña actual"><${PasswordInput} class="input" autocomplete="current-password" value=${v.current} onInput=${set("current")} /><//>
      <${Field} label="Contraseña nueva" hint=${rules}><${PasswordInput} class="input" autocomplete="new-password" value=${v.next} onInput=${set("next")} /><//>
      <${Field} label="Repite la nueva" error=${err}><${PasswordInput} class="input" autocomplete="new-password" value=${v.again} onInput=${set("again")} /><//>
      <div><${Button} kind="primary" disabled=${!v.current || !v.next} onClick=${change}>Cambiar contraseña<//></div>`}
  <//>`;
}

export function Appearance() {
  const s = ui.use();
  if (!s.appearance) return null;
  const close = () => ui.set({ appearance: false });
  return html`<${Dialog} title="Apariencia" onClose=${close} actions=${html`<${Button} onClick=${close}>Cerrar<//>`}>
    <div class="field"><span class="label">Tema</span><${Segmented} label="Tema" value=${s.theme} onChange=${setTheme}
      options=${[{ value: "auto", label: "Automático" }, { value: "light", label: "Claro" }, { value: "dark", label: "Oscuro" }]} /></div>
    <div class="field"><span class="label">Densidad de filas</span><${Segmented} label="Densidad" value=${s.density} onChange=${setDensity}
      options=${[{ value: "compact", label: "Compacta" }, { value: "normal", label: "Normal" }, { value: "comfortable", label: "Cómoda" }]} /></div>
  <//>`;
}

export function Shortcuts() {
  const s = ui.use();
  if (!s.help) return null;
  const close = () => ui.set({ help: false });
  return html`<${Dialog} title="Atajos de teclado" onClose=${close} actions=${html`<${Button} onClick=${close}>Cerrar<//>`}>
    <dl class="kv"><dt><${Kbd}>Ctrl K<//></dt><dd>Buscar dispositivos o ir a una pantalla</dd>
      <dt><${Kbd}>/<//></dt><dd>Enfocar el buscador de la pantalla</dd>
      <dt><${Kbd}>G<//> y una letra</dt><dd>Ir a una pantalla (la letra aparece en la paleta)</dd>
      <dt><${Kbd}>Esc<//></dt><dd>Cerrar paneles y menús</dd>
      <dt><${Kbd}>?<//></dt><dd>Esta ayuda</dd></dl><//>`;
}

const flat = (x) => norm(x).replace(/-/g, "");
export function Palette() {
  const s = ui.use();
  const hosts = useApi("/api/hosts", { enabled: s.palette });
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef();
  useEffect(() => { if (s.palette) { setQ(""); setSel(0); setTimeout(() => inputRef.current?.focus(), 0); } }, [s.palette]);
  const items = useMemo(() => {
    const all = [
      ...PAGES.map((p) => ({ group: "Ir a", label: p.label, icon: p.icon, hint: `G ${p.key.toUpperCase()}`, run: () => go(p.id), hay: flat(`${p.label} ${p.group}`) })),
      { group: "Acciones", label: "Cambiar tema (claro / oscuro)", icon: "sun", run: () => setTheme(ui.get().theme === "dark" ? "light" : "dark"), hay: "tema claro oscuro apariencia" },
      { group: "Acciones", label: "Ver atajos de teclado", icon: "info", hint: "?", run: () => ui.set({ help: true }), hay: "atajos teclado ayuda" },
      ...(hosts.data || []).map((h) => ({ group: "Dispositivos", label: h.name, icon: "devices", hint: h.ip, run: () => go(`dispositivos/${h.mac}`), hay: flat(`${h.name} ${h.ip} ${h.mac} ${h.type}`) })),
    ];
    const words = flat(q).split(/\s+/).filter(Boolean);
    return all.filter((i) => words.every((w) => i.hay.includes(w))).slice(0, 40);
  }, [q, hosts.data]);
  if (!s.palette) return null;
  const close = () => ui.set({ palette: false });
  const runItem = (i) => { close(); i.run(); };
  const onKey = (e) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowDown") { e.preventDefault(); setSel((x) => Math.min(items.length - 1, x + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((x) => Math.max(0, x - 1)); }
    else if (e.key === "Enter" && items[sel]) runItem(items[sel]);
  };
  let lastGroup = "";
  return html`<div class="palette-wrap" onMouseDown=${(e) => e.target === e.currentTarget && close()}>
    <div class="palette" role="dialog" aria-modal="true" aria-label="Paleta de comandos">
      <input ref=${inputRef} value=${q} placeholder="Buscar dispositivos o ir a una pantalla…" aria-label="Buscar"
        onInput=${(e) => { setQ(e.target.value); setSel(0); }} onKeyDown=${onKey} />
      <ul role="listbox">${items.length === 0 ? html`<li class="grp">Sin resultados para «${q}»</li>` : items.map((i, n) => {
        const head = i.group !== lastGroup ? html`<li class="grp">${i.group}</li>` : null; lastGroup = i.group;
        return html`${head}<li><button role="option" aria-selected=${sel === n} onMouseMove=${() => setSel(n)} onClick=${() => runItem(i)}>
          <${Icon} name=${i.icon} />${i.label}${i.hint && html`<span class="hint">${i.hint}</span>`}</button></li>`;
      })}</ul></div></div>`;
}

// Atajos globales: Ctrl/Cmd+K, "/" y "G" + letra
export function useGlobalKeys() {
  useEffect(() => {
    let gAt = 0;
    const typing = (t) => t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ui.set({ palette: !ui.get().palette }); return; }
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") { const el = document.querySelector("[data-search]"); if (el) { e.preventDefault(); el.focus(); } return; }
      if (e.key === "?") { ui.set({ help: true }); return; }
      if (e.key.toLowerCase() === "g") { gAt = Date.now(); return; }
      if (gAt && Date.now() - gAt < 1200) {
        const p = PAGES.find((x) => x.key === e.key.toLowerCase());
        gAt = 0;
        if (p) go(p.id);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}
