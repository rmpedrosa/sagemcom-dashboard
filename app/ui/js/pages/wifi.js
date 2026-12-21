import { html, useState, useEffect, Fragment } from "../lib.js";
import { Icon } from "../icons.js";
import { api, act, useApi, invalidate } from "../api.js";
import { PageHead, Panel, Button, Field, Setting, Status, View, Pill, Empty, Tabs, Switch, Segmented, Dialog, IconButton, Banner, Can } from "../ui.js";
import { useMe } from "../auth.js";
import { useDraft } from "../forms.js";
import { ask } from "../store.js";
import { num, ago, DAYS, DAY_LABEL } from "../format.js";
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
  const { can } = useMe();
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
    tools=${html`<${Switch} needs="wifi.encender_apagar" checked=${n.enabled} onChange=${toggle} label=${n.enabled ? "Activa" : "Apagada"} />`}>
    <div class="stack">
      ${!can("wifi.editar") ? html`<dl class="kv" style="margin:0"><dt>Nombre de la red</dt><dd>${n.ssid}</dd><dt>Visible</dt><dd>${n.visible ? "Sí" : "No"}</dd></dl>` : html`<${Fragment}>
      <div class="row wrap" style="align-items:flex-end">
        <${Field} label="Nombre de la red"><input class="input" ...${d.bind("ssid")} /><//>
        <${Field} label="Clave" error=${bad && "Mínimo 8 caracteres"}><span class="row" style="gap:4px"><input class="input mono" type=${show ? "text" : "password"} autocomplete="off" ...${d.bind("password")} />
          <${IconButton} icon=${show ? "eye-off" : "eye"} label=${show ? "Ocultar clave" : "Mostrar clave"} onClick=${() => setShow(!show)} /></span><//>
      </div>
      <div class="row wrap"><${Switch} checked=${d.v.visible} onChange=${(v) => (d.set("visible", v), true)} label="Visible (muestra el nombre)" /></div>
      <div class="row"><${Button} kind="primary" disabled=${!d.dirty || bad || !d.v.ssid.trim()} onClick=${save}>Guardar<//>
        <${Button} needs="wifi.clave" icon="qr" onClick=${() => setQr(true)}>Código QR<//></div><//>`}
      ${!can("wifi.editar") && html`<div class="row"><${Button} needs="wifi.clave" icon="qr" onClick=${() => setQr(true)}>Código QR<//></div>`}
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
      <div><${Button} needs="invitados.gestionar" kind="danger" onClick=${stop}>Apagar ahora<//></div></div>` : html`<div class="stack">
      <div class="row wrap"><${Field} label="Duración"><select class="select" value=${hours} onChange=${(e) => setHours(e.target.value)}>
        ${[["1", "1 hora"], ["3", "3 horas"], ["8", "8 horas"], ["24", "24 horas"]].map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select><//>
        <${Field} label="Bandas"><span class="row"><label class="check"><input type="checkbox" checked=${bands["2g"]} onChange=${(e) => setBands({ ...bands, "2g": e.target.checked })} /><span>2,4 GHz</span></label>
          <label class="check"><input type="checkbox" checked=${bands["5g"]} onChange=${(e) => setBands({ ...bands, "5g": e.target.checked })} /><span>5 GHz</span></label></span><//></div>
      <label class="check"><input type="checkbox" checked=${np} onChange=${(e) => setNp(e.target.checked)} /><span>Generar una clave nueva</span></label>
      <div><${Button} kind="primary" disabled=${!bands["2g"] && !bands["5g"]} onClick=${start}>Activar invitados<//></div></div>`}<//><//>`;
}

const bwLabel = (b) => (b === "AUTO" ? "Automático" : `${String(b).replace(/MHZ$/i, "")} MHz`);
const bwValue = (b) => (String(b).toUpperCase() === "AUTO" ? "AUTO" : `${b}MHZ`);
const powerLabel = (p) => (p < 0 ? "Automática" : `${p} %`);

