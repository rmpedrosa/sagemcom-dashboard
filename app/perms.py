"""Permisos por acción y aparato (modelo de docs/PLAN-AUTH.md §12).

Una *concesión* dice permitir/denegar, qué acciones y sobre qué aparatos
(todo, propietarios, grupos, aparatos sueltos, con excepciones). Denegar gana a permitir.
El rol «admin» puede todo. La tabla RULES liga cada endpoint de la API con una acción;
lo que no esté en la tabla solo lo puede usar un administrador.
"""

import json
import re
import threading
import time

from . import history, router
from .history import _db

# Acción → (texto, riesgo 0-2, ¿se concede por aparato?). Solo las acciones con aparato admiten objetivo.
ACTIONS: dict[str, tuple[str, int, bool]] = {
    "dispositivos.ver": ("Ver aparatos", 1, True),
    "dispositivos.editar": ("Editar nombre, tipo y notas", 1, True),
    "dispositivos.ip_fija": ("Fijar o quitar la IP", 1, True),
    "dispositivos.bloquear": ("Bloquear aparatos", 1, True),
    "dispositivos.horario": ("Horarios de Internet", 1, True),
    "optimizar.usar": ("Optimizar la conexión de un aparato", 0, True),
    "dispositivos.lote": ("Acciones en lote e importar", 1, False),
    "dispositivos.exportar": ("Exportar la lista", 1, False),
    "dispositivos.propietario": ("Cambiar propietario de un aparato", 2, False),
    "grupos.ver": ("Ver grupos", 0, False),
    "grupos.editar": ("Editar grupos", 1, False),
    "actividad.ver_todo": ("Ver la actividad de toda la red", 1, False),
    "dns.ver_config": ("Ver la configuración de NextDNS", 0, False),
    "dns.editar_ajustes": ("Cambiar ajustes de NextDNS", 1, False),
    "dns.listas": ("Listas de permitidos y bloqueados", 1, False),
    "dns.reescrituras": ("Reescrituras DNS", 2, False),
    "dns.perfiles": ("Crear y borrar perfiles de NextDNS", 2, False),
    "dns.actividad": ("Ver dominios visitados", 2, False),
    "dns.logs_borrar": ("Borrar el historial DNS", 2, False),
    "red.ver": ("Ver el estado de la red", 0, False),
    "red.puertos": ("Puertos y DMZ", 2, False),
    "red.dhcp": ("DHCP", 2, False),
    "red.dns": ("DNS del router", 2, False),
    "red.firewall_upnp": ("Cortafuegos y UPnP", 2, False),
    "wifi.ver": ("Ver las redes Wi-Fi", 0, False),
    "wifi.clave": ("Ver la clave Wi-Fi y el QR", 1, False),
    "wifi.encender_apagar": ("Encender o apagar redes Wi-Fi", 1, False),
    "wifi.editar": ("Cambiar nombre o clave del Wi-Fi", 2, False),
    "wifi.canal": ("Canal y escaneo Wi-Fi", 1, False),
    "wifi.filtro_mac": ("Filtro MAC", 2, False),
    "wifi.wps": ("WPS", 2, False),
    "invitados.gestionar": ("Wi-Fi de invitados", 1, False),
    "telefono.ver": ("Ver teléfono", 0, False),
    "telefono.editar": ("Editar teléfono", 1, False),
    "telefono.probar": ("Probar timbre", 0, False),
    "usb.ver": ("Ver USB", 0, False),
    "usb.editar": ("Compartir USB", 2, False),
    "usb.expulsar": ("Expulsar USB", 2, False),
    "diagnostico.ver": ("Ver diagnóstico y registro", 1, False),
    "diagnostico.ejecutar": ("Ping, traceroute, nslookup, velocidad", 0, False),
    "mantenimiento.config": ("Hora, DynDNS, acceso remoto, syslog", 2, False),
    "mantenimiento.copia": ("Copia de seguridad", 2, False),
    "router.reiniciar": ("Reiniciar el router", 2, False),
    "router.contrasena": ("Contraseña del router", 2, False),
    "router.factory_reset": ("Restablecer de fábrica", 2, False),
    "auto.ver": ("Ver automatizaciones", 1, False),
    "auto.ejecutar": ("Ejecutar automatizaciones", 1, False),
    "auto.editar": ("Editar automatizaciones", 2, False),
    "avisos.ver": ("Ver avisos", 0, False),
    "avisos.editar": ("Editar avisos", 1, False),
    "avisos.probar": ("Probar avisos", 0, False),
    "ui.personalizar": ("Personalizar la interfaz", 0, False),
    "experto.xpath": ("Acceso experto (XPath crudo)", 2, False),
}
SELF = "*sesion"  # cualquier usuario con sesión

