import { html } from "../lib.js";
import { Icon } from "../icons.js";
import { useApi } from "../api.js";
import { PageHead, Panel, Status, View, Skel, Empty, Pill, Can } from "../ui.js";
import { useMe } from "../auth.js";
import { TimeChart, Legend } from "../charts.js";
import { EventList, HealthList } from "../domain.js";
import { fmtBps, fmtUptime, dbm, num, plural } from "../format.js";
import { href } from "../nav.js";

function Node({ to, icon, label, value, sub, tone, state }) {
  return html`<a class=${`path-node ${tone}`} href=${to}><span class="path-dot"></span>
    <span class="k"><${Icon} name=${icon} />${label}</span><span class="v">${value}</span>
    <span class="s">${sub}</span><${Status} tone=${tone}>${state}<//></a>`;
}

function SignalPath({ status, hosts, wifi, dns, showDns }) {
  const s = status.data, h = hosts.data, w = wifi.data, d = dns.data;
  const gpon = s?.gpon, wan = s?.wan;
  const gTone = !s ? "off" : gpon.status !== "UP" ? "bad" : gpon.rx_dbm < -27 || gpon.rx_dbm > -8 ? "warn" : "ok";
  const rTone = !s ? "off" : wan.up ? "ok" : "bad";
  const clients = (w?.networks || []).filter((n) => n.enabled).reduce((a, n) => a + n.clients.filter((c) => c.active !== false).length, 0);
  const band = (b) => (w?.networks || []).filter((n) => n.band === b && n.enabled).reduce((a, n) => a + n.clients.length, 0);
  const act = (h || []).filter((x) => x.active).length;
  return html`<div class="path" role="list" aria-label="Recorrido de la señal">
    <${Node} to=${href("conexion")} icon="bolt" label="Fibra" value=${s ? dbm(gpon.rx_dbm) : "—"} tone=${gTone}
      sub=${s ? `Estado ${gpon.state?.toLowerCase() === "operational" ? "operativo" : gpon.state} · ${num(gpon.temperature, 1)} °C` : "Leyendo…"}
      state=${gTone === "ok" ? "Señal correcta" : gTone === "warn" ? "Señal fuera de rango" : gTone === "bad" ? "Sin señal" : "Sin datos"} />
    <${Node} to=${href("conexion")} icon="router" label="Router" value=${s ? (wan.ipv4 || "Sin IP") : "—"} tone=${rTone}
      sub=${s ? `Activo ${fmtUptime(s.device.uptime)}` : "Leyendo…"} state=${!s ? "Sin datos" : wan.up ? "Internet conectado" : "Sin Internet"} />
    ${showDns && html`<${Node} to=${href("dns")} icon="shield" label="DNS" value=${d ? `${num(d.per_hour)} /h` : dns.error ? "—" : "…"} tone=${dns.error ? "off" : d ? "ok" : "off"}
      sub=${d ? `${num(d.blocked_pct, 1)} % bloqueadas · NextDNS` : "Consultas por hora"} state=${d ? "Resolviendo" : "Sin conexión con NextDNS"} />`}
    <${Node} to=${href("wifi")} icon="wifi" label="Wi-Fi" value=${w ? plural(clients, "cliente", "clientes") : "—"} tone=${w ? "ok" : "off"}
      sub=${w ? `2,4 GHz: ${band("2,4 GHz")} · 5 GHz: ${band("5 GHz")}` : "Leyendo…"} state=${w ? "Redes activas" : "Sin datos"} />
    <${Node} to=${href("dispositivos")} icon="devices" label="Dispositivos" value=${h ? `${act} de ${h.length}` : "—"} tone=${h ? "ok" : "off"}
      sub=${h ? `${h.filter((x) => !x.known).length} sin marcar como conocidos` : "Leyendo…"} state=${h ? "Conectados ahora" : "Sin datos"} />
  </div>`;
}