function Scan({ radio, onUse }) {
  const [state, setState] = useState({ busy: false });
  const run = async () => {
    setState({ busy: true });
    try { setState({ busy: false, res: await api(`/api/wifi/advanced/scan/${radio.alias}`, { method: "POST" }) }); }
    catch (e) { setState({ busy: false, error: e.message }); }
  };
  const { busy, res, error } = state, best = res?.advice?.best, max = Math.max(1, ...(res?.advice?.scores || []).map((x) => x.score));
  return html`<div class="stack">
    <div class="row wrap"><${Button} icon="refresh" disabled=${busy} onClick=${run}>${busy ? "Escaneando…" : `Buscar redes vecinas en ${radio.band}`}<//>
      ${busy && html`<span class="muted">Puede tardar unos 20–40 segundos; el router no responde a otras cosas mientras tanto.</span>`}</div>
    ${error && html`<${Banner} tone="bad">${error}<//>`}
    ${res && html`<div class="stack">
      ${best != null && html`<div class="row wrap"><${Status} tone="ok">Canal con menos interferencia: ${best}<//>
        ${radio.auto_channel || radio.channel !== best ? html`<${Button} onClick=${() => onUse(radio, best)}>Usar el canal ${best}<//>` : html`<span class="muted">Ya lo estás usando</span>`}</div>`}
      <div class="stack-s" role="list" aria-label="Congestión por canal">${res.advice.scores.map((x) => html`<div class="row" role="listitem" key=${x.channel} style="gap:8px">
        <span class="mono" style="width:3ch;text-align:right">${x.channel}</span>
        <div style=${`height:8px;border-radius:2px;background:${x.channel === best ? "var(--ok)" : "var(--accent)"};width:${Math.max(2, (x.score / max) * 60)}%`}></div>
        <span class="muted">${num(x.score)}</span></div>`)}</div>
      ${res.networks.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Red</th><th class="num">Canal</th><th class="num">Señal</th><th>Seguridad</th></tr></thead><tbody>
        ${res.networks.map((n, i) => html`<tr key=${n.bssid || i}><td>${n.ssid}</td><td class="num">${n.channel || "—"}</td><td class="num">${n.signal_dbm != null ? `${num(n.signal_dbm)} dBm` : "—"}</td><td class="muted">${n.security || "—"}</td></tr>`)}</tbody></table></div>`
        : html`<span class="muted">No se ve ninguna otra red en esta banda.</span>`}</div>`}</div>`;
}

function Radios({ radios, adv }) {
  const setCh = async (r, v) => {
    if (v !== "auto" && !(await ask({ title: `Cambiar al canal ${v}`, body: `Los aparatos de ${r.band} se desconectarán unos segundos y volverán solos.`, confirm: "Cambiar canal" }))) return;
    if (await act(() => api(`/api/radios/${r.alias}/channel`, { method: "POST", body: { channel: v === "auto" ? null : Number(v) } }), "Canal cambiado")) refresh();
  };
  const bs = (v) => act(() => api("/api/wifi/advanced/bandsteering", { method: "PUT", body: { enabled: v } }), v ? "Band steering activado" : "Band steering desactivado").then((r) => (invalidate("/api/wifi/advanced"), r));
  const putRadio = (a, body, msg) => act(() => api(`/api/wifi/advanced/radio/${a.alias}`, { method: "PUT", body }), msg).then((r) => (invalidate("/api/wifi/advanced"), r));
  const extra = (r) => adv?.radios?.find((x) => x.alias === r.alias);
  return html`<div class="stack"><${Panel} title="Radios y canales" desc="Un canal con menos vecinos da mejor señal" flush>
    ${radios.map((r) => { const x = extra(r); return html`<${Fragment} key=${r.alias}>
      <${Setting} title=${`${r.band} · canal ${r.auto_channel ? "automático" : r.channel}`} desc=${`Ancho ${r.bandwidth} · estándares ${r.standards}`} scope="router" needs="wifi.canal">
        <select class="select" aria-label=${`Canal ${r.band}`} value=${r.auto_channel ? "auto" : r.channel} onChange=${(e) => setCh(r, e.target.value)}>
          <option value="auto">Automático</option>${r.possible_channels.map((c) => html`<option value=${c}>${c}</option>`)}</select><//>
      ${x && x.bandwidths.length > 0 && html`<${Setting} title=${`Ancho de canal ${r.band}`} desc="Más ancho = más velocidad, pero más interferencias" scope="router" needs="wifi.canal" shown=${bwLabel(x.bandwidth)}>
        <select class="select" aria-label=${`Ancho de canal ${r.band}`} value=${x.bandwidth} onChange=${(e) => putRadio(x, { bandwidth: e.target.value }, "Ancho cambiado")}>
          ${x.bandwidths.map((b) => html`<option value=${bwValue(b)}>${bwLabel(b)}</option>`)}</select><//>`}
      ${x && x.tx_power_options.length > 0 && html`<${Setting} title=${`Potencia ${r.band}`} desc="Bájala si te llega Wi-Fi de más lejos de lo necesario" scope="router" needs="wifi.canal" shown=${powerLabel(x.tx_power)}>
        <select class="select" aria-label=${`Potencia ${r.band}`} value=${x.tx_power} onChange=${(e) => putRadio(x, { tx_power: Number(e.target.value) }, "Potencia cambiada")}>
          ${x.tx_power_options.map((p) => html`<option value=${p}>${powerLabel(p)}</option>`)}</select><//>`}<//>`; })}
    ${adv && html`<${Setting} title="Band steering" desc="Empuja los aparatos compatibles hacia 5 GHz" scope="router"><${Switch} needs="wifi.canal" checked=${adv.band_steering} onChange=${bs} /><//>`}<//>
    <${Can} a="wifi.canal"><${Panel} title="Redes vecinas" desc="Escanea una banda para ver qué canales están más saturados y elegir el mejor.">
      <div class="stack">${radios.map((r) => html`<${Scan} key=${r.alias} radio=${r} onUse=${setCh} />`)}</div><//><//></div>`;
}

