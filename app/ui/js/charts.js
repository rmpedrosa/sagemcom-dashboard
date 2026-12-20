import { html, useState, useEffect, useRef } from "./lib.js";
import { ui } from "./store.js";
import { hhmm } from "./format.js";

const pad = (n) => String(n).padStart(2, "0");
const STEPS = [600, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800];
function niceMax(v) {
  if (!v || v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

// Gráfica temporal en SVG. series: [{ id, name, tone: "main" | "soft", area, points: [[ts, valor], ...] }]
export function TimeChart({ series, height = 180, yFmt = (v) => String(v), domain, label, unit = "" }) {
  const ref = useRef();
  const [w, setW] = useState(640);
  const [local, setLocal] = useState(null);
  const shared = ui.use().hoverTs;
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  const pts = series.flatMap((s) => s.points.filter((p) => p[1] != null));
  const m = { l: 56, r: 12, t: 8, b: 24 };
  const iw = w - m.l - m.r, ih = height - m.t - m.b;
  if (!pts.length) return html`<div class="chart" ref=${ref} style=${`height:${height}px`}><p class="muted" style="padding:16px">Todavía no hay muestras en este rango.</p></div>`;
  const t0 = domain ? domain[0] : Math.min(...pts.map((p) => p[0]));
  const t1 = domain ? domain[1] : Math.max(...pts.map((p) => p[0]));
  const ymax = niceMax(Math.max(...pts.map((p) => p[1])) * 1.05);
  const x = (t) => m.l + ((t - t0) / (t1 - t0 || 1)) * iw;
  const y = (v) => m.t + ih - (v / ymax) * ih;
  const span = t1 - t0, step = STEPS.find((s) => span / s <= 7) || STEPS.at(-1);
  const ticksX = [];
  for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) ticksX.push(t);
  const fmtX = (t) => { const d = new Date(t * 1000); return step >= 86400 ? `${d.getDate()}/${d.getMonth() + 1}` : `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const ticksY = [0, 1, 2, 3, 4].map((i) => (ymax / 4) * i);

  const line = (s) => s.points.filter((p) => p[1] != null).map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
  const area = (s) => {
    const ps = s.points.filter((p) => p[1] != null);
    return ps.length ? `${line(s)}L${x(ps.at(-1)[0]).toFixed(1)},${y(0)}L${x(ps[0][0]).toFixed(1)},${y(0)}Z` : "";
  };

  const onMove = (e) => {
    const r = ref.current.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (px < m.l || px > w - m.r) return;
    const t = t0 + ((px - m.l) / iw) * (t1 - t0);
    let best = null;
    for (const p of pts) if (!best || Math.abs(p[0] - t) < Math.abs(best - t)) best = p[0];
    setLocal(best); ui.set({ hoverTs: best });
  };
  const onLeave = () => { setLocal(null); ui.set({ hoverTs: null }); };
  const cursor = shared != null && shared >= t0 && shared <= t1 ? shared : null;
  const near = (s, t) => s.points.reduce((a, p) => (p[1] != null && (!a || Math.abs(p[0] - t) < Math.abs(a[0] - t)) ? p : a), null);
  const sum = `${label || "Gráfica"}: ${series.map((s) => { const v = s.points.filter((p) => p[1] != null).map((p) => p[1]); return `${s.name}, máximo ${yFmt(Math.max(...v))}`; }).join("; ")}`;

  return html`<div class="chart" ref=${ref} onPointerMove=${onMove} onPointerLeave=${onLeave}>
    <svg width=${w} height=${height} viewBox=${`0 0 ${w} ${height}`} role="img" aria-label=${sum}>
      <g class="grid">${ticksY.map((v) => html`<line x1=${m.l} x2=${w - m.r} y1=${y(v)} y2=${y(v)} />`)}</g>
      ${ticksY.map((v) => html`<text x=${m.l - 8} y=${y(v) + 4} text-anchor="end">${yFmt(v)}</text>`)}
      ${ticksX.map((t) => html`<text x=${x(t)} y=${height - 6} text-anchor="middle">${fmtX(t)}</text>`)}
      ${series.filter((s) => s.area).map((s) => html`<path d=${area(s)} fill="var(--accent)" opacity="0.14" />`)}
      ${series.map((s) => html`<path d=${line(s)} fill="none" stroke=${s.tone === "soft" ? "var(--text-2)" : "var(--accent)"} stroke-width=${s.tone === "soft" ? 1.5 : 2} stroke-linejoin="round" />`)}
      ${cursor != null && html`<line x1=${x(cursor)} x2=${x(cursor)} y1=${m.t} y2=${m.t + ih} stroke="var(--text-3)" stroke-dasharray="3 3" />`}
      ${local != null && series.map((s) => { const p = near(s, local); return p && html`<circle cx=${x(p[0])} cy=${y(p[1])} r="3.5" fill="var(--panel)" stroke=${s.tone === "soft" ? "var(--text-2)" : "var(--accent)"} stroke-width="2" />`; })}
    </svg>
    ${local != null && html`<div class="tip" style=${`left:${Math.min(x(local) + 12, w - 170)}px;top:8px`}>
      <div class="muted">${hhmm(local)}</div>${series.map((s) => { const p = near(s, local); return p && html`<div>${s.name}: <b>${yFmt(p[1])}${unit}</b></div>`; })}</div>`}
  </div>`;
}
export const Legend = ({ items }) => html`<div class="legend">${items.map((i) => html`<span><i style=${`background:${i.tone === "soft" ? "var(--text-2)" : "var(--accent)"}`}></i>${i.name}</span>`)}</div>`;
