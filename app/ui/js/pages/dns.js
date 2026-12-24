import { html, useState } from "../lib.js";
import { Icon } from "../icons.js";
import { api, act, useApi, invalidate } from "../api.js";
import { PageHead, Panel, Button, Field, Setting, Status, View, Pill, Empty, Banner, Switch, Tabs, SectionNav, IconButton, Check, Skel, Segmented, Can, copy } from "../ui.js";
import { ui, ask, toast } from "../store.js";
import { SECURITY_LABELS } from "../dns-demo.js";
import { go, href } from "../nav.js";
import { num } from "../format.js";

const SECTIONS = [
  { id: "servidores", label: "Servidores" }, { id: "filtrado", label: "Filtrado" }, { id: "parental", label: "Control parental" },
  { id: "listas", label: "Listas" }, { id: "nombres", label: "Nombres locales" }, { id: "registros", label: "Registros" }, { id: "perfiles", label: "Perfiles y acceso" },
];
const setPath = (path, value, msg = "Guardado") => act(() => api("/api/dns/settings", { method: "PATCH", body: { path, value } }), msg).then((r) => (invalidate("/api/dns/settings"), invalidate("/api/dns/health"), r));
const Sw = ({ s, path, ...p }) => html`<${Switch} needs="dns.editar_ajustes" ...${p} checked=${path.split(".").reduce((o, k) => o?.[k], s)} onChange=${(v) => setPath(path, v)} />`;
const pretty = (id) => String(id).replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());
const listName = (cat, id) => cat?.blocklists.find((b) => b.id === id)?.name || pretty(id);
const label = (cat, id) => cat.categories.find((c) => c[0] === id)?.[1] || id;
const NAMES = { tiktok: "TikTok", youtube: "YouTube", whatsapp: "WhatsApp", netflix: "Netflix", instagram: "Instagram", facebook: "Facebook", snapchat: "Snapchat", twitch: "Twitch", roblox: "Roblox", fortnite: "Fortnite", telegram: "Telegram", discord: "Discord" };
const cap = (s) => NAMES[s] || s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, " ");

const svc = (cat, id) => cat?.service_names?.[id] || cap(id);
const TLDS = [["zip", "Archivos .zip (suplantaciones)"], ["mov", "Archivos .mov"], ["xyz", "Baratos y muy usados en spam"], ["top", "Baratos y muy usados en spam"], ["click", "Enlaces de estafa"], ["gdn", ""], ["work", ""], ["loan", "Préstamos fraudulentos"], ["country", ""], ["kim", ""]];

/* Lo que se bloquea o se permite a mano. Las webs llevan punto (tiktok.com); los dominios de primer nivel no (zip). */
function useDeny() {
  const res = useApi("/api/dns/lists/deny");
  const reload = () => invalidate("/api/dns/lists");
  const add = async (id, msg) => { const r = await act(() => api("/api/dns/lists/deny", { method: "POST", body: { id } }), msg); if (r) reload(); return r; };
  const tog = (i, v) => act(() => api(`/api/dns/lists/deny/${encodeURIComponent(i.id)}`, { method: "PATCH", body: { active: v } }), "Guardado").then((r) => (reload(), r));
  const del = async (i) => { if (await act(() => api(`/api/dns/lists/deny/${encodeURIComponent(i.id)}`, { method: "DELETE" }), "Quitado")) reload(); };
  return { res, add, tog, del };
}

function DenyTable({ list, tog, del, empty }) {
  return list.length ? html`<div class="table-wrap"><table class="tbl"><tbody>${list.map((i) => html`<tr key=${i.id}><td class="mono">${i.id.includes(".") ? i.id : "." + i.id}</td>
    <td style="width:90px"><${Switch} needs="dns.listas" checked=${i.active} onChange=${(v) => tog(i, v)} /></td>
    <td style="width:40px"><${IconButton} needs="dns.listas" icon="trash" label=${`Quitar ${i.id}`} onClick=${() => del(i)} /></td></tr>`)}</tbody></table></div>` : html`<${Empty} icon="list" title=${empty} />`;
}

