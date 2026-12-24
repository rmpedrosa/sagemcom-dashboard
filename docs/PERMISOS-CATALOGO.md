# Fase 0 — Catálogo de permisos (borrador)

Sacado de los ~115 endpoints reales (`/api/*`), no de los XPath sueltos: el panel nunca
deja que la UI hable XPath, siempre pasa por un endpoint, así que **el permiso se pone
en el endpoint**. Cada fila: acción · endpoints · ámbito posible · riesgo.

Ámbito: `T` = solo "todo", `G` = admite grupo/dispositivo, `Y` = "lo mío" (aparatos asignados al usuario).
Riesgo: 🟢 lectura sin datos sensibles · 🟡 escribe o ve datos personales · 🔴 puede cortar la red o exponerla.

## Dispositivos
| Acción | Endpoints | Ámbito | Riesgo |
|---|---|---|---|
| `dispositivos.ver` | GET `/api/hosts`, `/hosts/{uid}/schedule`, `/hosts/links`, `/api/status`, `/api/wifi/details` (mapa) | G, Y | 🟡 |
| `dispositivos.editar` | POST `/hosts/{uid}/name`, PUT `/hosts/{uid}/details`, POST `/hosts/{mac}/known`, PUT/DELETE `/hosts/links` | G, Y | 🟡 |
| `dispositivos.ip_fija` | POST/DELETE `/api/network/reservations` (+ `fixed_ip` en details) | G | 🟡 |
| `dispositivos.bloquear` | POST `/hosts/{uid}/block`, POST `/extras/groups/{n}/block` | G, Y | 🟡 |
| `dispositivos.horario` | PUT `/hosts/{uid}/schedule`, PUT `/extras/groups/{n}/schedule` | G, Y | 🟡 |
| `dispositivos.lote` | POST `/hosts/bulk`, import preview/apply | G (se valida cada MAC) | 🟡 |
| `dispositivos.exportar` | GET `/hosts/export.csv` | G | 🟡 |
| `grupos.ver` / `grupos.editar` | GET/PUT/DELETE `/extras/groups*` | T | 🟡 |
| `control_parental.editar` | horario y bloqueo (arriba) **+** filtrado NextDNS por dispositivo (pendiente) | G | 🟡 |

## Actividad e historial
| Acción | Endpoints | Ámbito | Riesgo |
|---|---|---|---|
| `actividad.ver_propia` | GET `/api/history`, `/api/events` filtrados a mis aparatos | Y | 🟢 |
| `actividad.ver_todo` | los mismos sin filtro, `/extras/report` | T | 🟡 |
| `dns.actividad` | GET `/api/dns/domains`, `/devices`, `/series`, `/overview` (dominios visitados) | T, **solo admin** | 🔴 privacidad |
| `dns.logs_borrar` | DELETE `/api/dns/logs` | T | 🔴 |

## DNS y filtrado (NextDNS)
| Acción | Endpoints | Ámbito | Riesgo |
|---|---|---|---|
| `dns.ver_config` | GET `/dns/settings`, `/lists/*`, `/rewrites`, `/access`, `/setup`, `/profiles`, `/health` | T | 🟢 |
| `dns.editar_ajustes` | PATCH `/dns/settings` | T | 🟡 |
| `dns.listas` | POST/PATCH/DELETE `/dns/lists/*` | T | 🟡 |
| `dns.reescrituras` | POST/DELETE `/dns/rewrites` | T | 🔴 (redirige nombres) |
| `dns.perfiles` | POST `/dns/profiles`, DELETE `/dns/profiles/{id}` (no deja borrar el perfil que usa el router) | T | 🔴 |
| `red.dns` | PUT `/api/network/dns` (DNS que reparte el router) | T | 🔴 |

