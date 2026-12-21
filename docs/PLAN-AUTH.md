# Plan: usuarios, permisos, login y HTTPS

Estado: **fases 1, 2 y 3 construidas** (§10, §13 y §14) (login, sesiones, puerta única, dos administradores; ver sección 10). Permisos finos, HTTPS y usuarios adicionales siguen sin programar. Decisiones de base en `IDEAS-PENDIENTES.md`
(usuarios locales, argon2, cookie firmada, sin servicios externos, sin passkeys, CA local).

## 1. Fases (cada una se puede usar sola)

| Fase | Qué entrega | Riesgo |
|---|---|---|
| 0 | Mapa de permisos: catálogo de acciones y de ámbitos | bajo |
| 1 | Login + sesión + puerta única (pantallas redirigen a `/entrar`, `/api/*` da 401). Un solo usuario admin | medio |
| 2 | Usuarios, roles y permisos con ámbito por grupo de dispositivos; comprobación en servidor | alto |
| 3 | Pantalla "Usuarios" (admin): crear, bloquear, forzar cambio de contraseña, cerrar sesiones, registro de auditoría | medio |
| 4 | HTTPS con CA local + abrir a la LAN | medio |

Orden recomendado: 0 → 1 → 4 (HTTPS antes de abrir a la LAN) → 2 → 3.
Mientras no esté la fase 4, el servidor sigue escuchando solo en `127.0.0.1`.

## 2. Modelo de datos (SQLite, la misma base del historial)

- `users(id, name, display_name, pw_hash, role_ids, disabled, must_change_pw, failed_count, locked_until, created_at, last_login)`
- `roles(id, name, builtin)` y `role_perms(role_id, action, scope)`
- `sessions(id_hash, user_id, created, last_seen, expires, ip, user_agent, revoked)` — en servidor, así bloquear a un usuario corta sus sesiones al instante.
- `audit(ts, user, action, target, ok, ip)`

Ámbito (`scope`): `*` (todo), `group:<nombre>` (los grupos ya existentes de `/api/extras/groups`) o `device:<mac>`.
Acciones: `dispositivos.ver`, `dispositivos.editar`, `dispositivos.bloquear`, `control_parental.editar`, `wifi.ver`, `wifi.editar`, `dns.ver`, `dns.editar`, `dns.historial`, `router.reiniciar`, `usuarios.admin`… (la lista final sale de la fase 0).

Regla: permiso = (acción, ámbito). Caso del padre: `control_parental.editar` con `group:hijos`.
Peligrosas (reiniciar, restaurar, cambiar contraseña Wi-Fi, usuarios) solo admin por defecto. Historial DNS solo admin por defecto.

## 3. Cómo se aplica en el backend

- Una dependencia FastAPI `require(accion, ambito=...)` por endpoint; **no** hay permisos solo en la UI.
- Middleware único: sin cookie válida → 401 en `/api/*`, 302 a `/entrar` en pantallas. Excepciones: `/entrar`, `/api/auth/*`, `/css`, `/fonts`, `/vendor`.
- Endpoints con ámbito variable (p. ej. `PUT /api/hosts/{uid}/details`): se resuelve la MAC → grupos y se comprueba contra los permisos del usuario. Acciones en lote: se valida cada elemento.
- Listados (dispositivos, actividad) se filtran a lo que el usuario puede ver.
- `GET /api/auth/me` devuelve usuario y permisos; la UI oculta lo que no puede usar (ayuda, no seguridad).
- Revisar los ~15 routers y asignar a cada endpoint su acción: es la parte larga de la fase 2. Test que falle si un endpoint nuevo no declara permiso.

## 4. Login

