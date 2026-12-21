import { html, useState } from "../lib.js";
import { api, act, useApi, invalidate } from "../api.js";
import { PageHead, Panel, Button, Field, Status, View, Pill, Empty, Switch, Dialog, IconButton } from "../ui.js";
import { useDraft } from "../forms.js";
import { ask } from "../store.js";
import { dayhhmm } from "../format.js";

const ACTION = {
  wifi: ["Encender o apagar una red Wi-Fi", [["alias", "Red (alias)", "WL_GUEST2G4"], ["enabled", "Encendida", false]]],
  guest_wifi: ["Activar Wi-Fi de invitados", [["hours", "Horas", 3]]],
  block_group: ["Bloquear un grupo", [["group", "Grupo", ""], ["minutes", "Minutos (vacío = hasta desbloquear)", ""]]],
  unblock_group: ["Desbloquear un grupo", [["group", "Grupo", ""]]],
  ping_watchdog: ["Vigilar la conexión con ping", [["host", "Servidor", "1.1.1.1"], ["count", "Intentos", 4], ["reboot_on_fail", "Reiniciar si falla", false]]],
  speedtest: ["Test de velocidad", []],
  reboot: ["Reiniciar el router", []],
};
const FREQ = [["daily", "Todos los días"], ["weekdays", "De lunes a viernes"], ["weekend", "Sábados y domingos"], ["hourly", "Cada hora"], ["custom", "Personalizado (cron)"]];
const parse = (c) => {
  if (!c) return { freq: "daily", time: "23:00" };
  const m = /^(\d+) (\d+) \* \* (\*|1-5|6,0|0,6)$/.exec(c || "");
  if (m) return { freq: { "*": "daily", "1-5": "weekdays", "6,0": "weekend", "0,6": "weekend" }[m[3]], time: `${m[2].padStart(2, "0")}:${m[1].padStart(2, "0")}` };
  if (/^\d+ \* \* \* \*$/.test(c || "")) return { freq: "hourly", time: "00:" + c.split(" ")[0].padStart(2, "0") };
  return { freq: "custom", time: "08:00" };
};
const build = (f, t, cron) => { const [h, m] = t.split(":").map(Number); return f === "daily" ? `${m} ${h} * * *` : f === "weekdays" ? `${m} ${h} * * 1-5` : f === "weekend" ? `${m} ${h} * * 6,0` : f === "hourly" ? `${m} * * * *` : cron; };
const describe = (a) => { const p = parse(a.cron); const f = FREQ.find((x) => x[0] === p.freq)[1].toLowerCase(); return p.freq === "custom" ? `cron ${a.cron}` : p.freq === "hourly" ? `cada hora, minuto ${Number(p.time.slice(3))}` : `${f} a las ${p.time}`; };

