# Plan de rediseño: un único panel para el router y NextDNS

Rehacer **toda la UI desde cero** y convertirla en **un solo panel** que haga todo lo que hoy se hace por separado en la web del router (192.168.1.1) y en el panel de NextDNS, pero **agrupado por lo que tiene sentido hacer junto**.

El proyecto nació porque la web del router es lenta y no agrupa las cosas. Este plan no repite ese error con otro nombre: no habrá una «sección del router» y una «sección de NextDNS». Habrá tareas, y cada ajuste vive en el sitio donde lo buscarías.

- **Principio rector:** *una tarea, un sitio*. Si para hacer una cosa lógica hay que visitar dos menús, el diseño está mal.
- **Modo de diseño:** Panel (Operate): la persona trabaja, consulta y vuelve cada día. Dirige Impeccable (`SKILL.md` + `reference/mode-operate.md`). Se consultan por partes las reglas de panel de la skill propia (estilo Linear), `interface-design` y la lista de Vercel.
- **Qué se descarta:** `app/static/*` entero (7 pestañas, `index.html` de 624 líneas, `app.js` de 1.027, `ui_edit.js`…). Se usa solo como inventario de funciones, no como estructura.
- **Qué se conserva:** todas las funciones del panel actual (tabla de paridad en la sección 6) y las reglas del firmware que ya sabe el README.
- **Backend:** el comportamiento actual no cambia (API `/api/*`, cliente `sagemcom/`, SQLite, automatizaciones y tests). Solo se **añaden** módulos para NextDNS y pequeñas ampliaciones (sección 5.3).
- **Estado de la documentación de NextDNS:** verificada el 16‑dic‑2026 contra `docs.nextdns.io`. La API está en beta ("puede cambiar sin aviso"), así que se aísla en un único cliente con tests.

---

## 0. Supuestos (en lugar de la ronda de preguntas)

La skill pide una ronda de preguntas. Como el encargo es un plan, he deducido las respuestas; corrígelas si alguna es falsa, porque cambian el diseño.

| Pregunta | Supuesto |
|---|---|
| Material real | La API real del router, el router simulado (`SAGEMCOM_MOCK=1`) y la API de NextDNS (con su propio simulador) dan datos reales en todas las pantallas. No hay capturas de marca ni logos: no se inventa ninguno. |
| Quién y para qué | Rodrigo, único usuario, en el ordenador de casa (Windows, servidor en `127.0.0.1`). Viene a: ver si Internet va, ver quién está conectado, bloquear o dar Internet a un aparato, tocar la Wi‑Fi y el DNS, y, rara vez, configurar el router. |
| Tarea principal | «¿Está todo bien y quién está conectado?» en menos de 3 segundos; después, actuar sobre un dispositivo o un dominio en dos clics. |
| Alcance de NextDNS | **Control total**: todo lo que permite la API (secciones 5.1 y 6) y, además, lo que solo tiene sentido con las dos cosas juntas (sección 3.4). |
| Cómo usas NextDNS | NextDNS lo reparte el **router por DHCP** (toda la red usa tu perfil) y solo el **móvil y la tablet** tienen su propio perfil. El resto de aparatos no tiene cliente de NextDNS. Consecuencias en 5.2. |
| Marca | Ninguna. Se elige una dirección nueva (sección 2). Sin violeta. |
| Pantalla estrecha | Se diseña y se prueba a 390 px, pero es secundario: el uso real es de escritorio. |
| Web pública | No. Las listas de «Legal» y «Web pública» no aplican; sí las de «Producción» (errores, estados) y las reglas de accesibilidad. |

**Restricción del router que condiciona la UI:** el servidor web del F5657 es lento (leer los hosts cuesta ~10 s). La interfaz nunca puede quedarse esperando: todo se pinta con lo último conocido y se refresca debajo (stale‑while‑revalidate), con esqueletos con la forma final.

**Restricción de NextDNS:** 300 lecturas y 60 escrituras por minuto y por perfil, con límites adicionales por cuenta. Es mucho margen para un único usuario, pero obliga a que el panel no sondee sin control (sección 4.4).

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
- Para servir la UI nueva, al final (fase 7), `app/main.py` apunta la carpeta de `StaticFiles` y la ruta `/` a `app/ui/`; el resto de cambios de backend son aditivos (sección 5.3). Durante el desarrollo se sirve en paralelo en `/next/` con un `app.mount` temporal, o con un servidor estático aparte contra el mismo backend.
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
    pages/                   inicio, dispositivos, actividad, conexion, dns, wifi, seguridad,
                             telefono-usb, avisos, automatizaciones, diagnostico, mantenimiento
  tests/                     Pruebas de format.js, api.js y store.js (node --test, sin build)
```


---

## 2. Dirección visual (Impeccable: «el mundo presta cuatro cosas»)

En Operate, el mundo visual solo presta **tipografía, paleta, densidad y un gesto propio**. Nunca presta la organización de la página, la navegación ni los controles: esos son los estándar (rail lateral, tablas con cabeceras ordenables, tabs, switches, selects).

### 2.1 Escena de uso → claro u oscuro

Escritorio, de día y de noche, en casa. No se elige por categoría: **auto** según el sistema, ambos temas diseñados desde el principio con los mismos tokens, y selector manual en Apariencia.

### 2.2 Candidato principal: «Recorrido de la señal»

- **Gesto propio (uno solo):** el estado de la conexión dibujado como una **línea de recorrido** de izquierda a derecha: `Fibra (ONT)` → `Router` → `DNS (NextDNS)` → `Wi‑Fi 2,4 GHz` / `Wi‑Fi 5 GHz` → `N dispositivos`. Cada nodo muestra su dato real (potencia óptica en dBm, IP pública, consultas por hora y % bloqueado, clientes por banda) y su estado con **icono + texto**. Si algo cae, el tramo roto se marca y el texto dice dónde y desde cuándo («Sin Internet desde las 14:32: el router no ve la fibra»). Cada nodo es un enlace a su página.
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

Hoy hay 7 pestañas que mezclan trabajos distintos (p. ej. «Herramientas» tiene 10 paneles y «Red y seguridad» otros 6), y NextDNS añadiría otro panel aparte. Se reorganiza todo **por lo que la persona quiere hacer**, no por qué sistema lo implementa.

### 3.1 Reglas de agrupación

1. **Un ajuste, un hogar.** Cada ajuste se edita en una sola pantalla. Si otra pantalla lo necesita, lo muestra como vista enlazada con un enlace «Editar en…», no como una segunda copia editable.
2. **Se agrupa por tarea, no por sistema.** Los DNS que reparte el router y los de NextDNS están juntos porque son la misma decisión. La DDNS del router y la IP vinculada de NextDNS están juntas porque las dos resuelven «mi IP pública cambia».
3. **Ámbito visible.** Toda acción dice a qué afecta, con una marca en línea junto al control: *Toda la red*, *Solo Móvil de Rodrigo*, *Solo el router*. Es lo único que distingue el origen de un ajuste. Es la defensa contra el error más probable de este diseño: creer que se está bloqueando un solo aparato cuando se bloquea toda la red.
4. **Doce destinos como máximo**, en cuatro grupos. Dentro de un destino, secciones con una lista lateral corta (no pestañas dentro de pestañas).
5. **Lo peligroso no comparte pantalla con lo cotidiano.** Reiniciar, restablecer de fábrica y borrar datos viven en Mantenimiento y en las secciones de cada ajuste, con el patrón de riesgo de 4.3.

### 3.2 Mapa

```
ESTADO
  Inicio              Recorrido (Fibra → Router → DNS → Wi‑Fi → Dispositivos), salud de la red,
                      conectados ahora, últimos eventos
  Dispositivos        Tabla única y ficha única (datos del router + datos de DNS), grupos
  Actividad           Tráfico y consultas DNS en el mismo eje de tiempo, dominios, bloqueos,
                      directo, caídas, aparatos nuevos, señal de la fibra

