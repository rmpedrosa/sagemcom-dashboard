import { html, useState, useMemo } from "../lib.js";
import { api, act, useApi, invalidate } from "../api.js";
import { PageHead, Panel, Button, IconButton, Field, Setting, Status, View, Pill, Empty, Switch, Dialog, Banner, Check, Segmented, Tabs, Skel, ErrorState } from "../ui.js";
import { openMenu, ask, toast } from "../store.js";
import { ago, norm } from "../format.js";
import { go, href } from "../nav.js";

const AREAS = { dispositivos: "Aparatos", grupos: "Grupos", actividad: "Actividad", dns: "DNS y filtrado", red: "Red", wifi: "Wi-Fi", invitados: "Wi-Fi de invitados",
  telefono: "Teléfono", usb: "USB", diagnostico: "Diagnóstico", mantenimiento: "Mantenimiento", router: "Router", auto: "Automatizaciones", avisos: "Avisos", ui: "Interfaz", experto: "Acceso experto" };
const area = (id) => id.split(".")[0];
const STATE = { activa: ["ok", "Activa"], "sin contraseña": ["warn", "Sin contraseña"], bloqueada: ["bad", "Bloqueada por intentos"], desactivada: ["off", "Desactivada"] };
const reload = () => invalidate("/api/users");
const call = (path, method = "GET", body) => api(path, { method, body });
const genPassword = () => {
  const abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint32Array(14)), (n) => abc[n % abc.length]).join("");
};

/* ---------- política de contraseñas ---------- */
const POLICY_CHECKS = [
  ["require_upper", "Obligar a usar una mayúscula"], ["require_lower", "Obligar a usar una minúscula"],
  ["require_digit", "Obligar a usar un número"], ["require_symbol", "Obligar a usar un símbolo"],
  ["forbid_username", "Rechazar contraseñas que contengan el nombre de usuario"], ["forbid_common", "Rechazar contraseñas muy comunes (password123, 123456789…)"],
];

function PasswordPolicy() {
  const res = useApi("/api/users/policy");
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  return html`<${View} res=${res} skeleton=${html`<${Skel} rows=${6} />`}>${(d) => {
    const v = draft || d.policy, lim = d.limits;
    const set = (k, val) => setDraft({ ...v, [k]: val });
    const num = (k, label, hint, unit) => html`<${Field} label=${label} hint=${hint}>
      <span class="row"><input class="input" type="number" inputmode="numeric" style="width:96px" min=${lim[k][0]} max=${lim[k][1]} value=${v[k]}
        onInput=${(e) => set(k, e.target.value === "" ? "" : Number(e.target.value))} /> <span class="muted">${unit}</span></span><//>`;
    const valid = Object.keys(lim).every((k) => Number.isInteger(v[k]) && v[k] >= lim[k][0] && v[k] <= lim[k][1]);
    const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(d.policy);
    const save = async () => {
      setBusy(true);
      const r = await act(() => call("/api/users/policy", "PUT", draft), "Política guardada");
      setBusy(false);
      if (r) { setDraft(null); invalidate("/api/users/policy"); invalidate("/api/auth/policy"); }
    };
    return html`<${Panel} title="Política de contraseñas" desc="Se aplica al crear usuarios, restablecer y cambiar contraseñas. Las que ya existen no se tocan hasta que se cambien.">
      <div class="stack">
        ${num("min_length", "Longitud mínima", `Entre ${lim.min_length[0]} y ${lim.min_length[1]}. Más larga es mejor que más rara.`, "caracteres")}
        <div class="stack">${POLICY_CHECKS.map(([k, label]) => html`<${Check} key=${k} label=${label} checked=${v[k]} onChange=${(c) => set(k, c)} />`)}</div>
        ${num("max_age_days", "Caducidad", "0 = no caduca. Al cumplirse, la próxima vez que entre tendrá que elegir otra.", "días")}
        ${num("max_attempts", "Intentos fallidos antes de bloquear", `Entre ${lim.max_attempts[0]} y ${lim.max_attempts[1]}. La cuenta se bloquea unos minutos, no para siempre.`, "intentos")}
        ${v.min_length < 10 && html`<${Banner} tone="warn">Menos de 10 caracteres se adivina mucho más rápido. El panel puede abrirse a toda la red de casa.<//>`}
        <div class="row"><${Button} kind="primary" busy=${busy} disabled=${!dirty || !valid} onClick=${save}>Guardar<//>
          <${Button} disabled=${!dirty && JSON.stringify(v) === JSON.stringify(d.defaults)} onClick=${() => setDraft({ ...d.defaults })}>Valores recomendados<//>
          ${dirty && html`<${Button} onClick=${() => setDraft(null)}>Descartar<//>`}</div>
      </div><//>`;
  }}<//>`;
}

