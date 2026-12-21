import { html, useState, useEffect, useRef, useMemo } from "../lib.js";
import { Icon } from "../icons.js";
import { api, useApi } from "../api.js";
import { PageHead, Panel, Button, Segmented, Tabs, Status, View, Pill, Empty, Banner, Skel, Field } from "../ui.js";
import { TimeChart, Legend } from "../charts.js";
import { EventList, EVENT_META } from "../domain.js";
import { ui } from "../store.js";
import { fmtBps, fmtBytes, num, hhmm } from "../format.js";
import { go } from "../nav.js";

const TABS = [{ id: "resumen", label: "Resumen" }, { id: "dominios", label: "Dominios" }, { id: "directo", label: "Directo" }, { id: "eventos", label: "Eventos e informe" }];
const RANGES = [{ value: "6", label: "6 h" }, { value: "24", label: "24 h" }, { value: "168", label: "7 días" }];

function Resumen() {
  const [h, setH] = useState("24");
  const hist = useApi(`/api/history?hours=${h}`, { every: 60000 });
  const dns = useApi(`/api/dns/series?hours=${h}`, { every: 60000 });
  const ov = useApi("/api/dns/overview");
  const now = Date.now() / 1000, domain = [now - Number(h) * 3600, now];
  const rows = (hist.data || []).filter((r) => r.rate_rx_bps != null);
  const traffic = [{ id: "rx", name: "Bajada", area: true, points: rows.map((r) => [r.ts, r.rate_rx_bps / 1e6]) }, { id: "tx", name: "Subida", tone: "soft", points: rows.map((r) => [r.ts, r.rate_tx_bps / 1e6]) }];
  const d = dns.data;
  const queries = d ? [{ id: "t", name: "Consultas", area: true, points: d.times.map((t, i) => [t, d.total[i]]) }, { id: "b", name: "Bloqueadas", tone: "soft", points: d.times.map((t, i) => [t, d.blocked[i]]) }] : [];
  return html`<div class="stack"><div class="row" style="justify-content:space-between"><${Segmented} label="Rango" value=${h} onChange=${setH} options=${RANGES} />
      ${ov.data && html`<div class="vitals" style="padding:0"><div><small>Consultas DNS</small><b>${num(ov.data.queries)}</b></div><div><small>Bloqueadas</small><b>${num(ov.data.blocked_pct, 1)} %</b></div><div><small>Por hora</small><b>${num(ov.data.per_hour)}</b></div></div>`}</div>
    <${Panel} title="Tráfico de Internet" desc="Toda la casa, medido en el router" tools=${html`<${Legend} items=${[{ name: "Bajada" }, { name: "Subida", tone: "soft" }]} />`}>
      ${hist.data === undefined ? html`<${Skel} rows=${5} h=${24} />` : html`<${TimeChart} series=${traffic} domain=${domain} yFmt=${(v) => num(v, v < 10 ? 1 : 0)} unit=" Mbit/s" label="Tráfico de Internet" />`}<//>
    <${Panel} title="Consultas DNS" desc="Lo que pidieron tus aparatos a NextDNS" tools=${html`<${Legend} items=${[{ name: "Consultas" }, { name: "Bloqueadas", tone: "soft" }]} />`}>
      ${!d ? html`<${Skel} rows=${5} h=${24} />` : html`<${TimeChart} series=${queries} domain=${domain} yFmt=${(v) => num(v)} unit=" consultas" label="Consultas DNS" />`}<//></div>`;
}

function Dominios() {
  const [kind, setKind] = useState("all");
  const res = useApi(`/api/dns/domains?kind=${kind}`);
  return html`<div class="stack"><${Segmented} label="Tipo" value=${kind} onChange=${setKind} options=${[{ value: "all", label: "Más consultados" }, { value: "blocked", label: "Más bloqueados" }]} />
    <${Panel} flush><${View} res=${res} rows=${6}>${(l) => { const max = Math.max(...l.map((x) => x.queries), 1);
      return html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Dominio</th>${kind === "blocked" && html`<th>Motivo</th>`}<th class="num">Consultas</th><th style="width:30%"></th></tr></thead><tbody>
      ${l.map((x) => html`<tr key=${x.domain}><td class="mono">${x.domain}</td>${kind === "blocked" && html`<td>${x.reason}</td>`}<td class="num">${num(x.queries)}</td>
        <td><div style=${`height:6px;border-radius:2px;background:${kind === "blocked" ? "var(--bad)" : "var(--accent)"};width:${(x.queries / max) * 100}%`}></div></td></tr>`)}</tbody></table></div>`; }}<//><//></div>`;
}

const LIVE_EVERY = 3000, LIVE_MAX = 200;
const rowKey = (r) => `${r.timestamp}|${r.domain}|${r.device?.id || ""}`;