function Webs() {
  const d = useDeny(), [dom, setDom] = useState("");
  const go_ = async () => { if (await d.add(dom.trim(), "Web bloqueada")) setDom(""); };
  return html`<${Panel} title="Webs concretas" desc="Bloquea una web aunque no esté en ninguna categoría. Vale también para sus subdominios." flush>
    <${Can} a="dns.listas"><div class="row wrap" style="padding:12px 16px;border-bottom:1px solid var(--line)"><div class="search"><${Icon} name="plus" /><input class="input mono" placeholder="ejemplo.com" aria-label="Web que bloquear" value=${dom} onInput=${(e) => setDom(e.target.value)} onKeyDown=${(e) => e.key === "Enter" && dom.trim() && go_()} /></div>
      <${Button} kind="primary" disabled=${!dom.trim()} onClick=${go_}>Bloquear<//></div><//>
    <${View} res=${d.res} rows=${3}>${(l) => html`<${DenyTable} list=${l.filter((i) => i.id.includes("."))} tog=${d.tog} del=${d.del} empty="Ninguna web bloqueada a mano" />`}<//>
    <div class="panel-body muted" style="border-top:1px solid var(--line)">Las webs que permitas a propósito están en Listas → Permitidos y ganan siempre a los bloqueos.</div><//>`;
}

function Tlds() {
  const d = useDeny(), [tld, setTld] = useState("");
  const go_ = async () => { if (await d.add(tld.trim(), "Dominio de primer nivel bloqueado")) setTld(""); };
  return html`<${Panel} title="Dominios de primer nivel" desc="Bloquea todas las webs que acaben igual, por ejemplo .zip o .xyz" flush>
    <${View} res=${d.res} rows=${3}>${(l) => { const mine = l.filter((i) => !i.id.includes(".")); const have = new Set(mine.map((i) => i.id)); return html`
      <${Can} a="dns.listas"><div class="panel-body"><div class="row wrap">${TLDS.filter(([t]) => !have.has(t)).map(([t, why]) => html`<${Button} key=${t} title=${why || ""} onClick=${() => d.add(t, `.${t} bloqueado`)}>+ .${t}<//>`)}</div>
        <div class="row wrap" style="margin-top:12px"><div class="search"><${Icon} name="plus" /><input class="input mono" placeholder="Otro, por ejemplo: cn" aria-label="Dominio de primer nivel" value=${tld} onInput=${(e) => setTld(e.target.value)} onKeyDown=${(e) => e.key === "Enter" && tld.trim() && go_()} /></div>
        <${Button} disabled=${!tld.trim()} onClick=${go_}>Bloquear<//></div></div><//>
      <div style="border-top:1px solid var(--line)"><${DenyTable} list=${mine} tog=${d.tog} del=${d.del} empty="Ninguno bloqueado" /></div>`; }}<//><//>`;
}

