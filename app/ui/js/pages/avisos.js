import { html, useState } from "../lib.js";
import { api, act, useApi, invalidate } from "../api.js";
import { PageHead, Panel, Button, Field, Setting, Status, View, Pill, Empty, Switch, Dialog, IconButton, Banner, Check, PasswordInput } from "../ui.js";
import { useDraft } from "../forms.js";
import { ask } from "../store.js";
import { ago } from "../format.js";

const reload = () => invalidate("/api/notify");
const body = (l) => ({ name: l.name, enabled: l.enabled, server: l.server, topic: l.topic, quiet: l.quiet, rules: l.rules });

function ListForm({ list, cats, onClose }) {
  const isNew = !list;
  const init = list || { name: "", enabled: true, server: "https://ntfy.sh", topic: "", quiet: { enabled: false, start: 23, end: 8, mode: "silent" },
    rules: Object.fromEntries(Object.entries(cats).map(([k, c]) => [k, { ...c.defaults }])) };
  const d = useDraft({ ...init, token: "" });
  const rules = d.v.rules || {};
  const rule = (k) => rules[k] || cats[k].defaults;
  const setRule = (k, patch) => d.set("rules", { ...rules, [k]: { ...rule(k), ...patch } });
  const save = async () => {
    const b = { ...body(d.v), rules: Object.fromEntries(Object.keys(cats).map((k) => [k, rule(k)])) };
    if (d.v.token.trim()) b.token = d.v.token.trim();
    const r = await act(() => api(isNew ? "/api/notify/lists" : `/api/notify/lists/${list.id}`, { method: isNew ? "POST" : "PUT", body: b }), "Lista guardada");
    if (r) { reload(); onClose(); }
  };
  const hours = Array.from({ length: 24 }, (_, i) => html`<option value=${i}>${String(i).padStart(2, "0")}:00</option>`);
  return html`<${Dialog} title=${isNew ? "Nueva lista de avisos" : `Lista «${list.name}»`} onClose=${onClose} actions=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} kind="primary" disabled=${!d.v.name.trim() || !d.v.topic.trim()} onClick=${save}>Guardar<//>`}>
    <div class="row wrap"><${Field} label="Nombre"><input class="input" autofocus ...${d.bind("name")} /><//>
      <${Field} label="Servidor ntfy"><input class="input mono" ...${d.bind("server")} /><//>
      <${Field} label="Tema (topic)"><input class="input mono" ...${d.bind("topic")} /><//></div>
    <${Field} label="Token de acceso" hint=${list?.has_token ? "Ya hay uno guardado; déjalo vacío para conservarlo." : "Solo si tu tema es privado."}><${PasswordInput} class="input mono" autocomplete="off" ...${d.bind("token")} /><//>
    <div class="stack-s"><b>Qué avisar</b>${Object.entries(cats).map(([k, c]) => html`<${Check} key=${k} label=${c.label} checked=${rule(k).enabled} onChange=${(v) => setRule(k, { enabled: v })} />`)}</div>
    <div class="row wrap" style="align-items:flex-end"><${Check} label="Horas de silencio" checked=${d.v.quiet.enabled} onChange=${(v) => d.set("quiet", { ...d.v.quiet, enabled: v })} />
      <${Field} label="Desde"><select class="select" value=${d.v.quiet.start} onChange=${(e) => d.set("quiet", { ...d.v.quiet, start: Number(e.target.value) })}>${hours}</select><//>
      <${Field} label="Hasta"><select class="select" value=${d.v.quiet.end} onChange=${(e) => d.set("quiet", { ...d.v.quiet, end: Number(e.target.value) })}>${hours}</select><//></div><//>`;
}

function ListRow({ l, cats, edit }) {
  const on = Object.values(l.rules || {}).filter((r) => r.enabled).length;
  const toggle = (v) => act(() => api(`/api/notify/lists/${l.id}`, { method: "PUT", body: { ...body(l), enabled: v } }), v ? "Lista activada" : "Lista pausada").then((r) => (reload(), r));
  const test = () => act(() => api(`/api/notify/lists/${l.id}/test`, { method: "POST", body: {} }), "Aviso de prueba enviado");
  const del = async () => { if (await ask({ title: `Borrar «${l.name}»`, body: "Dejará de recibir avisos.", confirm: "Borrar", danger: true }) && await act(() => api(`/api/notify/lists/${l.id}`, { method: "DELETE" }), "Lista borrada")) reload(); };
  return html`<div class="setting"><div class="what"><b>${l.name} ${l.status?.ok === false && html`<${Status} tone="bad">Último envío fallido<//>`}</b>
    <span class="mono">${l.server}/${l.topic}</span><span>${on} tipos de aviso${l.quiet?.enabled ? ` · silencio ${String(l.quiet.start).padStart(2, "0")}:00–${String(l.quiet.end).padStart(2, "0")}:00` : ""}</span></div>
    <div class="ctl"><${Switch} needs="avisos.editar" checked=${l.enabled} onChange=${toggle} /><${Button} needs="avisos.probar" size="sm" onClick=${test}>Probar<//><${IconButton} needs="avisos.editar" icon="edit" label="Editar" onClick=${() => edit(l)} /><${IconButton} needs="avisos.editar" icon="trash" label="Borrar" onClick=${del} /></div></div>`;
}

export default function Avisos() {
  const res = useApi("/api/notify");
  const [editing, setEditing] = useState(null); // null | "new" | lista
  return html`<${PageHead} title="Avisos" desc="Notificaciones al móvil mediante ntfy cuando algo importante pasa en la red.">
      <${Button} needs="avisos.editar" icon="plus" kind="primary" onClick=${() => setEditing("new")}>Nueva lista<//><//>
    <${Panel} flush><${View} res=${res} rows=${3}>${(d) => d.lists.length ? html`<div class="divided">${d.lists.map((l) => html`<${ListRow} key=${l.id} l=${l} cats=${d.categories} edit=${setEditing} />`)}</div>`
      : html`<${Empty} icon="bell" title="Todavía no hay listas de avisos">Crea una lista con el tema de ntfy de tu móvil y elige qué quieres que te avise.<//>`}<//><//>
    ${editing && res.data && html`<${ListForm} list=${editing === "new" ? null : editing} cats=${res.data.categories} onClose=${() => setEditing(null)} />`}`;
}
