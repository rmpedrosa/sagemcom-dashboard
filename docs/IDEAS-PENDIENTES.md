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

## «Optimizar conexión» (placebo)

Acción genérica en el menú de cualquier aparato que el usuario controle. No cambia nada en el router.

- Usa datos reales: mide la latencia del aparato (ping) para enseñar un antes y un después creíbles.
- Fases con nombres técnicos y tiempos algo aleatorios («analizando interferencias», «ajustando prioridad…»), de uno a dos minutos, con la barra a veces parada y el aviso «no apagues el aparato».
- Al final: «los cambios terminarán de aplicarse en los próximos 15 minutos».
- Enfriamiento entre usos y, a veces, «tu conexión ya está optimizada».
- Para el administrador, cada uso queda en el registro marcado como **placebo**.
