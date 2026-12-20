import { html, useState } from "../lib.js";
import { api, act, useApi, load } from "../api.js";
import { PageHead, Panel, Button, Field, Status, Pill, Empty, Banner, Tabs } from "../ui.js";
import { toast } from "../store.js";
import { fmtBps, num } from "../format.js";
import { href } from "../nav.js";

const post = (path, body) => api(path, { method: "POST", body });

// Cada paso devuelve { tone, detail } y, si falla, la causa probable
const STEPS = [
  ["Router", "¿Responde el router?", async () => { const s = await api("/api/status"); return { tone: "ok", detail: `Responde. Activo desde hace ${Math.round(s.device.uptime / 3600)} h.`, s }; }],
  ["Fibra", "¿Llega señal de fibra?", async (c) => { const g = c.s.gpon; if (g.status !== "UP") return { tone: "bad", detail: "El módulo de fibra no tiene señal.", cause: "Revisa el cable de fibra y el conector verde; si está dañado, avisa a tu operador." };
    return g.rx_dbm < -27 || g.rx_dbm > -8 ? { tone: "warn", detail: `Señal de ${num(g.rx_dbm, 1)} dBm, fuera de rango.`, cause: "Un conector sucio o un cable doblado puede dar este valor." } : { tone: "ok", detail: `Señal de ${num(g.rx_dbm, 1)} dBm, correcta.` }; }],
  ["Internet", "¿Tiene Internet el router?", async (c) => c.s.wan.up ? { tone: "ok", detail: `Conectado con la IP pública ${c.s.wan.ipv4}.` } : { tone: "bad", detail: "El router no tiene conexión con el operador.", cause: "Reinicia el router desde Mantenimiento; si sigue igual, es una incidencia del operador." }],
  ["Salida", "¿Llegan paquetes a Internet?", async () => { const r = await post("/api/ping", { host: "1.1.1.1", count: 3 });
    return r.received === 0 ? { tone: "bad", detail: "El router no consigue hablar con 1.1.1.1.", cause: "Hay conexión con el operador pero no sale tráfico: suele ser incidencia del operador." } : { tone: r.loss_pct > 0 ? "warn" : "ok", detail: `${r.received} de ${r.sent} respuestas · ${num(r.avg_ms)} ms.` }; }],
  ["DNS del router", "¿Se resuelven nombres?", async () => { const r = await post("/api/maintenance/nslookup", { host: "example.com" });
    return r.result?.Status === "Success" ? { tone: "ok", detail: `example.com → ${r.result.Answer}` } : { tone: "bad", detail: "No se pudo resolver example.com.", cause: "Los servidores DNS no responden. Cámbialos en DNS y filtrado." }; }],
  ["NextDNS", "¿Funciona el filtrado?", async () => { const h = await api("/api/dns/health"); const bad = h.checks.find((x) => x.tone === "bad"), warn = h.checks.find((x) => x.tone === "warn");
    return bad ? { tone: "bad", detail: bad.title, cause: bad.detail } : warn ? { tone: "warn", detail: warn.title, cause: warn.detail } : { tone: "ok", detail: "Perfil activo y sin incidencias." }; }],
];

