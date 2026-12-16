# Plan de rediseño de la interfaz

Rehacer **toda la UI desde cero** (menús, estructura, componentes, estilos y JS del frontend) y dejar **el backend intacto**: la API `/api/*`, el cliente `sagemcom/`, la base SQLite, las automatizaciones y los tests no se tocan.

- **Modo de diseño:** Panel (Operate): la persona trabaja, consulta y vuelve cada día. Dirige Impeccable (`SKILL.md` + `reference/mode-operate.md`). Se consultan por partes las reglas de panel de la skill propia (estilo Linear), `interface-design` y la lista de Vercel.
- **Qué se descarta:** `app/static/*` entero (7 pestañas, `index.html` de 624 líneas, `app.js` de 1.027, `ui_edit.js`…). Se usa solo como inventario de funciones, no como estructura.
- **Qué se conserva:** todas las funciones (tabla de paridad en la sección 5) y las reglas del firmware que ya sabe el README.

---

## 0. Supuestos (en lugar de la ronda de preguntas)

La skill pide una ronda de preguntas. Como el encargo es un plan, he deducido las respuestas; corrígelas si alguna es falsa, porque cambian el diseño.

| Pregunta | Supuesto |
|---|---|
| Material real | La API real y el router simulado (`SAGEMCOM_MOCK=1`) dan datos de verdad en todas las pantallas. No hay capturas de marca ni logos: no se inventa ninguno. |
| Quién y para qué | Rodrigo, único usuario, en el ordenador de casa (Windows, servidor en `127.0.0.1`). Viene a: ver si Internet va, ver quién está conectado, bloquear o dar Internet a un aparato, tocar la Wi‑Fi y, rara vez, configurar el router. |
| Tarea principal | «¿Está todo bien y quién está conectado?» en menos de 3 segundos; después, actuar sobre un dispositivo en dos clics. |
| Marca | Ninguna. Se elige una dirección nueva (sección 2). Sin violeta. |
| Pantalla estrecha | Se diseña y se prueba a 390 px, pero es secundario: el uso real es de escritorio. |
| Web pública | No. Las listas de «Legal» y «Web pública» no aplican; sí las de «Producción» (errores, estados) y las reglas de accesibilidad. |

**Restricción del router que condiciona la UI:** el servidor web del F5657 es lento (leer los hosts cuesta ~10 s). La interfaz nunca puede quedarse esperando: todo se pinta con lo último conocido y se refresca debajo (stale‑while‑revalidate), con esqueletos con la forma final.

---

## 1. Decisiones técnicas

### 1.1 Stack del frontend (propuesta, a confirmar)

| Opción | Pros | Contras |
|---|---|---|
| **A. Preact + htm + signals, vendorizados, módulos ES nativos, sin build** (recomendada) | Sin Node en tu Windows; `iniciar.ps1` no cambia; componentes de verdad (la causa del `app.js` enredado era el DOM a mano); ~10 KB; todo se sirve desde FastAPI | Sin JSX ni tipos; hay que vendorizar 3 archivos |
| B. JS sin framework | Cero dependencias | Repite el problema actual en 30 vistas con formularios |
| C. Vite + Svelte/React | Mejor tooling | Obliga a Node y a un paso de build en un proyecto que hoy arranca con un clic |

Se va con **A**. Los archivos de `vendor/` se descargan una vez desde el registro de npm y se versionan (herramienta local: nada de CDN en runtime).

### 1.2 Dónde vive y cómo se cambia

- La UI nueva se construye en `app/ui/` (carpeta nueva). La vieja `app/static/` sigue sirviéndose hasta el corte.
- Único cambio de backend, al final (fase 7): en `app/main.py` la carpeta de `StaticFiles` y la ruta `/` pasan a `app/ui/`. Durante el desarrollo se sirve en paralelo en `/next/` con un `app.mount` temporal, o con un servidor estático aparte contra el mismo backend.
- **Decisión pendiente: el «modo edición»** (`ui_edit.js`, `ui_custom.py`, `/api/ui/*`). Envuelve cada texto del DOM en `<span>` y pisa tokens CSS; es incompatible con una UI por componentes. Propuesta: no portarlo. Se reemplaza por un panel «Apariencia» pequeño (claro / oscuro / auto y densidad cómoda / compacta) guardado en `localStorage`. El backend de `/api/ui/*` queda sin uso (no se borra, para no tocar el backend ni sus tests) y `render_index()` deja de usarse.