/* ---------- lista ---------- */
function PasswordField({ value, onChange, label = "Contraseña provisional" }) {
  const pol = useApi("/api/auth/policy");
  const rules = pol.data?.rules?.join(" · ") || "Mínimo 10 caracteres";
  return html`<${Field} label=${label} hint=${`${rules}. Tendrá que cambiarla al entrar.`}>
    <span class="row"><input class="input mono" name="provisional" autocomplete="off" spellcheck="false" value=${value} onInput=${(e) => onChange(e.target.value)} />
      <${Button} onClick=${() => onChange(genPassword())}>Generar<//>
      <${IconButton} icon="copy" label="Copiar contraseña" disabled=${!value} onClick=${() => navigator.clipboard?.writeText(value).then(() => toast("Contraseña copiada"))} /></span><//>`;
}

function NewUser({ onClose }) {
  const [f, setF] = useState({ name: "", display: "", password: genPassword(), role: "user", template: "basico" });
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const okName = /^[a-z0-9_.-]{2,32}$/.test(f.name);
  const save = async () => {
    const body = { name: f.name, display: f.display.trim() || f.name, password: f.password, role: f.role, owners: [f.name] };
    if (f.role === "user" && f.template !== "none") body.template = f.template;
    const r = await act(() => call("/api/users", "POST", body), "Usuario creado");
    if (r) { reload(); onClose(); go(`usuarios/${f.name}/permisos`); }
  };
  return html`<${Dialog} title="Nuevo usuario" onClose=${onClose} actions=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} kind="primary" disabled=${!okName || !f.password} onClick=${save}>Crear usuario<//>`}>
    <${Field} label="Nombre de usuario" error=${f.name && !okName && "Entre 2 y 32 letras minúsculas, números, punto, guion o guion bajo"}><input class="input" name="username" autofocus autocomplete="off" spellcheck="false" autocapitalize="none" value=${f.name} onInput=${set("name")} /><//>
    <${Field} label="Nombre visible" hint="Como aparecerá en el panel (opcional)"><input class="input" name="display" autocomplete="off" value=${f.display} onInput=${set("display")} /><//>
    <${PasswordField} value=${f.password} onChange=${(v) => setF((s) => ({ ...s, password: v }))} />
    <div class="field"><span class="label">Rol</span><${Segmented} label="Rol" value=${f.role} onChange=${(v) => setF((s) => ({ ...s, role: v }))} options=${[{ value: "user", label: "Usuario" }, { value: "admin", label: "Administrador" }]} /></div>
    ${f.role === "user"
      ? html`<div class="field"><span class="label">Permisos de partida</span><${Segmented} label="Plantilla" value=${f.template} onChange=${(v) => setF((s) => ({ ...s, template: v }))}
          options=${[{ value: "basico", label: "Básico" }, { value: "tutor", label: "Tutor" }, { value: "none", label: "Ninguno" }]} />
          <span class="hint">${{ basico: "Ve y edita los aparatos que tengan su nombre como propietario, y usa el diagnóstico.", tutor: "Ve, bloquea y pone horarios a los aparatos que tengan su nombre como propietario. Después los ajustas.", none: "No podrá hacer nada hasta que le des permisos." }[f.template]}</span></div>`
      : html`<${Banner} tone="warn">Un administrador puede hacerlo todo, incluido gestionar usuarios.<//>`}<//>`;
}