function WhyNot() {
  const [run, setRun] = useState(null); // null | { i, results }
  const go = async () => {
    const ctx = {}, results = [];
    setRun({ results: [], running: true });
    for (const [name, , fn] of STEPS) {
      let r;
      try { r = await fn(ctx); Object.assign(ctx, r); } catch (e) { r = { tone: "bad", detail: e.message, cause: "No se pudo comprobar este paso." }; }
      results.push({ name, ...r });
      setRun({ results: [...results], running: true });
      if (r.tone === "bad" && ["Router", "Fibra", "Internet"].includes(name)) break;
    }
    setRun({ results, running: false });
  };
  const first = run?.results.find((r) => r.tone === "bad") || run?.results.find((r) => r.tone === "warn");
  return html`<${Panel} title="¿Por qué no carga?" desc="Recorre la conexión paso a paso y te dice dónde está el fallo."
    tools=${html`<${Button} kind="primary" icon="play" onClick=${go} disabled=${run?.running}>${run ? "Comprobar otra vez" : "Comprobar ahora"}<//>`}>
    ${!run ? html`<${Empty} icon="pulse" title="Pulsa «Comprobar ahora»">Son seis pruebas rápidas, de la fibra al filtrado DNS.<//>` : html`<div class="stack">
      ${!run.running && html`<${Banner} tone=${first ? (first.tone === "bad" ? "bad" : "warn") : "info"} title=${first ? `Fallo en: ${first.name}.` : "Todo en orden."}>${first ? first.cause || first.detail : "La conexión funciona de la fibra al filtrado. Si una página concreta falla, mira Actividad > Registros."}<//>`}
      <ol class="stack-s" style="list-style:none;margin:0;padding:0">${run.results.map((r) => html`<li class="row wrap" key=${r.name}><${Status} tone=${r.tone}>${r.name}<//><span class="muted">${r.detail}</span></li>`)}
        ${run.running && html`<li class="muted">Comprobando…</li>`}</ol></div>`}<//>`;
}

function Tool({ title, desc, children, run, placeholder, defaultHost, render }) {
  const [host, setHost] = useState(defaultHost || ""), [out, setOut] = useState(null), [busy, setBusy] = useState(false);
  const exec = async () => { setBusy(true); setOut(null); const r = await act(() => run(host.trim()), null, { quiet: true }); setOut(r === undefined ? { error: true } : r); setBusy(false); };
  return html`<${Panel} title=${title} desc=${desc}><div class="stack"><div class="row wrap" style="align-items:flex-end">
    ${placeholder != null && html`<${Field} label="Servidor o dirección"><input class="input mono" placeholder=${placeholder} value=${host} onInput=${(e) => setHost(e.target.value)} onKeyDown=${(e) => e.key === "Enter" && host.trim() && exec()} /><//>`}
    <${Button} kind="primary" disabled=${(placeholder != null && !host.trim()) || busy} onClick=${exec}>${busy ? "Ejecutando…" : "Ejecutar"}<//></div>
    ${out && !out.error && render(out)}</div><//>`;
}

export default function Diagnostico() {
  return html`<${PageHead} title="Diagnóstico" desc="Averigua dónde se rompe la conexión." />
    <div class="stack"><${WhyNot} /><div class="cols two">
      <${Tool} title="Ping" desc="Comprueba si un servidor responde" placeholder="1.1.1.1" defaultHost="1.1.1.1" run=${(h) => post("/api/ping", { host: h, count: 4 })}
        render=${(r) => html`<div class="row wrap"><${Status} tone=${r.received === 0 ? "bad" : r.loss_pct ? "warn" : "ok"}>${r.received} de ${r.sent} respuestas<//><span class="muted">Media ${num(r.avg_ms)} ms · pérdida ${num(r.loss_pct)} %</span></div>`} />
      <${Tool} title="Resolver un nombre" desc="Pregunta al DNS del router" placeholder="example.com" defaultHost="example.com" run=${(h) => post("/api/maintenance/nslookup", { host: h })}
        render=${(r) => html`<div class="row wrap"><${Status} tone=${r.result?.Status === "Success" ? "ok" : "bad"}>${r.result?.Status === "Success" ? "Resuelto" : "Sin respuesta"}<//><span class="mono">${r.result?.Answer || ""}</span></div>`} />
      <${Tool} title="Traza de ruta" desc="Muestra los saltos hasta un servidor" placeholder="example.com" defaultHost="example.com" run=${(h) => post("/api/maintenance/traceroute", { host: h })}
        render=${(r) => html`<table class="tbl"><thead><tr><th>Salto</th><th>Equipo</th><th>IP</th><th>Tiempos (ms)</th></tr></thead><tbody>${r.hops.map((h) => html`<tr><td>${h.n}</td><td>${h.host}</td><td class="mono">${h.ip}</td><td class="mono">${h.ms}</td></tr>`)}</tbody></table>`} />
      <${Tool} title="Test de velocidad" desc="Mide la bajada y la subida desde el router" run=${() => post("/api/maintenance/speedtest")}
        render=${(r) => html`<dl class="kv" style="margin:0"><dt>Bajada</dt><dd>${num(r.last.download, 1)} Mbit/s</dd><dt>Subida</dt><dd>${num(r.last.upload, 1)} Mbit/s</dd><dt>Latencia</dt><dd>${num(r.last.latency)} ms</dd><dt>Servidor</dt><dd>${r.last.server}</dd></dl>`} /></div></div>`;
}