CONFIGURAR
  Conexión            Fibra y WAN, identidad de la red (IP pública + DDNS del router + IP
                      vinculada de NextDNS), DHCP, IPs fijas
  DNS y filtrado      Servidores · Filtrado · Control parental · Listas · Nombres locales ·
                      Registros · Perfiles y acceso
  Wi‑Fi               Redes, invitados temporal, canales y radios, avanzado, redes vecinas
  Seguridad de red    Puertos abiertos, DMZ, firewall, UPnP, acceso remoto
  Teléfono y USB      Línea VoIP, registro de llamadas · USB, SMB, DLNA

AUTOMATIZAR
  Avisos              Listas ntfy, reglas por categoría (incluye DNS), silencio, prueba
  Automatizaciones    Tareas con cron y Escenas (varios pasos, router + DNS)

SISTEMA
  Diagnóstico         «¿Por qué no carga?», ping, traceroute, nslookup, velocidad, registros
  Mantenimiento       Hora, copia de seguridad, contraseña, reinicio, fábrica, dashboard, Experto
```

**12 destinos.** Cambios respecto al plan anterior:
- *Informes* pasa a **Actividad** y gana las consultas DNS en directo.
- *Red* se reparte por tarea: DHCP e IPs fijas a **Conexión**; puertos, DMZ, firewall, UPnP y acceso remoto a **Seguridad de red**; el DNS se va a **DNS y filtrado**.
- La **DDNS del router** (antes en Herramientas) y la **IP vinculada** de NextDNS van a **Conexión**.
- **Teléfono** y **USB** se agrupan en un destino: son accesorios del router y de uso poco frecuente.
- **Experto** (explorador de xpaths) deja de ser un destino y es una sección de Mantenimiento.

### 3.3 Dónde vive cada función

| Función | Origen | Hogar (única pantalla editable) |
|---|---|---|
| Servidores DNS que reparte el router por DHCP | Router | DNS y filtrado › Servidores |
| Direcciones del perfil (IPv4, IPv6, DoH) y estado de «Usar NextDNS en toda la red» | NextDNS | DNS y filtrado › Servidores |
| IP vinculada (Linked IP) y su DDNS | NextDNS | Conexión › Identidad de la red |
| DNS dinámico del router | Router | Conexión › Identidad de la red |
| Rango DHCP, concesión, IPs fijas | Router | Conexión › DHCP (la ficha del dispositivo edita su propia reserva) |
| Seguridad, privacidad, listas de bloqueo, servicios nativos, ajustes extra | NextDNS | DNS y filtrado › Filtrado |
| Servicios y categorías bloqueables, SafeSearch, YouTube restringido, tiempo de recreo | NextDNS | DNS y filtrado › Control parental |
| Listas de permitidos y bloqueados | NextDNS | DNS y filtrado › Listas (con acciones rápidas desde Actividad, la ficha y la paleta) |
| Reescrituras DNS | NextDNS | DNS y filtrado › Nombres locales (con «Dar nombre fijo» en la ficha) |
| Registros: activar, retención, privacidad, ubicación, descargar, borrar | NextDNS | DNS y filtrado › Registros |
| Perfiles, compartir, roles | NextDNS | DNS y filtrado › Perfiles y acceso |
| Bloqueo y horario de Internet de un aparato | Router | Dispositivos › ficha › Internet |
| Wi‑Fi | Router | Wi‑Fi |
| Firewall, UPnP, DMZ, puertos abiertos, acceso remoto | Router | Seguridad de red |
| Analíticas y registro DNS, tráfico, eventos, fibra | NextDNS / router | Actividad |
| Registro del router, syslog, ping, traceroute, nslookup, velocidad | Router | Diagnóstico |
| Hora (NTP), copia de seguridad, contraseña, reinicio, fábrica, dashboard, xpaths | Router / dashboard | Mantenimiento |
| Avisos al móvil | Dashboard | Avisos |
| Tareas y escenas | Dashboard | Automatizaciones |

### 3.4 Funciones que solo existen con las dos cosas juntas

Es el motivo de unificar y lo que justifica el esfuerzo. Cada una vive en una pantalla concreta y se puede lanzar desde la paleta de comandos.

1. **Salud de la red** (Inicio y Conexión). Cruza router y NextDNS y avisa de incoherencias antes de que se noten (tabla en 5.4): el router reparte otros DNS, la IP vinculada ya no es tu IP pública, los registros están desactivados, el tráfico no va cifrado.
2. **Ficha única de dispositivo** (Dispositivos). Los datos del router (IP, MAC, IP fija, bloqueo, horario) junto a los de DNS (consultas, bloqueos, dominios principales) cuando existan. Para los aparatos sin perfil propio, la ficha lo dice y explica por qué no hay datos individuales.
3. **«¿Por qué no carga?»** (Diagnóstico). Se escribe un dominio y, opcionalmente, un aparato; el panel comprueba en orden: ¿el aparato está bloqueado en el router?, ¿resuelve el DNS desde el router?, ¿qué dice NextDNS del dominio (permitido, bloqueado y por qué)?, ¿hay salida a Internet? Termina en un veredicto y una acción («Permitir en NextDNS»). Es lo que hoy obliga a abrir tres sitios.
4. **Permitir o bloquear un dominio desde cualquier sitio donde aparezca**: una fila del directo, un dominio de la ficha, un aviso o la paleta de comandos. Siempre con el ámbito visible.
5. **Identidad de la red** (Conexión). IP pública (router), DNS dinámico del router e IP vinculada y su DDNS (NextDNS) en un solo bloque, con un indicador de si coinciden. Botón «Vincular ahora».
6. **Dar nombre fijo** (ficha). Una sola acción crea la reserva DHCP (IP fija) en el router y la reescritura DNS (`nas.casa → 192.168.1.50`) en NextDNS. Antes de activarlo se comprueba el efecto de `dnsRebinding` sobre respuestas con direcciones locales.
7. **Actividad unificada**: tráfico del router y consultas DNS (permitidas y bloqueadas) en el mismo eje de tiempo, para ver si un pico de tráfico coincide con un aumento de consultas o de bloqueos.
8. **Avisos con DNS**: amenaza bloqueada, pico de consultas, DNS de la red distinto del de NextDNS, IP vinculada desfasada, registros desactivados. Salen por el mismo ntfy.
9. **Escenas** (Automatizaciones). Un nombre y una lista de pasos que mezclan router y DNS, por ejemplo «Hora de estudio»: bloquear el grupo *Niños* en el router, activar la categoría *redes sociales* en NextDNS y apagar la Wi‑Fi de invitados. Con «Aplicar», «Deshacer» y horario por cron. Son opcionales (fase B5).

### 3.5 Navegación transversal

- **Barra superior fina (40 px):** a la izquierda el nombre del router y el modelo; a la derecha el estado de conexión con el router («Conectado · 192.168.1.1 · actualizado hace 8 s»), el estado de NextDNS («NextDNS · Casa · conectado»), el indicador *Simulado* si hay mocks, el botón de la paleta (`Ctrl+K`) y Apariencia. Sin título gigante.
- **Paleta de comandos (`Ctrl+K`):** buscar dispositivos (sin tildes, varias palabras), ir a cualquier página y lanzar acciones («Bloquear *iPhone de Ana* 30 min», «Wi‑Fi invitados: encender 2 h», «Permitir *ads.example.com*», «¿Por qué no carga *example.com*?», «Aplicar escena…»). Cada acción de la UI muestra su atajo.
- **Atajos:** `G` y luego letra para ir (`G I` inicio, `G D` dispositivos, `G A` actividad, `G N` DNS…), `/` enfoca el buscador de la página, `Esc` cierra paneles, `?` abre la hoja de atajos.
- **Rutas con hash:** `#/dispositivos`, `#/dispositivos/<mac>` (abre la ficha), `#/dns/listas`, `#/actividad/directo`, `#/conexion`. Se pueden enlazar, el botón atrás funciona y el scroll se restaura.
- **Selector de perfil de NextDNS** en la cabecera de «DNS y filtrado» y «Actividad» cuando hay más de un perfil. El perfil de la red (el que usa el router) se marca como tal.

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
| Puede cortar tu conexión | Apagar la Wi‑Fi por la que estás, cambiar DHCP/DNS/firewall, DMZ, acceso remoto, poner o quitar NextDNS en el DHCP (con prueba de resolución y vuelta atrás automática) | Aviso en línea explicando el efecto + botón de confirmar con el nombre de la acción |
| Destructivo | Reiniciar, cambiar la contraseña del router, restablecer de fábrica | Diálogo; en restablecer de fábrica hay que **escribir** el nombre del router |