function ResetDialog({ u, onClose }) {
  const [pw, setPw] = useState(genPassword());
  const save = async () => { if (await act(() => call(`/api/users/${u.name}/password`, "POST", { password: pw }), "Contraseña restablecida")) { reload(); onClose(); } };
  return html`<${Dialog} title=${`Restablecer la contraseña de ${u.display}`} onClose=${onClose} actions=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} kind="primary" disabled=${!pw} onClick=${save}>Restablecer<//>`}>
    <p class="muted" style="margin:0">Se cerrarán sus sesiones abiertas y tendrá que elegir una contraseña nueva al entrar.</p>
    <${PasswordField} label="Contraseña provisional" value=${pw} onChange=${setPw} /><//>`;
}

function UserList() {
  const res = useApi("/api/users");
  const [creating, setCreating] = useState(false);
  const [resetting, setResetting] = useState(null);
  const menu = (e, u) => {
    const r = e.currentTarget.getBoundingClientRect();
    openMenu(r.right - 200, r.bottom + 4, [
      { icon: "edit", label: "Abrir", onClick: () => go(`usuarios/${u.name}`) },
      { icon: "key", label: "Restablecer contraseña…", onClick: () => setResetting(u) },
      { icon: "x", label: "Cerrar sus sesiones", onClick: () => act(() => call(`/api/users/${u.name}/sessions/revoke`, "POST"), "Sesiones cerradas") },
      { hr: true },
      u.state === "desactivada" ? { icon: "play", label: "Activar cuenta", onClick: () => act(() => call(`/api/users/${u.name}`, "PATCH", { disabled: false }), "Cuenta activada").then(reload) }
        : { icon: "ban", label: "Desactivar cuenta", danger: true, onClick: () => act(() => call(`/api/users/${u.name}`, "PATCH", { disabled: true }), "Cuenta desactivada").then(reload) },
    ], e.currentTarget);
  };
  return html`<${Panel} flush>${html`<${View} res=${res} rows=${4}>${(users) => html`
    <table class="tbl tall"><thead><tr><th>Usuario</th><th>Rol</th><th>Estado</th><th class="hide-sm">Último acceso</th><th></th></tr></thead>
      <tbody>${users.map((u) => { const [tone, text] = STATE[u.state] || ["off", u.state]; return html`<tr key=${u.name}>
        <td><a class="name" href=${href("usuarios", u.name)}><span>${u.display}</span><small>${u.name}</small></a></td>
        <td>${u.role === "admin" ? html`<${Pill} tone="accent">Administrador<//>` : html`<${Pill}>Usuario<//>`}</td>
        <td><${Status} tone=${tone}>${text}<//>${u.must_change && u.state === "activa" ? html` <${Pill} tone="warn">Debe cambiar la contraseña<//>` : ""}</td>
        <td class="hide-sm">${u.last_login ? ago(u.last_login) : "Nunca"}</td>
        <td class="num"><${IconButton} icon="more" label=${`Acciones de ${u.display}`} onClick=${(e) => menu(e, u)} /></td></tr>`; })}</tbody></table>`}<//>`}<//>
    ${creating && html`<${NewUser} onClose=${() => setCreating(false)} />`}${resetting && html`<${ResetDialog} u=${resetting} onClose=${() => setResetting(null)} />`}
    <div style="margin-top:12px"><${Button} icon="plus" kind="primary" onClick=${() => setCreating(true)}>Nuevo usuario<//></div>`;
}

/* ---------- registro ---------- */
const WHAT = { "usuario.crear": "Creó la cuenta", "usuario.editar": "Cambió la cuenta", "usuario.restablecer_clave": "Restableció la contraseña de", "usuario.cerrar_sesiones": "Cerró las sesiones de",
  "usuario.borrar": "Borró la cuenta", "permisos.guardar": "Cambió los permisos de" };