### 1.3 Estructura de carpetas

```
app/ui/
  index.html                 Esqueleto mínimo + importmap + <script type=module>
  vendor/                    preact, htm, @preact/signals (versionados)
  css/
    tokens.css               Color OKLCH, tipografía, espacios, radios, duraciones
    base.css                 Reset, selección, caret, scrollbar, foco, tabular-nums
    layout.css               Shell, rejilla de página, responsive
    components.css           Un bloque por componente (o css por componente)
  fonts/                     Autohospedadas (font-fetch), sin CDN
  js/
    main.js                  Arranque: monta el shell, router, polling
    router.js                Rutas por hash (#/dispositivos/aa:bb:…), guardas, scroll
    api.js                   fetch + errores + X-Router-Verified + caché SWR
    store.js                 Signals: status, hosts, wifi, history, eventos, ajustes de UI
    format.js                bps, uptime, fechas, dBm, MAC, IP (con tests)
    keys.js                  Atajos globales y paleta de comandos
    icons.js                 Un solo juego de iconos SVG (16 px, trazo único)
    components/              Base: Button, Switch, Field, Select, Table, Tabs, Drawer, Dialog,
                             Toast, Skeleton, EmptyState, ErrorState, Badge, Tooltip, Kbd…
    domain/                  DeviceTable, DeviceInspector, ScheduleGrid, TrafficChart, FibreChart,
                             PathStrip, GroupPicker, PortTable, QrCode, XpathBrowser…
    pages/                   inicio, dispositivos, informes, wifi, red, telefono, usb,
                             avisos, tareas, diagnostico, sistema
  tests/                     Pruebas de format.js, api.js y store.js (node --test, sin build)
```

---

## 2. Dirección visual (Impeccable: «el mundo presta cuatro cosas»)

En Operate, el mundo visual solo presta **tipografía, paleta, densidad y un gesto propio**. Nunca presta la organización de la página, la navegación ni los controles: esos son los estándar (rail lateral, tablas con cabeceras ordenables, tabs, switches, selects).

### 2.1 Escena de uso → claro u oscuro

Escritorio, de día y de noche, en casa. No se elige por categoría: **auto** según el sistema, ambos temas diseñados desde el principio con los mismos tokens, y selector manual en Apariencia.

### 2.2 Candidato principal: «Recorrido de la señal»

- **Gesto propio (uno solo):** el estado de la conexión dibujado como una **línea de recorrido** de izquierda a derecha: `Fibra (ONT)` → `Router` → `Wi‑Fi 2,4 GHz` / `Wi‑Fi 5 GHz` → `N dispositivos`. Cada nodo muestra su dato real (potencia óptica en dBm, IP pública, clientes por banda) y su estado con **icono + texto**. Si algo cae, el tramo roto se marca y el texto dice dónde y desde cuándo («Sin Internet desde las 14:32: el router no ve la fibra»). Cada nodo es un enlace a su página.
- **Paleta:** un único color con croma, el acento, en torno a tono 200 (azul‑verdoso, lejos del violeta y del verde ácido). Neutros con ese mismo tono y croma 0,006–0,012. Rojo y ámbar solo como colores de estado, siempre con texto.
- **Tipografía:** se decide en la fase 1 con `impeccable font-fetch`. Preselección a probar: *IBM Plex Sans* (con *Plex Mono* **solo** para MAC, IP y xpaths), *Instrument Sans*, *Schibsted Grotesk*. Se evitan Inter, Roboto, Open Sans, Poppins, Montserrat, DM Sans y system-ui. Cifras tabulares siempre.
- **Densidad:** filas de 32 px, texto de 13 px en tablas y etiquetas, 14 px en lectura y formularios.

Alternativas para los otros dos comps (cambian la **organización**, no el mundo): ver 2.5.

### 2.3 Tokens (OKLCH, un único tono de marca)

```css
/* Oscuro (si el sistema es oscuro o se fuerza) */
--h: 200;
--bg:      oklch(18% 0.012 var(--h));
--panel:   oklch(22% 0.012 var(--h));   /* +4 */
--raised:  oklch(26% 0.012 var(--h));   /* +4: menús, hover de fila */
--text:    oklch(95% 0.006 var(--h));
--muted:   oklch(72% 0.012 var(--h));
--border:  oklch(100% 0 0 / 0.08);
--accent:  oklch(62% 0.12 var(--h));    /* se ajusta con el validador de contraste */

/* Claro */
--bg:      oklch(97% 0.008 var(--h));
--panel:   oklch(93% 0.008 var(--h));   /* −4 */
--text:    oklch(18% 0.012 var(--h));
```