# (método, ruta, acción, ámbito). Ámbito: None · "all" (hay que poder sobre todos los aparatos) ·
# "mac"/"uid" (aparato de la ruta) · "filter" (la ruta filtra su respuesta). El primero que encaje gana.
_R = [
    ("GET", "/api/status", "red.ver", None),
    ("GET", "/api/system", "red.ver", None),
    ("POST", "/api/system/restart", "router.reiniciar", None),
    ("GET", "/api/history", "red.ver", None),
    ("GET", "/api/events", "actividad.ver_todo", None),
    ("GET", "/api/extras/report", "actividad.ver_todo", None),
    ("GET", "/api/parental", "dispositivos.ver", "all"),
    ("GET", "/api/xpath", "experto.xpath", None),
    ("POST", "/api/ping", "diagnostico.ejecutar", None),
    ("POST", "/api/reboot", "router.reiniciar", None),
    ("GET", "/api/ui", SELF, None),
    ("PUT", "/api/ui/text", "ui.personalizar", None),
    ("DELETE", "/api/ui/texts", "ui.personalizar", None),
    ("PUT", "/api/ui/theme", "ui.personalizar", None),
    ("DELETE", "/api/ui/theme", "ui.personalizar", None),
    # aparatos
    ("GET", "/api/hosts", "dispositivos.ver", "filter"),
    ("GET", "/api/hosts/links", "dispositivos.ver", "all"),
    ("PUT", "/api/hosts/links", "dispositivos.editar", "all"),
    ("DELETE", "/api/hosts/links/{mac}", "dispositivos.editar", "all"),
    ("GET", "/api/hosts/export.csv", "dispositivos.exportar", "all"),
    ("POST", "/api/hosts/bulk", "dispositivos.lote", "all"),
    ("POST", "/api/optimize/{uid}", "optimizar.usar", "uid"),
    ("POST", "/api/hosts/import/preview", "dispositivos.lote", "all"),
    ("POST", "/api/hosts/import/apply", "dispositivos.lote", "all"),
    ("POST", "/api/hosts/{mac}/known", "dispositivos.editar", "mac"),
    ("POST", "/api/hosts/{uid}/name", "dispositivos.editar", "uid"),
    ("PUT", "/api/hosts/{uid}/details", "dispositivos.editar", "uid"),
    ("POST", "/api/hosts/{uid}/block", "dispositivos.bloquear", "uid"),
    ("GET", "/api/hosts/{uid}/schedule", "dispositivos.ver", "uid"),
    ("PUT", "/api/hosts/{uid}/schedule", "dispositivos.horario", "uid"),
    ("GET", "/api/extras/groups", "grupos.ver", None),
    ("PUT", "/api/extras/groups/{n}", "grupos.editar", None),
    ("DELETE", "/api/extras/groups/{n}", "grupos.editar", None),
    ("POST", "/api/extras/groups/{n}/block", "dispositivos.bloquear", "all"),
    ("PUT", "/api/extras/groups/{n}/schedule", "dispositivos.horario", "all"),
    ("GET", "/api/extras/guest", "invitados.gestionar", None),
    ("POST", "/api/extras/guest", "invitados.gestionar", None),
    ("DELETE", "/api/extras/guest", "invitados.gestionar", None),
    # wifi
    ("GET", "/api/wifi", "wifi.ver", None),
    ("GET", "/api/wifi/details", "wifi.ver", None),
    ("GET", "/api/wifi/{a}/qr.svg", "wifi.clave", None),
    ("POST", "/api/wifi/{a}", "wifi.encender_apagar", None),
    ("PATCH", "/api/wifi/{a}", "wifi.editar", None),
    ("POST", "/api/radios/{r}/channel", "wifi.canal", None),
    ("GET", "/api/wifi/advanced", "wifi.ver", None),
    ("PUT", "/api/wifi/advanced/ap/{a}", "wifi.editar", None),
    ("POST", "/api/wifi/advanced/ap/{a}/wps", "wifi.wps", None),
    ("PUT", "/api/wifi/advanced/ap/{a}/macfilter", "wifi.filtro_mac", None),
    ("PUT", "/api/wifi/advanced/radio/{r}", "wifi.canal", None),
    ("PUT", "/api/wifi/advanced/bandsteering", "wifi.canal", None),
    ("POST", "/api/wifi/advanced/scan/{r}", "wifi.canal", None),
    ("PUT", "/api/wifi/advanced/schedule/{a}", "wifi.editar", None),
    # red
    ("GET", "/api/network", "red.ver", None),
    ("POST", "/api/network/portforwards", "red.puertos", None),
    ("PUT", "/api/network/portforwards/{u}", "red.puertos", None),
    ("DELETE", "/api/network/portforwards/{u}", "red.puertos", None),
    ("PUT", "/api/network/dmz", "red.puertos", None),
    ("POST", "/api/network/reservations", "dispositivos.ip_fija", "all"),
    ("DELETE", "/api/network/reservations/{a}", "dispositivos.ip_fija", "all"),
    ("PUT", "/api/network/dhcp", "red.dhcp", None),
    ("PUT", "/api/network/dns", "red.dns", None),
    ("PUT", "/api/network/firewall", "red.firewall_upnp", None),
    ("PUT", "/api/network/upnp", "red.firewall_upnp", None),
    # teléfono y usb
    ("GET", "/api/phone", "telefono.ver", None),
    ("PUT", "/api/phone/lines/{u}", "telefono.editar", None),
    ("POST", "/api/phone/ring-test", "telefono.probar", None),
    ("DELETE", "/api/phone/calls", "telefono.editar", None),
    ("DELETE", "/api/phone/calls/{u}", "telefono.editar", None),
    ("GET", "/api/usb", "usb.ver", None),
    ("PUT", "/api/usb/smb", "usb.editar", None),
    ("PUT", "/api/usb/dlna", "usb.editar", None),
    ("POST", "/api/usb/eject", "usb.expulsar", None),
    # diagnóstico y mantenimiento
    ("GET", "/api/maintenance", "diagnostico.ver", None),
    ("GET", "/api/maintenance/log", "diagnostico.ver", None),
    ("POST", "/api/maintenance/traceroute", "diagnostico.ejecutar", None),
    ("POST", "/api/maintenance/nslookup", "diagnostico.ejecutar", None),
    ("POST", "/api/maintenance/speedtest", "diagnostico.ejecutar", None),
    ("GET", "/api/maintenance/backup", "mantenimiento.copia", None),
    ("PUT", "/api/maintenance/ntp", "mantenimiento.config", None),
    ("PUT", "/api/maintenance/dyndns", "mantenimiento.config", None),
    ("PUT", "/api/maintenance/remote-access", "mantenimiento.config", None),
    ("PUT", "/api/maintenance/syslog", "mantenimiento.config", None),
    ("POST", "/api/maintenance/password", "router.contrasena", None),
    ("POST", "/api/maintenance/factory-reset", "router.factory_reset", None),
    # automatizaciones y avisos
    ("GET", "/api/automations", "auto.ver", None),
    ("GET", "/api/automations/actions", "auto.ver", None),
    ("PUT", "/api/automations", "auto.editar", None),
    ("POST", "/api/automations/{i}/run", "auto.ejecutar", None),
    ("GET", "/api/notify", "avisos.ver", None),
    ("POST", "/api/notify/lists", "avisos.editar", None),
    ("PUT", "/api/notify/lists/{l}", "avisos.editar", None),
    ("DELETE", "/api/notify/lists/{l}", "avisos.editar", None),
    ("POST", "/api/notify/lists/{l}/test", "avisos.probar", None),
    # nextdns
    ("GET", "/api/dns/profiles", "dns.ver_config", None),
    ("GET", "/api/dns/health", "dns.ver_config", None),
    ("GET", "/api/dns/setup", "dns.ver_config", None),
    ("GET", "/api/dns/access", "dns.ver_config", None),
    ("GET", "/api/dns/settings", "dns.ver_config", None),
    ("GET", "/api/dns/rewrites", "dns.ver_config", None),
    ("GET", "/api/dns/lists/{w}", "dns.ver_config", None),
    ("GET", "/api/dns/overview", "dns.actividad", None),
    ("GET", "/api/dns/series", "dns.actividad", None),
    ("GET", "/api/dns/domains", "dns.actividad", None),
    ("GET", "/api/dns/devices", "dns.actividad", None),
    ("GET", "/api/dns/logs", "dns.actividad", None),
    ("PATCH", "/api/dns/settings", "dns.editar_ajustes", None),
    ("GET", "/api/dns/catalog", "dns.ver_config", None),
    ("POST", "/api/dns/parental/{k}", "dns.editar_ajustes", None),
    ("PATCH", "/api/dns/parental/{k}/{i}", "dns.editar_ajustes", None),
    ("DELETE", "/api/dns/parental/{k}/{i}", "dns.editar_ajustes", None),
    ("POST", "/api/dns/lists/{w}", "dns.listas", None),
    ("PATCH", "/api/dns/lists/{w}/{i}", "dns.listas", None),
    ("DELETE", "/api/dns/lists/{w}/{i}", "dns.listas", None),
    ("POST", "/api/dns/profiles", "dns.perfiles", None),
    ("DELETE", "/api/dns/profiles/{p}", "dns.perfiles", None),
    ("POST", "/api/dns/rewrites", "dns.reescrituras", None),
    ("DELETE", "/api/dns/rewrites/{r}", "dns.reescrituras", None),
    ("DELETE", "/api/dns/logs", "dns.logs_borrar", None),
    # acceso experto
    ("GET", "/api/expert/danger", "experto.xpath", None),
    ("POST", "/api/expert/set", "experto.xpath", None),
    ("POST", "/api/expert/add", "experto.xpath", None),
    ("POST", "/api/expert/delete", "experto.xpath", None),
]


