import { useState, useEffect } from "./lib.js";

export const GROUPS = [
  { title: "Estado", items: [
    { id: "inicio", label: "Inicio", icon: "home", key: "i" },
    { id: "dispositivos", label: "Dispositivos", icon: "devices", key: "d" },
    { id: "actividad", label: "Actividad", icon: "activity", key: "a" },
  ] },
  { title: "Configurar", items: [
    { id: "conexion", label: "Conexión", icon: "plug", key: "c" },
    { id: "dns", label: "DNS y filtrado", icon: "shield", key: "n" },
    { id: "wifi", label: "Wi-Fi", icon: "wifi", key: "w" },
    { id: "seguridad", label: "Seguridad de red", icon: "lock", key: "s" },
    { id: "telefono", label: "Teléfono y USB", icon: "phone", key: "t" },
  ] },
  { title: "Automatizar", items: [
    { id: "avisos", label: "Avisos", icon: "bell", key: "v" },
    { id: "automatizaciones", label: "Automatizaciones", icon: "timer", key: "u" },
  ] },
  { title: "Sistema", items: [
    { id: "diagnostico", label: "Diagnóstico", icon: "terminal", key: "o" },
    { id: "mantenimiento", label: "Mantenimiento", icon: "sliders", key: "m" },
    { id: "usuarios", label: "Usuarios", icon: "users", key: "r" },
  ] },
];
export const PAGES = GROUPS.flatMap((g) => g.items.map((i) => ({ ...i, group: g.title })));

// Rutas limpias (/dispositivos/aa:bb:...). Los enlaces antiguos con «#/…» se convierten al cargar.
if (location.hash.startsWith("#/")) history.replaceState(null, "", location.hash.slice(1));

export function parse() {
  const parts = location.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const page = parts[0] === "entrar" ? "entrar" : PAGES.some((x) => x.id === parts[0]) ? parts[0] : "inicio";
  return { page, sub: parts[1] || null, rest: parts.slice(2), query: new URLSearchParams(location.search) };
}
const listeners = new Set();
const notify = () => listeners.forEach((f) => f());
window.addEventListener("popstate", notify);

export function useRoute() {
  const [r, set] = useState(parse());
  useEffect(() => {
    const f = () => set(parse());
    listeners.add(f);
    return () => listeners.delete(f);
  }, []);
  return r;
}
export function go(path, { replace = false } = {}) {
  const to = "/" + path.replace(/^\//, "");
  if (to === location.pathname + location.search) return;
  history[replace ? "replaceState" : "pushState"](null, "", to);
  notify();
}
export const href = (...parts) => "/" + parts.map((p) => encodeURIComponent(p).replace(/%3A/g, ":")).join("/");

// Los enlaces internos no recargan la página
const INTERNAL = new RegExp("^/(" + PAGES.map((p) => p.id).join("|") + ")?(/|$|\\?)");
document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest?.("a[href]");
  if (!a || a.target || a.hasAttribute("download")) return;
  const to = a.getAttribute("href");
  if (to === "/" || (to.startsWith("/") && INTERNAL.test(to))) { e.preventDefault(); go(to); }
});
