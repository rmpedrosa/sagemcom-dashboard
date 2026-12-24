import { html, useState } from "../lib.js";
import { Icon } from "../icons.js";
import { Button, Field, Banner, PasswordInput } from "../ui.js";

// Pantalla de acceso. Si la cuenta aún no tiene contraseña, la primera vez se elige aquí (solo desde el propio PC).
export default function Entrar({ next }) {
  const [v, setV] = useState({ name: "", password: "", again: "", remember: false });
  const [mode, setMode] = useState("login"); // login | setup
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  const post = async (path, body) => {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { res, data: await res.json().catch(() => ({})) };
  };
  const submit = async (e) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      if (mode === "setup" && v.password !== v.again) { setErr("Las dos contraseñas no coinciden"); return; }
      const { res, data } = mode === "setup"
        ? await post("/api/auth/setup", { name: v.name, password: v.password })
        : await post("/api/auth/login", { name: v.name, password: v.password, remember: v.remember });
      if (res.ok) { location.assign(next && next.startsWith("/") && !next.startsWith("//") ? next : "/"); return; }
      if (res.status === 409 && data.needs_setup) { setMode("setup"); setV((s) => ({ ...s, password: "", again: "" })); return; }
      setErr(data.detail || `Error ${res.status}`);
    } catch { setErr("No se puede contactar con el panel."); } finally { setBusy(false); }
  };
  const setup = mode === "setup";
  return html`<main class="login" id="main">
    <form class="panel login-card" onSubmit=${submit}>
      <div class="login-brand"><${Icon} name="logo" size=${28} /><h1>${setup ? "Elige tu contraseña" : "Entrar al panel"}</h1></div>
      ${setup && html`<${Banner} tone="info">Es la primera vez que entra esta cuenta. Elige una contraseña nueva; si no cumple las reglas, te diré cuál falla.<//>`}
      <${Field} label="Usuario"><input class="input" name="username" autofocus autocomplete="username" autocapitalize="none" spellcheck="false" enterkeyhint="next" value=${v.name} onInput=${set("name")} disabled=${setup} /><//>
      <${Field} label=${setup ? "Contraseña nueva" : "Contraseña"}><${PasswordInput} class="input" name="password" spellcheck="false" enterkeyhint=${setup ? "next" : "go"} autocomplete=${setup ? "new-password" : "current-password"} value=${v.password} onInput=${set("password")} /><//>
      ${setup && html`<${Field} label="Repite la contraseña"><${PasswordInput} class="input" name="password-repeat" spellcheck="false" enterkeyhint="go" autocomplete="new-password" value=${v.again} onInput=${set("again")} /><//>`}
      ${!setup && html`<label class="check"><input type="checkbox" checked=${v.remember} onChange=${set("remember")} /> Recordarme en este dispositivo</label>`}
      ${err && html`<p class="err" role="alert">${err}</p>`}
      <${Button} kind="primary" type="submit" busy=${busy} disabled=${!v.name.trim() || !v.password}>${setup ? "Guardar y entrar" : "Entrar"}<//>
      ${setup && html`<${Button} type="button" onClick=${() => { setMode("login"); setErr(""); }}>Volver<//>`}
    </form></main>`;
}