- Librería probada (hash, sesiones, cookies), no a mano. Candidatas: **FastAPI Users** o piezas sueltas (`argon2-cffi` + `itsdangerous`). Decidir en la fase 1 tras probar cuál encaja con SQLite síncrono y sin build; si FastAPI Users obliga a async/ORM, usar las piezas sueltas.
- Cookie `HttpOnly`, `SameSite=Lax`, `Secure` con HTTPS; sesión deslizante (p. ej. 12 h, "recuérdame" 30 días).
- Protección CSRF: `SameSite` + comprobar `Origin`/`Host` en métodos que escriben.
- Límite de intentos por usuario e IP, bloqueo temporal; mensaje de error único.
- Recuperación: `python -m app.auth reset-admin` en el PC. Administrador de emergencia local por si se pierde todo.
- Primer arranque: si no hay usuarios, el comando `create-admin` los crea (no hay registro abierto).

## 5. HTTPS

- Nombre local fijo (`panel.casa` o similar) resuelto por DNS local o reescritura de NextDNS; el PC con IP fija (reserva en el router).
- Certificado de CA propia: **Caddy** (CA interna, proxy inverso delante de uvicorn en 127.0.0.1) o **mkcert**. Decidir en la fase 4; Caddy renueva solo, mkcert es más simple.
- Instalar el certificado raíz en los dispositivos que usarán el panel (móvil, tablet, otros PC).
- Cortafuegos de Windows: solo red privada, solo el puerto HTTPS.
- Cabeceras: HSTS (tras probar), `X-Content-Type-Options`, CSP.

## 6. Interfaz

- Pantalla `/entrar` (usuario, contraseña, recordar), cambio de contraseña obligatorio.
- `/usuarios` (admin): lista, crear, roles, ámbitos por grupo, bloquear, forzar cambio, cerrar sesiones, restablecer. Selector de permisos tipo "token de GitHub": acción × ámbito.
- Menú de usuario en la barra superior; la UI esconde acciones sin permiso.
- Registro de auditoría visible en Mantenimiento.

## 7. Pruebas

- Matriz de tests: para cada rol, endpoints permitidos y denegados (incluidos los de ámbito por grupo y lotes).
- Tests de sesión: expirada, revocada, usuario bloqueado, cambio forzado.
- Test que recorre las rutas de FastAPI y exige que todas tengan permiso o estén en la lista pública.

## 8. Preguntas abiertas (para ti)

1. ¿Qué roles de partida? Propuesta: `admin`, `familia` (ve todo, edita lo suyo), `invitado de solo lectura`.
2. ¿Quién más lo va a usar y desde qué dispositivos? (define cuántos certificados instalar).
3. ¿Caddy o mkcert? Propongo Caddy salvo que no quieras otro programa en Windows.
4. ¿El padre debe ver la actividad DNS de los hijos? (por defecto: no).
5. ¿Nombre local del panel? (`panel.casa`, `router.casa`…).

## 9. Avisos (ntfy) con usuarios — reenfoque (propuesta, sin decidir)

Hoy: `app/notify.py` guarda **listas** (cada una = servidor + tema ntfy + token + horas de silencio) y,
dentro de cada lista, una **regla por categoría** (9 categorías: título, plantilla, prioridad, etiquetas,
filtro de aparatos). Todo es global, sin dueño. Se configura a mano en Avisos.

Reenfoque:
- **Separar destino de contenido.** Un *canal* = dónde llega (servidor, tema, token, silencio) y pertenece a un usuario. Los avisos son *suscripciones* del usuario a eventos, con su ámbito. Las plantillas, títulos y prioridades salen del código por defecto y solo se editan en "Avanzado".
- **Cada usuario gestiona sus avisos**, solo de lo que tiene permiso de ver (`avisos.propios`); el admin ve todos los canales. Un aviso nunca revela un aparato fuera del ámbito del usuario.
- **Categorías reducidas para el usuario normal**: aparato nuevo (de los suyos), solicitudes (resultado), Internet caído/recuperado. El resto (router, fibra, error, resumen) solo admin/tutor.
- **Nuevo evento `solicitud`** (nueva / aprobada / rechazada) dirigido a quien puede gestionarla o a quien la pidió.
- **Tema ntfy generado por el panel** (aleatorio, con token) para no usar temas adivinables; botón "mostrar QR" para suscribirse desde el móvil.
- **Privacidad**: los avisos al tutor y al hermano no mezclan temas; el tema del admin es distinto.
- **Migración**: las listas actuales pasan al admin como canal "Principal" sin perder reglas.
- Sin internet no hay avisos si se usa ntfy.sh; opción de servidor ntfy propio en la LAN (opcional).