## Wi-Fi
| Acción | Endpoints | Ámbito | Riesgo |
|---|---|---|---|
| `wifi.ver` | GET `/api/wifi`, `/wifi/advanced`, QR `/wifi/{alias}/qr.svg` (**incluye la clave**) | T | 🟡 |
| `wifi.encender_apagar` | POST `/api/wifi/{alias}` | T | 🟡 |
| `wifi.editar` | PATCH `/api/wifi/{alias}` (nombre, **clave**), PUT `/wifi/advanced/ap/*`, radio, bandsteering, schedule | T | 🔴 |
| `wifi.canal` | POST `/api/radios/{radio}/channel`, POST `scan/{radio}` | T | 🟡 |
| `wifi.filtro_mac` | PUT `/wifi/advanced/ap/{ssid}/macfilter` | T | 🔴 |
| `wifi.wps` | POST `/wifi/advanced/ap/{ssid}/wps` | T | 🔴 |
| `invitados.gestionar` | GET/POST/DELETE `/extras/guest` | T | 🟡 (buen candidato a delegar) |

## Conexión y red
| Acción | Endpoints | Ámbito | Riesgo |
|---|---|---|---|
| `red.ver` | GET `/api/network`, `/api/system`, `/api/parental` | T | 🟢 |
| `red.puertos` | POST/PUT/DELETE `/network/portforwards*`, PUT `/network/dmz` | T | 🔴 |
| `red.dhcp` | PUT `/network/dhcp` | T | 🔴 |
| `red.firewall_upnp` | PUT `/network/firewall`, `/network/upnp` | T | 🔴 |

## Teléfono y USB
| Acción | Endpoints | Ámbito | Riesgo |
|---|---|---|---|
| `telefono.ver` / `usb.ver` | GET `/api/phone`, `/api/usb` | T | 🟢 |
| `telefono.editar` | PUT `/phone/lines/{uid}`, DELETE `/phone/calls*` | T | 🟡 |
| `telefono.probar` | POST `/phone/ring-test` | T | 🟢 |
| `usb.editar` / `usb.expulsar` | PUT `/usb/smb`, `/usb/dlna`, POST `/usb/eject` | T | 🔴 (comparte ficheros) |

## Diagnóstico y mantenimiento
| Acción | Endpoints | Ámbito | Riesgo |
|---|---|---|---|
| `diagnostico.ejecutar` | POST `/api/ping`, `/maintenance/traceroute`, `/nslookup`, `/speedtest` | T | 🟢 |
| `diagnostico.ver` | GET `/maintenance`, `/maintenance/log` | T | 🟡 |
| `mantenimiento.config` | PUT `/maintenance/ntp`, `/dyndns`, `/remote-access`, `/syslog` | T | 🔴 |
| `mantenimiento.copia` | GET `/maintenance/backup` (contiene secretos) | T | 🔴 |
| `router.reiniciar` | POST `/api/reboot`, `/api/system/restart` | T | 🔴 |
| `router.contrasena` | POST `/maintenance/password` | T | 🔴 |
| `router.factory_reset` | POST `/maintenance/factory-reset` | T | 🔴 |

## Automatizaciones y avisos
| Acción | Endpoints | Ámbito | Riesgo |
|---|---|---|---|
| `auto.ver` / `auto.ejecutar` | GET `/api/automations*`, POST `/{id}/run` | T | 🟡 |
| `auto.editar` | PUT `/api/automations` (puede ejecutar acciones del router) | T | 🔴 |
| `avisos.ver` / `avisos.editar` / `avisos.probar` | `/api/notify*` | T | 🟡 |

## Interfaz y extras
| Acción | Endpoints | Ámbito | Riesgo |
|---|---|---|---|
| `ui.personalizar` | PUT/DELETE `/api/ui/*` (textos, tema) | T | 🟢 |
| `optimizar.usar` | POST `/api/optimize/{uid}` («Optimizar conexión», placebo; queda en la auditoría como «placebo») | Y | 🟢 |
| `perfil.propio` | cambiar mi contraseña, ver mis sesiones | — siempre | 🟢 |

