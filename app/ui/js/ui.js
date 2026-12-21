import { html, useState, useEffect, useRef } from "./lib.js";
import { Icon } from "./icons.js";
import { ui, dismissToast, closeMenu } from "./store.js";
import { useMe } from "./auth.js";

/* ---------- permisos ---------- */
// Lo que no puedes hacer no se muestra (el servidor además lo rechaza). `needs` en un control, o <Can a="…"> en una zona.
export function Can({ a, children, otherwise = null }) {
  const { can, ready } = useMe();
  if (!ready) return null; // hasta saber quién eres no se pinta (así tampoco se piden datos que no te tocan)
  return (Array.isArray(a) ? a.some(can) : can(a)) ? children : otherwise;
}

/* ---------- acciones ---------- */
// onClick puede devolver una promesa: mientras tanto el botón queda ocupado y conserva su texto
export function Button(props) {
  if (props.needs) { const { needs, ...rest } = props; return html`<${Can} a=${needs}><${ButtonBase} ...${rest} /><//>`; }
  return html`<${ButtonBase} ...${props} />`;
}
function ButtonBase({ children, icon, kind = "", size = "", onClick, busy, class: extra = "", ...rest }) {
  const [running, setRunning] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const run = async (e) => {
    if (!onClick) return;
    const r = onClick(e);
    if (r && typeof r.then === "function") {
      setRunning(true);
      try { await r; } finally { if (alive.current) setRunning(false); }
    }
  };
  return html`<button type="button" ...${rest} class=${`btn ${kind} ${size} ${extra}`.trim()} aria-busy=${running || busy ? "true" : undefined}
    disabled=${rest.disabled || running} onClick=${run}>${icon && html`<${Icon} name=${icon} />`}${children}</button>`;
}
export function IconButton({ icon, label, onClick, kind = "ghost", ...rest }) {
  return html`<${Button} ...${rest} kind=${`${kind} icon-only`} aria-label=${label} data-tip=${label} onClick=${onClick}><${Icon} name=${icon} /><//>`;
}

// Campo de contraseña con ojo para verla. Acepta las mismas props que un <input>.
export function PasswordInput({ class: cls = "input", ...rest }) {
  const [show, setShow] = useState(false);
  return html`<span class="pw"><input ...${rest} class=${`${cls} pw-input`} type=${show ? "text" : "password"} />
    <button type="button" class="pw-eye" aria-label=${show ? "Ocultar la contraseña" : "Mostrar la contraseña"} aria-pressed=${show} data-tip=${show ? "Ocultar" : "Mostrar"}
      disabled=${rest.disabled} onClick=${() => setShow(!show)}><${Icon} name=${show ? "eye-off" : "eye"} /></button></span>`;
}

// onChange devuelve una promesa; si no devuelve nada o false (fallo), el interruptor vuelve a su valor
export function Switch({ needs, ...props }) {
  const { can } = useMe();
  if (needs && !can(needs)) return html`<span class="muted" aria-label=${props.label || undefined}>${props.checked ? "Activado" : "Desactivado"}</span>`;
  return html`<${SwitchBase} ...${props} />`;
}
function SwitchBase({ checked, onChange, label, disabled }) {
  const [v, setV] = useState(!!checked);
  const [busy, setBusy] = useState(false);
  useEffect(() => setV(!!checked), [checked]);
  const change = async (e) => {
    const next = e.target.checked;
    setV(next); setBusy(true);
    let ok;
    try { ok = await onChange(next); } catch { ok = undefined; }
    setBusy(false);
    if (ok === undefined || ok === false) setV(!next);
  };
  return html`<label class="switch"><input type="checkbox" role="switch" checked=${v} disabled=${disabled || busy} onChange=${change} />
    <span class="track"></span>${label && html`<span>${label}</span>`}</label>`;
}
export function Check({ needs, ...props }) {
  const { can } = useMe();
  if (needs && !can(needs)) return html`<span class="muted">${props.label}: ${props.checked ? "sí" : "no"}</span>`;
  return html`<${CheckBase} ...${props} />`;
}
function CheckBase({ checked, onChange, label, disabled }) {
  return html`<label class="check"><input type="checkbox" checked=${!!checked} disabled=${disabled} onChange=${(e) => onChange(e.target.checked)} /><span>${label}</span></label>`;
}
export function Segmented({ value, options, onChange, label }) {
  return html`<div class="segmented" role="group" aria-label=${label}>${options.map((o) => html`
    <button type="button" aria-pressed=${value === o.value} onClick=${() => onChange(o.value)}>${o.label}</button>`)}</div>`;
}
export function Tabs({ tabs, value, onChange }) {
  const onKey = (e) => {
    const i = tabs.findIndex((t) => t.id === value);
    const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
    if (n == null) return;
    e.preventDefault(); onChange(tabs[(n + tabs.length) % tabs.length].id);
  };
  return html`<div class="tabs" role="tablist" onKeyDown=${onKey}>${tabs.map((t) => html`
    <button role="tab" type="button" aria-selected=${value === t.id} tabindex=${value === t.id ? 0 : -1} onClick=${() => onChange(t.id)}>${t.label}</button>`)}</div>`;
}