**Decidido (20/12):** se sigue con `ntfy.sh` (servidor global), para que los avisos lleguen también fuera de casa. Contrapartida aceptada: sin Internet en casa no sale el aviso de "Internet caído" hasta que vuelve. Como el tema es público en el servidor, usar siempre tema aleatorio largo y, para los canales sensibles (admin), token de acceso. Un servidor propio queda como opción futura.

## 10. Fase 1 — hecho (20/12/2026)
- `app/auth.py`: usuarios en SQLite, hash `argon2-cffi`, sesiones en servidor (token opaco, solo se guarda su SHA-256), cookie `sid` `HttpOnly` + `SameSite=Lax` (+`Secure` con HTTPS), caducidad deslizante (12 h; 30 días con «Recordarme»).
- **Dos administradores independientes** desde el primer arranque: `rodrigo` y `admin` (emergencia), mismos permisos, sin contraseña. La primera vez que entra cada uno elige la suya (mín. 10 caracteres), **solo desde el propio PC (127.0.0.1)** para que nadie de la red pueda reclamar la cuenta.
- Puerta única (`auth.gate`, middleware): sin sesión, `/api/*` da 401 y las pantallas redirigen a `/entrar?next=…`. Públicos: `/entrar`, login/setup y los ficheros estáticos. Un test recorre **todas** las rutas `/api/*` y falla si alguna queda sin proteger.
- Defensas: bloqueo de cuenta tras 5 fallos (30 s, 60 s… hasta 15 min), límite por IP (20 fallos/10 min), mensaje de error único, comprobación de `Origin` en peticiones que escriben y de `Host` (anti DNS rebinding: solo localhost, IPs privadas y `ALLOWED_HOSTS`).
- Cambiar contraseña desde el menú de cuenta cierra el resto de sesiones. Bloquear o desactivar una cuenta corta su sesión al instante.
- Recuperación en el PC: `python -m app.auth list | set-password NOMBRE | unlock NOMBRE`.
- `AUTH_DISABLED=1` desactiva la puerta (solo para pruebas; los tests la usan por defecto y `tests/test_auth.py` la activa).
- Pendiente de esta fase: pantalla de administración de usuarios (fase 3), HTTPS (fase 4), permisos por acción (fase 2).

## 11. HTTPS — decidido (20/12/2026)
- **mkcert** (sin dominio comprado, sin Caddy). uvicorn sirve TLS directamente (`--ssl-certfile/--ssl-keyfile`), así no hay otro programa en Windows.
- **Nombre**: `router.internal` (propuesto; `.internal` está reservado para redes privadas; se evita `.local` por conflicto con mDNS). Se resuelve con una reescritura de NextDNS → IP fija del PC. Pendiente de confirmar el nombre.
- Pasos (fase 4): instalar mkcert → `mkcert -install` (crea la CA local) → `mkcert router.internal <IP-del-PC> localhost 127.0.0.1` → `iniciar.ps1` arranca con el certificado y escucha en la IP de la LAN en el puerto 443 (o 8443) → añadir `router.internal` a `ALLOWED_HOSTS` → cookie `Secure` y HSTS (esto último, tras probar).
- **Certificado raíz en cada aparato** (`rootCA.pem`, unos 5–6 aparatos): Windows/macOS (almacén de confianza), Android (instalar certificado de CA; el navegador lo acepta, algunas apps no), iPhone (instalar perfil y activar la confianza en Ajustes → Acerca de → Confianza de certificados). Se servirá desde una página `/ca` para descargar solo el `.pem` público.
- **Seguridad de la CA**: `rootCA-key.pem` **nunca** sale del PC ni se sube a Git (cualquiera con esa clave podría emitir certificados válidos para los aparatos que confían en ella). Añadir a `.gitignore` y cortar permisos.
- El certificado de mkcert caduca (≈2 años): aviso en el panel unos 30 días antes y comando para renovarlo.
- Antes de abrir a la LAN: IP fija para el PC (reserva en el router), Windows Firewall solo en red privada y solo el puerto elegido.