function Audit() {
  const res = useApi("/api/users/audit/log");
  return html`<${Panel} flush><${View} res=${res} rows=${5}>${(rows) => rows.length ? html`
    <table class="tbl"><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>Resultado</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr key=${r.id}><td title=${new Date(r.ts * 1000).toLocaleString("es-ES")}>${ago(r.ts)}</td><td>${r.user}</td>
        <td class="truncate">${WHAT[r.action] ? `${WHAT[r.action]} ${r.target}` : `${r.action.replace("denegado", "Intentó")} ${r.target}`}</td>
        <td>${r.ok ? html`<${Status} tone="ok">Hecho<//>` : html`<${Status} tone="bad">Denegado<//>`}</td></tr>`)}</tbody></table>`
    : html`<${Empty} icon="list" title="Todavía no hay actividad">Aquí aparecerán los cambios de usuarios y permisos, y los intentos denegados.<//>`}<//><//>`;
}

/* ---------- permisos ---------- */
const sel0 = () => ({ all: false, owners: [], groups: [], devices: [] });
const hasSel = (s) => s.all || s.owners.length || s.groups.length || s.devices.length;
const toggle = (arr, v, on) => (on ? [...new Set([...arr, v])] : arr.filter((x) => x !== v));

function Selector({ value, onChange, hosts, allowAll }) {
  const owners = [...new Set(hosts.map((h) => (h.owner || "").toLowerCase()).filter(Boolean))].sort();
  const groups = [...new Set(hosts.flatMap((h) => h.groups || []))].sort();
  const [q, setQ] = useState("");
  const list = hosts.filter((h) => !q || [h.name, h.ip, h.mac].some((x) => norm(x).includes(norm(q))));
  const set = (k, v, on) => onChange({ ...value, [k]: toggle(value[k], v, on) });
  return html`<div class="stack-s">
    ${allowAll && html`<${Check} label="Todos los aparatos" checked=${value.all} onChange=${(v) => onChange({ ...value, all: v })} />`}
    ${!value.all && html`
      <div class="stack-s"><b>Propietarios</b>${owners.length ? html`<div class="row wrap">${owners.map((o) => html`<${Check} key=${o} label=${o} checked=${value.owners.includes(o)} onChange=${(v) => set("owners", o, v)} />`)}</div>` : html`<span class="muted">Ningún aparato tiene propietario todavía. Asígnalo en la ficha del aparato.</span>`}</div>
      <div class="stack-s"><b>Grupos</b>${groups.length ? html`<div class="row wrap">${groups.map((g) => html`<${Check} key=${g} label=${g} checked=${value.groups.includes(g)} onChange=${(v) => set("groups", g, v)} />`)}</div>` : html`<span class="muted">No hay grupos.</span>`}</div>
      <div class="stack-s"><b>Aparatos concretos${value.devices.length ? ` (${value.devices.length})` : ""}</b>
        <input class="input" type="search" name="buscar-aparato" aria-label="Buscar aparato" placeholder="Buscar por nombre, IP o MAC" value=${q} onInput=${(e) => setQ(e.target.value)} />
        <div class="pick-list">${list.map((h) => html`<${Check} key=${h.mac} label=${`${h.name} · ${h.ip || h.mac}`} checked=${value.devices.includes(h.mac.toLowerCase())} onChange=${(v) => set("devices", h.mac.toLowerCase(), v)} />`)}</div></div>`}</div>`;
}