/* ---------- Servidores ---------- */
function Servidores() {
  const setup = useApi("/api/dns/setup"), net = useApi("/api/network");
  const demo = ui.use().demoDns;
  const nd = setup.data?.servers || [], cur = net.data?.dhcp.dns_servers || [], op = net.data?.dhcp.wan_dns || [];
  const using = nd.length > 0 && cur.length > 0 && cur.every((d) => nd.includes(d));
  const apply = async (servers, title, body) => {
    if (!(await ask({ title, body, confirm: "Aplicar" }))) return;
    if (await act(() => api("/api/network/dns", { method: "PUT", body: { servers } }), "DNS de la red actualizados")) { invalidate("/api/network"); invalidate("/api/dns/health"); }
  };
  return html`<div class="cols two"><div class="stack">
    <${Panel} title="DNS que reparte el router" desc="Los aparatos de la red usan estos servidores por DHCP">
      <${View} res=${net} rows=${3}>${() => html`<div class="stack">
        <${Status} tone=${using ? "ok" : "warn"}>${using ? "Toda la red usa NextDNS" : "La red no usa NextDNS"}<//>
        <dl class="kv" style="margin:0"><dt>Repartidos ahora</dt><dd class="mono">${cur.join(", ") || "—"}</dd><dt>Del operador</dt><dd class="mono">${op.join(", ") || "—"}</dd><dt>De NextDNS</dt><dd class="mono">${nd.join(", ") || "…"}</dd></dl>
        ${demo && html`<${Banner} tone="warn">Los datos de NextDNS son de ejemplo, así que aquí no se escribe nada en el router. Verás este botón activo cuando el panel esté conectado a tu cuenta.<//>`}
        <div class="row wrap">${using ? html`<${Button} needs="red.dns" disabled=${demo || !op.length} onClick=${() => apply(op, "Volver a los DNS del operador", "La red dejará de pasar por NextDNS.")}>Volver a los DNS del operador<//>`
          : html`<${Button} needs="red.dns" kind="primary" disabled=${demo || !nd.length} onClick=${() => apply(nd, "Usar NextDNS en toda la red", "Los aparatos recibirán los DNS de NextDNS al renovar su IP. El perfil usado será el de la red.")}>Usar NextDNS en toda la red<//>`}</div></div>`}<//><//></div>
    <div class="stack"><${Panel} title="Datos de tu perfil" desc="Para configurar un aparato a mano"><${View} res=${setup} rows=${4}>${(s) => html`<dl class="kv" style="margin:0">
      <dt>IPv4</dt><dd class="mono">${s.servers.join(", ")}</dd><dt>IPv6</dt><dd class="mono">${s.ipv6.join(", ")}</dd>
      <dt>DNS cifrado (DoH)</dt><dd class="mono">${s.doh} <${IconButton} icon="copy" label="Copiar" onClick=${() => copy(s.doh, toast)} /></dd></dl>`}<//><//>
      <${Banner} tone="info">Los aparatos con su propio perfil (móvil y tablet) no usan estos DNS: llevan el suyo y por eso aparecen identificados en Actividad.<//></div></div>`;
}

/* ---------- Filtrado ---------- */
function Filtrado() {
  const st = useApi("/api/dns/settings"), cat = useApi("/api/dns/catalog");
  const addList = (s, id) => setPath("privacy.blocklists", [...s.privacy.blocklists, id], "Lista añadida");
  const rmList = (s, id) => setPath("privacy.blocklists", s.privacy.blocklists.filter((x) => x !== id), "Lista quitada");
  return html`<${View} res=${st} rows=${6}>${(s) => html`<div class="cols two"><div class="stack">
    <${Panel} title="Listas de bloqueo" desc="Qué anuncios y rastreadores se bloquean" flush>
      ${s.privacy.blocklists.map((id) => html`<div class="setting" key=${id}><div class="what"><b>${listName(cat.data, id)}</b><span>${cat.data?.blocklists.find((b) => b.id === id)?.desc || ""}</span></div>
        <div class="ctl"><${IconButton} needs="dns.editar_ajustes" icon="trash" label=${`Quitar ${id}`} onClick=${() => rmList(s, id)} /></div></div>`)}
      <${Can} a="dns.editar_ajustes"><div class="panel-body" style="border-top:1px solid var(--line)"><${Field} label="Añadir una lista"><select class="select" value="" onChange=${(e) => e.target.value && addList(s, e.target.value)}>
        <option value="">Elige una lista…</option>${(cat.data?.blocklists || []).filter((b) => !s.privacy.blocklists.includes(b.id)).map((b) => html`<option value=${b.id}>${b.name}</option>`)}</select><//></div><//><//>
    <${Panel} title="Privacidad" flush>
      <${Setting} title="Bloquear rastreadores disfrazados (CNAME)"><${Sw} s=${s} path="privacy.disguisedTrackers" /><//>
      <${Setting} title="Bloquear dominios de anuncios rotatorios"><${Sw} s=${s} path="privacy.rotatingAdDomains" /><//>
      <${Setting} title="Permitir métricas de afiliados" desc="Los enlaces de afiliados se dejan pasar"><${Sw} s=${s} path="privacy.allowAffiliate" /><//>
      <div class="panel-body" style="border-top:1px solid var(--line)"><b>Rastreadores nativos</b><div class="row wrap" style="margin-top:8px">${(cat.data?.natives || []).map((n) => html`<${Check} needs="dns.editar_ajustes" key=${n.id} label=${n.name} checked=${s.privacy.natives.includes(n.id)}
        onChange=${(v) => setPath("privacy.natives", v ? [...s.privacy.natives, n.id] : s.privacy.natives.filter((x) => x !== n.id))} />`)}</div></div><//></div>
    <div class="stack"><${Panel} title="Seguridad" desc="Protecciones contra amenazas" flush>${Object.entries(SECURITY_LABELS).map(([k, [t, d]]) => html`<${Setting} key=${k} title=${t} desc=${d}><${Sw} s=${s} path=${`security.${k}`} /><//>`)}<//>
      <${Tlds} />
      <${Panel} title="Rendimiento y página de bloqueo" flush>
        <${Setting} title="Página de bloqueo" desc="Muestra un aviso en lugar de un error al visitar algo bloqueado"><${Sw} s=${s} path="misc.blockPage" /><//>
        <${Setting} title="Caché ampliada"><${Sw} s=${s} path="misc.cacheBoost" /><//>
        <${Setting} title="Aplanado de CNAME"><${Sw} s=${s} path="misc.cnameFlattening" /><//><//></div></div>`}<//>`;
}