def _rx(pattern: str):
    return re.compile("^" + re.sub(r"\{\w+\}", "[^/]+", pattern) + "$")


RULES = [(m, _rx(p), p, a, s) for m, p, a, s in _R]
_SEG = re.compile(r"\{(\w+)\}")


def match_rule(method: str, path: str):
    """(acción, ámbito, patrón) de la ruta, o None si no está en la tabla (solo administradores)."""
    for m, rx, pat, action, scope in RULES:
        if m == method and rx.match(path):
            return action, scope, pat
    return None


def route_param(pattern: str, path: str, name: str) -> str | None:
    """Valor de {name} en la ruta (p. ej. el uid)."""
    names = _SEG.findall(pattern)
    parts = re.match(re.sub(r"\{\w+\}", "([^/]+)", "^" + pattern + "$"), path)
    return parts.group(1 + names.index(name)) if parts and name in names else None


# ---- concesiones -----------------------------------------------------------------------------

SCHEMA = """
CREATE TABLE IF NOT EXISTS grants (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, effect TEXT NOT NULL,
    actions TEXT NOT NULL, target TEXT NOT NULL, exclude TEXT NOT NULL, note TEXT);
CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL, user TEXT, action TEXT, target TEXT, ok INTEGER, ip TEXT);
"""
_ready: set[str] = set()
_lock = threading.Lock()