function GrantDialog({ init, catalog, hosts, onSave, onClose }) {
  const [g, setG] = useState(() => init ? { ...init, actions: new Set(init.actions), target: { ...sel0(), ...init.target }, exclude: { ...sel0(), ...init.exclude } } : { effect: "allow", actions: new Set(), target: sel0(), exclude: sel0(), note: "" });
  const [q, setQ] = useState("");
  const byArea = useMemo(() => { const m = {}; for (const a of catalog) (m[area(a.id)] ||= []).push(a); return Object.entries(m); }, [catalog]);
  const perDevice = [...g.actions].some((id) => catalog.find((a) => a.id === id)?.per_device);
  const flip = (id, on) => setG((s) => { const n = new Set(s.actions); on ? n.add(id) : n.delete(id); return { ...s, actions: n }; });
  const ok = g.actions.size > 0 && (!perDevice || hasSel(g.target));
  const save = () => onSave({ effect: g.effect, actions: [...g.actions], target: perDevice ? g.target : sel0(), exclude: perDevice ? g.exclude : sel0(), note: g.note || "" });
  const shown = (a) => !q || norm(a.label + " " + a.id + " " + (AREAS[area(a.id)] || "")).includes(norm(q));
  return html`<${Dialog} wide title=${init ? "Editar permiso" : "Nuevo permiso"} onClose=${onClose} actions=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} kind="primary" disabled=${!ok} onClick=${save}>Guardar permiso<//>`}>
    <div class="field"><span class="label">Qué hace este permiso</span><${Segmented} label="Efecto" value=${g.effect} onChange=${(v) => setG((s) => ({ ...s, effect: v }))} options=${[{ value: "allow", label: "Permitir" }, { value: "deny", label: "Denegar" }]} />
      <span class="hint">${g.effect === "deny" ? "Denegar gana siempre a permitir: sirve para quitar algo concreto." : "Se suma a los demás permisos del usuario."}</span></div>
    <div class="stack-s"><b>Acciones ${g.actions.size ? `(${g.actions.size})` : ""}</b>
      <input class="input" type="search" name="buscar-accion" aria-label="Buscar acción" placeholder="Buscar acción" value=${q} onInput=${(e) => setQ(e.target.value)} />
      <div class="pick-list tall">${byArea.map(([k, items]) => { const vis = items.filter(shown); return vis.length ? html`<details key=${k} open=${!!q || undefined}><summary>${AREAS[k] || k} <span class="muted">· ${items.filter((a) => g.actions.has(a.id)).length} de ${items.length}</span></summary>
        <div class="stack-s" style="padding:4px 0 8px 16px">${vis.map((a) => html`<span class="row wrap" key=${a.id}><${Check} label=${a.label} checked=${g.actions.has(a.id)} onChange=${(v) => flip(a.id, v)} />
          ${a.risk === 2 && html`<${Status} tone="warn">Riesgo alto<//>`}${a.per_device && html`<span class="muted">por aparato</span>`}</span>`)}</div></details>` : null; })}</div></div>
    ${perDevice ? html`<div class="stack-s"><b>Sobre qué aparatos</b><${Selector} value=${g.target} onChange=${(t) => setG((s) => ({ ...s, target: t }))} hosts=${hosts} allowAll />
      <details><summary>Excepto…${hasSel(g.exclude) ? ` (${g.exclude.owners.length + g.exclude.groups.length + g.exclude.devices.length})` : ""}</summary>
        <div style="padding-top:8px"><${Selector} value=${g.exclude} onChange=${(t) => setG((s) => ({ ...s, exclude: t }))} hosts=${hosts} /></div></details></div>`
      : g.actions.size ? html`<span class="muted">Estas acciones no dependen del aparato: se conceden en general.</span>` : null}
    <${Field} label="Nota" hint="Para acordarte de por qué (opcional)"><input class="input" name="nota" maxlength="200" value=${g.note || ""} onInput=${(e) => setG((s) => ({ ...s, note: e.target.value }))} /><//><//>`;
}

function describeTarget(g, byMac) {
  const parts = (s) => [s.all && "todos los aparatos", s.owners.length && `aparatos de ${s.owners.join(", ")}`, s.groups.length && `grupo ${s.groups.join(", ")}`,
    s.devices.length && (s.devices.length <= 2 ? s.devices.map((m) => byMac[m]?.name || m).join(", ") : `${s.devices.length} aparatos`)].filter(Boolean).join(" · ");
  const on = parts(g.target || sel0()), ex = parts(g.exclude || sel0());
  return on ? `${on}${ex ? ` — excepto ${ex}` : ""}` : "en general";
}

