import { html, useState } from "../lib.js";
import { api, act, useApi, invalidate } from "../api.js";
import { PageHead, Panel, Button, Field, Setting, Status, View, Pill, Empty, Switch, Tabs, Banner, SectionNav, PasswordInput, Can } from "../ui.js";
import { useMe } from "../auth.js";
import { useDraft } from "../forms.js";
import { ask } from "../store.js";
import { fmtUptime } from "../format.js";
import { go } from "../nav.js";

const ALL_TABS = [{ id: "router", label: "Router" }, { id: "red", label: "Hora y nombre en Internet" }, { id: "acceso", label: "Contraseña y copias" }, { id: "registro", label: "Registro" }, { id: "experto", label: "Experto" }];
const put = (path, body, msg) => act(() => api(path, { method: "PUT", body }), msg).then((r) => (invalidate("/api/maintenance"), r));

function RouterTab() {
  const m = useApi("/api/maintenance"), s = useApi("/api/status");
  const reboot = async () => {
    if (!(await ask({ title: "Reiniciar el router", body: "Se perderá la conexión durante unos minutos.", confirm: "Reiniciar", danger: true, typed: "REINICIAR" }))) return;
    await act(() => api("/api/reboot", { method: "POST", body: { confirm: "REINICIAR" } }), "Reiniciando el router…");
  };
  const reset = async () => {
    if (!(await ask({ title: "Restaurar de fábrica", body: "Borra TODA la configuración del router: Wi-Fi, claves, puertos y IPs fijas. Tendrás que configurarlo de cero.", confirm: "Restaurar de fábrica", danger: true, typed: "RESTAURAR" }))) return;
    await act(() => api("/api/maintenance/factory-reset", { method: "POST", body: { confirm: "RESTAURAR" } }), "Restaurando…");
  };
  return html`<div class="cols two"><div class="stack"><${Panel} title="Información"><${View} res=${m} rows=${4}>${(d) => html`<dl class="kv" style="margin:0">
      <dt>Modelo</dt><dd>${s.data?.device.model || "—"}</dd><dt>Firmware</dt><dd>${d.info.firmware} (${d.info.internal_firmware})</dd><dt>Compilado</dt><dd>${d.info.build_date?.slice(0, 10)}</dd>
      <dt>Número de serie</dt><dd class="mono">${d.info.serial}</dd><dt>MAC</dt><dd class="mono">${d.info.mac}</dd><dt>Reinicios</dt><dd>${d.info.reboot_count}</dd>
      <dt>Encendido desde hace</dt><dd>${s.data ? fmtUptime(s.data.device.uptime) : "—"}</dd><dt>Memoria usada</dt><dd>${s.data ? `${s.data.device.mem_used_pct} %` : "—"}</dd></dl>`}<//><//></div>
    <${Can} a=${["router.reiniciar", "router.factory_reset"]}><div class="stack"><${Panel} title="Reiniciar o restaurar" flush>
      <${Can} a="router.reiniciar"><${Setting} title="Reiniciar el router" desc="Soluciona muchos fallos. Se corta Internet unos minutos." scope="router"><${Button} kind="danger" icon="power" onClick=${reboot}>Reiniciar<//><//><//>
      <${Can} a="router.factory_reset"><${Setting} title="Restaurar de fábrica" desc="Borra toda la configuración. No se puede deshacer."><${Button} kind="danger" onClick=${reset}>Restaurar…<//><//><//><//></div><//></div>`;
}