- Nunca blanco ni negro puro; contraste texto/fondo ≥ 4,5:1 (objetivo ~16:1), también del texto sobre el acento.
- Estados (`--ok`, `--warn`, `--bad`) en OKLCH con L fijada para pasar 4,5:1 sobre cada capa; siempre acompañados de icono y texto.
- Se comprueba que cada color cabe en sRGB; si no, baja el croma, no la L.
- **Espacios** en múltiplos de 4; radios concéntricos; escala de texto 1,2 (13 / 14 / 17 / 20 / 24); pesos 400–600; interletraje 0 por debajo de 18 px.
- **Profundidad sin sombras:** borde de 1 px y tonos de fondo. Solo las capas flotantes (menús, paleta, diálogos) llevan sombra de dos capas con desplazamiento.
- **Movimiento:** hover ≤ 80–150 ms (cambio de fondo, nada se mueve), menús ≤ 200 ms, diálogos ≤ 300 ms, salidas al 60–75 % de la entrada, `prefers-reduced-motion` respetado, sin rebotes. A lo sumo **una** animación de entrada por página.

### 2.4 Cosas que NO se hacen (suelo de calidad de Impeccable + tabla de conflictos)

Fila de tarjetas iguales como estructura; tarjetas dentro de tarjetas; número gigante con etiqueta pequeña («hero metric»); etiquetas sobre los títulos; barra de color en el borde de una tarjeta; degradados o texto con degradado; emojis o glifos Unicode como iconos (el actual «✎», «⋯», «✓»); mayúsculas espaciadas; sparklines como relleno (las gráficas llevan ejes y datos reales); modales para tareas que no los necesitan (la ficha de dispositivo es un panel lateral, no un modal); spinners (esqueletos, salvo dentro del botón que envía); `transition: all`; zoom bloqueado.

### 2.5 Tres comps (fase 1) con organización distinta

Cada comp es la pantalla de **Inicio** y la de **Dispositivos** con datos reales y un estado a ver (p. ej. «fibra con −27,8 dBm» y «filtro sin resultados»), a 1440 px y 390 px.

| Comp | Navegación | Qué lidera | Dónde vive el recorrido |
|---|---|---|---|
| 1 | Rail lateral fijo de 220 px, agrupado | El recorrido a todo el ancho, debajo la tabla de «Conectados ahora» | Cabecera de Inicio |
| 2 | Barra superior + paleta de comandos (Ctrl+K) como vía principal | Tabla de dispositivos como pantalla de inicio | Franja fina permanente bajo la barra |
| 3 | Rail de iconos de 48 px que se expande + panel derecho de contexto | Dos columnas: estado a la izquierda, eventos y alertas a la derecha | Columna izquierda, vertical |

Se elige uno con Rodrigo; el elegido y su DESIGN.md quedan fijados antes de escribir componentes.

---

## 3. Arquitectura de la información

Hoy hay 7 pestañas que mezclan trabajos distintos (p. ej. «Herramientas» tiene 10 paneles y «Red y seguridad» otros 6). Se reorganiza **por lo que la persona quiere hacer**, no por cómo está el firmware:

```
ESTADO
  Inicio              Recorrido, tráfico ahora, conectados ahora, últimos eventos
  Dispositivos        Tabla (la pantalla más usada), grupos como vista, ficha en panel lateral
  Informes            Tráfico histórico, consumo por día, caídas, picos, aparatos nuevos, señal de la fibra

CONFIGURAR
  Wi‑Fi               Redes, invitados temporal, canales y radios, seguridad, redes vecinas
  Red                 Puertos, IPs fijas, DMZ, DHCP y DNS, firewall y UPnP
  Teléfono            Línea VoIP, prueba de timbre, registro de llamadas
  USB y compartir     USB, SMB, DLNA, expulsar

AUTOMATIZAR
  Avisos              Listas ntfy, reglas por categoría, filtros, horas de silencio, prueba
  Tareas              Automatizaciones con cron, ejecutar ahora, historial de la última ejecución

SISTEMA
  Diagnóstico         Ping, traceroute, nslookup, test de velocidad, registro del router
  Mantenimiento       Hora (NTP), DNS dinámico, acceso remoto, syslog, copia de seguridad,
                      contraseña, reiniciar el router, restablecer de fábrica, dashboard
  Experto             Explorador de xpaths con lectura y escritura (modo experto)
```

