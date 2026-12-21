import { html, useState, useMemo, useEffect, useRef } from "../lib.js";
import { Icon } from "../icons.js";
import { api, act, useApi, invalidate } from "../api.js";
import { Dialog, PageHead, Panel, Button, IconButton, Segmented, Tabs, Field, Setting, Status, Pill, Check, Drawer, Skel, Empty, ErrorState, Banner, Switch, Can } from "../ui.js";
import { openMenu, ask, toast } from "../store.js";
import { norm, ipNum, DAYS, DAY_LABEL, ago, dayhhmm, num } from "../format.js";
import { blockLabel } from "../domain.js";
import { go, href } from "../nav.js";
import { isIp } from "../forms.js";
import Mapa from "./mapa.js";
import { useMe } from "../auth.js";

/* Tres ejes que no se pisan: está conectado o no, tiene Internet o no, y si ya lo has revisado */
const AXES = [
  { k: "conn", label: "Estado", all: "Todos", opts: [["on", "Conectados", (h) => h.active], ["off", "Desconectados", (h) => !h.active]] },
  { k: "net", label: "Internet", all: "Todos", opts: [["ok", "Con Internet", (h) => h.block === "none"], ["blocked", "Bloqueados", (h) => h.block === "always"], ["schedule", "Con horario", (h) => h.block === "schedule"]] },
  { k: "review", label: "Revisión", all: "Todos", opts: [["new", "Sin revisar", (h) => !h.known], ["known", "Conocidos", (h) => h.known]] },
];
const COLS = [
  ["name", "Nombre"], ["ip", "IP"], ["fixed", "IP fija"], ["interface", "Conexión"], ["type", "Tipo"], ["state", "Estado"],
];
/* Tipos de aparato. Lo guardado es el texto tal cual; "" = el que detecta el router */
const DEVICE_TYPES = ["PC", "Laptop", "Smartphone", "Tablet", "TV", "Consola", "Impresora", "Set-top box", "NAS", "Cámara", "Altavoz inteligente", "IoT", "Punto de acceso", "Otro"];
function TypeSelect({ value, detected, extra = [], onChange, ...rest }) {
  const opts = [...new Set([...DEVICE_TYPES, ...extra, value].filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  return html`<select class="select" value=${value || ""} onChange=${(e) => onChange(e.target.value)} ...${rest}>
    <option value="">${detected ? `Detectado por el router (${detected})` : "Sin especificar"}</option>${opts.map((o) => html`<option value=${o}>${o}</option>`)}</select>`;
}
const NO_FILTERS = { type: "", owner: "", group: "", fixed: "", link: "", conn: "", net: "", review: "" };
const devType = (h) => h.user_type || h.type || "";
const uniq = (list) => [...new Set(list.filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
const BLANK = {
  fixed: (h) => !(h.members || [h]).some((m) => m.fixed_ip),
  type: (h) => !devType(h),
};
const keyOf = {
  name: (h) => norm(h.name), ip: (h) => ipNum(h.ip), fixed: (h) => Math.min(...(h.members || [h]).map((m) => (m.fixed_ip ? ipNum(m.fixed_ip) : Infinity))), interface: (h) => norm(h.interface),
  type: (h) => norm(h.type), state: (h) => (h.active ? 0 : 1) * 3 + (h.block === "always" ? 0 : h.block === "schedule" ? 1 : 2),
};

function StateCell({ h }) {
  return html`<span class="row" style="gap:6px;flex-wrap:wrap">
    ${h.active ? html`<${Status} tone="ok">Conectado<//>` : html`<${Status} tone="off">Desconectado<//>`}
    ${h.block === "always" ? html`<${Status} tone="bad" icon="ban">${blockLabel(h)}<//>` : h.block === "schedule" ? html`<${Status} tone="warn" icon="clock">Con horario<//>` : null}</span>`;
}

async function setBlocked(h, blocked, minutes) {
  const r = await act(() => api(`/api/hosts/${h.uid}/block`, { method: "POST", body: { blocked, minutes: minutes || null } }),
    blocked ? `${h.name} bloqueado` : `${h.name} desbloqueado`);
  if (r) invalidate("/api/hosts");
  return r;
}
async function setKnown(h, known) {
  const r = await act(() => api(`/api/hosts/${encodeURIComponent(h.mac)}/known`, { method: "POST", body: { known } }), known ? `${h.name} marcado como conocido` : `${h.name} marcado para revisar`);
  if (r) invalidate("/api/hosts");
  return r;
}

async function saveDetails(h, patch, msg) {
  const body = { name: h.name, fixed_ip: h.fixed_ip || null, type: h.user_type || "", notes: h.notes || "", groups: h.groups || [], ...patch };
  if (body.owner === undefined) delete body.owner;
  const r = await act(() => api(`/api/hosts/${h.uid}/details`, { method: "PUT", body }), msg);
  if (r) invalidate("/api/hosts");
  return r;
}

const nextIp = (ip) => { const p = String(ip).split("."); if (p.length !== 4) return ""; p[3] = String(Number(p[3]) + 1); return p.join("."); };

function QuickEdit({ h, onClose }) {
  const ms = h.members || [h];
  const { can } = useMe();
  const owners = [...new Set((useApi("/api/hosts").data || []).map((x) => x.owner).filter(Boolean))];
  const [f, setF] = useState({ name: h.name, type: h.user_type || "", owner: h.owner || "" });
  const usedTypes = [...new Set((useApi("/api/hosts").data || []).map((x) => x.user_type).filter(Boolean))];
  const [ips, setIps] = useState(Object.fromEntries(ms.map((m) => [m.mac, m.fixed_ip || ""])));
  const bad = ms.some((m) => ips[m.mac].trim() && !isIp(ips[m.mac]));
  const bind = (k) => ({ value: f[k], onInput: (e) => setF({ ...f, [k]: e.target.value }) });
  const save = async () => {
    for (const m of ms) if (!(await saveDetails(m, { name: f.name.trim(), type: f.type.trim(), fixed_ip: ips[m.mac].trim() || null, owner: f.owner.trim() }, ms.length > 1 ? `${m.interface}: guardado` : "Datos guardados"))) return;
    onClose();
  };
  const conseq = () => { const first = ips[ms[0].mac].trim() || ms[0].ip; setIps(Object.fromEntries(ms.map((m, i) => [m.mac, i === 0 ? first : nextIp(ips[ms[i - 1].mac].trim() || first)]))); };
  return html`<${Dialog} title=${`Editar ${h.name}`} onClose=${onClose} actions=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} kind="primary" disabled=${bad || !f.name.trim()} onClick=${save}>Guardar<//>`}>
    <${Field} label="Nombre"><input class="input" autofocus ...${bind("name")} onKeyDown=${(e) => e.key === "Enter" && !bad && save()} /><//>
    <${Field} label="Tipo de aparato"><${TypeSelect} value=${f.type} detected=${h.type} extra=${usedTypes} onChange=${(v) => setF({ ...f, type: v })} /><//>
    ${can("dispositivos.propietario") && html`<${Field} label="Propietario" hint="De quién es: sirve para dar permisos («todo Lorenzo»). Vacío = de nadie."><input class="input" list="owners-list" ...${bind("owner")} /><datalist id="owners-list">${owners.map((o) => html`<option value=${o}></option>`)}</datalist><//>`}
    ${ms.map((m) => html`<${Field} key=${m.mac} label=${ms.length > 1 ? `IP fija · ${m.interface}` : "IP fija"} error=${ips[m.mac].trim() && !isIp(ips[m.mac]) && "IP no válida"} hint=${`Vacío = IP variable. MAC: ${m.mac}`}>
      <span class="row"><input class="input mono" placeholder="192.168.1.xx" value=${ips[m.mac]} onInput=${(e) => setIps({ ...ips, [m.mac]: e.target.value })} />
      <${Button} onClick=${() => setIps({ ...ips, [m.mac]: m.ip })}>Usar ${m.ip}<//></span><//>`)}
    ${ms.length > 1 && html`<div><${Button} icon="link" onClick=${conseq}>Dos IPs seguidas<//></div>`}<//>`;
}

function OwnerDialog({ devices, all, onClose, onSave }) {
  const owners = [...new Set(all.map((x) => x.owner).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const current = [...new Set(devices.map((d) => d.owner || ""))];
  const [v, setV] = useState(current.length === 1 ? current[0] : "");
  const name = v.trim();
  return html`<${Dialog} title=${`Asignar propietario a ${devices.length} ${devices.length === 1 ? "aparato" : "aparatos"}`} onClose=${onClose}
    actions=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} onClick=${() => onSave("")}>Quitar propietario<//><${Button} kind="primary" disabled=${!name} onClick=${() => onSave(name)}>Asignar<//>`}>
    <p class="muted" style="margin:0">El propietario da acceso a otros usuarios: quien tenga permisos sobre «${name || "…"}» podrá actuar sobre estos aparatos.</p>
    <${Field} label="Propietario" hint=${current.length > 1 ? "Ahora tienen propietarios distintos; se pondrá el mismo a todos." : "Elige uno existente o escribe un nombre nuevo."}>
      <input class="input" autofocus list="bulk-owners" value=${v} maxlength="40" onInput=${(e) => setV(e.target.value)} onKeyDown=${(e) => e.key === "Enter" && name && onSave(name)} />
      <datalist id="bulk-owners">${owners.map((o) => html`<option value=${o}></option>`)}</datalist><//>
    <ul class="muted" style="margin:0;padding-left:18px;max-height:140px;overflow:auto">${devices.map((d) => html`<li key=${d.mac}>${d.name}${d.owner ? ` (ahora: ${d.owner})` : ""}</li>`)}</ul><//>`;
}

/* ---------- Optimizar conexión (el servidor lo registra como placebo) ---------- */
function OptimizeDialog({ h, onClose }) {
  const [st, setSt] = useState({ phase: "start" });  // start | running | done | info | error
  const [t, setT] = useState(0);
  const res = st.res;
  useEffect(() => {
    let dead = false;
    api(`/api/optimize/${h.uid}`, { method: "POST" })
      .then((r) => { if (!dead) setSt(r.status === "run" ? { phase: "running", res: r, t0: Date.now() } : { phase: "info", res: r }); })
      .catch((e) => !dead && setSt({ phase: "error", error: e.message }));
    return () => { dead = true; };
  }, []);
  useEffect(() => {
    if (st.phase !== "running") return;
    const total = res.phases.reduce((a, p) => a + p.seconds, 0) * 1000;
    const id = setInterval(() => { const e = Date.now() - st.t0; setT(e); if (e >= total) { clearInterval(id); setSt({ phase: "done", res }); } }, 250);
    return () => clearInterval(id);
  }, [st.phase]);
  let label = "", pct = 0;
  if (st.phase === "running") {
    const total = res.phases.reduce((a, p) => a + p.seconds, 0) * 1000;
    let acc = 0, i = 0;
    while (i < res.phases.length - 1 && t >= acc + res.phases[i].seconds * 1000) { acc += res.phases[i].seconds * 1000; i++; }
    const ph = res.phases[i], within = Math.min(1, (t - acc) / (ph.seconds * 1000));
    const eff = ph.stall ? (within < 0.4 ? within : within < 0.75 ? 0.4 : 0.4 + (within - 0.75) * 2.4) : within; // a veces la barra se queda parada
    label = ph.label + "…";
    pct = Math.min(99, Math.round(((acc + Math.min(1, eff) * ph.seconds * 1000) / total) * 100));
  }
  return html`<${Dialog} title=${`Optimizar la conexión de ${h.name}`} onClose=${onClose}
    actions=${html`<${Button} onClick=${onClose}>${st.phase === "running" ? "Cerrar" : "Listo"}<//>`}>
    ${st.phase === "start" && html`<${Skel} rows=${2} />`}
    ${st.phase === "error" && html`<${Banner} tone="bad">${st.error}<//>`}
    ${st.phase === "info" && html`<p style="margin:0">${res.message}</p>`}
    ${st.phase === "running" && html`<div class="stack">
      <p style="margin:0"><b>${label}</b></p>
      <progress max="100" value=${pct} style="width:100%;height:8px" aria-label="Progreso de la optimización"></progress>
      <p class="muted" style="margin:0">${pct} % · No apagues el aparato ni lo desconectes de la red mientras tanto.</p></div>`}
    ${st.phase === "done" && html`<div class="stack"><${Status} tone="ok">Optimización completada<//>
      <dl class="kv" style="margin:0"><dt>Latencia antes</dt><dd>${num(res.before_ms, 1)} ms</dd><dt>Latencia después</dt><dd>${num(res.after_ms, 1)} ms</dd></dl>
      <p class="muted" style="margin:0">${res.message}</p></div>`}<//>`;
}

function LinkDialog({ h, all, onClose }) {
  const options = all.filter((x) => x.mac !== h.mac && !(h.members || []).some((m) => m.mac === x.mac));
  const [other, setOther] = useState(options[0]?.mac || "");
  const save = async () => { if (await act(() => api("/api/hosts/links", { method: "PUT", body: { macs: [h.mac, other] } }), "Unidos en una sola ficha")) { invalidate("/api/hosts"); onClose(); } };
  return html`<${Dialog} title=${`Unir ${h.name} con otra MAC`} onClose=${onClose} actions=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} kind="primary" disabled=${!other} onClick=${save}>Unir<//>`}>
    <p class="muted" style="margin:0">Para un aparato con Wi-Fi y cable: se verá como una sola fila y podrás darle dos IPs seguidas.</p>
    ${options.length ? html`<${Field} label="La otra MAC"><select class="select" value=${other} onChange=${(e) => setOther(e.target.value)}>${options.map((x) => html`<option value=${x.mac}>${x.name} · ${x.interface} · ${x.mac}</option>`)}</select><//>` : html`<${Empty} icon="devices" title="No hay otros aparatos que unir" />`}<//>`;
}

/* ---------- parrilla de horario 7×24 ---------- */
function ScheduleGrid({ uid }) {
  const res = useApi(`/api/hosts/${uid}/schedule`);
  const [grid, setGrid] = useState(null);
  const [paint, setPaint] = useState(null);
  useEffect(() => { if (res.data) setGrid(JSON.parse(JSON.stringify(res.data.grid || res.data))); }, [res.data]);
  useEffect(() => { const up = () => setPaint(null); addEventListener("pointerup", up); return () => removeEventListener("pointerup", up); }, []);
  if (res.error) return html`<${ErrorState} error=${res.error} onRetry=${res.reload} />`;
  if (!grid) return html`<${Skel} rows=${4} h=${20} />`;
  const set = (d, i, v) => setGrid((g) => ({ ...g, [d]: g[d].map((x, j) => (j === i ? v : x)) }));
  const dirty = JSON.stringify(grid) !== JSON.stringify(res.data.grid || res.data);
  const any = DAYS.some((d) => grid[d].some(Boolean));
  const save = async () => { const r = await act(() => api(`/api/hosts/${uid}/schedule`, { method: "PUT", body: { grid } }), "Horario guardado"); if (r) { res.reload(); invalidate("/api/hosts"); } return r; };
  return html`<div class="stack-s">
    <p class="muted" style="margin:0">Pinta las horas en las que este aparato <b>no</b> tiene Internet. Arrastra para pintar varias.</p>
    <div class="sched" role="grid" aria-label="Horas sin Internet">
      <span></span>${Array.from({ length: 24 }, (_, i) => html`<span class="hd">${i % 6 === 0 ? i : ""}</span>`)}
      ${DAYS.map((d) => html`<${Fragment} key=${d}><span class="dn">${DAY_LABEL[d]}</span>${grid[d].map((on, i) => html`
        <button type="button" class=${`cell ${on ? "on" : ""}`} aria-pressed=${on} aria-label=${`${DAY_LABEL[d]} ${i}:00 ${on ? "sin Internet" : "con Internet"}`}
          onPointerDown=${(e) => { e.preventDefault(); const v = !on; setPaint(v); set(d, i, v); }}
          onPointerEnter=${() => paint !== null && set(d, i, paint)}
          onKeyDown=${(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), set(d, i, !on))}></button>`)}<//>`)}
    </div>
    <div class="row"><${Button} kind="primary" disabled=${!dirty} onClick=${save}>Guardar horario<//>
      ${any && html`<${Button} onClick=${() => setGrid(Object.fromEntries(DAYS.map((d) => [d, Array(24).fill(false)])))}>Quitar todo<//>`}
      ${dirty && html`<span class="muted">Cambios sin guardar</span>`}</div></div>`;
}
const Fragment = ({ children }) => children;

/* ---------- inspector ---------- */
function Resumen({ h }) {
  const { can } = useMe();
  const [form, setForm] = useState({ name: h.name, fixed_ip: h.fixed_ip || "", type: h.user_type || "", notes: h.notes || "" });
  const usedTypes = [...new Set((useApi("/api/hosts").data || []).map((x) => x.user_type).filter(Boolean))];
  useEffect(() => setForm({ name: h.name, fixed_ip: h.fixed_ip || "", type: h.user_type || "", notes: h.notes || "" }), [h.uid]);
  const f = (k) => ({ value: form[k], onInput: (e) => setForm({ ...form, [k]: e.target.value }) });
  const save = async () => {
    const r = await act(() => api(`/api/hosts/${h.uid}/details`, { method: "PUT", body: { name: form.name.trim(), fixed_ip: form.fixed_ip.trim() || null, type: form.type.trim(), notes: form.notes, groups: h.groups || [] } }), "Datos guardados");
    if (r) invalidate("/api/hosts");
    return r;
  };
  return html`<div class="stack">
    <dl class="kv" style="margin:0">
      <dt>Dirección MAC</dt><dd class="mono">${h.mac}</dd>
      <dt>IP actual</dt><dd class="mono">${h.ip}${h.fixed_ip ? html` <${Pill}>Fija<//>` : ""}</dd>
      <dt>Conexión</dt><dd>${h.interface} · ${h.source}</dd>
      <dt>Visto por primera vez</dt><dd>${h.first_seen ? dayhhmm(h.first_seen) : "—"}</dd>
    </dl>
    ${!can("dispositivos.editar") ? html`<dl class="kv" style="margin:0"><dt>Nombre</dt><dd>${h.name}</dd><dt>Tipo</dt><dd>${h.user_type || h.type || "—"}</dd><dt>IP fija</dt><dd class="mono">${h.fixed_ip || "—"}</dd>${h.notes && html`<dt>Notas</dt><dd>${h.notes}</dd>`}</dl>` : html`<${Fragment}>
    <${Field} label="Nombre"><input class="input" ...${f("name")} /><//>
    <${Field} label="Tipo de aparato"><${TypeSelect} value=${form.type} detected=${h.type} extra=${usedTypes} onChange=${(v) => setForm({ ...form, type: v })} /><//>
    <${Field} label="IP fija" hint="Vacío = el router reparte una IP cualquiera. Debe estar dentro del rango de la red."><input class="input mono" inputmode="decimal" placeholder="192.168.1.xx" ...${f("fixed_ip")} /><//>
    <${Field} label="Notas"><textarea class="input" rows="3" ...${f("notes")}></textarea><//>
    <div class="row"><${Button} kind="primary" onClick=${save}>Guardar<//>
      <${Check} checked=${h.known} label="Lo conozco" onChange=${(v) => setKnown(h, v)} /></div><//>`}</div>`;
}

function Internet({ h }) {
  const [min, setMin] = useState("60");
  const blocked = h.block === "always";
  return html`<div class="stack">
    <${Setting} needs="dispositivos.bloquear" shown=${blocked ? html`<${Status} tone="bad">Sin Internet<//>` : html`<${Status} tone="ok">Con Internet<//>`} title=${blocked ? "Sin Internet ahora" : "Tiene Internet"} desc=${blocked ? blockLabel(h) : "Puedes cortarle el acceso de inmediato; vuelve a estar disponible cuando lo reactives."} scope="router">
      ${blocked ? html`<${Button} icon="play" onClick=${() => setBlocked(h, false)}>Reactivar<//>` : html`<${Button} icon="ban" kind="danger" onClick=${() => setBlocked(h, true)}>Bloquear<//>`}
    <//>
    ${!blocked && html`<${Can} a="dispositivos.bloquear"><div class="row wrap">
      <${Field} label="Bloqueo temporal"><select class="select" value=${min} onChange=${(e) => setMin(e.target.value)}>
        ${[["15", "15 minutos"], ["30", "30 minutos"], ["60", "1 hora"], ["120", "2 horas"], ["480", "8 horas"]].map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select><//>
      <${Button} onClick=${() => setBlocked(h, true, Number(min))}>Bloquear durante ese tiempo<//></div><//>`}
    <${Can} a="dispositivos.horario"><h3 style="margin:8px 0 0;font-size:var(--fs-m)">Horario</h3>
    <${ScheduleGrid} uid=${h.uid} /><//></div>`;
}

function DnsTab({ h }) {
  const dev = useApi("/api/dns/devices");
  const m = (dev.data || []).find((d) => d.localIp === h.ip);
  const ui_ = useMemo(() => m, [m]);
  if (dev.error) return html`<${Empty} icon="shield" title="Sin datos de NextDNS">${dev.error.message}<//>`;
  if (!dev.data) return html`<${Skel} rows=${3} />`;
  return html`<div class="stack">
    ${ui_ ? html`<dl class="kv" style="margin:0"><dt>Identificador</dt><dd class="mono">${ui_.id}</dd><dt>Perfil</dt><dd class="mono">${ui_.profile}</dd>
      <dt>Consultas (24 h)</dt><dd>${num(ui_.queries)}</dd><dt>Bloqueadas</dt><dd>${num(ui_.blocked)} (${num((ui_.blocked / ui_.queries) * 100, 1)} %)</dd></dl>`
      : html`<${Banner} tone="info">Este aparato usa el perfil de la red (el que reparte el router por DHCP). Sus consultas aparecen como «sin identificar» en NextDNS.<//>`}
    <${Button} icon="shield" onClick=${() => go("dns/registros")}>Ver sus consultas<//></div>`;
}

function Inspector({ h, onClose }) {
  const { can } = useMe();
  const [tab, setTab] = useState("resumen");
  const tabs = [{ id: "resumen", label: "Resumen" }, ...(can("dispositivos.bloquear") || can("dispositivos.horario") ? [{ id: "internet", label: "Internet" }] : []), ...(can("dns.actividad") ? [{ id: "dns", label: "DNS" }] : [])];
  return html`<${Drawer} title=${h.name} onClose=${onClose}>
    <div class="stack"><div class="row wrap"><${StateCell} h=${h} /><span class="mono muted">${h.ip}</span></div>
      <${Tabs} tabs=${tabs} value=${tab} onChange=${setTab} />
      ${tab === "resumen" ? html`<${Resumen} h=${h} />` : tab === "internet" ? html`<${Internet} h=${h} />` : html`<${DnsTab} h=${h} />`}</div><//>`;
}

/* ---------- página ---------- */
export default function Dispositivos({ route }) {
  const res = useApi("/api/hosts", { every: 30000 });
  const [q, setQ] = useState("");
  const [sort, setSort] = useState({ k: "ip", dir: 1 });
  const [sel, setSel] = useState(new Set());
  const [fl, setFl] = useState(NO_FILTERS);
  const anchor = useRef(null);
  const [editing, setEditing] = useState(null), [linking, setLinking] = useState(null), [ownering, setOwnering] = useState(false), [optimizing, setOptimizing] = useState(null);
  const { can } = useMe();
  const [view, setView] = useState(() => { try { return localStorage.getItem("ui.devView") || "tabla"; } catch { return "tabla"; } });
  const pickView = (v) => { setView(v); try { localStorage.setItem("ui.devView", v); } catch {} };
  const raw = res.data || [];
  const all = useMemo(() => {
    const seen = new Set(), out = [];
    for (const h of raw) {
      if (seen.has(h.mac)) continue;
      const members = [h, ...raw.filter((x) => h.linked_macs?.includes(x.mac) || x.linked_macs?.includes(h.mac))].filter((x, i, a) => a.findIndex((y) => y.mac === x.mac) === i);
      members.forEach((m) => seen.add(m.mac));
      if (members.length === 1) { out.push(h); continue; }
      const main = members.find((m) => m.active) || members[0];
      out.push({ ...main, members, active: members.some((m) => m.active), known: members.every((m) => m.known), block: members.some((m) => m.block === "always") ? "always" : main.block });
    }
    return out;
  }, [raw]);
  const open = route.sub ? all.find((h) => (h.members || [h]).some((m) => m.mac === route.sub)) : null;

  const choices = useMemo(() => ({
    link: uniq(all.flatMap((h) => (h.members || [h]).map((m) => m.interface))),
    type: uniq(all.map(devType)),
    owner: uniq(all.map((h) => h.owner)),
    group: uniq(all.flatMap((h) => h.groups || [])),
  }), [all]);
  const nFilters = Object.values(fl).filter(Boolean).length + (q.trim() ? 1 : 0);
  const clearFilters = () => { setQ(""); setFl(NO_FILTERS); };

  const rows = useMemo(() => {
    const n = norm(q);
    const list = all.filter((h) => {
      for (const ax of AXES) if (fl[ax.k] && !ax.opts.find((o) => o[0] === fl[ax.k])[2](h)) return false;
      const ms = h.members || [h];
      if (fl.link && !ms.some((m) => m.interface === fl.link)) return false;
      if (fl.type && devType(h) !== fl.type) return false;
      if (fl.owner && (fl.owner === "__none" ? h.owner : h.owner !== fl.owner)) return false;
      if (fl.group && !(h.groups || []).includes(fl.group)) return false;
      if (fl.fixed === "yes" && !ms.some((m) => m.fixed_ip)) return false;
      if (fl.fixed === "no" && ms.some((m) => m.fixed_ip)) return false;
      return !n || n.split(/\s+/).every((w) => [h.name, h.ip, ...ms.map((m) => m.mac), ...ms.map((m) => m.fixed_ip), h.type, h.user_type, h.owner, h.interface, h.notes, ...(h.groups || [])].some((v) => norm(v).includes(w)));
    });
    const kf = keyOf[sort.k], blank = BLANK[sort.k];
    // Los que no tienen valor (sin IP fija, sin tipo…) van siempre al final, suba o baje el orden
    return list.sort((a, b) => {
      const ea = blank?.(a) ? 1 : 0, eb = blank?.(b) ? 1 : 0;
      if (ea !== eb) return ea - eb;
      const c = kf(a) > kf(b) ? 1 : kf(a) < kf(b) ? -1 : 0;
      return (ea ? 0 : c * sort.dir) || ipNum(a.ip) - ipNum(b.ip);
    });
  }, [all, q, fl, sort]);

  const on = all.filter((h) => h.active).length;
  const chosen = rows.filter((h) => sel.has(h.mac));
  const hidden = sel.size - chosen.length;
  const onRowClick = (e, h, i) => {
    const inCheck = !!e.target.closest(".check-col");
    const link = e.target.closest("a");
    if (inCheck && /^(LABEL|SPAN)$/.test(e.target.tagName)) return; // el label repite el clic sobre el input
    const mod = e.ctrlKey || e.metaKey || e.shiftKey;
    if (e.target.closest("button") || ((link || e.target.closest("input,select,textarea")) && !mod && !inCheck)) return;
    if (link) e.preventDefault();
    const add = e.ctrlKey || e.metaKey || (inCheck && !e.shiftKey);
    if (e.shiftKey && anchor.current !== null) {
      const a = rows.findIndex((r) => r.mac === anchor.current), b = i;
      if (a >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        const range = rows.slice(lo, hi + 1).map((r) => r.mac);
        setSel((s) => new Set(add || e.ctrlKey || e.metaKey ? [...s, ...range] : range));
        window.getSelection?.()?.removeAllRanges();
        return;
      }
    }
    anchor.current = h.mac;
    setSel((s) => {
      if (add) { const n = new Set(s); n.has(h.mac) ? n.delete(h.mac) : n.add(h.mac); return n; }
      return s.size === 1 && s.has(h.mac) ? new Set() : new Set([h.mac]);
    });
  };
  useEffect(() => {
    const key = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && document.activeElement.type !== "checkbox") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && rows.length) { e.preventDefault(); setSel(new Set(rows.map((h) => h.mac))); }
      else if (e.key === "Escape" && sel.size && !document.querySelector("dialog[open],[role=dialog]")) setSel(new Set());
    };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  }, [rows, sel]);
  const allOn = rows.length > 0 && rows.every((h) => sel.has(h.mac));
  const menu = (e, h) => {
    const r = e.currentTarget.getBoundingClientRect();
    openMenu(r.right - 180, r.bottom + 4, [
      can("dispositivos.editar") && { icon: "edit", label: "Editar nombre, tipo e IP…", onClick: () => setEditing(h) },
      !can("dispositivos.ip_fija") ? null : h.fixed_ip ? { icon: "x", label: `Quitar IP fija (${h.fixed_ip})`, onClick: () => saveDetails(h, { fixed_ip: null }, "IP fija quitada") }
        : { icon: "plug", label: `Fijar la IP actual (${h.ip})`, onClick: () => saveDetails(h, { fixed_ip: h.ip }, `${h.name} tendrá siempre ${h.ip}`) },
      !can("dispositivos.editar") ? null : h.members ? { icon: "x", label: "Separar las MAC", onClick: () => act(() => api(`/api/hosts/links/${encodeURIComponent(h.mac)}`, { method: "DELETE" }), "Fichas separadas").then(() => invalidate("/api/hosts")) }
        : { icon: "link", label: "Unir con otra MAC (Wi-Fi y cable)…", onClick: () => setLinking(h) },
      { icon: "list", label: "Abrir todos los detalles", onClick: () => go(`dispositivos/${h.mac}`) },
      can("dispositivos.editar") && { icon: "check", label: h.known ? "Marcar para revisar" : "Marcar como conocido", onClick: () => setKnown(h, !h.known) },
      { icon: "copy", label: "Copiar MAC", onClick: () => navigator.clipboard?.writeText(h.mac).then(() => toast("MAC copiada")) },
      can("optimizar.usar") && { icon: "bolt", label: "Optimizar conexión…", onClick: () => setOptimizing(h) },
      can("dispositivos.bloquear") && { hr: true },
      !can("dispositivos.bloquear") ? null : h.block === "always" ? { icon: "play", label: "Reactivar Internet", onClick: () => setBlocked(h, false) }
        : { icon: "ban", label: "Bloquear Internet", danger: true, onClick: () => setBlocked(h, true) },
    ].filter(Boolean), e.currentTarget);
  };
  const bulk = async (fn, msg) => { for (const h of chosen) await fn(h); setSel(new Set()); };
  const setOwners = async (owner) => {
    const macs = chosen.flatMap((h) => (h.members || [h]).map((m) => m.mac));
    const r = await act(() => api("/api/hosts/bulk", { method: "POST", body: { macs, action: "set_owner", value: owner } }), owner ? `${chosen.length} aparatos asignados a ${owner}` : `${chosen.length} aparatos sin propietario`);
    if (r) { invalidate("/api/hosts"); setOwnering(false); }
    return r;
  };
  const bulkUnblock = () => bulk((h) => setBlocked(h, false));
  const bulkBlock = async () => {
    if (!(await ask({ title: `Bloquear ${chosen.length} aparatos`, body: "Se quedarán sin Internet hasta que los reactives.", confirm: "Bloquear", danger: true }))) return;
    await bulk((h) => setBlocked(h, true));
  };
  const csv = () => {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const body = [["Nombre", "IP", "MAC", "Conexión", "Tipo", "Conectado", "Conocido"], ...rows.map((h) => [h.name, h.ip, h.mac, h.interface, h.type, h.active ? "sí" : "no", h.known ? "sí" : "no"])].map((r) => r.map(esc).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + body], { type: "text/csv" }));
    a.download = "dispositivos.csv"; a.click(); URL.revokeObjectURL(a.href);
  };
  const sortBy = (k) => setSort((s) => ({ k, dir: s.k === k ? -s.dir : 1 }));

  return html`<${PageHead} title="Dispositivos" desc=${res.data ? `${on} conectados de ${all.length} conocidos por el router.` : "Aparatos que ha visto el router."}>
      <${Segmented} label="Vista" value=${view} onChange=${pickView} options=${[{ value: "tabla", label: "Tabla" }, { value: "mapa", label: "Mapa de red" }]} />
      <${Button} needs="dispositivos.exportar" icon="download" onClick=${csv} disabled=${!rows.length}>Exportar CSV<//>
      <${Button} icon="refresh" onClick=${() => res.reload()}>Actualizar<//><//>
    ${view === "mapa" ? (res.data ? html`<${Mapa} hosts=${all} />` : html`<${Skel} rows=${5} h=${28} />`) : html`<${Panel} flush>
      <div class="row wrap" style="padding:12px 16px;border-bottom:1px solid var(--line)">
        <div class="search"><${Icon} name="search" /><input class="input" type="search" placeholder="Buscar por nombre, IP, MAC, dueño…" aria-label="Buscar dispositivos" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
      </div>
      <div class="row wrap filters" style="padding:8px 16px;border-bottom:1px solid var(--line)">
        ${AXES.map((ax) => html`<select class=${`select ${fl[ax.k] ? "on" : ""}`} aria-label=${ax.label} value=${fl[ax.k]} onChange=${(e) => setFl({ ...fl, [ax.k]: e.target.value })}>
          <option value="">${ax.label}: ${ax.all.toLowerCase()}</option>${ax.opts.map(([v, l, f]) => html`<option value=${v}>${ax.label}: ${l.toLowerCase()} (${all.filter(f).length})</option>`)}</select>`)}
        ${[["link", "Conexión", choices.link], ["type", "Tipo", choices.type], ["group", "Grupo", choices.group]].map(([k, label, opts]) => opts.length > 1 || fl[k] ? html`
          <select class="select" aria-label=${label} value=${fl[k]} onChange=${(e) => setFl({ ...fl, [k]: e.target.value })}><option value="">${label}: todas</option>${opts.map((o) => html`<option value=${o}>${o}</option>`)}</select>` : null)}
        ${choices.owner.length > 0 || fl.owner ? html`<select class="select" aria-label="Propietario" value=${fl.owner} onChange=${(e) => setFl({ ...fl, owner: e.target.value })}><option value="">Propietario: todos</option>${choices.owner.map((o) => html`<option value=${o}>${o}</option>`)}<option value="__none">Sin propietario</option></select>` : null}
        <select class="select" aria-label="IP fija" value=${fl.fixed} onChange=${(e) => setFl({ ...fl, fixed: e.target.value })}><option value="">IP: todas</option><option value="yes">Con IP fija</option><option value="no">IP variable</option></select>
        ${nFilters > 0 && html`<${Button} size="sm" icon="x" onClick=${clearFilters}>Quitar filtros (${nFilters})<//>`}
      </div>
      ${chosen.length > 0 && html`<div class="bulkbar"><b>${chosen.length} ${chosen.length === 1 ? "seleccionado" : "seleccionados"}</b>${hidden > 0 && html`<span class="muted">(${hidden} más fuera del filtro, no se tocan)</span>`}
        <${Button} needs="dispositivos.editar" size="sm" onClick=${() => bulk((h) => setKnown(h, true))}>Marcar como conocidos<//>
        ${can("dispositivos.propietario") && html`<${Button} size="sm" icon="users" onClick=${() => setOwnering(true)}>Asignar propietario…<//>`}
        <${Button} needs="dispositivos.bloquear" size="sm" onClick=${bulkUnblock}>Reactivar Internet<//>
        <${Button} needs="dispositivos.bloquear" size="sm" kind="danger" onClick=${bulkBlock}>Bloquear<//>
        <${Button} size="sm" onClick=${() => setSel(new Set())}>Quitar selección<//></div>`}
      ${res.error && !res.data ? html`<${ErrorState} error=${res.error} onRetry=${res.reload} />` : !res.data ? html`<div class="panel-body"><${Skel} rows=${6} h=${20} /></div>` :
        !rows.length ? html`<${Empty} icon="search" title="Ningún aparato coincide">Prueba con otra búsqueda o quita el filtro.<//>` : html`
      <div class="table-wrap"><table class="tbl tall">
        <thead><tr><th class="check-col"><${Check} checked=${allOn} label=${html`<span class="sr-only">Seleccionar todos</span>`} onChange=${(v) => { anchor.current = null; setSel(v ? new Set(rows.map((h) => h.mac)) : new Set()); }} /></th>
          ${COLS.map(([k, l]) => html`<th aria-sort=${sort.k === k ? (sort.dir > 0 ? "ascending" : "descending") : "none"}><button type="button" onClick=${() => sortBy(k)}>${l}${sort.k === k && html`<${Icon} name=${sort.dir > 0 ? "arrow-up" : "arrow-down"} size=${12} />`}</button></th>`)}
          <th><span class="sr-only">Acciones</span></th></tr></thead>
        <tbody>${rows.map((h, i) => html`<tr key=${h.mac} class="selectable" aria-selected=${sel.has(h.mac)} onClick=${(e) => onRowClick(e, h, i)} onDblClick=${() => go(`dispositivos/${h.mac}`)}>
          <td class="check-col"><${Check} checked=${sel.has(h.mac)} label=${html`<span class="sr-only">Seleccionar ${h.name}</span>`} onChange=${() => {}} /></td>
          <td><a class="name" href=${href("dispositivos", h.mac)}><span>${h.name}${h.members && html` <${Pill}>${h.members.length} MAC<//>`}${!h.known && html` <${Pill} tone="warn">Sin revisar<//>`}</span><small class="mono">${h.members ? h.members.map((m) => m.mac).join(" · ") : h.mac}</small></a></td>
          <td class="mono">${h.ip}</td><td class="mono">${(h.members || [h]).some((m) => m.fixed_ip) ? (h.members || [h]).map((m) => m.fixed_ip || "—").join(" / ") : html`<span class="muted">—</span>`}</td><td>${h.interface}</td><td>${h.type || "—"}</td><td><${StateCell} h=${h} /></td>
          <td style="width:40px"><${IconButton} icon="more" label=${`Acciones de ${h.name}`} onClick=${(e) => menu(e, h)} /></td></tr>`)}</tbody></table></div>
      <div class="tbl-foot">${rows.length} de ${all.length} aparatos<span class="muted">Clic selecciona · Ctrl+clic suma · Mayús+clic marca un rango · Ctrl+A todos · doble clic abre</span></div>`}
    <//>`}
    ${editing && html`<${QuickEdit} h=${editing} onClose=${() => setEditing(null)} />`}
    ${ownering && html`<${OwnerDialog} devices=${chosen} all=${all} onClose=${() => setOwnering(false)} onSave=${setOwners} />`}
    ${optimizing && html`<${OptimizeDialog} h=${optimizing} onClose=${() => setOptimizing(null)} />`}
    ${linking && html`<${LinkDialog} h=${linking} all=${all} onClose=${() => setLinking(null)} />`}
    ${open && html`<${Inspector} h=${open} onClose=${() => go("dispositivos")} />`}
    ${route.sub && res.data && !open && html`<${Banner} tone="warn">No hay ningún aparato con la MAC ${route.sub}.<//>`}`;
}