/* ---------- Control parental ---------- */
function Parental() {
  const st = useApi("/api/dns/settings"), cat = useApi("/api/dns/catalog");
  const act_ = (kind, method, id, body) => act(() => api(`/api/dns/parental/${kind}${id ? `/${id}` : ""}`, { method, body }), "Guardado").then((r) => (invalidate("/api/dns/settings"), r));
  const Block = ({ kind, items, options, title, desc }) => html`<${Panel} title=${title} desc=${desc} flush>
    ${items.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>${kind === "services" ? "Servicio" : "Categoría"}</th><th>Bloqueado</th><th>Solo en ocio</th><th></th></tr></thead><tbody>
      ${items.map((i) => html`<tr key=${i.id}><td>${kind === "services" ? svc(cat.data, i.id) : label(cat.data, i.id)}</td>
        <td><${Switch} needs="dns.editar_ajustes" checked=${i.active} onChange=${(v) => act_(kind, "PATCH", i.id, { active: v })} /></td><td><${Switch} needs="dns.editar_ajustes" checked=${i.recreation} onChange=${(v) => act_(kind, "PATCH", i.id, { recreation: v })} /></td>
        <td style="width:40px"><${IconButton} needs="dns.editar_ajustes" icon="trash" label=${`Quitar ${i.id}`} onClick=${() => act_(kind, "DELETE", i.id)} /></td></tr>`)}</tbody></table></div>` : html`<${Empty} icon="shield" title="Nada bloqueado" />`}
    <${Can} a="dns.editar_ajustes"><div class="panel-body" style="border-top:1px solid var(--line)"><select class="select" aria-label="Añadir" value="" onChange=${(e) => e.target.value && act_(kind, "POST", null, { id: e.target.value })}>
      <option value="">Añadir…</option>${options.filter((o) => !items.some((i) => i.id === o[0])).map((o) => html`<option value=${o[0]}>${o[1]}</option>`)}</select></div><//><//>`;
  return html`<${View} res=${st} rows=${6}>${(s) => !cat.data ? html`<${Skel} />` : html`<div class="cols two"><div class="stack">
    <${Block} kind="services" items=${s.parental.services} options=${cat.data.services.map((x) => [x, svc(cat.data, x)]).sort((a, b) => a[1].localeCompare(b[1]))} title="Aplicaciones" desc="Bloquea apps y webs concretas en el perfil" />
    <${Block} kind="categories" items=${s.parental.categories} options=${cat.data.categories} title="Categorías" desc="Bloquea tipos de contenido" /><${Webs} /></div>
    <div class="stack"><${Panel} title="Opciones" flush>
      <${Setting} title="Búsqueda segura" desc="Filtra resultados para adultos en buscadores"><${Sw} s=${s} path="parental.safeSearch" /><//>
      <${Setting} title="Modo restringido de YouTube"><${Sw} s=${s} path="parental.youtubeRestrictedMode" /><//>
      <${Setting} title="Impedir saltarse el filtro" desc="Bloquea VPN y DNS alternativos"><${Sw} s=${s} path="parental.blockBypass" /><//><//>
      <${Panel} title="Horas de ocio" desc="Lo marcado «solo en ocio» se permite en estas franjas"><div class="stack-s">${Object.entries(s.parental.recreation.times).map(([d, t]) => html`<div class="row" key=${d}><span style="width:90px">${cap({ saturday: "sábado", sunday: "domingo", monday: "lunes", tuesday: "martes", wednesday: "miércoles", thursday: "jueves", friday: "viernes" }[d])}</span><span class="mono">${t.start.slice(0, 5)} – ${t.end.slice(0, 5)}</span></div>`)}</div><//></div></div>`}<//>`;
}