**11 destinos** en 4 grupos; el rail muestra los 4 títulos de grupo. Cambios respecto a hoy:

- *Resumen* se parte en **Inicio** (qué pasa ahora) e **Informes** (qué ha pasado).
- *Teléfono y USB* se separa en dos destinos: eran dos trabajos distintos.
- *Automatizaciones* se separa en **Avisos** y **Tareas**: hoy comparten pestaña y son modelos distintos (ntfy vs cron).
- *Herramientas* se parte en **Diagnóstico**, **Mantenimiento** y **Experto**: las acciones peligrosas salen de la pantalla donde se ejecuta un ping.
- Los **grupos** dejan de ser un panel suelto al final de Dispositivos: son un filtro/vista de primer nivel de la tabla y se gestionan desde la paleta de comandos y desde el menú de la tabla.

### Navegación transversal

- **Barra superior fina (40 px):** a la izquierda el nombre del router y el modelo; en el centro nada; a la derecha el estado de conexión con el router («Conectado · 192.168.1.1 · actualizado hace 8 s»), el indicador *Simulado* si `mock`, el botón de la paleta (`Ctrl+K`) y Apariencia. Sin título gigante.
- **Paleta de comandos (`Ctrl+K`):** buscar dispositivos (sin tildes, varias palabras, igual que hoy), ir a cualquier página y lanzar acciones («Bloquear *iPhone de Ana* 30 min», «Wi‑Fi invitados: encender 2 h», «Ejecutar automatización…»). Cada acción de la UI muestra su atajo.
- **Atajos:** `G` y luego letra para ir (`G I` inicio, `G D` dispositivos, `G W` Wi‑Fi…), `/` enfoca el buscador de la página, `Esc` cierra paneles, `?` abre la hoja de atajos.
- **Rutas con hash:** `#/dispositivos`, `#/dispositivos/<mac>` (abre la ficha), `#/wifi/invitados`, `#/sistema/mantenimiento`. Se pueden enlazar, el botón atrás funciona y el scroll se restaura.

---

## 4. Reglas de interacción (se aplican a todas las páginas)

### 4.1 Tres estados por cada llamada

Cada dato asíncrono diseña **cargando → error (con reintentar) → vacío**, nunca solo el caso feliz.

- **Cargando:** esqueleto con la forma final; retardo de 150–300 ms antes de mostrarlo y 300–500 ms de mínimo visible. Con datos previos en caché se pintan ya y se refrescan debajo (aviso discreto «actualizando…», sin saltos).
- **Error:** mensaje que nombra el problema y la recuperación («El router no responde. Reintentando en 30 s» + botón *Reintentar*). Los 502/504 del backend traen `detail` en español: se muestra tal cual. Un componente roto no deja la pantalla en blanco (error boundary por página).
- **Vacío:** dice por qué (sin dispositivos, filtro sin resultados + «Quitar filtros») y qué hacer.

### 4.2 Escribir en el router (lo más delicado)

El backend relee y compara tras cada escritura (cabecera `X-Router-Verified`). La UI lo usa:

1. El control pasa a estado *guardando* (conservando su texto, spinner solo dentro del botón).
2. Si la respuesta lleva `X-Router-Verified > 0`, se muestra «Comprobado en el router» junto al control (icono + texto, desaparece solo).
3. Si falla, el control **vuelve al valor anterior**, el error queda visible en línea (no solo un toast) y **no se pierde lo escrito** en formularios.
4. **Actualización optimista** solo en acciones casi siempre correctas y baratas (marcar «conocido», cambiar tipo/notas locales, encender/apagar una Wi‑Fi). En bloqueos y cambios de red se espera a la confirmación.

### 4.3 Niveles de riesgo y confirmación

| Nivel | Ejemplos | Patrón |
|---|---|---|
| Lectura / local | Filtros, ordenar, notas, grupos | Sin confirmación |
| Reversible | Encender una Wi‑Fi, bloquear un aparato con minutos | Aplica y ofrece **Deshacer** durante 8 s |
| Puede cortar tu conexión | Apagar la Wi‑Fi por la que estás, cambiar DHCP/DNS/firewall, DMZ, acceso remoto | Aviso en línea explicando el efecto + botón de confirmar con el nombre de la acción |
| Destructivo | Reiniciar, cambiar la contraseña del router, restablecer de fábrica | Diálogo; en restablecer de fábrica hay que **escribir** el nombre del router |