function RedTab() {
  const m = useApi("/api/maintenance");
  return html`<div class="cols two"><${View} res=${m} rows=${4}>${(d) => html`<${Can} a="mantenimiento.config" otherwise=${html`<${Banner} tone="info">Estos ajustes solo los cambia quien tenga permiso para ello.<//>`}><div class="stack"><${Ntp} d=${d} /><${Syslog} d=${d} /></div><${Dyndns} d=${d} /><//>`}<//></div>`;
}
function Ntp({ d }) {
  const f = useDraft({ servers: d.time.servers.join(", ") });
  return html`<${Panel} title="Hora" desc=${`Hora del router: ${d.time.local_time?.slice(0, 16).replace("T", " ")} · ${d.time.timezone} · ${d.time.status === "SYNCHRONIZED" ? "sincronizada" : d.time.status}`}>
    <div class="stack"><${Field} label="Servidores de hora" hint="Separados por comas"><input class="input mono" ...${f.bind("servers")} /><//>
      <div><${Button} kind="primary" disabled=${!f.dirty} onClick=${() => put("/api/maintenance/ntp", { servers: f.v.servers.split(",").map((x) => x.trim()).filter(Boolean) }, "Hora actualizada")}>Guardar<//></div></div><//>`;
}
function Syslog({ d }) {
  const f = useDraft({ enabled: d.syslog.enabled, ip: d.syslog.ip || "", port: d.syslog.port || 514 });
  return html`<${Panel} title="Registro remoto (syslog)" desc="Envía el registro del router a otro equipo">
    <div class="stack"><${Switch} checked=${f.v.enabled} onChange=${(v) => (f.set("enabled", v), true)} label="Activo" />
      <div class="row wrap"><${Field} label="IP del servidor"><input class="input mono" disabled=${!f.v.enabled} ...${f.bind("ip")} /><//><${Field} label="Puerto"><input class="input mono" style="width:90px" disabled=${!f.v.enabled} ...${f.bind("port")} /><//></div>
      <div><${Button} kind="primary" disabled=${!f.dirty} onClick=${() => put("/api/maintenance/syslog", { enabled: f.v.enabled, ip: f.v.ip.trim(), port: Number(f.v.port) }, "Guardado")}>Guardar<//></div></div><//>`;
}
function Dyndns({ d }) {
  const y = d.dyndns;
  const f = useDraft({ enabled: y.enabled, service: y.service, username: y.username || "", hostname: y.hostname || "", password: "" });
  return html`<${Panel} title="DNS dinámico del router" desc="Un nombre fijo que siempre apunta a tu IP pública">
    <div class="stack"><div class="row wrap"><${Switch} checked=${f.v.enabled} onChange=${(v) => (f.set("enabled", v), true)} label="Activo" />
      <${Status} tone=${y.status === "UPDATED" ? "ok" : y.enabled ? "warn" : "off"}>${y.enabled ? (y.status === "UPDATED" ? "Actualizado" : y.status) : "Desactivado"}<//></div>
      <${Field} label="Servicio"><select class="select" disabled=${!f.v.enabled} ...${f.bind("service")}>${y.services.map((s) => html`<option>${s}</option>`)}</select><//>
      <${Field} label="Nombre de equipo"><input class="input" disabled=${!f.v.enabled} placeholder="micasa.ddns.net" ...${f.bind("hostname")} /><//>
      <div class="row wrap"><${Field} label="Usuario"><input class="input" disabled=${!f.v.enabled} autocomplete="off" ...${f.bind("username")} /><//>
        <${Field} label="Contraseña" hint=${y.enabled ? "Vacía = conservar la actual" : ""}><${PasswordInput} class="input" disabled=${!f.v.enabled} autocomplete="off" ...${f.bind("password")} /><//></div>
      <div><${Button} kind="primary" disabled=${!f.dirty} onClick=${() => put("/api/maintenance/dyndns", { enabled: f.v.enabled, service: f.v.service, username: f.v.username, hostname: f.v.hostname, password: f.v.password || null }, "DNS dinámico guardado")}>Guardar<//></div></div><//>`;
}

