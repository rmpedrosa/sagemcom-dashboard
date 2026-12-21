import { html } from "../lib.js";
import { api, act, useApi, invalidate } from "../api.js";
import { PageHead, Panel, Button, Field, Setting, Status, View, Pill, Empty, Banner, IconButton, Can } from "../ui.js";
import { useMe } from "../auth.js";
import { useDraft, isIp } from "../forms.js";
import { ask } from "../store.js";
import { fmtUptime, fmtBytes, dbm, num } from "../format.js";
import { href } from "../nav.js";

const LEASES = [[3600, "1 hora"], [14400, "4 horas"], [43200, "12 horas"], [86400, "1 día"], [604800, "1 semana"]];

function Fibra() {
  const res = useApi("/api/status", { every: 10000 });
  return html`<${Panel} title="Fibra y conexión a Internet" desc="Datos del enlace con el operador">
    <${View} res=${res} rows=${3}>${(s) => {
      const g = s.gpon, ok = g.status === "UP" && g.rx_dbm > -27 && g.rx_dbm < -8;
      return html`<div class="stack"><div class="row wrap">
        <${Status} tone=${g.status !== "UP" ? "bad" : ok ? "ok" : "warn"}>${g.status !== "UP" ? "Sin señal de fibra" : ok ? "Señal de fibra correcta" : "Señal fuera del rango recomendado"}<//>
        <${Status} tone=${s.wan.up ? "ok" : "bad"}>${s.wan.up ? "Internet conectado" : "Sin Internet"}<//></div>
        <dl class="kv" style="margin:0">
          <dt>Potencia recibida</dt><dd>${dbm(g.rx_dbm)} <span class="muted">(debe estar entre −8 y −27 dBm)</span></dd>
          <dt>Potencia emitida</dt><dd>${dbm(g.tx_dbm)}</dd>
          <dt>Temperatura del módulo</dt><dd>${num(g.temperature, 1)} °C</dd>
          <dt>IP pública</dt><dd class="mono">${s.wan.ipv4 || "—"}</dd>
          <dt>Tráfico total desde el arranque</dt><dd>↓ ${fmtBytes(s.wan.bytes_rx)} · ↑ ${fmtBytes(s.wan.bytes_tx)}</dd>
          <dt>Router encendido</dt><dd>${fmtUptime(s.device.uptime)}</dd></dl></div>`;
    }}<//><//>`;
}