/* ---------- Listas ---------- */
function Listas() {
  const [which, setWhich] = useState("deny"), [dom, setDom] = useState("");
  const res = useApi(`/api/dns/lists/${which}`);
  const reload = () => invalidate("/api/dns/lists");
  const add = async () => { if (await act(() => api(`/api/dns/lists/${which}`, { method: "POST", body: { id: dom.trim() } }), which === "deny" ? "Dominio bloqueado" : "Dominio permitido")) { setDom(""); reload(); } };
  const tog = (i, v) => act(() => api(`/api/dns/lists/${which}/${encodeURIComponent(i.id)}`, { method: "PATCH", body: { active: v } }), "Guardado").then((r) => (reload(), r));
  const del = async (i) => { if (await act(() => api(`/api/dns/lists/${which}/${encodeURIComponent(i.id)}`, { method: "DELETE" }), "Dominio quitado")) reload(); };
  return html`<div class="stack"><${Tabs} tabs=${[{ id: "deny", label: "Bloqueados" }, { id: "allow", label: "Permitidos" }]} value=${which} onChange=${setWhich} />
    <${Panel} title=${which === "deny" ? "Dominios bloqueados" : "Dominios permitidos"} desc=${which === "deny" ? "Siempre se bloquean, incluidos sus subdominios" : "Nunca se bloquean, aunque estén en una lista"} flush>
      <${Can} a="dns.listas"><div class="row wrap" style="padding:12px 16px;border-bottom:1px solid var(--line)"><div class="search"><${Icon} name="plus" /><input class="input mono" placeholder="ejemplo.com" aria-label="Dominio" value=${dom} onInput=${(e) => setDom(e.target.value)} onKeyDown=${(e) => e.key === "Enter" && dom.trim() && add()} /></div>
        <${Button} kind="primary" disabled=${!dom.trim()} onClick=${add}>${which === "deny" ? "Bloquear" : "Permitir"}<//></div><//>
      <${View} res=${res} rows=${4}>${(list) => list.length ? html`<div class="table-wrap"><table class="tbl"><tbody>${list.map((i) => html`<tr key=${i.id}><td class="mono">${i.id}</td><td style="width:90px"><${Switch} needs="dns.listas" checked=${i.active} onChange=${(v) => tog(i, v)} /></td>
        <td style="width:40px"><${IconButton} needs="dns.listas" icon="trash" label=${`Quitar ${i.id}`} onClick=${() => del(i)} /></td></tr>`)}</tbody></table></div>` : html`<${Empty} icon="list" title="Lista vacía" />`}<//><//></div>`;
}