function Grants({ user, catalog, hosts }) {
  const res = useApi(`/api/users/${user.name}/grants`);
  const [editing, setEditing] = useState(null); // null | "new" | índice
  const [tpl, setTpl] = useState(false);
  const byMac = Object.fromEntries(hosts.map((h) => [h.mac.toLowerCase(), h]));
  const label = (id) => catalog.find((a) => a.id === id)?.label || id;
  const put = async (list, msg) => { const r = await act(() => call(`/api/users/${user.name}/grants`, "PUT", { grants: list }), msg); if (r) { invalidate(`/api/users/${user.name}`); } return r; };
  const strip = (g) => ({ effect: g.effect, actions: g.actions, target: g.target, exclude: g.exclude, note: g.note });
  return html`<${Panel} title="Permisos" desc="Se suman. Si dos se contradicen, gana denegar." tools=${html`
      <${Button} onClick=${() => setTpl(true)}>Añadir desde plantilla…<//><${Button} icon="plus" kind="primary" onClick=${() => setEditing("new")}>Nuevo permiso<//>`} flush>
    ${user.role === "admin" && html`<div class="panel-body"><${Banner} tone="info">Los administradores pueden hacerlo todo; estos permisos no se aplican a esta cuenta.<//></div>`}
    <${View} res=${res} rows=${3}>${(grants) => grants.length ? html`<div class="divided">${grants.map((g, i) => html`<div class="setting" key=${g.id}>
        <div class="grant-effect">${g.effect === "allow" ? html`<${Status} tone="ok" icon="check">Permite<//>` : html`<${Status} tone="bad" icon="ban">Deniega<//>`}</div>
        <div class="what"><b title=${g.actions.map(label).join(", ")}>${g.actions.length <= 2 ? g.actions.map(label).join(" y ") : `${label(g.actions[0])} y ${g.actions.length - 1} más`}</b>
          <span>${describeTarget(g, byMac)}${g.note ? ` · ${g.note}` : ""}</span></div>
        <div class="ctl"><${IconButton} icon="edit" label="Editar permiso" onClick=${() => setEditing(i)} />
          <${IconButton} icon="trash" label="Quitar permiso" onClick=${async () => { if (await ask({ title: "Quitar permiso", body: "El usuario perderá lo que este permiso le daba.", confirm: "Quitar", danger: true }) && await put(grants.filter((_, j) => j !== i).map(strip), "Permiso quitado")) res.reload(); }} /></div></div>`)}</div>`
      : html`<${Empty} icon="lock" title="Este usuario no puede hacer nada todavía">Añade un permiso o parte de una plantilla.<//>`}<//><//>
    ${editing !== null && res.data && html`<${GrantDialog} init=${editing === "new" ? null : res.data[editing]} catalog=${catalog} hosts=${hosts} onClose=${() => setEditing(null)}
      onSave=${async (g) => { const list = editing === "new" ? [...res.data.map(strip), g] : res.data.map((x, j) => (j === editing ? g : strip(x))); if (await put(list, "Permiso guardado")) { setEditing(null); res.reload(); } }} />`}
    ${tpl && res.data && html`<${TemplateDialog} user=${user} onClose=${() => setTpl(false)} onAdd=${async (add) => { if (await put([...res.data.map(strip), ...add], "Permisos añadidos")) { setTpl(false); res.reload(); } }} />`}`;
}

function TemplateDialog({ user, onClose, onAdd }) {
  const [t, setT] = useState("basico");
  const [owners, setOwners] = useState(user.name);
  const go1 = async () => onAdd(await call(`/api/users/templates/${t}?owners=${encodeURIComponent(owners.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean).join(","))}`));
  return html`<${Dialog} title="Añadir desde plantilla" onClose=${onClose} actions=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} kind="primary" onClick=${go1}>Añadir permisos<//>`}>
    <p class="muted" style="margin:0">Copia los permisos de la plantilla a este usuario. Después puedes cambiarlos uno a uno; la plantilla no queda enlazada.</p>
    <div class="field"><span class="label">Plantilla</span><${Segmented} label="Plantilla" value=${t} onChange=${setT} options=${[{ value: "basico", label: "Básico" }, { value: "tutor", label: "Tutor" }]} /></div>
    <${Field} label="Propietarios sobre los que actúa" hint="Separados por comas. Por defecto, sus propios aparatos."><input class="input" name="owners" value=${owners} onInput=${(e) => setOwners(e.target.value)} /><//><//>`;
}