function Form({ item, items, onClose }) {
  const isNew = !item;
  const p0 = parse(item?.cron);
  const d = useDraft({ name: item?.name || "", action: item?.action || "wifi", params: item?.params || {}, freq: p0.freq, time: p0.time, cron: item?.cron || "0 23 * * *" });
  const fields = ACTION[d.v.action][1];
  const setP = (k, v) => d.set("params", { ...d.v.params, [k]: v });
  const val = (k, def) => d.v.params[k] ?? def;
  const save = async () => {
    const params = {};
    for (const [k, , def] of fields) { const v = val(k, def); if (v !== "" && v != null) params[k] = typeof def === "number" ? Number(v) : v; }
    const entry = { id: item?.id, name: d.v.name.trim(), enabled: item?.enabled ?? true, cron: build(d.v.freq, d.v.time, d.v.cron), action: d.v.action, params };
    const next = isNew ? [...items, entry] : items.map((x) => (x.id === item.id ? entry : x));
    if (await act(() => api("/api/automations", { method: "PUT", body: next.map(({ next_run, ...r }) => r) }), "Automatización guardada")) { invalidate("/api/automations"); onClose(); }
  };
  return html`<${Dialog} title=${isNew ? "Nueva automatización" : "Editar automatización"} onClose=${onClose} actions=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} kind="primary" disabled=${!d.v.name.trim()} onClick=${save}>Guardar<//>`}>
    <${Field} label="Nombre"><input class="input" autofocus placeholder="Apagar invitados de noche" ...${d.bind("name")} /><//>
    <${Field} label="Qué hace"><select class="select" value=${d.v.action} onChange=${(e) => d.setAll({ ...d.v, action: e.target.value, params: {} })}>${Object.entries(ACTION).map(([k, [l]]) => html`<option value=${k}>${l}</option>`)}</select><//>
    ${fields.map(([k, label, def]) => typeof def === "boolean" ? html`<label class="check" key=${k}><input type="checkbox" checked=${val(k, def)} onChange=${(e) => setP(k, e.target.checked)} /><span>${label}</span></label>`
      : html`<${Field} key=${k} label=${label}><input class="input" value=${val(k, def)} onInput=${(e) => setP(k, e.target.value)} /><//>`)}
    <div class="row wrap" style="align-items:flex-end"><${Field} label="Cuándo"><select class="select" value=${d.v.freq} onChange=${(e) => d.set("freq", e.target.value)}>${FREQ.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select><//>
      ${d.v.freq === "custom" ? html`<${Field} label="Expresión cron"><input class="input mono" ...${d.bind("cron")} /><//>` : html`<${Field} label=${d.v.freq === "hourly" ? "Minuto" : "Hora"}><input class="input" type="time" ...${d.bind("time")} /><//>`}</div><//>`;
}

export default function Automatizaciones() {
  const res = useApi("/api/automations", { every: 60000 });
  const [editing, setEditing] = useState(null);
  const items = res.data || [];
  const clean = (list) => list.map(({ next_run, ...r }) => r);
  const save = (list, msg) => act(() => api("/api/automations", { method: "PUT", body: clean(list) }), msg).then((r) => (invalidate("/api/automations"), r));
  const run = async (a) => {
    if (a.action === "reboot" && !(await ask({ title: "Reiniciar el router ahora", body: "Se perderá la conexión unos minutos.", confirm: "Ejecutar", danger: true }))) return;
    await act(() => api(`/api/automations/${a.id}/run`, { method: "POST" }), `«${a.name}» ejecutada`);
  };
  const del = async (a) => { if (await ask({ title: `Borrar «${a.name}»`, confirm: "Borrar", danger: true })) save(items.filter((x) => x.id !== a.id), "Automatización borrada"); };
  return html`<${PageHead} title="Automatizaciones" desc="Tareas que el panel hace solo a la hora que le digas.">
      <${Button} needs="auto.editar" icon="plus" kind="primary" onClick=${() => setEditing("new")}>Nueva automatización<//><//>
    <${Panel} flush><${View} res=${res} rows=${3}>${(list) => !list.length ? html`<${Empty} icon="timer" title="Sin automatizaciones">Por ejemplo: apagar el Wi-Fi de invitados cada noche o vigilar que haya Internet.<//>`
      : html`<div class="divided">${list.map((a) => html`<div class="setting" key=${a.id}><div class="what"><b>${a.name}</b>
        <span>${ACTION[a.action]?.[0] || a.action} · ${describe(a)}</span><span class="muted">${a.enabled ? (a.next_run ? `Próxima ejecución: ${dayhhmm(Date.parse(a.next_run) / 1000)}` : "") : "Pausada"}</span></div>
        <div class="ctl"><${Switch} needs="auto.editar" checked=${a.enabled} onChange=${(v) => save(items.map((x) => (x.id === a.id ? { ...x, enabled: v } : x)), v ? "Activada" : "Pausada")} />
          <${Button} needs="auto.ejecutar" size="sm" icon="play" onClick=${() => run(a)}>Ejecutar ahora<//><${IconButton} needs="auto.editar" icon="edit" label="Editar" onClick=${() => setEditing(a)} /><${IconButton} needs="auto.editar" icon="trash" label="Borrar" onClick=${() => del(a)} /></div></div>`)}</div>`}<//><//>
    ${editing && html`<${Form} item=${editing === "new" ? null : editing} items=${items} onClose=${() => setEditing(null)} />`}`;
}