def _ensure():
    key = str(history.settings.db_path)
    if key not in _ready:
        with _db() as db:
            db.executescript(SCHEMA)
        _ready.add(key)


def _clean_sel(sel: dict | None) -> dict:
    sel = sel or {}
    out = {"all": bool(sel.get("all"))}
    for k in ("owners", "groups", "devices"):
        vals = sel.get(k) or []
        out[k] = sorted({str(v).strip().lower() if k != "groups" else str(v).strip() for v in vals if str(v).strip()})
    return out


def clean_grant(g: dict) -> dict:
    if g.get("effect") not in ("allow", "deny"):
        raise ValueError("El efecto de un permiso es «allow» o «deny»")
    acts = sorted({str(a) for a in g.get("actions") or []})
    bad = [a for a in acts if a not in ACTIONS]
    if not acts or bad:
        raise ValueError(f"Acción desconocida: {bad[0]}" if bad else "Un permiso necesita al menos una acción")
    target, exclude = _clean_sel(g.get("target")), _clean_sel(g.get("exclude"))
    if any(ACTIONS[a][2] for a in acts) and not (target["all"] or target["owners"] or target["groups"] or target["devices"]):
        raise ValueError("Elige sobre qué aparatos (todo, propietario, grupo o aparatos)")
    return {"effect": g["effect"], "actions": acts, "target": target, "exclude": exclude, "note": str(g.get("note") or "")[:200]}