function AccesoTab() {
  const f = useDraft({ old: "", new: "", again: "" });
  const bad = f.v.new.length < 8 || f.v.new !== f.v.again || !f.v.old;
  const save = async () => { if (await act(() => api("/api/maintenance/password", { method: "POST", body: { old: f.v.old, new: f.v.new } }), "Contraseña cambiada")) f.setAll({ old: "", new: "", again: "" }); };
  return html`<div class="cols two"><${Can} a="router.contrasena"><${Panel} title="Contraseña del router" desc="La que usas para entrar en su panel"><div class="stack">
    <${Field} label="Contraseña actual"><${PasswordInput} class="input" autocomplete="current-password" ...${f.bind("old")} /><//>
    <${Field} label="Contraseña nueva" error=${f.v.new && f.v.new.length < 8 && "Mínimo 8 caracteres"}><${PasswordInput} class="input" autocomplete="new-password" ...${f.bind("new")} /><//>
    <${Field} label="Repítela" error=${f.v.again && f.v.again !== f.v.new && "No coinciden"}><${PasswordInput} class="input" autocomplete="new-password" ...${f.bind("again")} /><//>
    <div><${Button} kind="primary" disabled=${bad} onClick=${save}>Cambiar contraseña<//></div></div><//><//>
    <${Can} a="mantenimiento.copia"><${Panel} title="Copia de seguridad" desc="Guarda la configuración del router en un archivo"><a class="btn" href="/api/maintenance/backup" download>Descargar copia</a><//><//></div>`;
}

function Registro() {
  const res = useApi("/api/maintenance/log");
  return html`<${Panel} title="Registro del router" tools=${html`<${Button} size="sm" icon="refresh" onClick=${res.reload}>Actualizar<//>`} flush>
    <${View} res=${res} rows=${6}>${(d) => d.lines.length ? html`<pre class="mono" style="margin:0;padding:12px 16px;overflow:auto;max-height:560px;font-size:var(--fs-s)">${d.lines.join("\n")}</pre>` : html`<${Empty} icon="list" title="Registro vacío" />`}<//><//>`;
}

function Experto() {
  const [path, setPath] = useState("Device/DeviceInfo/ModelName"), [out, setOut] = useState(null);
  const read = async () => { const r = await act(() => api(`/api/xpath?path=${encodeURIComponent(path.trim())}`), null, { quiet: true }); setOut(r === undefined ? { error: true } : r); };
  return html`<div class="stack"><${Banner} tone="warn" title="Zona de riesgo.">Aquí se lee la configuración cruda del router. Cambiar valores sin saber lo que haces puede dejarlo sin conexión.<//>
    <${Panel} title="Explorador de xpath" desc="Lectura de cualquier valor del router"><div class="stack">
      <div class="row wrap" style="align-items:flex-end"><${Field} label="Ruta" style="flex:1;min-width:280px"><input class="input mono" value=${path} onInput=${(e) => setPath(e.target.value)} onKeyDown=${(e) => e.key === "Enter" && read()} /><//>
        <${Button} kind="primary" disabled=${!path.trim()} onClick=${read}>Leer<//></div>
      ${out && !out.error && html`<pre class="mono" style="margin:0;padding:12px;background:var(--raised);border-radius:var(--r-1);overflow:auto;max-height:400px">${typeof out.value === "string" ? out.value : JSON.stringify(out.value, null, 2)}</pre>`}</div><//></div>`;
}

const TAB_NEEDS = { router: null, red: "mantenimiento.config", acceso: ["router.contrasena", "mantenimiento.copia"], registro: "diagnostico.ver", experto: "experto.xpath" };
export default function Mantenimiento({ route }) {
  const { can } = useMe();
  const ok = (n) => !n || (Array.isArray(n) ? n.some(can) : can(n));
  const TABS = ALL_TABS.filter((t) => ok(TAB_NEEDS[t.id]));
  const tab = TABS.some((t) => t.id === route.sub) ? route.sub : "router";
  return html`<${PageHead} title="Mantenimiento" desc="Reinicios, hora, contraseñas y herramientas avanzadas." />
    <div class="stack"><${Tabs} tabs=${TABS} value=${tab} onChange=${(t) => go(`mantenimiento/${t}`)} />
      ${tab === "router" ? html`<${RouterTab} />` : tab === "red" ? html`<${RedTab} />` : tab === "acceso" ? html`<${AccesoTab} />` : tab === "registro" ? html`<${Registro} />` : html`<${Experto} />`}</div>`;
}
