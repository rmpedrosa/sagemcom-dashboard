# Retomar el proyecto (guía para otro sistema de inferencia)

Estado a fecha de la última sesión. Rama de trabajo: `claude/affectionate-mendel-1chcut`.
Lee esto primero; los demás documentos están enlazados al final.

## 1. Qué es

Panel local (FastAPI) para el router Sagemcom F@st 5657 (MásMóvil/Yoigo) con una UI nueva
(Preact + htm, sin paso de compilación) que une el router y NextDNS. El dueño, Rodrigo, habla
español: responde siempre en español. Se comunica por llamada de voz y mensajes escritos.

## 2. Reglas de trabajo (no negociables)

- Commits y push: `git push -u origin claude/affectionate-mendel-1chcut`. No empujar a otra rama.
- Los commits terminan con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; sin nombres de modelo en ningún otro sitio.
- **No crear PR** salvo que lo pida.
- Privacidad: no poner correo ni datos personales en peticiones externas; no mostrar claves ni secretos.
- Parar solo los procesos que arranques tú (el servidor mock, por su pid).
- Para decisiones de diseño dudosas, la skill `llm-council`. Para cualquier UI, la skill `diseno-interfaces` (modo **Panel**): OKLCH, un solo acento verdeazulado, sin sombras salvo capas flotantes, texto 13/14 px, filas de 32 px, estados con icono + texto, esqueletos de carga, tooltip/`aria-label` en botones de solo icono, frases en minúscula inicial tras la primera palabra (sentence case), sin emojis como iconos, respetar `prefers-reduced-motion`.
- No construir cosas de login/permisos nuevas sin que él lo pida; apuntar ideas en `docs/IDEAS-PENDIENTES.md`.
- Estilo de código: cambios mínimos y quirúrgicos, nada especulativo.

## 3. Cómo ejecutar y probar

```bash
python -m venv .venv && .venv/bin/pip install -r requirements.txt   # Windows: .venv\Scripts
# Servidor falso (sin router) para desarrollar:
SAGEMCOM_MOCK=1 DB_PATH=/tmp/x/hist.sqlite3 AUTOMATIONS_FILE=/tmp/x/auto.json ENV_FILE=/dev/null \
  .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8765
.venv/bin/python -m pytest          # los tests ponen AUTH_DISABLED=1 (tests/conftest.py)
```

- Windows de Rodrigo: `iniciar.ps1` (uvicorn solo en 127.0.0.1), `detener.ps1`, `crear-accesos.ps1`.
- Para reiniciar usuarios en desarrollo: borrar el `hist.sqlite3` del mock.
- Test que ya fallaba antes de mis cambios en este sandbox (APScheduler, zona horaria):
  `tests/test_devices_wifi.py::test_temporary_block_restores_previous_schedule`. Resto: 114 pasan.
- Variables de entorno: `SAGEMCOM_HOST/USER/PASS/SCHEME`, `SAGEMCOM_MOCK`, `COLLECT_INTERVAL`, `CACHE_TTL`,
  `DB_PATH`, `AUTOMATIONS_FILE`, `ENV_FILE`, `NEXTDNS_API_KEY`, `NEXTDNS_PROFILE`, `AUTH_DISABLED`, `ALLOWED_HOSTS`.
  Van en `.env` (ignorado por git). Nunca mostrar sus valores.

## 4. Mapa del código

- `app/main.py`: app FastAPI, middleware `auth.gate`, rutas, `spa()` (la ruta comodín sirve `index.html`).
- `app/auth.py`: usuarios locales, sesiones en servidor (cookie `sid`, token opaco con hash SHA-256 en BD),
  argon2, bloqueos, comprobación de Origin y Host, CLI `python -m app.auth list | set-password NOMBRE | unlock NOMBRE`.
- `app/perms.py`: catálogo de acciones `ACTIONS`, tabla de rutas `_R` (método + patrón → acción + ámbito),
  concesiones (`allow`/`deny`, la denegación gana), propietario por aparato, auditoría, plantillas `basico` y `tutor`.
  **Toda ruta `/api/*` nueva debe añadirse a `_R`; las no mapeadas son solo para admin y hay un test que lo comprueba.**
- `app/users.py`: API de administración de usuarios (`/api/users`, solo admin).
- `app/dns.py` + `nextdns/client.py`: NextDNS (`/api/dns/*`, 404 sin `NEXTDNS_API_KEY`).
- `app/history.py` (SQLite), `hosts_table.py`, `devices.py`, `wifi.py`, `wifi_advanced.py`, `network.py`,
  `maintenance.py`, `notify.py` (ntfy), `extras.py`, `automations.py`, `expert.py`, `phone_usb.py`, `system.py`, `router.py`.
- `sagemcom/client.py` y `sagemcom/mock.py`: cliente del router y su simulación.
- `app/ui/`: UI nueva. `js/main.js`, `shell.js`, `nav.js`, `api.js`, `auth.js`, `store.js`, `ui.js`, `dns-demo.js`,
  `pages/*.js` (una por pantalla, incluidas `entrar.js` y `usuarios.js`), `css/`, `vendor/` (módulos ES vendorizados).
  Rutas limpias con History API (`/dispositivos`, `/usuarios/lorenzo/permisos`).
- `app/static/` y `ui_custom.py`: UI antigua en `/legacy/`, por retirar.
- `scripts/`: `nextdns_probe.py` y `router_restore_probe.py` (ambos de solo lectura, los ejecuta el usuario en casa).