def grants_of(user_id: int) -> list[dict]:
    _ensure()
    with _db() as db:
        rows = db.execute("SELECT * FROM grants WHERE user_id = ? ORDER BY id", (user_id,)).fetchall()
    return [{"id": r["id"], "effect": r["effect"], "actions": json.loads(r["actions"]), "target": json.loads(r["target"]),
             "exclude": json.loads(r["exclude"]), "note": r["note"] or ""} for r in rows]


def set_grants(user_id: int, grants: list[dict]) -> list[dict]:
    _ensure()
    clean = [clean_grant(g) for g in grants]
    with _db() as db:
        db.execute("DELETE FROM grants WHERE user_id = ?", (user_id,))
        for g in clean:
            db.execute("INSERT INTO grants (user_id, effect, actions, target, exclude, note) VALUES (?,?,?,?,?,?)",
                       (user_id, g["effect"], json.dumps(g["actions"]), json.dumps(g["target"]), json.dumps(g["exclude"]), g["note"]))
    return grants_of(user_id)


class Ctx:
    """Propietarios y grupos de cada aparato, leídos una vez por petición."""
    def __init__(self):
        self.owner = {m: (d.get("owner") or "").strip().lower() for m, d in history.devices().items()}
        self.groups: dict[str, set[str]] = {}
        for name, macs in history.groups().items():
            for m in macs:
                self.groups.setdefault(m, set()).add(name)

    def covers(self, sel: dict, mac: str) -> bool:
        mac = mac.lower()
        return bool(sel.get("all") or mac in sel.get("devices", []) or
                    (self.owner.get(mac) and self.owner[mac] in sel.get("owners", [])) or
                    self.groups.get(mac, set()) & set(sel.get("groups", [])))


def decide(user, action: str, mac: str | None = None, ctx: Ctx | None = None, grants=None):
    """(permitido, concesión que lo decide). Denegar gana; sin concesión, denegado."""
    if user["role"] == "admin":
        return True, None
    if action == SELF:
        return True, None
    scoped = ACTIONS.get(action, ("", 0, False))[2]
    ctx = ctx or Ctx()
    allow = None
    for g in grants if grants is not None else grants_of(user["id"]):
        if action not in g["actions"]:
            continue
        if scoped and mac is not None:
            hit = ctx.covers(g["target"], mac) and not ctx.covers(g["exclude"], mac)
        elif scoped:  # «todos los aparatos»: solo vale un permiso sin excepciones, y cualquier denegación lo anula
            hit = g["target"]["all"] and not (g["exclude"]["all"] or g["exclude"]["owners"] or g["exclude"]["groups"] or g["exclude"]["devices"]) \
                if g["effect"] == "allow" else True
        else:
            hit = True
        if not hit:
            continue
        if g["effect"] == "deny":
            return False, g["id"]
        allow = allow or g["id"]
    return (allow is not None), allow