function Directo() {
  const demo = ui.use().demoDns;
  const [rows, setRows] = useState([]), [err, setErr] = useState(null), [loaded, setLoaded] = useState(false);
  const [paused, setPaused] = useState(false), [q, setQ] = useState(""), [only, setOnly] = useState("all");
  const last = useRef(0);
  useEffect(() => {
    if (paused) return;
    let stop = false;
    const poll = async () => {
      if (document.hidden) return;
      try {
        const fresh = await api(`/api/dns/logs?limit=${last.current ? 50 : 100}${last.current ? `&since=${last.current}` : ""}`);
        if (stop) return;
        setErr(null); setLoaded(true);
        if (fresh.length) {
          last.current = Math.max(last.current, ...fresh.map((r) => r.ts || 0));
          setRows((old) => { const seen = new Set(old.map(rowKey)); return [...fresh.filter((r) => !seen.has(rowKey(r))), ...old].slice(0, LIVE_MAX); });
        }
      } catch (e) { if (!stop) { setErr(e.message); setLoaded(true); } }
    };
    poll();
    const t = setInterval(poll, LIVE_EVERY);
    return () => { stop = true; clearInterval(t); };
  }, [paused]);
  const shown = rows.filter((r) => (only === "all" || r.status === only) && (!q || r.domain.includes(q.toLowerCase()) || (r.device?.name || "").toLowerCase().includes(q.toLowerCase())));
  return html`<div class="stack">${demo && html`<${Banner} tone="warn">Estas consultas son de ejemplo, generadas en el navegador. Cuando el panel se conecte a NextDNS verás las reales.<//>`}
    ${err && html`<${Banner} tone="bad">No se pudieron leer las consultas: ${err}<//>`}
    <${Panel} flush title="Consultas en directo" tools=${html`<${Button} size="sm" icon=${paused ? "play" : "pause"} onClick=${() => setPaused(!paused)}>${paused ? "Reanudar" : "Pausar"}<//>`}>
      <div class="row wrap" style="padding:12px 16px;border-bottom:1px solid var(--line)"><div class="search"><${Icon} name="search" /><input class="input mono" placeholder="Filtrar por dominio o aparato" aria-label="Filtrar" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
        <${Segmented} label="Resultado" value=${only} onChange=${setOnly} options=${[{ value: "all", label: "Todas" }, { value: "blocked", label: "Bloqueadas" }, { value: "default", label: "Permitidas" }]} /></div>
      ${!loaded ? html`<${Skel} rows=${6} h=${24} />` : shown.length ? html`<div class="table-wrap" style="max-height:560px"><table class="tbl"><thead><tr><th>Hora</th><th>Dominio</th><th>Aparato</th><th>Resultado</th></tr></thead><tbody>
        ${shown.map((r, i) => html`<tr key=${r.timestamp + r.domain + i}><td class="muted">${hhmm(Date.parse(r.timestamp) / 1000)}</td><td class="mono">${r.domain}</td><td>${r.device?.name || html`<span class="muted">Red (sin identificar)</span>`}</td>
          <td>${r.status === "blocked" ? html`<${Status} tone="bad" icon="ban">Bloqueada${r.reasons[0] ? ` · ${r.reasons[0].name}` : ""}<//>` : html`<${Status} tone="ok">Permitida<//>`}</td></tr>`)}</tbody></table></div>` : html`<${Empty} icon="search" title=${rows.length ? "Ninguna consulta coincide" : "Aún no hay consultas"}>${!rows.length && "Aparecerán aquí en cuanto algún aparato pida un dominio (se actualiza cada pocos segundos)."}<//>`}<//></div>`;
}

function Eventos() {
  const [kind, setKind] = useState("");
  const ev = useApi("/api/events?limit=200", { every: 60000 });
  const rep = useApi("/api/extras/report");
  const list = (ev.data || []).filter((e) => !kind || e.kind === kind);
  const kinds = [...new Set((ev.data || []).map((e) => e.kind))];
  return html`<div class="cols main-side"><${Panel} title="Eventos" flush tools=${html`<select class="select" aria-label="Tipo de evento" value=${kind} onChange=${(e) => setKind(e.target.value)}><option value="">Todos</option>${kinds.map((k) => html`<option value=${k}>${EVENT_META[k]?.[2] || k}</option>`)}</select>`}>
      <${View} res=${ev} rows=${6}>${() => html`<${EventList} events=${list} empty="Sin eventos de este tipo." />`}<//><//>
    <${Panel} title="Informe de 7 días" desc=${rep.data ? `Con ${num(rep.data.coverage_hours)} h de datos guardados` : ""}><${View} res=${rep} rows=${5}>${(r) => html`<dl class="kv" style="margin:0;grid-template-columns:1fr auto">
      <dt>Descargado</dt><dd>${num(r.total_down_gb, 1)} GB</dd><dt>Subido</dt><dd>${num(r.total_up_gb, 1)} GB</dd><dt>Pico de bajada</dt><dd>${num(r.peak_down_mbps)} Mbit/s</dd>
      <dt>Caídas de Internet</dt><dd>${r.outages}${r.downtime_min ? ` (${r.downtime_min} min)` : ""}</dd><dt>Aparatos nuevos</dt><dd>${r.new_devices.length}</dd>
      <dt>Fibra (mín / media / máx)</dt><dd class="mono">${num(r.fiber.min, 1)} / ${num(r.fiber.avg, 1)} / ${num(r.fiber.max, 1)} dBm</dd></dl>`}<//><//></div>`;
}

export default function Actividad({ route }) {
  const tab = TABS.some((t) => t.id === route.sub) ? route.sub : "resumen";
  const C = { resumen: Resumen, dominios: Dominios, directo: Directo, eventos: Eventos }[tab];
  return html`<${PageHead} title="Actividad" desc="Tráfico, consultas DNS y lo que ha pasado en la red." />
    <div class="stack"><${Tabs} tabs=${TABS} value=${tab} onChange=${(t) => go(`actividad/${t}`)} /><${C} /></div>`;
}