Los diálogos modales se reservan para este último nivel. Todo lo demás son paneles laterales, filas expandibles o formularios en la propia página.

### 4.4 Datos y sondeo

- Una sola capa `api.js` con `Promise.all` para lecturas independientes; deduplica peticiones en vuelo; guarda cada recurso con marca de tiempo.
- **Frecuencias** (respetando que el backend ya cachea y que el router es lento): `status` cada 10 s, `hosts` cada 30–50 s, `history/events` cada 60 s, `dns/health` cada 60 s (el backend ya guarda muestras cada 5 min). El directo de consultas usa una sola conexión SSE y solo mientras esa vista está abierta. **Se pausa todo con la pestaña oculta** y se refresca al volver.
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

## 5. Integración con NextDNS

### 5.1 Lo que dice la API (verificado en `docs.nextdns.io`)

- **Base y acceso:** `https://api.nextdns.io`, clave en la cabecera `X-Api-Key` (se crea en la sección API de `my.nextdns.io/account`). La documentación avisa de que **los navegadores de otros orígenes no pueden enviar esa cabecera**: el panel tiene que hablar con NextDNS desde el servidor, nunca desde el navegador. Es lo que ya hace con el router.
- **Beta:** «puede cambiar sin aviso». Se aísla en un cliente único con tests de contrato.
- **Roles por perfil:** *viewer* (lee), *editor* (cambia filtrado, DNS y borra registros), *owner* (renombra, borra el perfil y gestiona el acceso). La UI desactiva lo que el rol no permite y explica por qué.
- **Errores:** algunas operaciones devuelven `200 OK` con un `errors[]` (por ejemplo `duplicate`, `conflict`, `different`). El cliente los trata como fallo. Códigos reales: `400` (validación), `403` (`insufficientRole`, `authRequired`), `404`, `413` (más de 1 MiB), `429` (`rateLimit`, con espera), `504`.
- **Paginación:** cursor opaco en `meta.pagination.cursor`; hay que mantener `from`/`to`/filtros fijos entre páginas.
- **Fechas:** `from` y `to` aceptan relativos (`-6h`, `-1d`, `-3M`; ojo con mayúsculas), fechas, ISO 8601 y Unix. Las series admiten `interval`, `alignment=clock` y `timezone=Europe/Madrid`.
- **Límites:** 300 lecturas y 60 escrituras por minuto y perfil; hasta 5.000 entradas por lista de permitidos o bloqueados; 500 reescrituras; 50 personas con acceso.

