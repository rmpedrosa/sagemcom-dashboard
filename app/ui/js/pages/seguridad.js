import { html, useState } from "../lib.js";
import { api, act, useApi, invalidate } from "../api.js";
import { PageHead, Panel, Button, Field, Setting, Status, View, Pill, Empty, Switch, Banner, IconButton, Dialog, SectionNav, Can } from "../ui.js";
import { useDraft, isIp } from "../forms.js";
import { ask } from "../store.js";

const net = () => invalidate("/api/network");
const put = (path, body, msg) => act(() => api(path, { method: "PUT", body }), msg).then((r) => (net(), r));
const LEVELS = [["LOW", "Bajo"], ["MEDIUM", "Medio"], ["HIGH", "Alto"]];

export function Firewall({ n }) {
  const f = n.firewall;
  return html`<${Panel} title="Cortafuegos" desc="Qué deja pasar el router desde Internet" flush id="firewall">
    <${Setting} title="Nivel" desc="Bajo permite casi todo lo que pides tú; alto cierra más puertas" scope="router">
      <${Can} a="red.firewall_upnp" otherwise=${html`<span>${(LEVELS.find((l) => l[0] === f.level) || [0, f.level])[1]}</span>`}><select class="select" aria-label="Nivel del cortafuegos" value=${f.level} onChange=${async (e) => {
        if (e.target.value === "LOW" || await ask({ title: "Cambiar el nivel del cortafuegos", body: "Algunos juegos o servicios pueden dejar de funcionar con niveles altos.", confirm: "Cambiar" })) put("/api/network/firewall", { level: e.target.value }, "Nivel actualizado");
        else e.target.value = f.level;
      }}>${LEVELS.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select><//><//>
    <${Setting} title="Responder al ping" desc="Si se apaga, el router no contesta a quien le haga ping desde fuera"><${Switch} needs="red.firewall_upnp" checked=${f.respond_to_ping} onChange=${(v) => put("/api/network/firewall", { respond_to_ping: v }, "Guardado")} /><//>
    <${Setting} title="Detectar escaneo de puertos"><${Switch} needs="red.firewall_upnp" checked=${f.port_scan_detection} onChange=${(v) => put("/api/network/firewall", { port_scan_detection: v }, "Guardado")} /><//>
    <${Setting} title="Bloquear paquetes fragmentados"><${Switch} needs="red.firewall_upnp" checked=${f.block_fragments} onChange=${(v) => put("/api/network/firewall", { block_fragments: v }, "Guardado")} /><//>
    <${Setting} title="UPnP" desc="Deja que consolas y programas abran puertos solos. Cómodo, pero menos seguro."><${Switch} needs="red.firewall_upnp" checked=${n.upnp.enabled} onChange=${(v) => put("/api/network/upnp", { enabled: v }, v ? "UPnP activado" : "UPnP desactivado")} /><//><//>`;
}

function PfForm({ onClose }) {
  const d = useDraft({ description: "", protocol: "TCP", external_port: "", external_port_end: "", internal_client: "", internal_port: "" });
  const ok = d.v.description.trim() && Number(d.v.external_port) > 0 && isIp(d.v.internal_client);
  const save = async () => {
    const body = { description: d.v.description.trim(), protocol: d.v.protocol, external_port: Number(d.v.external_port), external_port_end: Number(d.v.external_port_end) || null, internal_client: d.v.internal_client.trim(), internal_port: Number(d.v.internal_port) || null, enabled: true };
    if (await act(() => api("/api/network/portforwards", { method: "POST", body }), "Puerto abierto")) { net(); onClose(); }
  };
  return html`<${Dialog} title="Abrir un puerto" onClose=${onClose} actions=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} kind="primary" disabled=${!ok} onClick=${save}>Abrir puerto<//>`}>
    <${Field} label="Para qué es"><input class="input" autofocus ...${d.bind("description")} /><//>
    <div class="row wrap"><${Field} label="Protocolo"><select class="select" ...${d.bind("protocol")}><option>TCP</option><option>UDP</option><option value="BOTH">TCP y UDP</option></select><//>
      <${Field} label="Puerto externo"><input class="input mono" inputmode="numeric" style="width:100px" ...${d.bind("external_port")} /><//>
      <${Field} label="Hasta (opcional)"><input class="input mono" inputmode="numeric" style="width:100px" ...${d.bind("external_port_end")} /><//></div>
    <div class="row wrap"><${Field} label="Aparato (IP)" error=${d.v.internal_client && !isIp(d.v.internal_client) && "IP no válida"}><input class="input mono" placeholder="192.168.1.xx" ...${d.bind("internal_client")} /><//>
      <${Field} label="Puerto interno" hint="Vacío = el mismo"><input class="input mono" inputmode="numeric" style="width:100px" ...${d.bind("internal_port")} /><//></div><//>`;
}

