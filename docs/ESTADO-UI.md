# Estado de la interfaz nueva

Última revisión: 20/12/2026. La UI vive en `app/ui/` y se sirve en `/`; la anterior sigue en `/legacy/`.
Para verla sin router: `SAGEMCOM_MOCK=1 uvicorn app.main:app --port 8765` y abrir <http://127.0.0.1:8765/>. Las rutas son limpias (`/dispositivos`, `/dns/filtrado`…); los enlaces antiguos con `#/` se convierten solos.

## Hecho (funciona contra el backend actual, probado con el router simulado)

| Pantalla | Contenido |
|---|---|
| Inicio | «Recorrido de la señal» (fibra → router → DNS → Wi‑Fi → dispositivos), tráfico, eventos, salud de la red, conectados |
| Dispositivos | Vista de tabla o de mapa de red (cable y cada SSID con sus aparatos), unir varias MAC en una ficha, edición rápida desde el menú de la fila. Tabla con búsqueda, filtros, orden, selección múltiple y acciones en bloque, menú por fila, exportar CSV, inspector (resumen, IP fija, bloqueo temporal, horario 7×24, DNS) |
| Actividad | Resumen (tráfico + consultas DNS), dominios, consultas en directo, eventos e informe de 7 días |
| Conexión | Fibra y WAN, identidad de la red, DHCP, IPs fijas |
| DNS y filtrado | Servidores, filtrado, control parental, listas, nombres locales, registros, perfiles y acceso |
| Wi‑Fi | Redes (nombre, clave, visibilidad, QR, clientes), invitados, canales y band steering, seguridad avanzada |
| Seguridad de red | Cortafuegos, UPnP, puertos abiertos, DMZ, acceso al router |
| Teléfono y USB | Línea, funciones, registro de llamadas, volúmenes, Samba y DLNA |
| Avisos | Listas ntfy, tipos de aviso, horas de silencio, prueba |
| Automatizaciones | Crear, editar, pausar, ejecutar ahora |
| Diagnóstico | «¿Por qué no carga?» (6 pasos), ping, nslookup, traceroute, test de velocidad |
| Mantenimiento | Información, reinicio y restauración con confirmación escrita, hora, syslog, DNS dinámico, contraseña, copia, registro, explorador de xpath |

Transversal: paleta `Ctrl K`, atajos `G`+letra, tema claro/oscuro/auto y densidad, menú lateral que pasa a cajón en móvil,
esqueletos de carga, avisos con «Comprobado en el router», confirmaciones para lo destructivo, fuentes propias (IBM Plex).

## NextDNS: datos de ejemplo

El backend todavía no tiene `/api/dns/*`. Cuando esas rutas devuelven 404, la UI usa `app/ui/js/dns-demo.js`
(datos en memoria) y lo avisa con la etiqueta «NextDNS: datos de ejemplo» en la barra superior.
Con datos de ejemplo **nunca** se escribe en el router (p. ej. «Usar NextDNS en toda la red» queda desactivado) ni se envía nada a NextDNS.

## Pendiente

1. **Backend NextDNS: escrito, sin probar con tu cuenta.** `nextdns/client.py` y `app/dns.py` (con pruebas con un cliente simulado). Para activarlo, pon `NEXTDNS_API_KEY` (y `NEXTDNS_PROFILE` con el id del perfil de la red) en `.env`; sin clave todo sigue con datos de ejemplo. Falta contrastarlo con la salida real de `scripts/nextdns_probe.py`: control parental, acceso compartido y escritura de IP vinculada. Plan original (aditivo): `nextdns/client.py` (proxy con `X-Api-Key` desde `.env`, límites de 300/60 por minuto, `200` con `errors[]`), `nextdns/mock.py`, `app/dns.py` con las rutas que usa `dns-demo.js`, y `app/dns_health.py`. Antes, que el usuario ejecute `scripts/nextdns_probe.py` con su clave.
2. ~~Consultas en directo reales en Actividad > Directo~~ — hecho (21/12): `GET /api/dns/logs` con sondeo cada 3 s (no SSE: más simple y suficiente). Sin probar con tu cuenta real; la forma de los datos coincide con la salida de la sonda.
3. Grupos de dispositivos (`/api/extras/groups`) en la tabla y en el inspector.
4. ~~Wi‑Fi: escaneo de canales, filtro MAC y horario por red~~ — hecho (21/12) en la pantalla nueva: Canales (ancho, potencia, redes vecinas con canal recomendado) y Seguridad avanzada (filtro MAC y horario por red). Probado solo con el router simulado.
5. Escenas («Modo noche», «Invitados») que combinan router y NextDNS.
6. Pruebas automáticas del front (hoy se ha verificado a mano con Playwright) y revisión de accesibilidad con lector de pantalla.
7. **No retirar `app/static/` todavía**: `/legacy/` conserva el pulido de la rama `ui-polish` (decisión 21/12: la UI nueva en `/` es la que se usa; `/legacy/` se queda de referencia hasta decidir si se porta ese estilo).

## Copias del router: exportar sí, importar pendiente (20/12/2026)
- **Exportar**: ya está (Mantenimiento → «Contraseña y copias» → Descargar copia; `GET /api/maintenance/backup`, `getDownloadURI` sobre `VendorConfigFile[DEVICE_CONFIG]`).
- **Importar/restaurar**: no es un XPath. En la web del router es una **subida de archivo** (multipart a `/cgi/upload`) más una llamada para aplicarla; no se ha implementado porque no se conoce el protocolo exacto ni se puede probar sin riesgo (una restauración mal hecha puede dejar el router sin red).
- Siguiente paso: ejecutar `python scripts/router_restore_probe.py > restaurar.txt` en el PC (solo lectura, no escribe nada en el router ni incluye contraseñas) y pegar el resultado. Con eso se implementa la restauración con: copia automática previa, comprobación del archivo, confirmación escribiendo una frase y opción desactivada por defecto hasta probarla.
- Aviso de «intruso de madrugada» retirado (20/12).