Los diálogos modales se reservan para este último nivel. Todo lo demás son paneles laterales, filas expandibles o formularios en la propia página.

### 4.4 Datos y sondeo

- Una sola capa `api.js` con `Promise.all` para lecturas independientes; deduplica peticiones en vuelo; guarda cada recurso con marca de tiempo.
- **Frecuencias** (respetando que el backend ya cachea y que el router es lento): `status` cada 10 s, `hosts` cada 30–50 s, `history/events` cada 60 s. **Se pausa todo con la pestaña oculta** y se refresca al volver.
- Tras una escritura, se invalida solo el recurso afectado.
- Los timeouts y reintentos de red viven en `api.js`, no en cada página.

### 4.5 Formularios

- Interruptores de efecto inmediato (Wi‑Fi encendida, UPnP) vs. formularios con **barra de cambios** («3 cambios sin guardar · Guardar · Descartar») para varios campos relacionados.
- Etiquetas a la izquierda, números a la derecha y en cifras tabulares; ayuda en pantalla antes que en tooltip; campos a 16 px en móvil; ≥ 44 px de zona de toque.
- Hasta 4 opciones: botones de radio visibles; 5 o más: desplegable.
- Validación en el campo, con el mensaje de error asociado por `aria-describedby`; se conserva lo escrito si falla el envío.
- Contraseñas con mostrar/ocultar, y nunca en la URL ni en el historial del navegador.

### 4.6 Accesibilidad y robustez (prioridad 2, por encima del estilo)

Contraste 4,5:1; todo operable con teclado y foco siempre visible (`:focus-visible`); orden de tabulación lógico; tablas con `<th scope>` y `aria-sort`; `aria-live="polite"` en toasts y en resultados de acciones; botones de solo icono con `aria-label` y tooltip (800–1000 ms al ratón, 0 con foco, sin retardo entre vecinos); estados nunca solo con color; `prefers-reduced-motion`; zoom nunca bloqueado; `color-scheme` y `<meta name="theme-color">`; títulos `<title>` por ruta; `text-wrap: balance` en títulos.

---

## 5. Paridad funcional: qué hace cada pantalla y con qué endpoints

Tabla de aceptación: ninguna función de hoy se pierde. Los endpoints son los **existentes**; no se crea ni se cambia ninguno.

### Inicio — `GET /api/status`, `/api/hosts`, `/api/history`, `/api/events`, `/api/wifi`

- **Recorrido de la señal** (gesto propio): ONT/fibra (dBm rx/tx, temperatura), router (IP pública, uptime, memoria), bandas Wi‑Fi (clientes), dispositivos (conectados/total, nuevos).
- Línea de estado en una fila (no tarjetas): Internet, tráfico ahora (↓ ↑), uptime.
- Gráfica de tráfico de las últimas horas con selector de rango (1 h / 6 h / 24 h) y ejes reales.
- «Conectados ahora»: lista corta ordenada por actividad o recencia, con atajo a la ficha.
- Últimos eventos (caídas, aparatos nuevos, avisos de fibra) con enlace a Informes.
- Estados: router sin respuesta (último dato conocido + «hace X min»), modo simulado.

### Dispositivos — `/api/hosts`, `/api/hosts/{uid}/name|details|block|schedule`, `/api/hosts/{mac}/known`, `/api/hosts/bulk`, `/api/hosts/export.csv`, `/api/hosts/import/preview|apply`, `/api/extras/groups*`, `/api/parental`

- **Tabla** (32 px/fila): MAC, IP, nombre, tipo, grupos, conexión, estado, notas. Orden por columna (por defecto IP), filtros por columna, buscador sin tildes y multi‑palabra, agrupar por tipo/grupo/conexión/estado.
- **Selección múltiple y barra de acciones en bloque:** grupos, tipo, bloquear/desbloquear, marcar conocidos, exportar CSV.
- **Menú por fila** (accesible por teclado) y **ficha en panel lateral** con nombre, **IP fija** (reserva DHCP), tipo, grupos y notas; bloqueo (ahora / X minutos / indefinido) y **horario semanal** (rejilla 7×24 pintable con ratón y teclado).
- **Grupos:** crear, renombrar, borrar, bloquear/desbloquear el grupo, horario de grupo.
- **Importar/exportar CSV** (`;`, UTF‑8): vista previa de cambios antes de aplicar, con los cambios de nombre/IP fija en el router como opción explícita.
- Estados: hosts tardando (esqueleto + «el router tarda ~10 s»), tabla vacía, filtro sin resultados, control parental pendiente de activar (aviso de `/api/parental`).