export function Ports({ n }) {
  const [adding, setAdding] = useState(false);
  const del = async (p) => { if (await ask({ title: "Cerrar puerto", body: `${p.description || "Regla"}: ${p.external_port} → ${p.internal_client}`, confirm: "Cerrar", danger: true }) && await act(() => api(`/api/network/portforwards/${p.uid}`, { method: "DELETE" }), "Puerto cerrado")) net(); };
  const tog = (p, v) => put(`/api/network/portforwards/${p.uid}`, { description: p.description, protocol: p.protocol, external_port: p.external_port, external_port_end: p.external_port_end || null, internal_client: p.internal_client, internal_port: p.internal_port, enabled: v }, "Guardado");
  return html`<${Panel} title="Puertos abiertos" desc="Reenvíos manuales hacia un aparato de casa" flush id="puertos" tools=${html`<${Button} needs="red.puertos" icon="plus" size="sm" onClick=${() => setAdding(true)}>Abrir puerto<//>`}>
    ${n.port_forwards.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Para qué</th><th>Puerto</th><th>Aparato</th><th>Activa</th><th></th></tr></thead><tbody>
      ${n.port_forwards.map((p) => html`<tr><td>${p.description || "—"}</td><td class="mono">${p.protocol} ${p.external_port}${p.external_port_end ? `–${p.external_port_end}` : ""}</td><td class="mono">${p.internal_client}:${p.internal_port || p.external_port}</td>
        <td><${Switch} needs="red.puertos" checked=${p.enabled} onChange=${(v) => tog(p, v)} /></td><td style="width:40px"><${IconButton} needs="red.puertos" icon="trash" label=${`Cerrar ${p.description || p.external_port}`} onClick=${() => del(p)} /></td></tr>`)}</tbody></table></div>`
      : html`<${Empty} icon="lock" title="Ningún puerto abierto manualmente">Es lo más seguro. Abre uno solo si un servicio de casa lo necesita.<//>`}
    ${n.upnp_rules.length > 0 && html`<div class="panel-body" style="border-top:1px solid var(--line)"><b>Abiertos por UPnP (${n.upnp_rules.length})</b>
      <div class="stack-s" style="margin-top:8px">${n.upnp_rules.map((u) => html`<div class="row wrap"><${Pill}>${u.protocol} ${u.external_port}<//> <span>${u.description || "Sin nombre"}</span> <span class="mono muted">→ ${u.internal_client}</span></div>`)}</div></div>`}
    ${adding && html`<${PfForm} onClose=${() => setAdding(false)} />`}<//>`;
}

export function Dmz({ n }) {
  const d = useDraft({ enabled: n.dmz.enabled, ip: n.dmz.ip || "" });
  const save = async () => {
    if (d.v.enabled && !(await ask({ title: "Activar DMZ", body: `Todo el tráfico entrante no solicitado irá a ${d.v.ip}, sin protección del cortafuegos. Úsalo solo si sabes por qué.`, confirm: "Activar DMZ", danger: true }))) return;
    put("/api/network/dmz", { enabled: d.v.enabled, ip: d.v.ip.trim() }, "DMZ actualizada");
  };
  return html`<${Panel} title="DMZ" desc="Expone un aparato entero a Internet" id="dmz">
    <div class="stack"><${Banner} tone="warn">El aparato queda sin la protección del cortafuegos. Mejor abrir puertos concretos.<//>
      <${Can} a="red.puertos" otherwise=${html`<${Status} tone=${n.dmz.enabled ? "warn" : "off"}>${n.dmz.enabled ? `Activa hacia ${n.dmz.ip}` : "Desactivada"}<//>`}><div class="row wrap" style="align-items:flex-end"><${Switch} checked=${d.v.enabled} onChange=${(v) => (d.set("enabled", v), true)} label="Activa" />
        <${Field} label="IP del aparato" error=${d.v.enabled && !isIp(d.v.ip) && "IP no válida"}><input class="input mono" disabled=${!d.v.enabled} ...${d.bind("ip")} /><//>
        <${Button} kind="primary" disabled=${!d.dirty || (d.v.enabled && !isIp(d.v.ip))} onClick=${save}>Guardar<//></div><//></div><//>`;
}

export function Remote() {
  const m = useApi("/api/maintenance");
  const set = (k, v) => act(() => api("/api/maintenance/remote-access", { method: "PUT", body: { [k]: v } }), "Guardado").then((r) => (invalidate("/api/maintenance"), r));
  return html`<${Panel} title="Acceso al router" desc="Quién puede entrar a su panel de administración" flush id="acceso">
    <${View} res=${m} rows=${3}>${(d) => html`<div>
      <${Setting} title="Panel web (HTTP)" desc="Sin cifrar; mejor apagado"><${Switch} needs="mantenimiento.config" checked=${d.remote_access.http} onChange=${(v) => set("http", v)} /><//>
      <${Setting} title="Panel web seguro (HTTPS)"><${Switch} needs="mantenimiento.config" checked=${d.remote_access.https} onChange=${(v) => set("https", v)} /><//>
      <${Setting} title="SSH"><${Switch} needs="mantenimiento.config" checked=${d.remote_access.ssh} onChange=${(v) => set("ssh", v)} /><//>
      <${Setting} title="Telnet" desc="Obsoleto e inseguro"><${Switch} needs="mantenimiento.config" checked=${d.remote_access.telnet} onChange=${(v) => set("telnet", v)} /><//>
      <div class="panel-body" style="border-top:1px solid var(--line)"><span class="muted">Redes de confianza: </span><span class="row wrap" style="display:inline-flex">${d.remote_access.trusted.map((t) => html`<${Pill} key=${t}>${t}<//>`)}</span></div></div>`}<//><//>`;
}

const SECTIONS = [{ id: "firewall", label: "Cortafuegos" }, { id: "puertos", label: "Puertos" }, { id: "dmz", label: "DMZ" }, { id: "acceso", label: "Acceso" }];
export default function Seguridad() {
  const res = useApi("/api/network");
  return html`<${PageHead} title="Seguridad de red" desc="Cortafuegos, puertos abiertos y quién puede entrar al router." />
    <div class="stack"><${View} res=${res} rows=${5}>${(n) => html`<div class="cols two"><div class="stack"><${Firewall} n=${n} /><${Dmz} n=${n} /></div><div class="stack"><${Ports} n=${n} /><${Can} a="diagnostico.ver"><${Remote} /><//></div></div>`}<//></div>`;
}
