import { html } from "./lib.js";
import { Icon } from "./icons.js";
import { Status, Button, Empty } from "./ui.js";
import { dayhhmm, ago } from "./format.js";
import { go } from "./nav.js";

export const EVENT_META = {
  internet_down: ["x-circle", "bad", "Internet caído"], internet_up: ["check-circle", "ok", "Internet recuperado"],
  fiber: ["bolt", "warn", "Fibra"], intruder: ["alert", "bad", "Aparato desconocido"], new_device: ["devices", "", "Aparato nuevo"],
  guest: ["wifi", "", "Wi-Fi de invitados"], manual: ["edit", "", "Cambio manual"], maintenance: ["wrench", "", "Mantenimiento"],
  error: ["x-circle", "bad", "Error"], automation: ["timer", "", "Automatización"], diag: ["terminal", "", "Diagnóstico"],
  expert: ["key", "warn", "Modo experto"], network: ["plug", "", "Red"], dns: ["shield", "", "DNS"],
};
export const eventMeta = (k) => EVENT_META[k] || ["info", "", k];

export function EventList({ events, empty = "Sin eventos todavía." }) {
  if (!events?.length) return html`<${Empty} icon="check-circle" title=${empty} />`;
  return html`<ul class="tl">${events.map((e) => {
    const [icon, tone, label] = eventMeta(e.kind);
    return html`<li><time datetime=${new Date(e.ts * 1000).toISOString()} title=${new Date(e.ts * 1000).toLocaleString("es-ES")}>${dayhhmm(e.ts)}</time>
      <span class=${`status ${tone || "off"}`} title=${label}><${Icon} name=${icon} /></span>
      <span>${e.message}</span></li>`;
  })}</ul>`;
}

export function HealthList({ checks }) {
  return html`<div class="divided">${checks.map((c) => html`<div class="setting" key=${c.id}>
    <div class="what"><b><${Status} tone=${c.tone}>${c.title}<//></b><span>${c.detail}</span>
    ${c.action && html`<span style="display:block;margin-top:4px"><${Button} size="sm" onClick=${() => go(c.action.to)}>${c.action.label}<//></span>`}</div></div>`)}</div>`;
}

export const blockLabel = (h) => (h.block === "always" ? (h.blocked_until ? `Bloqueado hasta ${new Date(h.blocked_until * 1000).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}` : "Bloqueado") : h.block === "schedule" ? "Con horario" : "");
export const lastSeen = (h) => (h.active ? "Conectado" : ago(h.last_seen));