def can(user, action: str, mac: str | None = None) -> bool:
    return decide(user, action, mac)[0]


def can_any(user, action: str) -> bool:
    """¿Puede hacerlo sobre algún aparato (o, si no va por aparato, en general)?"""
    if user["role"] == "admin" or action == SELF:
        return True
    return any(g["effect"] == "allow" and action in g["actions"] for g in grants_of(user["id"]))


def visible(user, hosts: list[dict]) -> list[dict]:
    """Los aparatos que el usuario puede ver."""
    if user["role"] == "admin":
        return hosts
    ctx, grants = Ctx(), grants_of(user["id"])
    return [h for h in hosts if decide(user, "dispositivos.ver", h["mac"], ctx, grants)[0]]


def ensure(user, action: str, mac: str | None = None):
    """Para comprobaciones dentro de una ruta (cuando el permiso depende del contenido de la petición)."""
    if user is not None and not can(user, action, mac):
        raise PermissionError(f"No tienes permiso para: {ACTIONS.get(action, (action,))[0]}")


def mac_of_uid(uid: int) -> str | None:
    for h in router.hosts():
        if h["uid"] == uid:
            return h["mac"].lower()
    return None


def check_request(user, method: str, path: str):
    """None si puede; si no, el texto del rechazo."""
    rule = match_rule(method, path)
    if user["role"] == "admin":
        return None
    if rule is None:
        return "Esta función es solo para administradores"
    action, scope, pat = rule
    label = ACTIONS.get(action, ("esta acción",))[0]
    if scope == "all":
        ok = decide(user, action, None)[0]
    elif scope == "filter":
        ok = can_any(user, action)
    elif scope in ("mac", "uid"):
        raw = route_param(pat, path, "mac" if scope == "mac" else "uid")
        mac = raw.lower() if scope == "mac" else (mac_of_uid(int(raw)) if raw and raw.isdigit() else None)
        ok = mac is not None and decide(user, action, mac)[0]
    else:
        ok = decide(user, action)[0]
    return None if ok else f"No tienes permiso para: {label}"


# ---- plantillas (copian concesiones; no quedan enlazadas) ------------------------------------

def template(name: str, owners: list[str] | None = None) -> list[dict]:
    own = {"all": False, "owners": owners or [], "groups": [], "devices": []}
    if name == "basico":
        return [
            {"effect": "allow", "actions": ["dispositivos.ver", "dispositivos.editar", "optimizar.usar"], "target": own, "note": "Sus aparatos"},
            {"effect": "allow", "actions": ["diagnostico.ejecutar", "wifi.ver", "red.ver"], "target": {"all": True}, "note": "Diagnóstico y estado"},
        ]
    if name == "tutor":
        return [
            {"effect": "allow", "actions": ["dispositivos.ver", "dispositivos.bloquear", "dispositivos.horario"], "target": own, "note": "Control parental"},
            {"effect": "allow", "actions": ["diagnostico.ejecutar", "wifi.ver", "red.ver"], "target": {"all": True}, "note": "Diagnóstico y estado"},
        ]
    raise LookupError(f"No existe la plantilla «{name}»")


def audit(user: str, action: str, target: str = "", ok: bool = True, ip: str = ""):
    _ensure()
    with _db() as db:
        db.execute("INSERT INTO audit (ts, user, action, target, ok, ip) VALUES (?,?,?,?,?,?)",
                   (time.time(), user, action, target[:200], int(ok), ip))