const emptyGrid = () => Object.fromEntries(DAYS.map((d) => [d, Array(24).fill(false)]));
const MAC_MODES = { DISABLED: "Desactivado: entra cualquiera con la clave", WHITELIST: "Solo permitir los de la lista", BLACKLIST: "Bloquear los de la lista" };
const MAC_RE = /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i;

function MacFilter({ a }) {
  const cur = { mode: a.mac_filter.mode, macs: a.mac_filter.list.map((m) => m.mac).join("\n") };
  const d = useDraft(cur);
  const macs = d.v.macs.split(/[\s,;]+/).filter(Boolean), badMac = macs.find((m) => !MAC_RE.test(m));
  const empty = d.v.mode === "WHITELIST" && !macs.length;
  const save = async () => {
    if (d.v.mode === "WHITELIST" && !(await ask({ title: "Solo permitir la lista", body: `Solo podrán conectarse a ${a.ssid} los ${macs.length} aparatos de la lista. Si no incluyes tu propio móvil u ordenador, te quedarás sin Wi-Fi. Además se apagará el WPS de esta red.`, confirm: "Aplicar filtro", danger: true }))) return;
    const r = await act(() => api(`/api/wifi/advanced/ap/${a.alias}/macfilter`, { method: "PUT", body: { mode: d.v.mode, macs } }), "Filtro aplicado");
    if (r) invalidate("/api/wifi/advanced");
  };
  const names = a.mac_filter.list.filter((m) => m.name);
  return html`<div class="stack"><div class="row wrap" style="align-items:flex-end">
      <${Field} label="Modo"><select class="select" value=${d.v.mode} onChange=${(e) => d.set("mode", e.target.value)}>${Object.entries(MAC_MODES).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select><//></div>
    ${d.v.mode !== "DISABLED" && html`<${Field} label="Direcciones MAC" hint="Una por línea (aa:bb:cc:dd:ee:ff). La MAC de cada aparato sale en Dispositivos." error=${badMac ? `MAC no válida: ${badMac}` : empty ? "En «Solo permitir» la lista no puede estar vacía" : null}>
      <textarea class="input mono" rows="5" spellcheck="false" ...${d.bind("macs")}></textarea><//>`}
    ${d.v.mode !== "DISABLED" && names.length > 0 && html`<p class="muted" style="margin:0">En la lista: ${names.map((m) => m.name).join(", ")}</p>`}
    <div><${Button} kind="primary" disabled=${!d.dirty || !!badMac || empty} onClick=${save}>Guardar filtro<//></div></div>`;
}

