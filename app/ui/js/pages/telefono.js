import { html, useState } from "../lib.js";
import { api, act, useApi, invalidate } from "../api.js";
import { PageHead, Panel, Button, Setting, Status, View, Pill, Empty, Switch, IconButton, Field } from "../ui.js";
import { ask } from "../store.js";
import { fmtBytes, num } from "../format.js";

const FEATURES = [["call_waiting", "Llamada en espera"], ["do_not_disturb", "No molestar"], ["block_anonymous", "Rechazar llamadas anónimas"], ["hide_my_number", "Ocultar mi número"], ["caller_id", "Mostrar quién llama"]];
const dur = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

function Phone() {
  const res = useApi("/api/phone");
  const feat = (l, k, v) => act(() => api(`/api/phone/lines/${l.uid}`, { method: "PUT", body: { [k]: v } }), "Guardado").then((r) => (invalidate("/api/phone"), r));
  const ring = () => act(() => api("/api/phone/ring-test", { method: "POST", body: {} }), "El teléfono está sonando");
  const clear = async () => { if (await ask({ title: "Borrar el registro de llamadas", body: "No se puede deshacer.", confirm: "Borrar", danger: true }) && await act(() => api("/api/phone/calls", { method: "DELETE" }), "Registro borrado")) invalidate("/api/phone"); };
  return html`<div class="stack"><${View} res=${res} rows=${4}>${(d) => !d.available ? html`<${Panel} title="Teléfono"><${Empty} icon="phone" title="Este router no tiene línea de teléfono"><//><//>` : html`
    ${d.lines.map((l) => html`<${Panel} title=${`Línea ${l.name}${l.number ? ` · ${l.number}` : ""}`} flush key=${l.uid}
      tools=${html`<${Status} tone=${l.registered ? "ok" : "bad"}>${l.registered ? "Registrada" : "Sin registrar"}<//> <${Button} needs="telefono.probar" size="sm" icon="bell" onClick=${ring}>Hacer sonar<//>`}>
      ${FEATURES.map(([k, t]) => html`<${Setting} title=${t}><${Switch} needs="telefono.editar" checked=${l.features[k]} onChange=${(v) => feat(l, k, v)} /><//>`)}<//>`)}
    <${Panel} title="Registro de llamadas" flush tools=${d.call_logs.length ? html`<${Button} needs="telefono.editar" size="sm" kind="danger" onClick=${clear}>Borrar todo<//>` : null}>
      ${d.call_logs.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Cuándo</th><th>Sentido</th><th>Número</th><th class="num">Duración</th></tr></thead><tbody>
        ${d.call_logs.map((c) => html`<tr><td>${new Date(c.start).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td><td>${c.direction === "Incoming" ? "Recibida" : "Realizada"}</td><td class="mono">${c.number}</td><td class="num">${dur(c.duration)}</td></tr>`)}</tbody></table></div>` : html`<${Empty} icon="phone" title="Sin llamadas" />`}<//>`}<//></div>`;
}

function Usb() {
  const res = useApi("/api/usb");
  const put = (k, body, msg) => act(() => api(`/api/usb/${k}`, { method: "PUT", body }), msg).then((r) => (invalidate("/api/usb"), r));
  const eject = async (p) => { if (await ask({ title: "Expulsar el USB", body: "Asegúrate de que nadie está copiando archivos.", confirm: "Expulsar" }) && await act(() => api("/api/usb/eject", { method: "POST", body: { sysfs: p } }), "Se puede retirar con seguridad")) invalidate("/api/usb"); };
  return html`<div class="stack"><${View} res=${res} rows=${4}>${(d) => html`
    <${Panel} title="Memorias y discos" flush>${d.volumes.length ? d.volumes.map((v) => html`<div class="setting" key=${v.uid}>
      <div class="what"><b>${v.name} <${Pill}>${v.filesystem}<//></b><span>${num(v.used_mb / 1000, 1)} GB de ${num(v.capacity_mb / 1000, 1)} GB usados (${num(v.used_pct)} %)</span>
        <progress max="100" value=${v.used_pct} style="width:100%;height:6px" aria-label="Espacio usado"></progress></div>
      <div class="ctl"><${Status} tone=${v.status === "ONLINE" ? "ok" : "warn"}>${v.status === "ONLINE" ? "Conectado" : v.status}<//>
        <${Button} needs="usb.expulsar" size="sm" onClick=${() => eject(d.ports[0]?.sysfs)}>Expulsar<//></div></div>`) : html`<${Empty} icon="usb" title="No hay ningún USB conectado" />`}<//>
    <${Panel} title="Compartir en la red" flush>
      <${Setting} title="Carpeta compartida (Samba)" desc=${`Grupo de trabajo ${d.smb.workgroup}. Los aparatos de casa ven el USB como una carpeta.`} scope="router"><${Switch} needs="usb.editar" checked=${d.smb.enabled} onChange=${(v) => put("smb", { enabled: v, name: d.smb.workgroup }, "Guardado")} /><//>
      <${Setting} title="Servidor multimedia (DLNA)" desc=${`Aparece como «${d.dlna.name}» en televisores y reproductores.`} scope="router"><${Switch} needs="usb.editar" checked=${d.dlna.enabled} onChange=${(v) => put("dlna", { enabled: v, name: d.dlna.name }, "Guardado")} /><//><//>`}<//></div>`;
}

export default function Telefono() {
  return html`<${PageHead} title="Teléfono y USB" desc="La línea fija del router y los discos que le conectes." />
    <div class="cols two"><${Phone} /><${Usb} /></div>`;
}