/* ---------- qué puede hacer ---------- */
function Effective({ user }) {
  const res = useApi(`/api/users/${user.name}/effective`);
  const [all, setAll] = useState(false);
  return html`<${View} res=${res} rows=${6}>${(d) => {
    const dev = d.actions.filter((a) => a.per_device);
    const general = d.actions.filter((a) => !a.per_device && (all || a.allowed));
    const cell = (c) => c.allowed ? html`<${Status} tone="ok" icon="check">Sí<//>` : c.rule ? html`<${Status} tone="bad" icon="ban">Denegado<//>` : html`<span class="muted">No</span>`;
    return html`<div class="stack">
      ${user.role === "admin" && html`<${Banner} tone="info">Es administrador: puede hacerlo todo.<//>`}
      <${Panel} title="Por aparato" desc="Lo que puede hacer sobre cada aparato. Pasa el ratón sobre una celda para ver qué permiso lo decide." flush>
        ${d.devices.length ? html`<div class="tbl-scroll"><table class="tbl tall"><thead><tr><th>Aparato</th>${dev.map((a) => html`<th key=${a.action}>${a.label}</th>`)}</tr></thead>
          <tbody>${d.devices.map((h) => html`<tr key=${h.mac}><td><span class="name"><span>${h.name}</span><small class=${h.owner ? "plain" : ""}>${h.owner ? `de ${h.owner}` : h.mac}</small></span></td>
            ${dev.map((a) => { const c = a.devices[h.mac]; return html`<td key=${a.action} title=${c.rule ? `Permiso #${c.rule}` : "Ningún permiso lo concede"}>${cell(c)}</td>`; })}</tr>`)}</tbody></table></div>`
          : html`<${Empty} icon="devices" title="No hay aparatos todavía" />`}<//>
      <${Panel} title="En general" desc="Acciones que no dependen del aparato." tools=${html`<${Segmented} label="Mostrar" value=${all ? "all" : "yes"} onChange=${(v) => setAll(v === "all")} options=${[{ value: "yes", label: "Solo lo permitido" }, { value: "all", label: "Todas" }]} />`} flush>
        ${general.length ? html`<table class="tbl"><thead><tr><th>Acción</th><th>Zona</th><th>Resultado</th></tr></thead><tbody>${general.map((a) => html`<tr key=${a.action}>
          <td>${a.label}${a.risk === 2 ? html` <${Status} tone="warn">Riesgo alto<//>` : ""}</td><td>${AREAS[area(a.action)] || area(a.action)}</td>
          <td title=${a.rule ? `Permiso #${a.rule}` : ""}>${a.allowed ? html`<${Status} tone="ok" icon="check">Permitido<//>` : a.rule ? html`<${Status} tone="bad" icon="ban">Denegado<//>` : html`<span class="muted">Sin permiso</span>`}</td></tr>`)}</tbody></table>`
          : html`<${Empty} icon="lock" title="No tiene ningún permiso general" />`}<//></div>`;
  }}<//>`;
}

/* ---------- cuenta ---------- */
function Account({ user }) {
  const [name, setName] = useState(user.display);
  const [resetting, setResetting] = useState(false);
  const patch = (b, msg) => act(() => call(`/api/users/${user.name}`, "PATCH", b), msg).then((r) => (r ? (reload(), r) : r));
  const del = async () => { if (await ask({ title: `Borrar a ${user.display}`, body: "Se borran su cuenta, sus permisos y sus sesiones. No se puede deshacer.", confirm: "Borrar usuario", danger: true }) && await act(() => call(`/api/users/${user.name}`, "DELETE"), "Usuario borrado")) { reload(); go("usuarios"); } };
  return html`<${Panel} flush><div class="divided">
    <${Setting} title="Nombre visible" desc="Cómo aparece en el panel."><span class="row"><input class="input" name="display" value=${name} onInput=${(e) => setName(e.target.value)} /><${Button} disabled=${!name.trim() || name === user.display} onClick=${() => patch({ display: name }, "Nombre guardado")}>Guardar<//></span><//>
    <${Setting} title="Rol" desc=${user.role === "admin" ? "Administrador: puede hacerlo todo, también gestionar usuarios." : "Usuario: solo lo que digan sus permisos."}>
      <${Segmented} label="Rol" value=${user.role} onChange=${async (v) => { if (v !== user.role && (v === "user" || await ask({ title: "Hacer administrador", body: `${user.display} podrá hacerlo todo, incluido gestionar usuarios.`, confirm: "Hacer administrador" }))) patch({ role: v }, "Rol cambiado"); }} options=${[{ value: "user", label: "Usuario" }, { value: "admin", label: "Administrador" }]} /><//>
    <${Setting} title="Cuenta activa" desc="Al desactivarla se le cierran las sesiones al instante."><${Switch} checked=${user.state !== "desactivada"} onChange=${(on) => patch({ disabled: !on }, on ? "Cuenta activada" : "Cuenta desactivada")} /><//>
    <${Setting} title="Pedir cambio de contraseña" desc="Tendrá que elegir una nueva en su próximo acceso."><${Switch} checked=${user.must_change} onChange=${(on) => patch({ must_change: on }, on ? "Tendrá que cambiarla" : "Ya no se le pedirá")} /><//>
    <${Setting} title="Contraseña" desc="Pone una provisional y cierra sus sesiones."><${Button} icon="key" onClick=${() => setResetting(true)}>Restablecer…<//><//>
    <${Setting} title="Sesiones abiertas" desc="Cierra todos los dispositivos donde haya entrado."><${Button} onClick=${() => act(() => call(`/api/users/${user.name}/sessions/revoke`, "POST"), "Sesiones cerradas")}>Cerrar sesiones<//><//>
    <${Setting} title="Borrar usuario" desc="Elimina la cuenta y sus permisos."><${Button} icon="trash" onClick=${del}>Borrar…<//><//></div><//>
    ${resetting && html`<${ResetDialog} u=${user} onClose=${() => setResetting(false)} />`}`;
}

/* ---------- ficha de usuario ---------- */
function UserPage({ name, tab }) {
  const users = useApi("/api/users");
  const catalog = useApi("/api/users/actions");
  const hostsRes = useApi("/api/hosts");
  const user = users.data?.find((u) => u.name === name);
  const t = ["permisos", "efectivo", "cuenta"].includes(tab) ? tab : "permisos";
  if (users.error && !users.data) return html`<${ErrorState} error=${users.error} onRetry=${users.reload} />`;
  if (!users.data || !catalog.data || !hostsRes.data) return html`<${Skel} rows=${6} />`;
  if (!user) return html`<${Banner} tone="warn" actions=${html`<${Button} onClick=${() => go("usuarios")}>Volver a Usuarios<//>`}>No existe el usuario «${name}».<//>`;
  const [tone, text] = STATE[user.state] || ["off", user.state];
  return html`<${PageHead} title=${user.display} desc=${html`<a href=${href("usuarios")}>Usuarios</a> · ${user.name} · ${user.role === "admin" ? "Administrador" : "Usuario"}`}>
      <${Status} tone=${tone}>${text}<//><//>
    <div style="margin-bottom:16px"><${Tabs} tabs=${[{ id: "permisos", label: "Permisos" }, { id: "efectivo", label: "Qué puede hacer" }, { id: "cuenta", label: "Cuenta" }]} value=${t} onChange=${(id) => go(`usuarios/${name}/${id}`)} /></div>
    ${t === "permisos" ? html`<${Grants} user=${user} catalog=${catalog.data} hosts=${hostsRes.data} />` : t === "efectivo" ? html`<${Effective} user=${user} />` : html`<${Account} user=${user} />`}`;
}

export default function Usuarios({ route }) {
  if (route.sub) return html`<${UserPage} name=${route.sub} tab=${route.rest[0]} />`;
  const v = route.query.get("v");
  const tab = v === "registro" || v === "contrasenas" ? v : "usuarios";
  return html`<${PageHead} title="Usuarios" desc="Quién puede entrar al panel y qué puede hacer." />
    <div style="margin-bottom:16px"><${Tabs} tabs=${[{ id: "usuarios", label: "Usuarios" }, { id: "contrasenas", label: "Contraseñas" }, { id: "registro", label: "Registro" }]} value=${tab} onChange=${(id) => go(id === "usuarios" ? "usuarios" : `usuarios?v=${id}`)} /></div>
    ${tab === "registro" ? html`<${Audit} />` : tab === "contrasenas" ? html`<${PasswordPolicy} />` : html`<${UserList} />`}`;
}