**Cobertura, para que «control total» se pueda comprobar:**

| Función del panel de NextDNS | Endpoints | Hogar en el dashboard |
|---|---|---|
| Perfiles: listar, ver, crear, cambiar, borrar o salir | `GET/POST /profiles`, `GET/PATCH/DELETE /profiles/{p}` | DNS y filtrado › Perfiles y acceso |
| Setup: direcciones, IP vinculada, DDNS | `GET /profiles/{p}/setup`, `GET/PATCH …/setup/linkedIp` | Conexión y DNS y filtrado › Servidores |
| Seguridad (17 interruptores, algunos en vista previa) | `/security` | Filtrado |
| Privacidad: listas de bloqueo, protección nativa, 3 interruptores | `/privacy`, `/privacy/blocklists`, `/privacy/natives` | Filtrado |
| Control parental: servicios, categorías, SafeSearch, YouTube restringido, bloqueo de bypass, tiempo de recreo | `/parentalControl`, `/parentalControl/services`, `/parentalControl/categories` | Control parental |
| Permitidos y bloqueados (alta, baja, activar/desactivar, reemplazar) | `/allowlist`, `/denylist` | Listas |
| Reescrituras | `/rewrites` | Nombres locales |
| Registros, página de bloqueo, rendimiento, `bav`, `web3`, `csam` | `/settings`, `/settings/logs`, `/settings/blockPage`, `/settings/performance` | Registros y Filtrado › Más ajustes |
| Compartir | `/access` | Perfiles y acceso |
| Analíticas: estado, dominios, motivos, dispositivos, IPs, protocolos, versiones de IP, tipos de consulta, DNSSEC, cifrado, destinos, y series con `;series` | `/analytics/{desglose}` | Actividad |
| Registros: listar, seguir en directo (SSE), descargar CSV, borrar | `/logs`, `/logs/stream`, `/logs/download`, `DELETE /logs` | Actividad y Registros |

### 5.2 Tu configuración y lo que implica

Con NextDNS repartido por DHCP desde el router, NextDNS ve las consultas de toda la casa **como una sola IP pública**. De esto salen decisiones de diseño:

1. **Los datos por dispositivo existen solo para aparatos con cliente de NextDNS (móvil y tablet).** El resto cae en `__UNIDENTIFIED__`. La ficha de un aparato sin perfil muestra «Usa el DNS de toda la red; sin datos individuales» y no inventa cifras.
2. **Emparejar aparatos con dispositivos de NextDNS:** `analytics/devices` devuelve `id`, `name`, `model` y `localIp` cuando el cliente lo informa. El panel propone la pareja comparando `localIp` con la IP del host en el router y el nombre, y la guarda cuando tú la confirmas (tabla nueva en SQLite). Si hay más de un perfil, se consultan los de la cuenta para saber en cuál aparece cada aparato.
3. **El DNS de la red no está cifrado** si el router reparte direcciones IP de NextDNS. El desglose `/encryption` mide el porcentaje; Salud de la red lo muestra. Cifrar toda la red requeriría soporte DoH/DoT en el router, que el F5657 probablemente no tiene (a comprobar).
4. **La vinculación por IP (Linked IP) depende de que tu IP pública no cambie** (o de la DDNS). Si cambia y nadie actualiza la vinculación, NextDNS deja de reconocer la red y el filtrado se pierde sin que se note. Es el motivo de la comprobación de salud n.º 2 y de la acción automática «Vincular ahora».
5. **El ámbito importa.** Un cambio en el perfil de la red afecta a toda la casa; bloquear un servicio solo afecta de verdad a un aparato concreto si ese aparato usa su propio perfil. Todos los controles de DNS muestran su ámbito (sección 3.1).
6. **Varios perfiles.** El panel soporta varios: uno designado «de la red» (el vinculado al router) y los demás asociados a aparatos.

### 5.3 Cambios en el backend (todo aditivo)

El comportamiento existente no cambia. Se añade:

```
nextdns/client.py     Cliente de la API: sesión con X-Api-Key, base URL, errores normalizados (incluido
                      200 con errors[]), reintentos con espera en 429 y 504, paginación, SSE con reanudación
nextdns/mock.py       NextDNS simulado (perfil, listas, ajustes, analíticas y registros generados),
                      como sagemcom/mock.py
app/dns.py            APIRouter «/api/dns»: perfiles, setup, ajustes, listas, reescrituras, control
                      parental, bloqueos, analíticas, registros (lista, directo, descarga, borrado),
                      acceso, emparejamiento de dispositivos, salud
app/dns_health.py     Comprobaciones cruzadas router ↔ NextDNS (5.4)
app/scenes.py         Escenas: lista de pasos, aplicar y deshacer (fase B5, opcional)
```

- **Configuración** en `.env`: `NEXTDNS_API_KEY`, `NEXTDNS_PROFILE` (perfil de la red) y `NEXTDNS_MOCK=1` para desarrollar sin clave. La clave **no llega nunca al navegador**: el panel solo sabe si está guardada (`has_key`), igual que hoy con el token de ntfy. Lo mismo para `setup.linkedIp.updateToken`, que se redacta siempre antes de responder.
- **Directo (SSE):** el servidor mantiene **una** conexión con `/logs/stream` por perfil y la reparte a las pestañas abiertas con `EventSource`; se reconecta con el último ID antes de que se cierre (unos 55 minutos). Si el panel está cerrado no hay conexión.
- **Recolector:** un trabajo en el planificador existente (APScheduler) guarda cada 5 minutos el recuento por estado (`analytics/status;series`) en una tabla `dns_samples` de SQLite, con poda como el resto. Así hay histórico propio, se puede cruzar con el tráfico del router y no se depende de la retención de NextDNS.
- **Eventos y avisos:** el recolector registra eventos (`dns_threat`, `dns_health`, `dns_peak`) con `history.add_event`; los avisos de ntfy los recogen por el mecanismo `history.listeners` que ya existe. Hace falta **ampliar `CATEGORIES` en `notify.py`**.
- **Automatizaciones:** nuevas acciones en `automations.py`: `dns_domain` (bloquear, permitir o activar/desactivar una entrada con `active`), `dns_parental` (activar un servicio o categoría) y `dns_link_ip` (vincular ahora). Pequeña ampliación de `ACTIONS`.
- **Servir la UI:** `main.py` incluye el router de DNS y, al final, apunta `StaticFiles` y la ruta `/` a `app/ui/`.
- **Tests:** cliente contra respuestas reales copiadas de la documentación (contrato), `dns.py` y `dns_health.py` contra el simulador, y los tests actuales intactos.