/* ---------- formularios ---------- */
export function Field({ label, hint, error, children, ...rest }) {
  return html`<label class="field" ...${rest}><span class="label">${label}</span>${children}
    ${error ? html`<span class="err" role="alert">${error}</span>` : hint ? html`<span class="hint">${hint}</span>` : null}</label>`;
}
// `needs`: si no tienes ese permiso, la fila se queda como información (con `shown`, si lo hay) y sin el control
export function Setting({ title, desc, children, scope, needs, shown }) {
  const { can } = useMe();
  const ctl = !needs || can(needs) ? children : shown;
  return html`<div class="setting"><div class="what"><b>${title} ${scope && html`<${Scope} kind=${scope} />`}</b>${desc && html`<span>${desc}</span>`}</div>
    <div class="ctl">${ctl}</div></div>`;
}
export function Scope({ kind }) {
  const m = { net: ["globe", "Toda la red", "net"], router: ["router", "Solo el router", ""], device: ["devices", "Solo este aparato", ""], dns: ["shield", "Perfil de NextDNS", ""] };
  const [icon, text, cls] = m[kind] || m.router;
  return html`<span class=${`scope ${cls}`}><${Icon} name=${icon} size=${12} />${text}</span>`;
}

/* ---------- estado ---------- */
const TONE_ICON = { ok: "check-circle", warn: "alert", bad: "x-circle", off: "minus-circle" };
export function Status({ tone = "off", icon, children }) {
  return html`<span class=${`status ${tone}`}><${Icon} name=${icon || TONE_ICON[tone]} />${children}</span>`;
}
export const Pill = ({ tone = "", children }) => html`<span class=${`pill ${tone}`}>${children}</span>`;
export const Kbd = ({ children }) => html`<kbd>${children}</kbd>`;

/* ---------- estructura ---------- */
export function PageHead({ title, desc, children }) {
  useEffect(() => { document.title = `${title} · Router`; }, [title]);
  return html`<header class="page-head"><div><h1>${title}</h1>${desc && html`<p>${desc}</p>`}</div>${children && html`<div class="actions">${children}</div>`}</header>`;
}
export function Panel({ title, desc, tools, children, flush, id, ...rest }) {
  return html`<section class="panel" id=${id} ...${rest}>
    ${(title || tools) && html`<div class="panel-head"><div>${title && html`<h2>${title}</h2>`}${desc && html`<p>${desc}</p>`}</div>${tools && html`<div class="tools">${tools}</div>`}</div>`}
    <div class=${`panel-body ${flush ? "flush" : ""}`}>${children}</div></section>`;
}
export function Banner({ tone = "info", title, children, actions }) {
  const icon = tone === "warn" ? "alert" : tone === "bad" ? "x-circle" : "info";
  return html`<div class=${`banner ${tone}`} role=${tone === "bad" ? "alert" : "status"}><${Icon} name=${icon} />
    <div>${title && html`<b>${title}</b> `}${children}</div>${actions && html`<div class="actions">${actions}</div>`}</div>`;
}
export function SectionNav({ items, base, current }) {
  return html`<nav class="section-nav" aria-label="Secciones">${items.map((i) => html`
    <a href=${`/${base}/${i.id}`} aria-current=${current === i.id ? "true" : undefined}>${i.label}</a>`)}</nav>`;
}

/* ---------- carga, vacío, error ---------- */
export function Skel({ rows = 3, h = 16 }) {
  return html`<div class="delay" aria-busy="true" aria-label="Cargando" style="display:grid;gap:12px">${Array.from({ length: rows }, (_, i) =>
    html`<div class="skeleton" style=${`height:${h}px;width:${i % 3 === 2 ? "62%" : "100%"}`}></div>`)}</div>`;
}
export function Empty({ icon = "info", title, children }) {
  return html`<div class="empty"><${Icon} name=${icon} size=${20} /><h3>${title}</h3>${children && html`<div>${children}</div>`}</div>`;
}
export function ErrorState({ error, onRetry }) {
  return html`<div class="empty" role="alert"><${Icon} name="x-circle" size=${20} /><h3>No se pudo cargar</h3>
    <p>${error?.message || "Error desconocido"}</p>${onRetry && html`<${Button} icon="refresh" onClick=${onRetry}>Reintentar<//>`}</div>`;
}
// res = resultado de useApi. children recibe los datos.
export function View({ res, rows = 4, children }) {
  if (res.error && res.data === undefined) return html`<${ErrorState} error=${res.error} onRetry=${res.reload} />`;
  if (res.data === undefined) return html`<div class="panel-body"><${Skel} rows=${rows} /></div>`;
  return children(res.data);
}