/* ---------- Nombres locales ---------- */
function Nombres() {
  const res = useApi("/api/dns/rewrites");
  const [n, setN] = useState(""), [c, setC] = useState("");
  const add = async () => { if (await act(() => api("/api/dns/rewrites", { method: "POST", body: { name: n.trim(), content: c.trim() } }), "Nombre añadido")) { setN(""); setC(""); invalidate("/api/dns/rewrites"); } };
  const del = async (r) => { if (await ask({ title: `Quitar ${r.name}`, confirm: "Quitar", danger: true }) && await act(() => api(`/api/dns/rewrites/${r.id}`, { method: "DELETE" }), "Quitado")) invalidate("/api/dns/rewrites"); };
  return html`<${Panel} title="Nombres locales" desc="Haz que un nombre apunte a un aparato de tu red, por ejemplo nas.casa → 192.168.1.10" flush>
    <${View} res=${res} rows=${3}>${(l) => l.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Nombre</th><th>Tipo</th><th>Apunta a</th><th></th></tr></thead><tbody>${l.map((r) => html`<tr key=${r.id}><td class="mono">${r.name}</td><td>${r.type}</td><td class="mono">${r.content}</td>
      <td style="width:40px"><${IconButton} needs="dns.reescrituras" icon="trash" label=${`Quitar ${r.name}`} onClick=${() => del(r)} /></td></tr>`)}</tbody></table></div>` : html`<${Empty} icon="dns" title="Sin nombres locales" />`}<//>
    <${Can} a="dns.reescrituras"><div class="row wrap" style="padding:12px 16px;border-top:1px solid var(--line);align-items:flex-end"><${Field} label="Nombre"><input class="input mono" placeholder="nas.casa" value=${n} onInput=${(e) => setN(e.target.value)} /><//>
      <${Field} label="Dirección"><input class="input mono" placeholder="192.168.1.10" value=${c} onInput=${(e) => setC(e.target.value)} /><//><${Button} icon="plus" kind="primary" disabled=${!n.trim() || !c.trim()} onClick=${add}>Añadir<//></div><//><//>`;
}

