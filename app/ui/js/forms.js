import { useState, useEffect } from "./lib.js";

// Borrador de formulario: se reinicia cuando cambian los datos de origen
export function useDraft(source) {
  const [v, setV] = useState(source);
  const key = JSON.stringify(source);
  useEffect(() => setV(source), [key]);
  const dirty = JSON.stringify(v) !== key;
  const bind = (k, conv = (x) => x) => ({ value: v[k] ?? "", onInput: (e) => setV((s) => ({ ...s, [k]: conv(e.target.value) })) });
  return { v, set: (k, x) => setV((s) => ({ ...s, [k]: x })), reset: () => setV(source), setAll: setV, dirty, bind };
}
export const isIp = (s) => /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(String(s).trim());