function Identidad() {
  const m = useApi("/api/maintenance"), st = useApi("/api/status");
  const link = useApi("/api/dns/setup");
  return html`<${Panel} title="Identidad de la red" desc="Cómo te ven desde fuera y qué nombres apuntan a tu casa">
    <${View} res=${m} rows=${3}>${(d) => html`<dl class="kv" style="margin:0">
      <dt>IP pública</dt><dd class="mono">${st.data?.wan.ipv4 || "—"}</dd>
      <dt>DNS dinámico del router</dt><dd>${d.dyndns.enabled ? html`<${Status} tone="ok">${d.dyndns.hostname || "Activo"} (${d.dyndns.service})<//>` : html`<${Status} tone="off">Desactivado<//> <a href=${href("mantenimiento", "red")}>Configurar</a>`}</dd>
      <dt>IP vinculada en NextDNS</dt><dd>${link.data ? html`<span class="mono">${link.data.linkedIp?.ip || "—"}</span> ${link.data.linkedIp?.ip === st.data?.wan.ipv4 ? html`<${Status} tone="ok">Coincide con tu IP pública<//>` : html`<${Status} tone="warn">No coincide con tu IP pública<//>`} <a href=${href("dns", "perfiles")}>Gestionar</a>` : link.error ? "—" : "…"}</dd></dl>`}<//><//>`;
}

function Dhcp() {
  const res = useApi("/api/network");
  return html`<${Panel} title="Reparto de direcciones (DHCP)" desc="El router da una IP a cada aparato que se conecta" id="dhcp">
    <${View} res=${res} rows=${3}>${(n) => html`<${DhcpForm} n=${n} />`}<//><//>`;
}
function DhcpForm({ n }) {
  const { can } = useMe();
  const d = useDraft({ start: n.dhcp.start, end: n.dhcp.end, lease_time: n.dhcp.lease_time });
  const bad = !isIp(d.v.start) || !isIp(d.v.end);
  const save = async () => {
    if (!(await ask({ title: "Cambiar el rango DHCP", body: "Los aparatos conectados pueden recibir otra IP al renovar.", confirm: "Cambiar" }))) return;
    const r = await act(() => api("/api/network/dhcp", { method: "PUT", body: { ...d.v, lease_time: Number(d.v.lease_time) } }), "DHCP actualizado");
    if (r) invalidate("/api/network");
  };
  if (!can("red.dhcp")) return html`<dl class="kv" style="margin:0"><dt>Primera IP</dt><dd class="mono">${n.dhcp.start}</dd><dt>Última IP</dt><dd class="mono">${n.dhcp.end}</dd>
    <dt>Duración de la IP</dt><dd>${(LEASES.find((l) => l[0] === n.dhcp.lease_time) || [0, `${n.dhcp.lease_time} s`])[1]}</dd><dt>Red</dt><dd>${n.lan.network} · router ${n.lan.ip}</dd></dl>`;
  return html`<div class="stack"><div class="row wrap">
      <${Field} label="Primera IP" error=${!isIp(d.v.start) && "IP no válida"}><input class="input mono" ...${d.bind("start")} /><//>
      <${Field} label="Última IP" error=${!isIp(d.v.end) && "IP no válida"}><input class="input mono" ...${d.bind("end")} /><//>
      <${Field} label="Duración de la IP"><select class="select" value=${d.v.lease_time} onChange=${(e) => d.set("lease_time", Number(e.target.value))}>
        ${LEASES.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select><//></div>
    <div class="row"><${Button} kind="primary" disabled=${!d.dirty || bad} onClick=${save}>Guardar<//>${d.dirty && html`<${Button} onClick=${d.reset}>Descartar<//>`}</div>
    <p class="muted" style="margin:0">Red ${n.lan.network} · router ${n.lan.ip} · dominio local «${n.dhcp.domain}»</p></div>`;
}

function Reservas() {
  const res = useApi("/api/network"), hosts = useApi("/api/hosts");
  const d = useDraft({ mac: "", ip: "" });
  const add = async () => {
    const r = await act(() => api("/api/network/reservations", { method: "POST", body: { mac: d.v.mac.trim(), ip: d.v.ip.trim() } }), "IP fija añadida");
    if (r) { d.setAll({ mac: "", ip: "" }); invalidate("/api/network"); }
  };
  const del = async (r) => {
    if (!(await ask({ title: "Quitar IP fija", body: `${r.ip} dejará de estar reservada.`, confirm: "Quitar", danger: true }))) return;
    if (await act(() => api(`/api/network/reservations/${encodeURIComponent(r.alias)}`, { method: "DELETE" }), "IP fija eliminada")) invalidate("/api/network");
  };
  const name = (mac) => hosts.data?.find((h) => h.mac.toLowerCase() === String(mac).toLowerCase())?.name;
  return html`<${Panel} title="IPs fijas" desc="Reservas para que un aparato tenga siempre la misma IP" flush>
    <${View} res=${res} rows=${3}>${(n) => html`
      ${n.reservations.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Aparato</th><th>MAC</th><th>IP</th><th></th></tr></thead>
        <tbody>${n.reservations.map((r) => html`<tr><td>${name(r.mac) || "—"}</td><td class="mono">${r.mac}</td><td class="mono">${r.ip}</td>
          <td style="width:40px"><${IconButton} needs="dispositivos.ip_fija" icon="trash" label=${`Quitar ${r.ip}`} onClick=${() => del(r)} /></td></tr>`)}</tbody></table></div>`
        : html`<${Empty} icon="plug" title="Sin IPs fijas">También puedes fijarla desde los detalles de cada dispositivo.<//>`}
      <${Can} a="dispositivos.ip_fija"><div class="row wrap" style="padding:12px 16px;border-top:1px solid var(--line);align-items:flex-end">
        <${Field} label="MAC"><input class="input mono" placeholder="aa:bb:cc:dd:ee:ff" list="macs" ...${d.bind("mac")} /><//>
        <datalist id="macs">${(hosts.data || []).map((h) => html`<option value=${h.mac}>${h.name}</option>`)}</datalist>
        <${Field} label="IP" error=${d.v.ip && !isIp(d.v.ip) && "IP no válida"}><input class="input mono" placeholder="192.168.1.xx" ...${d.bind("ip")} /><//>
        <${Button} icon="plus" kind="primary" disabled=${!d.v.mac.trim() || !isIp(d.v.ip)} onClick=${add}>Añadir<//></div><//>`}<//><//>`;
}

export default function Conexion() {
  return html`<${PageHead} title="Conexión" desc="Fibra, identidad de la red y reparto de direcciones." />
    <div class="cols two"><div class="stack"><${Fibra} /><${Can} a="diagnostico.ver"><${Identidad} /><//></div><div class="stack"><${Dhcp} /><${Reservas} /></div></div>`;
}