### Informes — `/api/extras/report`, `/api/history`, `/api/events`

Consumo por día, caídas, picos, aparatos nuevos; gráfica de señal de la fibra; tabla de eventos filtrable por tipo; exportar a CSV si el endpoint lo permite (si no, no se promete).

### Wi‑Fi — `/api/wifi`, `/api/wifi/{alias}` (POST/PATCH), `/api/wifi/details`, `/api/wifi/{alias}/qr.svg`, `/api/radios/{radio}/channel`, `/api/extras/guest`, `/api/wifi/advanced/*`

- **Redes:** encender/apagar, nombre, contraseña (mostrar/ocultar), visibilidad, **QR** (SVG del backend), clientes con señal (barras con texto en dBm), canal.
- **Invitados temporal:** encender por X horas, contraseña nueva, bandas 2,4 / 5 GHz, cuenta atrás visible, apagar ya.
- **Avanzado** (sección plegada, no una pestaña más): seguridad, WPS, filtro MAC, aislamiento, límite de clientes, horario de encendido, ancho de canal, potencia, band steering, **escaneo de redes vecinas** con canal recomendado.
- Se respetan las reglas del firmware: no aparecen `WL_BACKHAUL` ni `WL_LIGHTHOUSE`; la red de invitados usa `AccessPoint/Enable`. Apagar la banda por la que estás se marca como «puede cortar tu conexión».

### Red — `/api/network/*`

Puertos abiertos (tabla con añadir/editar/borrar), puertos UPnP (solo lectura), IPs fijas, DMZ, DHCP, DNS, firewall, UPnP. Los cuatro últimos son formularios con barra de cambios y aviso de riesgo.

### Teléfono — `/api/phone`, `/api/phone/lines/{uid}`, `/api/phone/ring-test`, `/api/phone/calls*`

Línea VoIP (llamada en espera, no molestar, desvíos, ocultar número), prueba de timbre con resultado real, registro de llamadas con borrar una o todas.

### USB y compartir — `/api/usb`, `/api/usb/smb`, `/api/usb/dlna`, `/api/usb/eject`

Dispositivos USB, SMB, DLNA, expulsar con confirmación y estado «sin USB conectado».

### Avisos — `/api/notify`, `/api/notify/lists*`, `/api/notify/lists/{id}/test`

Varias **listas** (un tema de ntfy cada una), por lista una fila por categoría con título y mensaje editables y **variables** (`{nombre}`, `{ip}`, `{duracion}`…) insertables desde un selector, prioridad, etiquetas, filtro de aparatos por grupo/tipo (todos / solo / excepto), horas de silencio y botón de **prueba con resultado real**. El token no se devuelve (`has_token`): se muestra «Token guardado» y se puede sustituir o quitar.

### Tareas — `/api/automations`, `/api/automations/actions`, `/api/automations/{id}/run`

Lista de automatizaciones con editor de **cron legible** (selector de frecuencia + vista previa de las próximas ejecuciones; el cron en bruto queda como modo avanzado), parámetros según la acción (`wifi`, `reboot`, `ping_watchdog`, `block_group`/`unblock_group`, `guest_wifi`, `speedtest`), activar/desactivar, **ejecutar ahora** con resultado.

### Diagnóstico — `/api/ping`, `/api/maintenance/traceroute|nslookup|speedtest|log`

Ping, traceroute, nslookup y test de velocidad como una única **consola de diagnóstico** (pestañas por herramienta, resultado en un bloque monoespaciado, que es legítimo: son datos de salida), y registro del router con búsqueda y descarga. Las llamadas largas muestran progreso y se pueden cancelar en el cliente.

### Mantenimiento — `/api/maintenance*`, `/api/reboot`, `/api/system`, `/api/system/restart`

Hora (NTP), DNS dinámico, acceso remoto, syslog, copia de seguridad (descarga), contraseña del router, reiniciar el router, restablecer de fábrica, información y reinicio del dashboard (que se confirma cuando contesta un proceso nuevo). *Restaurar copia y actualizar firmware siguen sin implementarse* (se explica en pantalla con enlace a 192.168.1.1).

