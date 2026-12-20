const NF = (d) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: d, minimumFractionDigits: 0 });
export const num = (n, d = 0) => (n == null || Number.isNaN(n) ? "—" : NF(d).format(n));
export const dbm = (n) => (n == null ? "—" : `${NF(1).format(n).replace("-", "−")} dBm`);

export function fmtBps(bps) {
  if (bps == null) return "—";
  const u = ["bit/s", "kbit/s", "Mbit/s", "Gbit/s"];
  let i = 0, v = bps;
  while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
  return `${NF(v >= 100 ? 0 : 1).format(v)} ${u[i]}`;
}
export function fmtBytes(b) {
  if (b == null) return "—";
  const u = ["B", "kB", "MB", "GB", "TB"];
  let i = 0, v = b;
  while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
  return `${NF(v >= 100 || i === 0 ? 0 : 1).format(v)} ${u[i]}`;
}
export function fmtUptime(s) {
  if (s == null) return "—";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}
const pad = (n) => String(n).padStart(2, "0");
export const hhmm = (ts) => { const d = new Date(ts * 1000); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const dayhhmm = (ts) => {
  const d = new Date(ts * 1000), t = new Date();
  const same = d.toDateString() === t.toDateString();
  return same ? hhmm(ts) : `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${hhmm(ts)}`;
};
export function ago(ts) {
  if (!ts) return "—";
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 45) return "hace un momento";
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} d`;
}
export const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const ipNum = (ip) => String(ip || "").split(".").reduce((a, o) => a * 256 + (parseInt(o, 10) || 0), 0);
export const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
export const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
export const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
export const DAY_LABEL = { MONDAY: "Lun", TUESDAY: "Mar", WEDNESDAY: "Mié", THURSDAY: "Jue", FRIDAY: "Vie", SATURDAY: "Sáb", SUNDAY: "Dom" };
