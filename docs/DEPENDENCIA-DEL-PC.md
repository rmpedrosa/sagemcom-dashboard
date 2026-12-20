# Qué pasa si el PC no está siempre encendido

Revisado en el código (20/12/2026). Hay cosas que viven **en el router** y siguen funcionando sin el panel, y cosas que **ejecuta el panel** y se paran.

## Sigue funcionando con el PC apagado (lo guarda el router o NextDNS)
- Horarios de Internet por aparato y bloqueos fijos (`BlacklistedSchedule` del router).
- IPs fijas (reservas DHCP), DHCP, puertos, DMZ, cortafuegos, UPnP.
- Estado de las redes Wi-Fi y su configuración; USB y teléfono.
- NextDNS: el router reparte sus servidores por DHCP; filtros y listas viven en la nube.

## Se para sin el panel (lo ejecuta el panel, `app/automations.py`, `extras.py`, `notify.py`)
| Función | Qué pasa con el PC apagado | Al volver a encenderlo |
|---|---|---|
| **Bloqueo temporal** («30 min») | Se bloquea en el router, pero quien lo desbloquea es el panel: **el aparato sigue bloqueado** hasta que vuelva | Se desbloquea a los 5 s (queda guardado en la base) |
| **Horarios de Wi-Fi** (el router no los tiene) | La red se queda como estaba (puede quedarse apagada de día o encendida de noche) | Se aplican al arrancar y cada hora |
| **Wi-Fi de invitados con tiempo** | Sigue encendida pasado el tiempo | Se apaga a los 5 s |
| **Automatizaciones (cron)** | Se pierden las que tocaban | **No se recuperan** (no hay «ejecutar si se perdió») |
| **Avisos ntfy** (Internet caído, intruso, aparato nuevo, fibra…) | **Ninguno**: los detecta el panel al leer el router | No se avisa de lo ocurrido mientras estuvo apagado |
| **Resumen semanal** (domingo 20:00) | No sale | No se recupera |
| **Gráficas e historial** | Huecos sin datos | Siguen desde ahí |
| **Acceso al panel** y futuros avisos «te quedan 20 min» | No disponibles | — |

## Qué convendría cambiar
1. **Mover el panel a algo siempre encendido y de poco consumo** (Raspberry Pi, mini PC o NAS). Es lo único que resuelve el aviso de «Internet caído» y los bloqueos temporales. Todo es Python + SQLite, así que se puede empaquetar con **Docker** o un servicio **systemd** (y en Windows, como tarea al iniciar sesión mientras tanto). El router mide el consumo de un Pi en ~3 W.
2. **Recuperar lo perdido al arrancar** (cambios pequeños, útiles aunque el PC esté siempre encendido):
   - automatizaciones con «ejecutar al arrancar si se perdió» (opcional por automatización, con un margen);
   - evento «El panel estuvo apagado de HH:MM a HH:MM» (explica los huecos de las gráficas) y un aviso ntfy al volver;
   - los bloqueos temporales largos se hacen con el **horario del router** cuando sea posible, para que no dependan del panel.
3. **Aviso de que el panel se ha parado**: un servicio externo que espere un «latido» (o un segundo aparato) y avise por ntfy si deja de llegar. Opcional.
4. **Mientras siga en Windows**: arranque automático con Windows, plan de energía sin suspensión, IP fija y firewall (ya previsto).

## Decisión (20/12/2026): el PC no estará siempre encendido → datos solo del router y de NextDNS
Principio: **ninguna pantalla depende de lo que el panel haya ido apuntando mientras estaba encendido.** La verdad está en dos sitios que sí están siempre en marcha:
- **Router** (en directo): aparatos conectados, estado de la fibra, uptime del router y de la conexión, registro del router, horarios y bloqueos.
- **NextDNS** (nube, con su propio historial según la retención del perfil): consultas por hora, bloqueadas, dominios, aparatos con perfil propio.

Lo que guarda el panel y **sí** debe conservar (no son «datos del router»): usuarios, permisos, propietarios, grupos, notas, tipos, vínculos de MAC, automatizaciones. Van por MAC, en SQLite, con copia de seguridad.

Consecuencias a aplicar:
1. **Actividad e historial** (gráficas de DNS, dominios, tendencias) salen de la API de NextDNS, no de muestras del panel. Sin huecos por apagarse el PC.
2. **Caídas de Internet y reinicios**: se deducen a posteriori del uptime de la conexión y del registro del router («Internet estuvo caído ~12 min a las 03:10»), no de un sondeo continuo. Tráfico: solo totales desde el último arranque del router (sin serie temporal propia).
3. Las muestras que toma el panel (`collect`) pasan a ser **opcionales** y se etiquetan «desde que el panel está encendido».
4. Los avisos que exigen vigilancia continua (**Internet caído en el momento**, intruso de madrugada, «te quedan 20 min») **solo funcionan con el panel encendido**: ni el router ni NextDNS pueden empujarlos. Se mantienen como «mientras el panel esté en marcha» y se dice claramente en la pantalla de Avisos. Cuando haya un aparato siempre encendido, bastará con moverlo allí.
5. Bloqueos temporales: usar el horario del router siempre que se pueda (no depende del panel).