### Experto — `/api/xpath`, `/api/expert/danger|set|add|delete`

Explorador de xpaths en árbol con búsqueda y lectura; el **modo experto** (escribir/añadir/borrar) queda tras un interruptor con aviso permanente y confirmación en cada escritura. Lista de xpaths peligrosos de `/api/expert/danger` marcada en el árbol.

---

## 6. Sistema de componentes

Se construyen una vez, con todos sus estados, antes de las páginas.

| Grupo | Componentes | Estados obligatorios |
|---|---|---|
| Acción | Button (primario, secundario, fantasma, peligro), IconButton + Tooltip, Switch, Kbd | normal, hover, foco, activo, deshabilitado, cargando |
| Entrada | Field (texto, número, contraseña), Select, Radio group, Checkbox, TagInput, Combobox (dispositivos) | vacío, relleno, error, deshabilitado, solo lectura |
| Datos | **Table** (cabeceras ordenables, filtros por columna, selección, filas de 32 px, fila expandible), Badge de estado (icono + texto), Signal (barras + dBm), Meter | cargando, vacío, error, sin resultados |
| Navegación | Rail, Topbar, Tabs, Breadcrumb ligero, Paleta de comandos | activo, foco, colapsado |
| Superficies | Panel (sección con título), Drawer lateral (ficha), Dialog (solo nivel destructivo), Popover/Menu, Toast (con Deshacer) | abierto/cerrado, foco atrapado, Esc |
| Feedback | Skeleton (por forma), EmptyState, ErrorState (con Reintentar), Banner de aviso en línea, «Comprobado en el router» | — |
| Dominio | PathStrip (recorrido), TrafficChart, FibreChart, ScheduleGrid, DeviceInspector, PortTable, QrCode, CronEditor, XpathTree | todos los anteriores |

**Gráficas:** SVG propio y pequeño (sin librería), con ejes, rejilla suave, tooltip por cercanía y paleta validada en claro y oscuro. Antes de escribirlas se consulta la skill `dataviz`. Una serie principal con el acento; la segunda (↑ subida) en un neutro con luminosidad distinta, no en un segundo color vivo.

**Iconos:** un solo juego de SVG de 16 px con trazo único (se dibujan o se toman de una librería con licencia compatible; no emojis ni glifos Unicode).

---

## 7. Fases de construcción

Cada fase termina en algo que se puede abrir, mirar y probar. La skill pide mirar el resultado renderizado, **por lotes**: se arregla lo que muestre una captura antes de sacar otra.

### Fase 0: contexto y red de seguridad (½ día)
1. Rama de trabajo; `pytest` en verde como línea base del backend.
2. `impeccable context` y `init`: crear `PRODUCT.md` (usuario, tarea, tono, restricciones del router) con los supuestos de la sección 0.
3. **Inventario de paridad:** convertir la sección 5 en una lista de comprobación en `docs/PARIDAD.md` (una casilla por función). Es el criterio de «terminado».
4. Capturas de la UI actual en 1440 y 390 como referencia de contenido (no de diseño).
5. Probar el arranque con `SAGEMCOM_MOCK=1` y anotar qué datos simula el mock (qué estados se pueden ver sin router real: fibra caída, hosts nuevos, etc.).

### Fase 1: dirección y comps (1 día)
1. `new-work-world`: fijar el mundo (candidato: *Recorrido de la señal*), tipografía real con `font-fetch`, paleta en OKLCH y validación de contraste en ambos temas.
2. Tres comps de Inicio y Dispositivos (sección 2.5), cada una a 1440 y 390 px.
3. Elegir con Rodrigo. Escribir **`DESIGN.md`** (tokens, tipografía, densidad, gesto, qué no se hace).
4. Autocomprobación de Impeccable: tapando el nombre, ¿parece un producto de su categoría?, ¿se puede hacer la tarea?, ¿es tan limpio como el estándar y más distintivo?

### Fase 2: fundaciones (1–2 días)
1. `index.html` mínimo, `vendor/`, `tokens.css`, `base.css` (selección, caret, scrollbar, foco, `tabular-nums`, `color-scheme`), fuentes autohospedadas.
2. `api.js` (errores del backend, `X-Router-Verified`, SWR, deduplicado, pausa con pestaña oculta) y `store.js`, con tests `node --test` de `format.js`, `api.js` y la caché.
3. Router por hash, shell (rail + topbar), Apariencia (claro/oscuro/auto, densidad), hoja de atajos.
4. **Galería de componentes** en `#/_componentes` (solo desarrollo) con todos los estados de la sección 6: es la única forma barata de revisar estados raros.