## 12. Modelo de permisos — decidido en lo esencial (20/12/2026)
Los permisos tienen que ser tan finos como haga falta. Por eso **grupo, propietario y aparato son solo formas de seleccionar aparatos, no el modelo**.

- **Concesión (grant)** = `{efecto: permitir|denegar, acciones: [...], objetivo, excepto}`.
  - `objetivo`: todo · propietario(s) · grupo(s) · aparato(s) concretos (se pueden mezclar).
  - `excepto`: aparatos, grupos o propietarios que se restan. Ejemplo: «todo Lorenzo **menos** la Play»; o solo «la Play y el móvil».
- Cada usuario tiene **su propia lista de concesiones**. Se calculan **al momento de la petición**, así un aparato nuevo con propietario Lorenzo entra solo en «todo Lorenzo».
- **Denegar gana a permitir.** Permite mezclar: «Lorenzo puede X; tu padre no», y a la inversa, por usuario y por acción.
- **Plantillas** (administrador, tutor, básico, o las tuyas): son un atajo que **copia** concesiones al usuario. Cambiar la plantilla después no modifica a los usuarios sin avisar; luego se retoca a mano usuario por usuario.
- Los aparatos «simulados» (placebo) son una marca más del objetivo: el servidor acepta la acción, la guarda y no la envía al router.
- **Vista «qué puede hacer»** en la ficha de cada usuario: matriz acciones × aparatos con el resultado final (permitido, denegado y por qué regla). Es la pieza que da confianza, porque con permisos muy finos es fácil equivocarse.
- Pruebas: matriz por usuario y acción con excepciones y denegaciones (denegar > permitir, aparato nuevo, aparato excluido, lote con un aparato no permitido → se rechaza entero).
- Fase 2 se construye sobre este modelo; la pantalla de Usuarios (fase 3) incluye el editor de concesiones y la vista «qué puede hacer».

**Nombre decidido (20/12):** `router.home`. Aviso: `.home` no está reservado oficialmente (ICANN no lo delegó por colisiones, pero no está garantizado como `.internal` o `.home.arpa`); es de uso muy común en redes de casa. El nombre vive en un solo sitio (variable `PANEL_HOST`, que también alimenta `ALLOWED_HOSTS`, el certificado de mkcert y la reescritura de NextDNS), así que cambiarlo después es barato. En la barra de direcciones hay que escribir `https://router.home` entero la primera vez (si no, el navegador lo busca en Google).