/* ---------- Registros ---------- */
const RET = [[3600, "1 hora"], [21600, "6 horas"], [86400, "1 día"], [604800, "1 semana"], [2592000, "1 mes"], [7776000, "3 meses"], [31536000, "1 año"]];
function Registros() {
  const st = useApi("/api/dns/settings");
  const clear = async () => { if (await ask({ title: "Borrar todos los registros", body: "Se elimina el historial de consultas de este perfil. No se puede deshacer.", confirm: "Borrar registros", danger: true, typed: "BORRAR" }) && await act(() => api("/api/dns/logs", { method: "DELETE" }), "Registros borrados")) invalidate("/api/dns"); };
  return html`<${View} res=${st} rows=${4}>${(s) => html`<div class="cols two"><${Panel} title="Registros de consultas" desc="Lo que alimenta Actividad" flush>
    <${Setting} title="Guardar registros" desc="Sin ellos no hay analíticas ni historial"><${Sw} s=${s} path="logs.enabled" /><//>
    <${Setting} title="Cuánto tiempo guardarlos" needs="dns.editar_ajustes" shown=${(RET.find((r) => r[0] === s.logs.retention) || [0, `${s.logs.retention} s`])[1]}><select class="select" aria-label="Retención" value=${s.logs.retention} onChange=${(e) => setPath("logs.retention", Number(e.target.value))}>${RET.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select><//>
    <${Setting} title="No guardar las IP de los aparatos"><${Sw} s=${s} path="logs.drop.ip" /><//>
    <${Setting} title="No guardar los dominios" desc="Solo cuenta cuántas consultas hubo"><${Sw} s=${s} path="logs.drop.domain" /><//><//>
    <div class="stack"><${Panel} title="Ver y borrar"><div class="row wrap"><${Button} icon="activity" onClick=${() => go("actividad/directo")}>Ver consultas en directo<//><${Button} needs="dns.logs_borrar" kind="danger" icon="trash" onClick=${clear}>Borrar registros<//></div><//></div></div>`}<//>`;
}

/* ---------- Perfiles y acceso ---------- */
function NewProfile() {
  const [name, setName] = useState("");
  const create = async () => { if (await act(() => api("/api/dns/profiles", { method: "POST", body: { name: name.trim() } }), "Perfil creado")) { setName(""); invalidate("/api/dns/profiles"); } };
  return html`<${Can} a="dns.perfiles"><div class="row wrap" style="padding:12px 16px;border-top:1px solid var(--line)"><input class="input" placeholder="Nombre del perfil nuevo" aria-label="Nombre del perfil nuevo" maxlength="255" value=${name} onInput=${(e) => setName(e.target.value)} onKeyDown=${(e) => e.key === "Enter" && name.trim() && create()} />
    <${Button} kind="primary" disabled=${!name.trim()} onClick=${create}>Crear perfil<//></div><//>`;
}

function Perfiles() {
  const remove = async (x) => {
    const owner = x.role === "owner";
    if (await ask({ title: owner ? `Borrar el perfil ${x.name}` : `Dejar de usar el perfil ${x.name}`, body: owner ? "Se borra para todos los que lo usen, con sus listas y ajustes. No se puede deshacer." : "Pierdes el acceso. El propietario y los demás siguen con él.", confirm: owner ? "Borrar perfil" : "Dejar el perfil", danger: true })
      && await act(() => api(`/api/dns/profiles/${x.id}`, { method: "DELETE" }), owner ? "Perfil borrado" : "Perfil dejado")) invalidate("/api/dns/profiles");
  };
  const p = useApi("/api/dns/profiles"), setup = useApi("/api/dns/setup"), acc = useApi("/api/dns/access");
  return html`<div class="cols two"><div class="stack"><${Panel} title="Perfiles" desc="Cada perfil tiene sus propias reglas" flush><${View} res=${p} rows=${3}>${(l) => html`<div class="divided">${l.map((x) => html`<div class="setting" key=${x.id}><div class="what"><b>${x.name} <${Pill}>${x.id}<//></b>
      <span>${x.net ? "Lo usa el router por DHCP: toda la red" : "Solo para el móvil y la tablet"}</span></div><div class="ctl"><${Pill}>${x.role === "owner" ? "Propietario" : x.role}<//>${!x.net && html`<${IconButton} needs="dns.perfiles" icon="trash" label=${`Borrar ${x.name}`} onClick=${() => remove(x)} />`}</div></div>`)}</div>`}<//><${NewProfile} /><//>
    <${Panel} title="IP vinculada" desc="Así NextDNS reconoce tu red sin identificarla en cada consulta"><${View} res=${setup} rows=${2}>${(s) => html`<dl class="kv" style="margin:0"><dt>IP vinculada</dt><dd class="mono">${s.linkedIp?.ip || "—"}</dd><dt>Nombre DDNS</dt><dd class="mono">${s.linkedIp?.ddns || "Ninguno"}</dd></dl>`}<//><//></div>
    <${Panel} title="Acceso compartido" desc="Quién más puede ver o editar este perfil" flush><${View} res=${acc} rows=${3}>${(l) => l.length ? html`<div class="divided">${l.map((a) => html`<div class="setting" key=${a.email}><div class="what"><b>${a.email}</b><span>${a.role === "editor" ? "Puede editar" : "Solo lectura"}</span></div>${a.pending && html`<div class="ctl"><${Pill} tone="warn">Invitación pendiente<//></div>`}</div>`)}</div>` : html`<${Empty} icon="users" title="No compartido con nadie" />`}<//><//></div>`;
}

export default function Dns({ route }) {
  const sub = SECTIONS.some((s) => s.id === route.sub) ? route.sub : "servidores";
  const C = { servidores: Servidores, filtrado: Filtrado, parental: Parental, listas: Listas, nombres: Nombres, registros: Registros, perfiles: Perfiles }[sub];
  return html`<${PageHead} title="DNS y filtrado" desc="El servidor DNS del router y el perfil de NextDNS, juntos." />
    <div class="cols side-main"><${SectionNav} items=${SECTIONS} base="dns" current=${sub} /><div class="stack" style="min-width:0"><${C} /></div></div>`;
}
