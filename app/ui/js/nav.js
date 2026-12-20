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
  ] },
];
export const PAGES = GROUPS.flatMap((g) => g.items.map((i) => ({ ...i, group: g.title })));

export function parse() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [p, q] = raw.split("?");
  const parts = p.split("/").filter(Boolean).map(decodeURIComponent);
  const page = PAGES.some((x) => x.id === parts[0]) ? parts[0] : "inicio";
  return { page, sub: parts[1] || null, rest: parts.slice(2), query: new URLSearchParams(q || "") };
}
export function useRoute() {
  const [r, set] = useState(parse());
  useEffect(() => {
    const f = () => set(parse());
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  return r;
}
export const go = (path) => { location.hash = "#/" + path.replace(/^\//, ""); };
export const href = (...parts) => "#/" + parts.map(encodeURIComponent).join("/");