### 5.4 Salud de la red (comprobaciones cruzadas)

| # | Comprobación | Cómo | Si falla |
|---|---|---|---|
| 1 | El router reparte los DNS de NextDNS | `dhcp.dns_servers` (ya existe) frente a `setup.linkedIp.servers` o `setup.ipv4` | «El router reparte 1.1.1.1; tu red no pasa por NextDNS». Botón «Usar NextDNS en toda la red» |
| 2 | La IP vinculada es tu IP pública | `setup.linkedIp.ip` frente a `wan.ipv4` del router | «NextDNS ve otra IP». Botón «Vincular ahora» |
| 3 | Los registros están activados | `settings.logs.enabled` | Aviso: las analíticas estarán vacías |
| 4 | Porcentaje de consultas cifradas | `analytics/encryption` | Informativo, no es un fallo |
| 5 | La resolución funciona | `nslookup` del router (`/api/maintenance/nslookup`) | «Los DNS no responden» |
| 6 | Hay respuesta de NextDNS | Llamada ligera a la API | «NextDNS no responde; el DNS puede seguir funcionando» |
| 7 | Cambio de DNS con vuelta atrás | Tras `PUT /api/network/dns` se prueba la resolución | Si falla, se ofrece restaurar los DNS anteriores (60 s) |

Cada fila tiene estado con icono y texto (nunca solo color), la hora de la última comprobación y la acción de arreglo si la hay.

### 5.5 Verificación con tu clave real

Desde este entorno no se puede llamar a `api.nextdns.io` ni hay clave, así que la integración se construye contra el simulador y se verifica en tu equipo con un script de **solo lectura**, `scripts/nextdns_probe.py`. Imprime la forma de las respuestas (sin claves ni tokens) para comprobar:

- Que `GET /profiles` devuelve tu rol y qué perfiles hay.
- Si `setup.ipv4` viene vacío o con direcciones y qué usa tu router.
- Que `analytics/devices` trae `localIp` del móvil y la tablet.
- Que los registros están activados y con qué retención.
- Cómo se comporta `dnsRebinding` con una reescritura a una IP local (en un perfil de pruebas).
- Si el router puede repartir DNS por IPv6 y a quién (comprobación de fuga, pendiente de investigar).

---

## 6. Paridad funcional: qué hace cada pantalla y con qué endpoints

Tabla de aceptación: ninguna función de hoy se pierde y ninguna del panel de NextDNS queda fuera. Los endpoints `/api/*` existentes no cambian; los de `/api/dns` son nuevos (sección 5.3).

### Inicio — `GET /api/status`, `/api/hosts`, `/api/history`, `/api/events`, `/api/wifi`, `/api/dns/health`

- **Recorrido de la señal** (gesto propio): ONT/fibra (dBm rx/tx, temperatura), router (IP pública, uptime, memoria), **DNS** (consultas por hora, % bloqueado, estado de salud), bandas Wi‑Fi (clientes), dispositivos (conectados/total, nuevos). Cada nodo es un enlace a su pantalla.
- **Salud de la red** (5.4): lista corta de lo que falla, con su botón de arreglo; si todo va bien, una sola línea «Todo en orden · comprobado hace 2 min».
- Línea de estado en una fila (no tarjetas): Internet, tráfico ahora (↓ ↑), uptime.
- «Conectados ahora»: lista corta ordenada por recencia, con atajo a la ficha.
- Últimos eventos (caídas, aparatos nuevos, avisos de fibra y de DNS) con enlace a Actividad.
- Estados: router sin respuesta (último dato conocido + «hace X min»), NextDNS sin conexión o sin clave (invitación a conectarla, no un error), modo simulado.

### Dispositivos — `/api/hosts`, `/api/hosts/{uid}/name|details|block|schedule`, `/api/hosts/{mac}/known`, `/api/hosts/bulk`, `/api/hosts/export.csv`, `/api/hosts/import/preview|apply`, `/api/extras/groups*`, `/api/parental`, `/api/dns/devices`

- **Tabla** (32 px/fila): MAC, IP, nombre, tipo, grupos, conexión, estado, notas. Orden por columna (por defecto IP), filtros por columna, buscador sin tildes y multi‑palabra, agrupar por tipo/grupo/conexión/estado. Columna opcional **Consultas 24 h** solo para aparatos con DNS propio.
- **Selección múltiple y barra de acciones en bloque:** grupos, tipo, bloquear/desbloquear, marcar conocidos, exportar CSV.
- **Menú por fila** accesible por teclado y **ficha en panel lateral**, con cuatro secciones:
  - *Resumen:* nombre, **IP fija** (reserva DHCP), tipo, grupos, notas y **Dar nombre fijo** (reserva + reescritura DNS).
  - *Internet:* bloqueo (ahora / X minutos / indefinido) y **horario semanal** (rejilla 7×24 pintable con ratón y teclado). Ámbito: *Solo este aparato*.
  - *DNS:* consultas, bloqueos y dominios principales de las últimas 24 h si tiene perfil propio; si no, el aviso de que usa el DNS de toda la red. Emparejamiento propuesto y confirmable. Acciones «Permitir» y «Bloquear» sobre un dominio, con ámbito explícito.
  - *Historial:* eventos del aparato.
- **Grupos:** crear, renombrar, borrar, bloquear/desbloquear el grupo, horario de grupo.
- **Importar/exportar CSV** (`;`, UTF‑8): vista previa de cambios antes de aplicar, con los cambios de nombre/IP fija en el router como opción explícita.
- Estados: hosts tardando (esqueleto + «el router tarda ~10 s»), tabla vacía, filtro sin resultados, control parental pendiente de activar.

### Actividad — `/api/history`, `/api/events`, `/api/extras/report`, `/api/dns/analytics/*`, `/api/dns/logs*`