## 13. Fase 2 — hecho (20/12/2026)
- `app/perms.py`: catálogo de ~50 acciones, tabla única `RULES` (método + ruta → acción y ámbito) y concesiones permitir/denegar con objetivo (todo, propietarios, grupos, aparatos) y excepciones. **Denegar gana.** Lo que no está en la tabla solo lo usa un administrador. Un test falla si aparece una ruta `/api/*` sin regla.
- Aplicado en la puerta única (403 con el motivo); el listado de aparatos se filtra en el servidor; las rutas con `{uid}`/`{mac}` comprueban ese aparato; en la ficha solo se exige permiso para lo que cambia de verdad (IP fija, grupos, propietario). La clave Wi-Fi solo viaja con `wifi.clave`.
- **Propietario** por aparato (campo en la ficha, solo con `dispositivos.propietario`).
- `app/users.py` (solo admin): crear usuarios con contraseña provisional (**obliga a cambiarla** al entrar), editar, desactivar (corta la sesión al instante), restablecer contraseña, cerrar sesiones, borrar (siempre queda un administrador activo, no puedes desactivarte a ti), concesiones por usuario, plantillas `basico` y `tutor` (copian, no quedan enlazadas), vista **`/api/users/{n}/effective`** (acción × aparato y qué concesión decide) y registro de auditoría (`/api/users/audit/log`; también anota los permisos denegados).
- Interfaz: el menú solo muestra las pantallas permitidas, cambio de contraseña obligatorio en un diálogo que no se puede cerrar.
- **Limitaciones conocidas:** hay pantallas que piden varios datos a la vez (p. ej. Inicio) y con permisos mínimos mostrarán algún bloque en error en vez de ocultarlo; `/api/parental`, vínculos, lotes y exportar exigen permiso sobre **todos** los aparatos; el filtrado por aparato solo afecta a `/api/hosts` (historial de actividad por aparato queda para más adelante); el modo «aparato simulado» del padre aún no existe.
- Falta (fase 3): pantalla «Usuarios» con editor de concesiones y matriz «qué puede hacer», aviso al crear usuario, registro visible.

## 14. Fase 3 — pantalla «Usuarios» (hecho, 20/12/2026)
Modo de diseño: Panel (criterios de la skill `diseno-interfaces`: filas de 32/48 px, 13–14 px, sin sombras salvo capas flotantes, estados con icono + texto, esqueletos, etiquetas con tooltip, mayúscula solo al principio).
- `/usuarios`: lista (rol, estado, último acceso) con menú por fila, **Nuevo usuario** (contraseña provisional generada, plantilla de partida) y pestaña **Registro** (cambios y denegaciones).
- `/usuarios/{nombre}/permisos`: lista de concesiones (permite/deniega, acciones, sobre qué, excepciones) y editor con acciones agrupadas por zona y buscador, riesgo alto señalado, selector por propietario, grupo o aparato y «Excepto…»; plantillas que copian.
- `/usuarios/{nombre}/efectivo`: matriz aparato × acción y tabla general, con el permiso que decide cada celda.
- `/usuarios/{nombre}/cuenta`: nombre visible, rol, activar/desactivar, pedir cambio de contraseña, restablecer, cerrar sesiones, borrar.
- Revisión de lo nuevo: los diálogos largos ahora tienen scroll propio y botones fijos abajo (arreglo común a todos); las tablas anchas se desplazan en móvil sin desbordar la página; campos con `name`, sin corrector y con `enterkeyhint`.
- Solo visible para administradores (el menú lo oculta y la API lo exige).

## 15. Fase 4 — HTTPS (hecho, 21/12/2026)
- `app/serve.py` (`python -m app.serve`): HTTP local por defecto; con `PANEL_HTTPS=1` escucha en la red (0.0.0.0) con TLS, puerto 443 (`PANEL_PORT`). Si faltan los certificados no arranca (no cae a HTTP en la red). `iniciar.ps1` y `detener.ps1` le preguntan la URL y el puerto (`--url`, `--port`); el reinicio desde la web usa el mismo puerto.
- `PANEL_HOST` (por defecto nada; `router.home` lo pone el script) se acepta como `Host` además de localhost e IPs privadas.
- `/ca` y `/ca/rootCA.pem`: páginas públicas con el certificado raíz **público** y cómo instalarlo. Un test comprueba que no sale la clave.
- `scripts/https-setup.ps1`: instala mkcert, emite el certificado (nombre + IP del PC + localhost) en `data/certs` (ignorado por Git), escribe `.env` y, con `-Firewall`, abre el puerto solo en redes privadas.
- Cookie `Secure` ya se activa sola con HTTPS. **Sin hacer:** HSTS (tras probar), aviso de caducidad del certificado, y la reescritura `router.home` en NextDNS es manual.
- **Sin probar en Windows**: los scripts de PowerShell no se han podido ejecutar aquí; el servidor con TLS sí se probó con un certificado de prueba (nombre, `Host` ajeno rechazado, `/ca`).