## 5. Modelo de acceso (resumen)

- Usuarios sembrados: `rodrigo` y `admin` (emergencia), rol admin, **sin contraseña**. La primera se elige con
  `POST /api/auth/setup` solo desde loopback (mín. 10 caracteres); la pantalla `/entrar` lo gestiona.
- Sesión: 12 h deslizantes, o 30 días con "recordarme". Bloqueo tras 5 fallos (30 s, se duplica hasta 15 min) y límite por IP.
- Rutas públicas: `/entrar`, `/api/auth/login`, `/api/auth/setup` y estáticos. Sin sesión: 401 en `/api/*`, 302 a `/entrar?next=` en páginas.
- `must_change`: bloquea la API con 403 hasta cambiar la clave.
- Permisos por acción y por aparato; roles: admin, tutor (padre), básico (hermano Lorenzo). Detalle en `PLAN-AUTH.md` §12 y `PERMISOS-CATALOGO.md`.
- El front solo oculta; el servidor es quien manda. Las claves Wi-Fi se eliminan de las respuestas sin `wifi.clave`.

## 6. Decisiones tomadas

- Login local, sin Google ni servicios externos ni passkeys.
- HTTPS con **mkcert**, uvicorn sirve TLS directamente, nombre `router.home` (`PANEL_HOST`). `rootCA-key.pem` jamás sale del PC ni va a Git.
- Avisos con ntfy.sh global (funciona fuera de casa), temas largos y aleatorios.
- La actividad DNS por dominio es solo admin. Solo el admin aprueba desbloqueos; los demás solicitan.
- Wi-Fi: `wifi.ver`, `wifi.clave` (ver clave y QR) y `wifi.editar` (solo admin).
- El básico puede usar diagnósticos (ping, traceroute, nslookup, speedtest).
- "Aparatos simulados" para el padre y "Optimizar conexión": placebo, nunca se envía al router.
- El PC no está siempre encendido: usar solo datos del router y de NextDNS; lo que recoge el panel es opcional (`DEPENDENCIA-DEL-PC.md`).
- Aviso "intruso" eliminado (no tenía sentido).

## 7. Estado por fases

Hecho: rediseño completo de la UI (12 pantallas + Usuarios), rutas limpias, backend y demo de NextDNS,
login (fase 1), permisos por acción y propietario (fase 2), pantalla de Usuarios (fase 3), exportar copia del router.

Pendiente, por orden sugerido:
1. **Importar/restaurar copia del router**: no implementado. Esperar a que el usuario ejecute en casa
   `python scripts/router_restore_probe.py > restaurar.txt` y pegue el resultado. Cautelas: copia automática previa,
   validar el archivo, confirmación escribiendo una frase, desactivado por defecto hasta probarlo (probable `/cgi/upload` multipart, sin verificar).
2. **HTTPS (fase 4)**: mkcert, `router.home`, `ALLOWED_HOSTS`, cookie `Secure`/HSTS, página `/ca`, `.gitignore` de la clave raíz, aviso de caducidad. El usuario debe instalar mkcert, fijar IP al PC, reescritura DNS en NextDNS, firewall de Windows (solo red privada) e instalar el certificado raíz en cada dispositivo.
3. "Comprobar dominio" + solicitudes/tickets con aviso ntfy; avisos por usuario y canal.
4. Aparatos simulados del padre; placebo "Optimizar conexión"; método de permisos del padre sobre los aparatos de Lorenzo (grupo/aparato/propietario, abierto).
5. Actividad desde el historial de NextDNS; recuperación de automatizaciones perdidas y evento "el panel estuvo apagado"; ocultar bloques de Inicio con permisos mínimos; historial filtrado por aparato; parental/enlaces/masivo/exportar hoy exigen ámbito "todos los aparatos".
6. De `ESTADO-UI.md`: probar NextDNS con la cuenta real (`scripts/nextdns_probe.py`, clave en `.env`), flujo SSE de DNS, UI de grupos, escaneo/filtro MAC/horarios Wi-Fi, escenas, tests de frontend y revisión de accesibilidad, retirar `app/static/`.
7. Verificar en el router real si acepta IP fijas fuera del rango DHCP.

## 8. Cosas que solo puede hacer el usuario (en casa)

- Elegir la primera contraseña de `rodrigo` y de `admin` desde el propio PC (127.0.0.1).
- Crear usuarios (padre, Lorenzo) y asignar propietarios a los aparatos.
- Ejecutar las dos sondas de solo lectura y pegar la salida.
- Poner `NEXTDNS_API_KEY` y `NEXTDNS_PROFILE` en `.env`.

## 9. Verificación hecha

Playwright en 1440 y 390 px: login/setup/logout, cambio forzado de clave, menú filtrado para usuario básico,
pantallas de Usuarios (lista, nuevo, permisos con excepciones, vista efectiva, cuenta, registro). Consola limpia salvo 401/403/404/409 esperados.
Lo no probado contra el router real: todo lo que toca al router de verdad y toda la integración NextDNS.

## 10. Otros documentos

`PLAN-UI.md` (diseño y pantallas) · `ESTADO-UI.md` (estado y pendientes de UI) · `PLAN-AUTH.md` (auth, HTTPS, permisos, fases)
· `PERMISOS-CATALOGO.md` (acciones derivadas de los endpoints) · `IDEAS-PENDIENTES.md` · `DEPENDENCIA-DEL-PC.md`.