- **Resumen:** tráfico del router y consultas DNS (permitidas, bloqueadas, errores) en el mismo eje de tiempo, con rango (1 h / 6 h / 24 h / 7 d / 30 d). Hoy el rango largo sale del histórico propio (`dns_samples`).
- **Dominios:** más consultados, más bloqueados y motivos del bloqueo, destinos por país o empresa; con filtro por dispositivo (incluido «Sin identificar»). Acciones en cada fila: permitir, bloquear, copiar, ver en el directo.
- **Directo:** flujo de consultas por SSE con filtros por estado, dispositivo y texto, pausa y límite de filas en pantalla. Acciones en cada fila.
- **Eventos e informe:** caídas, picos, aparatos nuevos, consumo por día, señal de la fibra (gráfica con ejes), eventos filtrables por tipo.
- Estados: registros desactivados (explica cómo activarlos y enlaza a DNS y filtrado › Registros), sin datos en el rango, NextDNS no conectado.

### Conexión — `/api/status`, `/api/network`, `/api/network/dhcp|reservations`, `/api/maintenance` (DDNS), `/api/dns/setup`

- **Fibra y WAN:** estado, potencia óptica, temperatura, IP pública, uptime.
- **Identidad de la red:** IP pública del router, DNS dinámico del router (servicio, usuario, host) e **IP vinculada de NextDNS** con su DDNS, indicador de coincidencia y «Vincular ahora» (`PATCH …/setup/linkedIp` o la URL de vinculación con el token guardado en el servidor).
- **DHCP:** rango, tiempo de concesión. **IPs fijas:** tabla con alta, edición y baja (la ficha del dispositivo edita su propia fila).

### DNS y filtrado — `/api/network/dns`, `/api/dns/*`

Una página con lista lateral de secciones y selector de perfil. Cada control muestra su ámbito.

- **Servidores:** DNS que reparte el router por DHCP (`PUT /api/network/dns`, con comprobación y vuelta atrás, 5.4 n.º 7) junto a las direcciones del perfil (IPv4, IPv6, DoH). Acción **Usar NextDNS en toda la red** y **Volver al DNS anterior**. Estado de cifrado.
- **Filtrado:** seguridad (17 interruptores, agrupados y con las etiquetas «vista previa» donde la API las marca), privacidad (listas de bloqueo con buscador del catálogo, protección nativa, 3 interruptores), más ajustes (página de bloqueo, rendimiento, `bav`, `web3`, `csam`).
- **Control parental:** servicios y categorías con activo y «recreo», SafeSearch, YouTube restringido, bloqueo de bypass y **horario de recreo** (por día, en tramos de media hora, con zona horaria).
- **Listas:** permitidos y bloqueados con buscador, alta individual y pegado en bloque, activar/desactivar sin borrar, contador (x de 5.000), mensaje claro para `duplicate`.
- **Nombres locales:** reescrituras A, AAAA o CNAME con el tipo deducido, errores de `conflict`, límite de 500.
- **Registros:** activar, retención (los 9 valores de la API), no guardar IP, no guardar dominios, ubicación (con aviso de que cambiarla deja inaccesibles los registros anteriores), **descargar CSV** y **borrar registros** (confirmación escrita).
- **Perfiles y acceso:** perfiles de la cuenta con rol, marcar el perfil de la red, crear, renombrar, borrar o salir (confirmación escrita), compartir con roles *editor* o *viewer*.

### Wi‑Fi — `/api/wifi`, `/api/wifi/{alias}` (POST/PATCH), `/api/wifi/details`, `/api/wifi/{alias}/qr.svg`, `/api/radios/{radio}/channel`, `/api/extras/guest`, `/api/wifi/advanced/*`

- **Redes:** encender/apagar, nombre, contraseña (mostrar/ocultar), visibilidad, **QR** (SVG del backend), clientes con señal (barras con texto en dBm), canal.
- **Invitados temporal:** encender por X horas, contraseña nueva, bandas 2,4 / 5 GHz, cuenta atrás visible, apagar ya.
- **Avanzado** (sección plegada): seguridad, WPS, filtro MAC, aislamiento, límite de clientes, horario de encendido, ancho de canal, potencia, band steering, **escaneo de redes vecinas** con canal recomendado.
- Se respetan las reglas del firmware: no aparecen `WL_BACKHAUL` ni `WL_LIGHTHOUSE`; la red de invitados usa `AccessPoint/Enable`. Apagar la banda por la que estás se marca como «puede cortar tu conexión».

### Seguridad de red — `/api/network/portforwards|dmz|firewall|upnp`, `/api/maintenance/remote-access`

Puertos abiertos (tabla con añadir/editar/borrar), puertos UPnP (solo lectura), DMZ, firewall, UPnP y acceso remoto. Formularios con barra de cambios y aviso de riesgo (4.3). Junto al acceso remoto y la DMZ se muestra, como vista, si la IP pública está expuesta.

### Teléfono y USB — `/api/phone*`, `/api/usb*`

- **Teléfono:** línea VoIP (llamada en espera, no molestar, desvíos, ocultar número), prueba de timbre con resultado real, registro de llamadas con borrar una o todas.
- **USB:** dispositivos, SMB, DLNA, expulsar con confirmación y estado «sin USB conectado».

### Avisos — `/api/notify*`

Varias **listas** (un tema de ntfy cada una), por lista una fila por categoría con título y mensaje editables y **variables** (`{nombre}`, `{ip}`, `{duracion}`…) insertables desde un selector, prioridad, etiquetas, filtro de aparatos por grupo/tipo (todos / solo / excepto), horas de silencio y botón de **prueba con resultado real**. El token no se devuelve (`has_token`). **Categorías nuevas de DNS** (sección 3.4, n.º 8).

### Automatizaciones — `/api/automations*`, `/api/dns/scenes*`

- **Tareas:** editor de cron legible con vista previa de las próximas ejecuciones, parámetros según la acción (`wifi`, `reboot`, `ping_watchdog`, `block_group`/`unblock_group`, `guest_wifi`, `speedtest` y las nuevas `dns_domain`, `dns_parental`, `dns_link_ip`), activar/desactivar, **ejecutar ahora** con resultado.
- **Escenas** (opcionales): pasos ordenados mezclando router y DNS, «Aplicar» y «Deshacer», y programación por cron.

### Diagnóstico — `/api/ping`, `/api/maintenance/traceroute|nslookup|speedtest|log`, `/api/dns/why`