### Fase 3: paleta y componentes de datos (1–2 días)
Table, DeviceInspector (como contenedor), Drawer, Dialog, Toast con Deshacer, Skeleton/Empty/Error, paleta de comandos y atajos. Aquí se cierra la accesibilidad de teclado de la base.

### Fase 4: páginas de uso diario (3–4 días)
Orden por valor y para ir descubriendo problemas pronto:
1. **Dispositivos** (la pantalla más compleja: si funciona, el resto es más fácil): tabla, filtros, bloque, ficha, horario, grupos, CSV.
2. **Inicio** con el recorrido y la gráfica de tráfico.
3. **Wi‑Fi** (redes, invitados, QR; luego Avanzado).
4. **Informes.**

### Fase 5: páginas de configuración (2–3 días)
Red, Teléfono, USB y compartir, Avisos, Tareas. Los formularios largos usan la barra de cambios; los de riesgo, el patrón 4.3.

### Fase 6: sistema (1–2 días)
Diagnóstico, Mantenimiento, Experto, con los diálogos destructivos y el reinicio del dashboard.

### Fase 7: verificación y corte (1–2 días)
1. **Capturas** a 1440 y 390 de cada página, en claro y oscuro, y de cada estado (cargando, error, vacío) con el mock; corregir por lotes.
2. **Auditoría** (Impeccable `audit`, después `polish`): contraste, foco, teclado, `prefers-reduced-motion`, 200 % de zoom, lector de pantalla en tabla y panel.
3. **Lista de Vercel** como checklist sobre el código (se informa como `archivo:línea`).
4. **Paridad:** recorrer `docs/PARIDAD.md` entera contra el mock y, para las lecturas, contra el router real.
5. **Rendimiento:** sin recargas con la pestaña oculta, sin peticiones solapadas, una sola lectura de hosts por ciclo; peso total de la UI < 150 KB sin fuentes.
6. **Corte:** `main.py` apunta a `app/ui/`; se borra `app/static/` y `ui_edit.js`; se actualizan el README (sección «Pestañas» → «Pantallas», estructura, «Personalizar la interfaz») y `iniciar.ps1` si hiciera falta; `pytest` sigue en verde (los tests de `ui_custom` siguen valiendo porque el backend no cambia).

**Esfuerzo orientativo:** unos 12–18 días de trabajo. La fase 4 es la que más se mueve; si hay que recortar, se aplaza Informes y Wi‑Fi avanzado.

---

## 8. Riesgos y cómo se controlan

| Riesgo | Control |
|---|---|
| Se pierde una función en el rediseño | `docs/PARIDAD.md` con una casilla por función y recorrido final |
| Escritura en el router real durante las pruebas | Todo se desarrolla contra `SAGEMCOM_MOCK=1`; con el router real, solo lecturas hasta la fase 7, y las escrituras de prueba en un aparato propio y reversible |
| El router lento hace parecer rota la UI | SWR + esqueletos + texto que explica la espera; nunca bloquear la pantalla |
| Acciones peligrosas a un clic | Niveles de riesgo (4.3) y confirmación escrita para el restablecimiento de fábrica |
| La UI se vuelve a enredar | Componentes pequeños, una página por archivo, tokens como única fuente de color, `DESIGN.md` como contrato |
| Tema claro desatendido | Se diseñan y capturan ambos temas desde la fase 1 |
| Se reintroduce estética de «hecho con IA» | Lista de «Lo que NO se hace» (2.4) revisada en cada captura |

---

## 9. Decisiones que necesito de ti

1. **Stack:** ¿Preact + htm sin build (recomendado) o prefieres otra opción de la tabla 1.1?
2. **Modo edición** (textos y colores editables en la UI): ¿lo dejamos fuera y lo sustituimos por Apariencia sencilla (recomendado)?
3. **Dirección visual:** ¿te vale partir de *Recorrido de la señal* con acento azul‑verdoso, o prefieres otra idea para los comps?
4. **Acceso desde el móvil:** ¿lo abres alguna vez desde el móvil (eso obligaría a `--host 0.0.0.0`, que el README desaconseja sin login)? Si no, 390 px es solo «ventana estrecha».
5. **Orden de las fases:** ¿empezamos por Dispositivos (recomendado) o por Inicio?
