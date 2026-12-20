import { html } from "../lib.js";
import { Icon } from "../icons.js";
import { useApi } from "../api.js";
import { Status, Pill, Empty, Skel } from "../ui.js";
import { href } from "../nav.js";
import { num } from "../format.js";

// Mapa de red: el router arriba y, debajo, el cable y cada red Wi-Fi con sus aparatos.
function Device({ h, signal }) {
  return html`<a class=${`map-dev ${h.block === "always" ? "bad" : ""}`} href=${href("dispositivos", h.mac)}>
    <span class="n">${h.name}${h.members && html` <${Pill}>${h.members.length} MAC<//>`}</span>
    <span class="mono muted">${h.ip}${h.fixed_ip ? " · fija" : ""}</span>
    <span class="muted">${[h.type, signal != null ? `${num(signal)} dBm` : ""].filter(Boolean).join(" · ")}</span>
    ${h.block === "always" && html`<${Status} tone="bad" icon="ban">Sin Internet<//>`}</a>`;
}

function Group({ icon, title, sub, tone, devices, children }) {
  return html`<section class="map-group"><div class="map-head"><b><${Icon} name=${icon} />${title}</b>${sub}<${Status} tone=${tone}>${devices.length ? `${devices.length} conectado${devices.length === 1 ? "" : "s"}` : "Sin aparatos"}<//></div>
    <div class="map-devs">${devices.length ? devices : html`<span class="muted" style="padding:8px 4px">Ningún aparato ahora mismo</span>`}</div>${children}</section>`;
}

export default function Mapa({ hosts }) {
  const wifi = useApi("/api/wifi/details", { every: 30000 });
  if (!wifi.data) return html`<${Skel} rows=${5} h=${28} />`;
  const active = hosts.filter((h) => h.active);
  const mem = (h) => h.members || [h];
  const used = new Set();
  const groups = wifi.data.networks.map((n) => {
    const byMac = new Map((n.clients || []).map((c) => [String(c.mac).toLowerCase(), c]));
    const devs = active.filter((h) => mem(h).some((m) => byMac.has(m.mac)) && !used.has(h.mac));
    devs.forEach((h) => used.add(h.mac));
    return { n, devs: devs.map((h) => html`<${Device} key=${h.mac} h=${h} signal=${byMac.get(mem(h).find((m) => byMac.has(m.mac)).mac)?.signal_dbm} />`) };
  });
  const cable = active.filter((h) => mem(h).some((m) => m.interface !== "WiFi") && !used.has(h.mac));
  cable.forEach((h) => used.add(h.mac));
  const other = active.filter((h) => !used.has(h.mac));
  const off = hosts.length - active.length;
  return html`<div class="map"><div class="map-root"><${Icon} name="router" size=${20} /><div><b>Router</b><span class="muted"> · fibra · ${active.length} aparatos conectados</span></div></div>
    <div class="map-line" aria-hidden="true"></div>
    <div class="map-grid">
      <${Group} icon="plug" title="Cable" sub=${html`<${Pill}>Ethernet<//>`} tone="ok" devices=${cable.map((h) => html`<${Device} key=${h.mac} h=${h} />`)} />
      ${groups.map(({ n, devs }) => html`<${Group} key=${n.alias} icon=${n.guest ? "users" : "wifi"} title=${n.ssid} tone=${n.enabled ? "ok" : "off"} devices=${devs}
        sub=${html`<span class="row wrap" style="gap:4px"><${Pill}>${n.band}<//>${n.guest && html`<${Pill} tone="warn">Invitados<//>`}${!n.enabled && html`<${Pill}>Apagada<//>`}</span>`} />`)}
      ${other.length > 0 && html`<${Group} icon="wifi" title="Wi-Fi sin red identificada" tone="warn" devices=${other.map((h) => html`<${Device} key=${h.mac} h=${h} />`)} sub=${html`<span class="muted">Conectados por Wi-Fi pero no listados por el router</span>`} />`}
    </div>
    ${off > 0 && html`<p class="muted" style="margin:12px 0 0">${off} aparato${off === 1 ? "" : "s"} desconectado${off === 1 ? "" : "s"} no se muestra${off === 1 ? "" : "n"}; están en la vista de tabla.</p>`}</div>`;
}