- **¿Por qué no carga?** (3.4, n.º 3): comprobaciones en orden y veredicto con acción.
- **Consola de diagnóstico:** ping, traceroute, nslookup y test de velocidad (pestañas por herramienta, salida en bloque monoespaciado porque son datos). Llamadas largas con progreso y cancelación en el cliente.
- **Registros:** registro del router y syslog (configuración), con búsqueda y descarga.

### Mantenimiento — `/api/maintenance*`, `/api/reboot`, `/api/system*`, `/api/xpath`, `/api/expert/*`

Hora (NTP), copia de seguridad (descarga), contraseña del router, reiniciar el router, restablecer de fábrica (confirmación escrita), información y reinicio del dashboard, y la sección **Experto**: explorador de xpaths con lectura y, tras un interruptor con aviso permanente, escritura, alta y baja con confirmación. *Restaurar copia y actualizar firmware siguen sin implementarse* (se explica en pantalla con enlace a 192.168.1.1).

---

## 7. Sistema de componentes

Se construyen una vez, con todos sus estados, antes de las páginas.

| Grupo | Componentes | Estados obligatorios |
|---|---|---|
| Acción | Button (primario, secundario, fantasma, peligro), IconButton + Tooltip, Switch, Kbd | normal, hover, foco, activo, deshabilitado, cargando |
| Entrada | Field (texto, número, contraseña), Select, Radio group, Checkbox, TagInput, Combobox (dispositivos) | vacío, relleno, error, deshabilitado, solo lectura |
| Datos | **Table** (cabeceras ordenables, filtros por columna, selección, filas de 32 px, fila expandible), Badge de estado (icono + texto), Signal (barras + dBm), Meter | cargando, vacío, error, sin resultados |
| Navegación | Rail, Topbar, Tabs, Breadcrumb ligero, Paleta de comandos | activo, foco, colapsado |
| Superficies | Panel (sección con título), Drawer lateral (ficha), Dialog (solo nivel destructivo), Popover/Menu, Toast (con Deshacer) | abierto/cerrado, foco atrapado, Esc |
| Feedback | Skeleton (por forma), EmptyState, ErrorState (con Reintentar), Banner de aviso en línea, «Comprobado en el router» | — |
| Dominio | PathStrip (recorrido), HealthList, ScopeTag (ámbito), TrafficChart, DnsChart (mismo eje), FibreChart, ScheduleGrid (horas y medias horas), DeviceInspector, PairingDialog, LogStream (SSE), DomainActions, DomainList, ProfilePicker, PortTable, QrCode, CronEditor, SceneEditor, WhyWizard, XpathTree | todos los anteriores |

**Gráficas:** SVG propio y pequeño (sin librería), con ejes, rejilla suave, tooltip por cercanía y paleta validada en claro y oscuro. Antes de escribirlas se consulta la skill `dataviz`. Una serie principal con el acento; la segunda (↑ subida) en un neutro con luminosidad distinta, no en un segundo color vivo.

**Iconos:** un solo juego de SVG de 16 px con trazo único (se dibujan o se toman de una librería con licencia compatible; no emojis ni glifos Unicode).


---

## 8. Fases de construcción

Cada fase termina en algo que se puede abrir, mirar y probar. La skill pide mirar el resultado renderizado, **por lotes**: se arregla lo que muestre una captura antes de sacar otra. La parte de backend de NextDNS (B) y el diseño (1) son independientes y pueden avanzar a la vez.

### Fase 0: contexto y red de seguridad (½ día)
1. Rama de trabajo; `pytest` en verde como línea base del backend.
2. `impeccable context` y `init`: crear `PRODUCT.md` (usuario, tarea, tono, restricciones del router y de NextDNS) con los supuestos de la sección 0.
3. **Inventario de paridad:** convertir la sección 6 en `docs/PARIDAD.md` (una casilla por función). Es el criterio de «terminado».
4. Capturas de la UI actual en 1440 y 390 como referencia de contenido (no de diseño).
5. Arranque con `SAGEMCOM_MOCK=1` y nota de qué estados simula el mock.

### Fase B: backend de NextDNS (7–9 días, en paralelo con la fase 1)
- **B0 (½ día):** `scripts/nextdns_probe.py`, de solo lectura. Lo ejecutas tú con tu clave y se confirman las suposiciones de 5.5 antes de fijar el diseño de datos.
- **B1 (1½ días):** `nextdns/client.py` y `nextdns/mock.py` con tests de contrato (errores `200` con `errors[]`, cursor, 429, SSE con reanudación).
- **B2 (2 días):** `app/dns.py`: perfiles, setup, ajustes, listas, reescrituras, parental, analíticas, registros, acceso. Tests contra el simulador.
- **B3 (1½ días):** recolector `dns_samples`, emparejamiento de dispositivos, `dns_health.py`, eventos.
- **B4 (1 día):** categorías nuevas de avisos y acciones nuevas de automatizaciones.
- **B5 (1½ días, opcional):** `app/scenes.py` con aplicar y deshacer.

### Fase 1: dirección y comps (1 día)
1. `new-work-world`: fijar el mundo (candidato: *Recorrido de la señal*, ahora con nodo DNS), tipografía real con `font-fetch`, paleta en OKLCH y validación de contraste en ambos temas.
2. Tres comps de **Inicio** y **Dispositivos (con la ficha unificada abierta)**, a 1440 y 390 px, con un estado a ver en cada una (fibra con −27,8 dBm; NextDNS con IP vinculada desfasada).
3. Elegir con Rodrigo. Escribir **`DESIGN.md`**.
4. Autocomprobación de Impeccable: tapando el nombre, ¿parece un producto de su categoría?, ¿se puede hacer la tarea?, ¿es tan limpio como el estándar y más distintivo?

### Fase 2: fundaciones (1–2 días)
1. `index.html` mínimo, `vendor/`, `tokens.css`, `base.css` (selección, caret, scrollbar, foco, `tabular-nums`, `color-scheme`), fuentes autohospedadas.
2. `api.js` (errores del backend, `X-Router-Verified`, SWR, deduplicado, pausa con pestaña oculta) y `store.js`, con tests `node --test`.
3. Router por hash, shell (rail + topbar), Apariencia, hoja de atajos, **ScopeTag** (marca de ámbito).
4. **Galería de componentes** en `#/_componentes` (solo desarrollo) con todos los estados de la sección 7.

### Fase 3: componentes de datos y paleta (1–2 días)
Table, Drawer, Dialog, Toast con Deshacer, Skeleton/Empty/Error, paleta de comandos y atajos. Aquí se cierra la accesibilidad de teclado de la base.

