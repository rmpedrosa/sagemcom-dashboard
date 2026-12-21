import { useApi } from "./api.js";

// Quién soy y qué puedo hacer. `can(accion)` es solo una ayuda para esconder lo que no se puede usar:
// quien manda es el servidor, que rechaza lo demás con un 403.
export function useMe() {
  const res = useApi("/api/auth/me");
  const d = res.data;
  const can = (action) => !d || d.all === true || d.user?.role === "admin" || !!d.can?.[action];
  return { me: d?.user || null, can, ready: !!d };
}