export default function Inicio() {
  const status = useApi("/api/status", { every: 10000 });
  const hosts = useApi("/api/hosts", { every: 30000 });
  const hist = useApi("/api/history?hours=6", { every: 60000 });
  const { can, ready } = useMe();
  const events = useApi("/api/events?limit=8", { every: 60000, enabled: ready && can("actividad.ver_todo") });
  const wifi = useApi("/api/wifi/details", { every: 60000 });
  const health = useApi("/api/dns/health", { every: 60000, enabled: ready && can("dns.ver_config") });
  const dns = useApi("/api/dns/overview", { every: 60000, enabled: ready && can("dns.actividad") });

  const rows = (hist.data || []).filter((r) => r.rate_rx_bps != null);
  const series = [
    { id: "rx", name: "Bajada", area: true, points: rows.map((r) => [r.ts, r.rate_rx_bps / 1e6]) },
    { id: "tx", name: "Subida", tone: "soft", points: rows.map((r) => [r.ts, r.rate_tx_bps / 1e6]) },
  ];
  const last = rows.at(-1);
  const now = Date.now() / 1000;

  return html`<${PageHead} title="Inicio" desc="Estado de la red de un vistazo." />
    <div class="stack">
      <${Panel} title="Recorrido de la señal" desc="De la fibra a tus aparatos. Cada tramo es un enlace a su pantalla."><${SignalPath} status=${status} hosts=${hosts} wifi=${wifi} dns=${dns} showDns=${can("dns.actividad")} /><//>

      <div class="cols main-side">
        <div class="stack">
          <${Panel} title="Tráfico de Internet" desc="Últimas 6 horas" tools=${html`<${Legend} items=${[{ name: "Bajada" }, { name: "Subida", tone: "soft" }]} />`}>
            ${hist.data === undefined ? html`<${Skel} rows=${5} h=${24} />` : html`
              <div class="vitals" style="padding:0 0 12px"><div><small>Bajada ahora</small><b>${fmtBps(last?.rate_rx_bps)}</b></div><div><small>Subida ahora</small><b>${fmtBps(last?.rate_tx_bps)}</b></div></div>
              <${TimeChart} series=${series} domain=${[now - 6 * 3600, now]} yFmt=${(v) => `${num(v, v < 10 ? 1 : 0)}`} unit=" Mbit/s" label="Tráfico de Internet" />`}
          <//>
          <${Can} a="actividad.ver_todo"><${Panel} title="Últimos eventos" tools=${html`<a href=${href("actividad", "eventos")}>Ver todos</a>`} flush>
            <${View} res=${events} rows=${4}>${(ev) => html`<${EventList} events=${ev} empty="Sin eventos todavía. Aquí aparecerán caídas, aparatos nuevos y avisos." />`}<//>
          <//><//>
        </div>
        <div class="stack">
          <${Can} a="dns.ver_config"><${Panel} title="Salud de la red" desc="Comprobaciones que cruzan el router y NextDNS" flush>
            ${health.data ? html`<${HealthList} checks=${health.data.checks} />` : health.error ? html`<${Empty} icon="alert" title="Sin comprobaciones">${health.error.message}<//>` : html`<div class="panel-body"><${Skel} rows=${4} /></div>`}
          <//><//>
          <${Panel} title="Conectados ahora" tools=${html`<a href=${href("dispositivos")}>Ver todos</a>`} flush>
            <${View} res=${hosts} rows=${4}>${(hs) => {
              const on = hs.filter((x) => x.active).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 8);
              return !on.length ? html`<${Empty} icon="devices" title="Ningún aparato conectado" />` : html`<div class="table-wrap"><table class="tbl">
                <tbody>${on.map((x) => html`<tr><td><a href=${href("dispositivos", x.mac)}>${x.name}</a></td><td class="mono muted">${x.ip}</td><td class="muted">${x.interface}</td></tr>`)}</tbody></table></div>`;
            }}<//>
          <//>
        </div>
      </div>
    </div>`;
}
