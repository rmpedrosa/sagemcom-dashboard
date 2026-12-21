# Ideas pendientes (hablado, sin programar)

## Usuarios y permisos dentro de casa

Sin abrirlo fuera de casa. Idea del usuario: permisos muy finos, como los tokens de GitHub.

- Cada permiso es una pareja **acción + alcance**, por ejemplo «control parental: editar» sobre el grupo «aparatos de los niños».
- Un usuario tiene varios permisos. Para que escale: **roles reutilizables** asignados a **grupos de aparatos** (un aparato nuevo hereda los permisos al entrar en su grupo). Se apoya en `/api/extras/groups`.
- Ejemplo: un usuario para el padre que edite el control parental solo de ciertos aparatos.
- Las acciones peligrosas (reiniciar, restaurar, claves, puertos/DMZ, DNS, modo experto) solo para el administrador.
- El historial de consultas DNS revela qué webs visita cada uno: solo administrador por defecto.
- Los permisos se comprueban **en el servidor**, no solo ocultando botones.
- Contraseña con hash, límite de intentos, sesión con cookie. En la red de casa viaja sin cifrar si no hay HTTPS: hace falta un certificado local. El servidor debería escuchar en la red de casa (hoy solo en 127.0.0.1) y el PC estar encendido.
- Registro de quién hizo qué (ya existe la tabla de eventos).
- Defensa barata previa: rechazar peticiones con `Host` u `Origin` inesperados.

## «Optimizar conexión» (placebo) — construido (`app/optimize.py`)

Acción genérica en el menú de cualquier aparato que el usuario controle. No cambia nada en el router.

- Usa datos reales: mide la latencia del aparato (ping) para enseñar un antes y un después creíbles.
- Fases con nombres técnicos y tiempos algo aleatorios («analizando interferencias», «ajustando prioridad…»), de uno a dos minutos, con la barra a veces parada y el aviso «no apagues el aparato».
- Al final: «los cambios terminarán de aplicarse en los próximos 15 minutos».
- Enfriamiento entre usos y, a veces, «tu conexión ya está optimizada».
- Para el administrador, cada uso queda en el registro marcado como **placebo**.

## Cómo encajan las rutas, el login y el HTTPS

Decisión: abrir el panel a la red de casa **solo cuando haya login y permisos**, y con HTTPS.

- **Un único punto de control** delante de pantallas y API (hoy ya son las dos únicas familias de rutas). Sin cookie válida: las pantallas redirigen a `/entrar` y `/api/*` responde 401. Con cookie: cada ruta de la API comprueba su permiso.
- Ocultar pantallas no protege nada; lo que protege es que **cada petición a la API** valide la cookie y el permiso en el servidor.
- API ordenada por recurso (aparatos → un aparato → control parental) para que cada ruta encaje con una pareja **acción + alcance**.

### HTTPS en casa
- Los navegadores y WebAuthn quieren un **nombre**, no una IP: algo como `panel.casa`, resuelto por el DNS del router o por una reescritura de NextDNS (ya prevista en «Nombres locales»).
- Un proxy delante (p. ej. Caddy, que genera una autoridad de certificación local) o certificados de `mkcert`; hay que instalar el certificado raíz en los aparatos que usen el panel.
- El PC con IP fija (o reserva DHCP) y el servidor escuchando solo en la red local, con el cortafuegos de Windows limitado a la red privada.

### Login: no montarlo de cero
Opciones, de menos a más peso:
1. **Librería dentro de la app** (usuarios locales con hash `argon2`, sesión en cookie firmada `HttpOnly` + `SameSite`, límite de intentos; opcionalmente passkeys con `py_webauthn`). Es poco código y está muy probado; los permisos finos los pone el panel.
2. **Proveedor de identidad aparte** (Authelia, Pocket ID, Authentik, Keycloak): usuarios, passkeys y 2FA ya hechos; el panel solo valida el token (OIDC). Es otro servicio que mantener.
3. **Entrar con Google** (OIDC): cómodo, pero Google no admite redirecciones a IPs ni a nombres privados como `.casa`, y **si se cae Internet no puedes entrar a diagnosticarlo**. Solo como opción extra, nunca la única.
- En cualquier caso, un **administrador local de emergencia** que no dependa de Internet.

### Decisión sobre el login (20/12/2026)
- **Sin dependencias externas**: usuarios locales dentro del panel, contraseñas con hash `argon2`, sesión en cookie firmada. Nada de Google ni de servicios en Internet; debe funcionar con la conexión caída.
- **Sin passkeys** (por ahora). Usuario y contraseña.
- HTTPS con **certificado de una autoridad local** (Caddy interno o `mkcert`), nunca Let's Encrypt (necesitaría un dominio público y salir a Internet).
- Recuperación: restablecer la contraseña del administrador con un comando en el propio PC, sin correo ni servicios externos.

### Aparatos «simulados» para el tutor (placebo de control parental) — 20/12/2026
Decidido en conversación (sin construir). Descartada la alternativa de «infraestructura» visible, porque el portátil, el móvil o la tablet del administrador también son esenciales.
- Marca por aparato `simulado_para: [usuarios]` (solo el admin la ve y la edita). Para esos usuarios el aparato aparece en su lista de control parental con las mismas opciones.
- Al poner horario o bloqueo: el panel lo guarda y lo muestra como activo, pero **nunca llega al router ni a NextDNS** (el filtro va en la capa que escribe al router, no en la UI).
- Acciones de grupo (bloquear grupo, horario de grupo, lote) **saltan** los aparatos simulados; un test lo exige.
- Puntos por donde se delataría, a cuidar: gráficas de conectividad y actividad de ese aparato (mostrar solo lo permitido o nada), avisos ntfy del tutor, «último visto», contador de conectados.
- Registro de auditoría del admin: cada acción simulada queda marcada **«simulado»**, para que tú sepas siempre qué es real.
- Riesgo asumido por Rodrigo: si se descubre, pierde la confianza en todo el panel.