## Solo administrador, sin delegar
- **`/api/xpath`, `/api/expert/*` (set/add/delete/danger):** leen y escriben **cualquier** XPath del router. Saltan todo el modelo de permisos y no admiten ámbito. Acción única `experto.xpath`, admin.
- `usuarios.admin`: crear/bloquear/restablecer usuarios, roles, auditoría.

## Plantillas de partida (según lo hablado)
- **Administrador (tú):** todo.
- **Tutor (tu padre):** `dispositivos.ver|horario|bloquear` + `control_parental.editar` con ámbito `grupo:hijos`; `invitados.gestionar` opcional.
- **Usuario básico (tu hermano):** `dispositivos.ver` y `actividad.ver_propia` en `Y`, `diagnostico.ejecutar`, `optimizar.usar`.
- Nadie salvo admin: `dns.actividad`, `experto.xpath`, 🔴 de red, mantenimiento y router.

## Añadido (20/12): comprobar dominio y solicitudes
**`dns.comprobar_dominio`** (ámbito `Y`/`G`/dispositivo). El usuario escribe un dominio; el panel dice si se resuelve o está bloqueado y **por qué** (qué lista, regla, categoría o servicio de NextDNS), sin mostrar historial de nadie. Backend: la API de NextDNS no tiene "explicar bloqueo" directo; se resuelve comparando el dominio con listas de bloqueo/permitidos, servicios y categorías activas del perfil (y, si hace falta, una consulta DNS de prueba). Respuesta limitada: `{estado, motivo, regla}`; sin IPs de otros ni fechas de visitas. Con límite de consultas por usuario.

**Solicitudes (tickets)** — permiso `solicitudes.crear` (todos) y `solicitudes.gestionar` (admin):
- Desde "comprobar dominio", si está bloqueado: botón **Solicitar desbloqueo** + mensaje opcional. También un "Pedir ayuda" genérico (ej. "no me va X").
- Tabla `requests(id, user, tipo, dominio, dispositivo, mensaje, estado, creada, resuelta_por, nota)`; estados: `pendiente`, `aprobada`, `rechazada`.
- Al crearse llega un **aviso a ti** por los canales de Avisos que ya existen (`/api/notify`), y aparece un contador en la barra superior y una pantalla "Solicitudes".
- **Aprobar** = un clic que añade el dominio a la lista de permitidos de NextDNS (si es de ese perfil/ámbito) y avisa al usuario; **Rechazar** con nota.
- **Decidido:** solo el administrador aprueba o rechaza. El tutor (padre) y el usuario básico solo solicitan y ven el estado de las suyas.
- Anti-abuso: máximo N solicitudes pendientes por usuario, sin duplicados del mismo dominio.
- Auditoría: quién pidió, quién aprobó, cuándo.

Fases: va en la fase 3 (cuando existan usuarios), pero el comprobador de dominio puede salir antes en modo admin.

## Cosas que decidir
1. **"Lo mío" — decidido:** cada aparato tiene un campo `owner` (Rodrigo, Lorenzo…); "lo mío" = aparatos cuyo propietario soy yo, y se ve en la lista filtrando por propietario. **Pendiente:** cómo se dan a tu padre permisos sobre aparatos que no son suyos (grupo normal, permiso por aparato o por propietario); se decide después.
2. **QR/clave Wi-Fi — decidido:** `wifi.ver` (estado de las redes) y `wifi.clave` (ver la contraseña y mostrar el QR) son permisos separados y delegables; el hermano puede tenerlos. **Cambiar** nombre o clave (`wifi.editar`) sigue siendo solo admin. La clave solo viaja en la respuesta si el usuario tiene `wifi.clave`; los demás reciben la red sin contraseña ni QR (el servidor la omite, no la UI).
3. **Ping/traceroute/nslookup — decidido:** `diagnostico.ejecutar` lo tiene el usuario básico (solo lectura, con límite de uso).
4. **Bloquear un dispositivo ajeno** nunca por ámbito `T` para el tutor; solo su grupo.
5. **Endpoints compuestos** (`/api/hosts` devuelve todo): se filtran en el servidor por ámbito, no solo en la UI.
