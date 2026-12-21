import { useState, useEffect } from "./lib.js";

export function createStore(initial) {
  let state = initial;
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
      subs.forEach((f) => f());
    },
    use() {
      const [, tick] = useState(0);
      useEffect(() => {
        const f = () => tick((n) => n + 1);
        subs.add(f);
        return () => subs.delete(f);
      }, []);
      return state;
    },
  };
}

const load = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
export const ui = createStore({
  theme: load("ui.theme", "auto"),        // auto | light | dark
  density: load("ui.density", "normal"),  // compact | normal | comfortable
  navOpen: false,
  palette: false,
  toasts: [],
  dialogs: [],
  menu: null,
  demoDns: false,                         // true cuando /api/dns no existe y se usan datos de ejemplo
  hoverTs: null,                          // cursor compartido entre gráficas
});

export function setTheme(theme) {
  try { localStorage.setItem("ui.theme", theme); } catch {}
  document.documentElement.dataset.theme = theme;
  ui.set({ theme });
}
export function setDensity(density) {
  try { localStorage.setItem("ui.density", density); } catch {}
  document.documentElement.dataset.density = density === "normal" ? "" : density;
  ui.set({ density });
}

let toastId = 1;
export function toast(msg, { kind = "ok", detail, action, ms } = {}) {
  const id = toastId++;
  ui.set((s) => ({ toasts: [...s.toasts, { id, msg, kind, detail, action }] }));
  setTimeout(() => dismissToast(id), ms ?? (action ? 8000 : kind === "bad" ? 8000 : 4500));
  return id;
}
export const dismissToast = (id) => ui.set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));

// Diálogo de confirmación: devuelve una promesa con true / false
export function ask({ title, body, confirm = "Aceptar", danger = false, typed = null }) {
  return new Promise((resolve) => {
    const id = toastId++;
    const done = (v) => { ui.set((s) => ({ dialogs: s.dialogs.filter((d) => d.id !== id) })); resolve(v); };
    ui.set((s) => ({ dialogs: [...s.dialogs, { id, title, body, confirm, danger, typed, done }] }));
  });
}
export const openMenu = (x, y, items, returnFocus) => ui.set({ menu: { x, y, items, returnFocus } });
export const closeMenu = () => ui.set({ menu: null });
