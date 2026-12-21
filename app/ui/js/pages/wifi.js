import { html, useState } from "../lib.js";
import { Icon } from "../icons.js";
import { api, act, useApi, invalidate } from "../api.js";
import { PageHead, Panel, Button, Field, Setting, Status, View, Pill, Empty, Tabs, Switch, Segmented, Dialog, IconButton, Banner } from "../ui.js";
import { useDraft } from "../forms.js";
import { ask } from "../store.js";
import { num, ago } from "../format.js";
import { href } from "../nav.js";

const refresh = () => { invalidate("/api/wifi"); invalidate("/api/extras/guest"); };

function Clients({ list }) {
  if (!list.length) return html`<span class="muted">Sin aparatos conectados</span>`;
  return html`<div class="stack-s">${list.map((c) => html`<div class="row wrap" key=${c.mac}>
    <a href=${href("dispositivos", c.mac)}>${c.name}</a><span class="mono muted">${c.ip}</span>
    <span class="muted">${num(c.signal_dbm)} dBm · ↓ ${num(c.down_mbps)} Mbit/s</span></div>`)}</div>`;
}

function QrDialog({ n, onClose }) {
  return html`<${Dialog} title=${`Conectar a ${n.ssid}`} onClose=${onClose} actions=${html`<${Button} onClick=${onClose}>Cerrar<//>`}>
    <img src=${`/api/wifi/${n.alias}/qr.svg`} alt=${`Código QR para conectarse a ${n.ssid}`} style="width:220px;height:220px;background:#fff;padding:8px;border-radius:4px;align-self:center" />
    <p class="muted" style="margin:0;text-align:center">Apunta la cámara del móvil para entrar sin escribir la clave.</p><//>`;
}

function Network({ n }) {
  const d = useDraft({ ssid: n.ssid, password: n.password || "", visible: n.visible });
  const [show, setShow] = useState(false), [qr, setQr] = useState(false);
  const toggle = (v) => act(() => api(`/api/wifi/${n.alias}`, { method: "POST", body: { enabled: v } }), v ? `${n.ssid} activada` : `${n.ssid} apagada`).then((r) => (r && refresh(), r));
  const save = async () => {
    if (d.v.ssid !== n.ssid || d.v.password !== n.password) {
      if (!(await ask({ title: "Cambiar el nombre o la clave", body: "Los aparatos conectados a esta red perderán la conexión y tendrás que volver a entrar.", confirm: "Guardar cambios" }))) return;
    }
    const r = await act(() => api(`/api/wifi/${n.alias}`, { method: "PATCH", body: d.v }), "Red actualizada");
    if (r) refresh();
  };
  const bad = d.v.password && d.v.password.length < 8;
  return html`<${Panel} title=${html`${n.ssid} <${Pill}>${n.band}<//> ${n.guest && html`<${Pill} tone="warn">Invitados<//>`}`}
    tools=${html`<${Switch} checked=${n.enabled} onChange=${toggle} label=${n.enabled ? "Activa" : "Apagada"} />`}>
    <div class="stack">
      <div class="row wrap" style="align-items:flex-end">
        <${Field} label="Nombre de la red"><input class="input" ...${d.bind("ssid")} /><//>
        <${Field} label="Clave" error=${bad && "Mínimo 8 caracteres"}><span class="row" style="gap:4px"><input class="input mono" type=${show ? "text" : "password"} autocomplete="off" ...${d.bind("password")} />
          <${IconButton} icon=${show ? "eye-off" : "eye"} label=${show ? "Ocultar clave" : "Mostrar clave"} onClick=${() => setShow(!show)} /></span><//>
      </div>
      <div class="row wrap"><${Switch} checked=${d.v.visible} onChange=${(v) => (d.set("visible", v), true)} label="Visible (muestra el nombre)" /></div>
      <div class="row"><${Button} kind="primary" disabled=${!d.dirty || bad || !d.v.ssid.trim()} onClick=${save}>Guardar<//>
        <${Button} icon="qr" onClick=${() => setQr(true)}>Código QR<//></div>
      <h3 style="margin:4px 0 0;font-size:var(--fs-m)">Conectados (${n.clients.length})</h3><${Clients} list=${n.clients} />
    </div>${qr && html`<${QrDialog} n=${n} onClose=${() => setQr(false)} />`}<//>`;
}