function WifiSchedule({ a }) {
  const src = { enabled: !!a.schedule?.enabled, grid: a.schedule?.grid || emptyGrid() };
  const d = useDraft(src);
  const [paint, setPaint] = useState(null);
  useEffect(() => { const up = () => setPaint(null); addEventListener("pointerup", up); return () => removeEventListener("pointerup", up); }, []);
  const set = (day, i, v) => d.set("grid", { ...d.v.grid, [day]: d.v.grid[day].map((x, j) => (j === i ? v : x)) });
  const hours = DAYS.reduce((n, day) => n + d.v.grid[day].filter(Boolean).length, 0);
  const save = async () => { const r = await act(() => api(`/api/wifi/advanced/schedule/${a.alias}`, { method: "PUT", body: d.v }), "Horario guardado"); if (r) invalidate("/api/wifi/advanced"); };
  return html`<div class="stack">
    <${Switch} checked=${d.v.enabled} onChange=${(v) => (d.set("enabled", v), true)} label=${d.v.enabled ? "Horario activado" : "Horario desactivado"} />
    <p class="muted" style="margin:0">Pinta las horas en las que esta red <b>se apaga</b>. Lo aplica el panel al empezar cada hora, así que solo funciona con el panel encendido.</p>
    <div class="sched" role="grid" aria-label=${`Horas con ${a.ssid} apagada`}>
      <span></span>${Array.from({ length: 24 }, (_, i) => html`<span class="hd">${i % 6 === 0 ? i : ""}</span>`)}
      ${DAYS.map((day) => html`<${Fragment} key=${day}><span class="dn">${DAY_LABEL[day]}</span>${d.v.grid[day].map((on, i) => html`
        <button type="button" class=${`cell ${on ? "on" : ""}`} aria-pressed=${on} aria-label=${`${DAY_LABEL[day]} ${i}:00 ${on ? "Wi-Fi apagada" : "Wi-Fi encendida"}`}
          onPointerDown=${(e) => { e.preventDefault(); const v = !on; setPaint(v); set(day, i, v); }}
          onPointerEnter=${() => paint !== null && set(day, i, paint)}
          onKeyDown=${(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), set(day, i, !on))}></button>`)}<//>`)}
    </div>
    <div class="row"><${Button} kind="primary" disabled=${!d.dirty} onClick=${save}>Guardar horario<//>
      ${hours > 0 && html`<${Button} onClick=${() => d.set("grid", emptyGrid())}>Quitar todo<//>`}
      <span class="muted">${hours} h por semana apagada${d.dirty ? " · cambios sin guardar" : ""}</span></div>
    ${hours > 0 && !d.v.enabled && html`<p class="muted" style="margin:0">El horario está desactivado: actívalo con el interruptor de arriba para que se aplique.</p>`}</div>`;
}

function Advanced({ adv }) {
  const modes = adv.security_modes;
  const put = (a, body, msg) => act(() => api(`/api/wifi/advanced/ap/${a.alias}`, { method: "PUT", body }), msg).then((r) => (invalidate("/api/wifi/advanced"), r));
  return html`<div class="stack">${adv.networks.map((a) => html`<${Panel} key=${a.alias} title=${`${a.ssid} · ${a.radio.includes("5") ? "5 GHz" : "2,4 GHz"}`} flush>
    <${Setting} title="Seguridad" desc="WPA2 es la opción recomendada" needs="wifi.editar" shown=${modes[a.security] || a.security}><select class="select" aria-label="Seguridad" value=${a.security} onChange=${(e) => put(a, { security: e.target.value }, "Seguridad cambiada")}>
      ${Object.entries(modes).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select><//>
    <${Setting} title="Aislar aparatos" desc="Los aparatos de esta red no se ven entre sí"><${Switch} needs="wifi.editar" checked=${a.isolation} onChange=${(v) => put(a, { isolation: v }, "Guardado")} /><//>
    <${Setting} title="WPS" desc="Botón de emparejado rápido; mejor apagado"><${Switch} needs="wifi.editar" checked=${a.wps.enabled} onChange=${(v) => put(a, { wps_enabled: v }, "Guardado")} /><//>
    <${Can} a="wifi.filtro_mac"><details class="fold"><summary>Filtro MAC · ${a.mac_filter.mode === "DISABLED" ? "desactivado" : `${a.mac_filter.list.length} direcciones`}</summary><div style="padding:12px 16px"><${MacFilter} a=${a} /></div></details><//>
    <${Can} a="wifi.editar"><details class="fold"><summary>Horario de encendido · ${a.schedule?.enabled ? "activado" : "desactivado"}</summary><div style="padding:12px 16px"><${WifiSchedule} a=${a} /></div></details><//><//>`)}</div>`;
}

export default function Wifi({ route }) {
  const [tab, setTab] = useState("redes");
  const det = useApi("/api/wifi/details", { every: 30000 });
  const adv = useApi("/api/wifi/advanced");
  return html`<${PageHead} title="Wi-Fi" desc="Redes, invitados y canales.">
      <${Button} icon="refresh" onClick=${() => { det.reload(); adv.reload(); }}>Actualizar<//><//>
    <div class="stack"><${Tabs} tabs=${[{ id: "redes", label: "Redes" }, { id: "radios", label: "Canales" }, { id: "avanzado", label: "Seguridad avanzada" }]} value=${tab} onChange=${setTab} />
    ${tab === "redes" ? html`<div class="cols two"><div class="stack"><${View} res=${det} rows=${4}>${(d) => d.networks.filter((n) => !n.guest).map((n) => html`<${Network} n=${n} key=${n.alias} />`)}<//></div>
        <div class="stack"><${View} res=${det} rows=${2}>${(d) => html`<${Can} a="invitados.gestionar"><${Guest} nets=${d.networks.filter((n) => n.guest)} /><//>`}<//></div></div>`
      : tab === "radios" ? html`<${View} res=${det} rows=${3}>${(d) => html`<${Radios} radios=${d.radios} adv=${adv.data} />`}<//>`
      : html`<${View} res=${adv} rows=${4}>${(a) => html`<${Advanced} adv=${a} />`}<//>`}</div>`;
}
