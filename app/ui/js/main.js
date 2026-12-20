import { html, render, useState, useEffect } from "./lib.js";
import { useRoute } from "./nav.js";
import { ui } from "./store.js";
import { Rail, Topbar, Palette, Appearance, Account, Shortcuts, useGlobalKeys, pageAllowed } from "./shell.js";
import { useMe } from "./auth.js";
import { PAGES, go } from "./nav.js";
import { Overlays, Skel, ErrorState } from "./ui.js";

const loaders = {
  inicio: () => import("./pages/inicio.js"),
  dispositivos: () => import("./pages/dispositivos.js"),
  actividad: () => import("./pages/actividad.js"),
  conexion: () => import("./pages/conexion.js"),
  dns: () => import("./pages/dns.js"),
  wifi: () => import("./pages/wifi.js"),
  seguridad: () => import("./pages/seguridad.js"),
  telefono: () => import("./pages/telefono.js"),
  avisos: () => import("./pages/avisos.js"),
  automatizaciones: () => import("./pages/automatizaciones.js"),
  diagnostico: () => import("./pages/diagnostico.js"),
  mantenimiento: () => import("./pages/mantenimiento.js"),
  usuarios: () => import("./pages/usuarios.js"),
};
const modules = {};

function Page({ route }) {
  const [, tick] = useState(0);
  const [err, setErr] = useState(null);
  useEffect(() => {
    if (modules[route.page]) return;
    setErr(null);
    loaders[route.page]().then((m) => { modules[route.page] = m.default; tick((n) => n + 1); }).catch((e) => setErr(e));
  }, [route.page]);
  useEffect(() => { document.getElementById("main")?.focus({ preventScroll: true }); window.scrollTo(0, 0); }, [route.page]);
  const Comp = modules[route.page];
  if (err) return html`<${ErrorState} error=${err} onRetry=${() => location.reload()} />`;
  return Comp ? html`<${Comp} route=${route} />` : html`<${Skel} rows=${6} />`;
}

class Boundary extends (await import("preact")).Component {
  state = { error: null };
  componentDidCatch(error) { this.setState({ error }); }
  componentDidUpdate(prev) { if (prev.k !== this.props.k && this.state.error) this.setState({ error: null }); }
  render() {
    return this.state.error
      ? html`<div class="panel"><${ErrorState} error=${this.state.error} onRetry=${() => this.setState({ error: null })} /></div>`
      : this.props.children;
  }
}

function Gate({ route }) {
  // /entrar no lleva menú ni datos; el resto necesita sesión (el servidor ya redirige, esto cubre una sesión que caduca con la pestaña abierta)
  const [Login, setLogin] = useState(null);
  useEffect(() => { import("./pages/entrar.js").then((m) => setLogin(() => m.default)); }, []);
  return Login ? html`<${Login} next=${route.query.get("next")} />` : null;
}

function App() {
  const route = useRoute();
  const { me, can, ready } = useMe();
  // Cuenta con contraseña provisional: obliga a cambiarla antes de usar el panel
  useEffect(() => { if (me?.must_change) ui.set({ account: true }); }, [me?.must_change]);
  // Si no puedes ver esta pantalla, te lleva a la primera que sí
  useEffect(() => {
    if (!ready || route.page === "entrar" || pageAllowed(can, route.page)) return;
    const first = PAGES.find((p) => pageAllowed(can, p.id));
    if (first) go(first.id, { replace: true });
  }, [ready, route.page]);
  if (route.page === "entrar") return html`<${Gate} route=${route} />`;
  const s = ui.use();
  useGlobalKeys();
  useEffect(() => { if (s.navOpen) { const f = (e) => e.key === "Escape" && ui.set({ navOpen: false }); document.addEventListener("keydown", f); return () => document.removeEventListener("keydown", f); } }, [s.navOpen]);
  return html`<div class=${`app ${s.navOpen ? "nav-open" : ""}`}>
    <${Rail} page=${route.page} /><div class="scrim" onClick=${() => ui.set({ navOpen: false })}></div>
    <div class="main"><${Topbar} />
      <main id="main" class="content" tabindex="-1"><${Boundary} k=${route.page}><${Page} route=${route} key=${route.page} /><//></main></div>
    <${Palette} /><${Appearance} /><${Account} /><${Shortcuts} /><${Overlays} /></div>`;
}

render(html`<${App} />`, document.getElementById("app"));