/* ---------- capas: diálogos, menú, panel lateral, avisos ---------- */
const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
function useTrap(onClose) {
  const ref = useRef();
  useEffect(() => {
    const prev = document.activeElement;
    const el = ref.current;
    (el.querySelector("[autofocus]") || el.querySelector(FOCUSABLE))?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      if (e.key === "Tab") {
        const f = [...el.querySelectorAll(FOCUSABLE)];
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    el.addEventListener("keydown", onKey);
    return () => { el.removeEventListener("keydown", onKey); prev?.focus?.(); };
  }, []);
  return ref;
}
export function Dialog({ title, onClose, children, actions, wide }) {
  const ref = useTrap(onClose);
  return html`<div class="dialog-wrap" onMouseDown=${(e) => e.target === e.currentTarget && onClose()}>
    <div class=${`dialog ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label=${title} ref=${ref}>
      <h2>${title}</h2><div class="stack-s">${children}</div>
      ${actions && html`<div class="form-actions">${actions}</div>`}</div></div>`;
}
export function Drawer({ title, onClose, children }) {
  const ref = useTrap(onClose);
  return html`<aside class="drawer" role="dialog" aria-modal="false" aria-label=${title} ref=${ref}>
    <div class="drawer-head"><h2 style="flex:1">${title}</h2><${IconButton} icon="x" label="Cerrar" onClick=${onClose} /></div>
    <div class="drawer-body">${children}</div></aside>`;
}

function ConfirmDialog({ d }) {
  const [text, setText] = useState("");
  const ok = !d.typed || text.trim() === d.typed;
  return html`<${Dialog} title=${d.title} onClose=${() => d.done(false)} actions=${html`
      <${Button} onClick=${() => d.done(false)}>Cancelar<//>
      <${Button} kind=${d.danger ? "danger solid" : "primary"} disabled=${!ok} onClick=${() => d.done(true)}>${d.confirm}<//>`}>
    ${d.body && html`<div class="muted">${d.body}</div>`}
    ${d.typed && html`<${Field} label=${`Escribe «${d.typed}» para confirmar`}><input class="input" value=${text} autofocus
      onInput=${(e) => setText(e.target.value)} onKeyDown=${(e) => e.key === "Enter" && ok && d.done(true)} /><//>`}
  <//>`;
}

function MenuView({ m }) {
  const ref = useRef();
  const [pos, setPos] = useState({ left: m.x, top: m.y });
  useEffect(() => {
    const el = ref.current, r = el.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(m.x, innerWidth - r.width - 8)), top: Math.max(8, Math.min(m.y, innerHeight - r.height - 8)) });
    el.querySelector("button")?.focus();
    const close = () => closeMenu();
    const onDown = (e) => { if (!el.contains(e.target)) close(); };
    const onKey = (e) => {
      if (e.key === "Escape") { close(); m.returnFocus?.focus?.(); }
      const bs = [...el.querySelectorAll("button")];
      const i = bs.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); bs[(i + 1) % bs.length]?.focus(); }
      if (e.key === "ArrowUp") { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length]?.focus(); }
    };
    document.addEventListener("mousedown", onDown); document.addEventListener("keydown", onKey);
    addEventListener("resize", close); addEventListener("scroll", close, true);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); removeEventListener("resize", close); removeEventListener("scroll", close, true); };
  }, []);
  return html`<div class="menu" role="menu" ref=${ref} style=${`left:${pos.left}px;top:${pos.top}px`}>${m.items.map((it) =>
    it.hr ? html`<hr />` : html`<button role="menuitem" class=${it.danger ? "danger" : ""} disabled=${it.disabled}
      onClick=${() => { closeMenu(); it.onClick(); }}>${it.icon && html`<${Icon} name=${it.icon} />`}${it.label}</button>`)}</div>`;
}

export function Overlays() {
  const s = ui.use();
  return html`<${Fragment2}>
    ${s.dialogs[0] && html`<${ConfirmDialog} key=${s.dialogs[0].id} d=${s.dialogs[0]} />`}
    ${s.menu && html`<${MenuView} m=${s.menu} />`}
    <div class="toasts" aria-live="polite">${s.toasts.map((t) => html`
      <div class=${`toast ${t.kind}`} key=${t.id} role=${t.kind === "bad" ? "alert" : "status"}>
        <${Icon} name=${t.kind === "bad" ? "x-circle" : "check-circle"} />
        <div class="grow">${t.msg}${t.detail && html`<small>${t.detail}</small>`}</div>
        ${t.action && html`<${Button} size="sm" onClick=${() => { t.action.onClick(); dismissToast(t.id); }}>${t.action.label}<//>`}
        <${IconButton} icon="x" label="Cerrar aviso" onClick=${() => dismissToast(t.id)} />
      </div>`)}</div>
  <//>`;
}
function Fragment2({ children }) { return children; }

export async function copy(text, toast) {
  try { await navigator.clipboard.writeText(text); toast?.("Copiado"); } catch { toast?.("No se pudo copiar", { kind: "bad" }); }
}