### Fase 4: páginas de uso diario (4–5 días)
1. **Dispositivos** con la ficha unificada (necesita B2 y B3 para la sección DNS; hasta entonces, contra el simulador).
2. **Inicio** con el recorrido, la salud de la red y la gráfica de tráfico.
3. **Actividad** (resumen, dominios, directo).
4. **Wi‑Fi** (redes, invitados, QR; luego Avanzado).

### Fase 5: configuración (4–5 días)
**Conexión**, **DNS y filtrado** (la mayor: 7 secciones), **Seguridad de red**, **Teléfono y USB**. Los formularios largos usan la barra de cambios; los de riesgo, el patrón 4.3.

### Fase 6: automatización y sistema (3–4 días)
**Avisos**, **Automatizaciones** (tareas y escenas), **Diagnóstico** (con «¿Por qué no carga?»), **Mantenimiento** (con Experto) y los diálogos destructivos.

### Fase 7: verificación y corte (2 días)
1. **Capturas** a 1440 y 390 de cada página, en claro y oscuro, y de cada estado (cargando, error, vacío, NextDNS sin clave, registros desactivados) con los mocks; corregir por lotes.
2. **Auditoría** (Impeccable `audit`, después `polish`): contraste, foco, teclado, `prefers-reduced-motion`, 200 % de zoom, lector de pantalla en tabla y panel.
3. **Lista de Vercel** como checklist sobre el código (se informa como `archivo:línea`).
4. **Paridad:** recorrer `docs/PARIDAD.md` entera contra los mocks y, para las lecturas, contra el router y NextDNS reales.
5. **Rendimiento:** sin recargas con la pestaña oculta, sin peticiones solapadas, una sola conexión SSE por perfil, peso total de la UI < 150 KB sin fuentes.
6. **Corte:** `main.py` apunta a `app/ui/`; se borra `app/static/` y `ui_edit.js`; se actualizan el README (sección «Pestañas» → «Pantallas», estructura, configuración de NextDNS) y `iniciar.ps1` si hiciera falta; `pytest` sigue en verde.

**Esfuerzo orientativo:** 25–32 días de trabajo (unos 17–22 de UI y unos 7–9 de backend de NextDNS; se solapan en parte). Si hay que recortar, se aplaza primero Escenas (B5), luego Wi‑Fi avanzado y Actividad › Eventos e informe.

---

## 9. Riesgos y cómo se controlan

| Riesgo | Control |
|---|---|
| Se pierde una función en el rediseño | `docs/PARIDAD.md` con una casilla por función y recorrido final |
| La API de NextDNS cambia (está en beta) | Un solo cliente con tests de contrato; el resto del código no ve la API |
| La clave de NextDNS da acceso a toda la cuenta y no sé si existen claves de solo lectura | Solo vive en `.env` y en el servidor; nunca en el navegador, ni en logs ni en respuestas; `updateToken` siempre redactado |
| Los registros DNS son datos muy personales | Todo local; `dns_samples` solo guarda recuentos, no dominios; ajuste de retención y privacidad en Registros; el directo no se persiste |
| Creer que se bloquea un aparato y se bloquea toda la red | Ámbito visible en cada control (3.1) y texto explícito en la ficha |
| Cambiar los DNS del router y quedarse sin Internet | Patrón de riesgo 4.3 más prueba de resolución y vuelta atrás automática de 60 s |
| La IP pública cambia y NextDNS deja de filtrar | Comprobación de salud n.º 2, aviso por ntfy y acción «Vincular ahora» (también programable) |
| Escritura en el router o en NextDNS durante las pruebas | Desarrollo contra los dos simuladores; con servicios reales, solo lecturas hasta la fase 7 y escrituras de prueba en un perfil de pruebas |
| Límite de 300 lecturas/min por perfil | Una sola conexión SSE, recolector cada 5 min, pausa con la pestaña oculta, caché y espera en 429 |
| No puedo probar contra la API real desde este entorno | Sonda de solo lectura que ejecutas tú (5.5) antes de fijar el diseño de datos |
| El router lento hace parecer rota la UI | SWR + esqueletos + texto que explica la espera; nunca bloquear la pantalla |
| La UI se vuelve a enredar | Componentes pequeños, una página por archivo, tokens como única fuente de color, `DESIGN.md` como contrato |
| Se reintroduce estética de «hecho con IA» | Lista de «Lo que NO se hace» (2.4) revisada en cada captura |

---

## 10. Decisiones tomadas (16‑dic‑2026)

| # | Decisión | Estado |
|---|---|---|
| 1 | **Perfiles de NextDNS:** hay dos. El panel soporta uno o varios, así que no condiciona nada; si más adelante se pasa a uno solo, no hay que cambiar el diseño. | Cerrada |
| 2 | **Stack:** Preact + htm + signals sin build, con los archivos versionados en el repo. | Aceptada por defecto (Rodrigo no tiene preferencia técnica; revisable en la fase 2) |
| 3 | **Modo edición (✎):** se elimina y lo sustituye un panel de Apariencia (claro/oscuro/auto y densidad). | Sí |
| 4 | **Dirección visual:** «Recorrido de la señal» con nodo DNS y un solo acento azul‑verdoso, sin violeta; se confirma con tres maquetas en la fase 1. | Sí |
| 5 | **Móvil:** el servidor no se abre a la red; 390 px es solo ventana estrecha. | Sí |
| 6 | **Por dónde empezar:** Dispositivos con la ficha unificada. | Sí |
| 7 | **Escenas (B5):** al final, solo si sobra tiempo. | Sí |
| 8 | **Clave de NextDNS:** en `.env`, nunca en el navegador. | Sí |
| 9 | **Sonda de solo lectura:** escrita (`scripts/nextdns_probe.py`, con tests). La ejecuta Rodrigo con su clave **más adelante** y pega la salida. | Pendiente de ejecutar |

**Qué bloquea y qué no la sonda:** el diseño visual, las fundaciones y la parte del router no dependen de ella. Lo único que espera a la salida de la sonda es fijar el modelo de datos de NextDNS (emparejamiento de dispositivos, uso de `setup.ipv4` frente a Linked IP, `dnsRebinding` con nombres locales). Hasta entonces la fase B trabaja contra el simulador.