function Guest({ nets }) {
  const g = useApi("/api/extras/guest", { every: 30000 });
  const [hours, setHours] = useState("3"), [bands, setBands] = useState({ "2g": true, "5g": true }), [np, setNp] = useState(true);
  const start = async () => {
    const r = await act(() => api("/api/extras/guest", { method: "POST", body: { hours: Number(hours), bands: Object.keys(bands).filter((b) => bands[b]), new_password: np } }), "Wi-Fi de invitados activada");
    if (r) { g.reload(); refresh(); }
  };
  const stop = async () => { if (await act(() => api("/api/extras/guest", { method: "DELETE" }), "Wi-Fi de invitados apagada")) { g.reload(); refresh(); } };
  const active = g.data?.active;
  return html`<${Panel} title="Invitados" desc="Red temporal separada de tus aparatos. Se apaga sola.">
    <${View} res=${g} rows=${3}>${(d) => active ? html`<div class="stack">
      <${Status} tone="ok">Activa${d.until ? ` hasta las ${new Date(d.until * 1000).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}` : ""}<//>
      ${d.ssid && html`<dl class="kv" style="margin:0"><dt>Red</dt><dd>${d.ssid}</dd><dt>Clave</dt><dd class="mono">${d.password || "—"}</dd></dl>`}
      <div><${Button} kind="danger" onClick=${stop}>Apagar ahora<//></div></div>` : html`<div class="stack">
      <div class="row wrap"><${Field} label="Duración"><select class="select" value=${hours} onChange=${(e) => setHours(e.target.value)}>
        ${[["1", "1 hora"], ["3", "3 horas"], ["8", "8 horas"], ["24", "24 horas"]].map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select><//>
        <${Field} label="Bandas"><span class="row"><label class="check"><input type="checkbox" checked=${bands["2g"]} onChange=${(e) => setBands({ ...bands, "2g": e.target.checked })} /><span>2,4 GHz</span></label>
          <label class="check"><input type="checkbox" checked=${bands["5g"]} onChange=${(e) => setBands({ ...bands, "5g": e.target.checked })} /><span>5 GHz</span></label></span><//></div>
      <label class="check"><input type="checkbox" checked=${np} onChange=${(e) => setNp(e.target.checked)} /><span>Generar una clave nueva</span></label>
      <div><${Button} kind="primary" disabled=${!bands["2g"] && !bands["5g"]} onClick=${start}>Activar invitados<//></div></div>`}<//><//>`;
}

function Radios({ radios, adv }) {
  const setCh = async (r, v) => { if (await act(() => api(`/api/radios/${r.alias}/channel`, { method: "POST", body: { channel: v === "auto" ? null : Number(v) } }), "Canal cambiado")) refresh(); };
  const bs = (v) => act(() => api("/api/wifi/advanced/bandsteering", { method: "PUT", body: { enabled: v } }), v ? "Band steering activado" : "Band steering desactivado").then((r) => (invalidate("/api/wifi/advanced"), r));
  return html`<${Panel} title="Radios y canales" desc="Un canal con menos vecinos da mejor señal" flush>
    ${radios.map((r) => html`<${Setting} title=${`${r.band} · canal ${r.auto_channel ? "automático" : r.channel}`} desc=${`Ancho ${r.bandwidth} · estándares ${r.standards}`} scope="router">
      <select class="select" aria-label=${`Canal ${r.band}`} value=${r.auto_channel ? "auto" : r.channel} onChange=${(e) => setCh(r, e.target.value)}>
        <option value="auto">Automático</option>${r.possible_channels.map((c) => html`<option value=${c}>${c}</option>`)}</select><//>`)}
    ${adv && html`<${Setting} title="Band steering" desc="Empuja los aparatos compatibles hacia 5 GHz" scope="router"><${Switch} checked=${adv.band_steering} onChange=${bs} /><//>`}<//>`;
}

function Advanced({ adv }) {
  const modes = adv.security_modes;
  const put = (a, body, msg) => act(() => api(`/api/wifi/advanced/ap/${a.alias}`, { method: "PUT", body }), msg).then((r) => (invalidate("/api/wifi/advanced"), r));
  return html`<div class="stack">${adv.networks.map((a) => html`<${Panel} title=${`${a.ssid} · ${a.radio.includes("5") ? "5 GHz" : "2,4 GHz"}`} flush>
    <${Setting} title="Seguridad" desc="WPA2 es la opción recomendada"><select class="select" aria-label="Seguridad" value=${a.security} onChange=${(e) => put(a, { security: e.target.value }, "Seguridad cambiada")}>
      ${Object.entries(modes).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select><//>
    <${Setting} title="Aislar aparatos" desc="Los aparatos de esta red no se ven entre sí"><${Switch} checked=${a.isolation} onChange=${(v) => put(a, { isolation: v }, "Guardado")} /><//>
    <${Setting} title="WPS" desc="Botón de emparejado rápido; mejor apagado"><${Switch} checked=${a.wps.enabled} onChange=${(v) => put(a, { wps_enabled: v }, "Guardado")} /><//><//>`)}</div>`;
}

export default function Wifi({ route }) {
  const [tab, setTab] = useState("redes");
  const det = useApi("/api/wifi/details", { every: 30000 });
  const adv = useApi("/api/wifi/advanced");
  return html`<${PageHead} title="Wi-Fi" desc="Redes, invitados y canales.">
      <${Button} icon="refresh" onClick=${() => { det.reload(); adv.reload(); }}>Actualizar<//><//>
    <div class="stack"><${Tabs} tabs=${[{ id: "redes", label: "Redes" }, { id: "radios", label: "Canales" }, { id: "avanzado", label: "Seguridad avanzada" }]} value=${tab} onChange=${setTab} />
    ${tab === "redes" ? html`<div class="cols two"><div class="stack"><${View} res=${det} rows=${4}>${(d) => d.networks.filter((n) => !n.guest).map((n) => html`<${Network} n=${n} key=${n.alias} />`)}<//></div>
        <div class="stack"><${View} res=${det} rows=${2}>${(d) => html`<${Guest} nets=${d.networks.filter((n) => n.guest)} />`}<//></div></div>`
      : tab === "radios" ? html`<${View} res=${det} rows=${3}>${(d) => html`<${Radios} radios=${d.radios} adv=${adv.data} />`}<//>`
      : html`<${View} res=${adv} rows=${4}>${(a) => html`<${Advanced} adv=${a} />`}<//>`}</div>`;
}
