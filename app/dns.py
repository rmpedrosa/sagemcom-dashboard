"""Rutas /api/dns/*: puente hacia NextDNS con la forma que usa la interfaz.

Sin NEXTDNS_API_KEY configurada, todas devuelven 404 y la interfaz usa sus datos de ejemplo.
"""

import os
import re
import time
from datetime import datetime

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from . import config  # noqa: F401  (carga el .env antes de leer NEXTDNS_API_KEY)
from nextdns.client import Client, NextDnsError

api = APIRouter(prefix="/api/dns", tags=["nextdns"])
_client: Client | None = None
UNIDENTIFIED = "__UNIDENTIFIED__"


def client() -> Client:
    global _client
    key = os.environ.get("NEXTDNS_API_KEY", "").strip()
    if not key:
        raise HTTPException(404, "NextDNS no está configurado (falta NEXTDNS_API_KEY)")
    if _client is None or _client.key != key:
        _client = Client(key)
    return _client


def _wrap(fn):
    try:
        return fn()
    except NextDnsError as e:
        raise HTTPException(e.status, str(e))


def profiles() -> list[dict]:
    net = os.environ.get("NEXTDNS_PROFILE", "").strip()
    out = _wrap(lambda: client().get("/profiles")) or []
    return [{"id": p["id"], "name": p.get("name", p["id"]), "role": p.get("role", "owner"),
             "net": p["id"] == net or (not net and i == 0)} for i, p in enumerate(out)]


def net_profile() -> str:
    ps = profiles()
    if not ps:
        raise HTTPException(409, "La cuenta de NextDNS no tiene perfiles")
    return next((p["id"] for p in ps if p["net"]), ps[0]["id"])


def _rng(hours: int) -> str:
    return f"-{hours}h" if hours <= 72 else f"-{max(1, hours // 24)}d"


def _status_totals(pid: str, hours: int):
    rows = _wrap(lambda: client().get(f"/profiles/{pid}/analytics/status", **{"from": _rng(hours)})) or []
    tot = {r["status"]: r["queries"] for r in rows}
    return sum(tot.values()), tot.get("blocked", 0)


@api.get("/profiles")
def get_profiles():
    return profiles()


class NewProfile(BaseModel):
    name: str


@api.post("/profiles")
def create_profile(body: NewProfile):
    name = body.name.strip()
    if not 1 <= len(name) <= 255:
        raise HTTPException(400, "El nombre debe tener entre 1 y 255 caracteres")
    res = _wrap(lambda: client().post("/profiles", {"name": name})) or {}
    return {"id": (res.get("data") or {}).get("id"), "name": name}


@api.delete("/profiles/{pid}")
def delete_profile(pid: str):
    ps = profiles()
    mine = next((p for p in ps if p["id"] == pid), None)
    if mine is None:
        raise HTTPException(404, "No existe ese perfil")
    if mine["net"]:
        raise HTTPException(400, "Es el perfil que usa el router: cámbialo antes (NEXTDNS_PROFILE en .env) si quieres borrarlo")
    _wrap(lambda: client().delete(f"/profiles/{pid}"))
    return {"ok": True, "left": mine["role"] != "owner"}


@api.get("/overview")
def overview(hours: int = 24):
    pid = net_profile()
    total, blocked = _status_totals(pid, hours)
    prof = next(p for p in profiles() if p["id"] == pid)
    return {"profile": prof, "queries": total, "blocked": blocked,
            "blocked_pct": round(blocked / total * 1000) / 10 if total else 0, "per_hour": round(total / hours) if hours else 0,
            "encrypted_pct": None}


@api.get("/series")
def series(hours: int = 24):
    pid = net_profile()
    full = _wrap(lambda: client().get_full(f"/profiles/{pid}/analytics/status;series", **{"from": _rng(hours)}))
    meta = (full.get("meta") or {}).get("series") or {}
    by = {r["status"]: r["queries"] for r in full.get("data", [])}
    times = [int(t) if isinstance(t, (int, float)) else int(time.mktime(time.strptime(t[:19], "%Y-%m-%dT%H:%M:%S"))) for t in meta.get("times", [])]
    n = len(times)
    default, blocked = by.get("default", [0] * n), by.get("blocked", [0] * n)
    return {"times": times, "total": [a + b for a, b in zip(default, blocked)], "blocked": blocked, "interval": meta.get("interval")}


@api.get("/domains")
def domains(kind: str = "all", hours: int = 24, limit: int = 20):
    pid = net_profile()
    params = {"from": _rng(hours), "limit": limit}
    if kind == "blocked":
        params["status"] = "blocked"
    rows = _wrap(lambda: client().get(f"/profiles/{pid}/analytics/domains", **params)) or []
    return [{"domain": r["domain"], "queries": r["queries"], **({"reason": "Bloqueado"} if kind == "blocked" else {})} for r in rows]


@api.get("/devices")
def devices(hours: int = 24):
    out = []
    for p in profiles():
        rows = _wrap(lambda: client().get(f"/profiles/{p['id']}/analytics/devices", **{"from": _rng(hours)})) or []
        for d in rows:
            out.append({"id": d["id"], "name": d.get("name"), "model": d.get("model"), "localIp": d.get("localIp"),
                        "queries": d["queries"], "profile": p["id"]})
    return out


def _servers(setup: dict) -> list[str]:
    """Servidores DNS del perfil. Con IP vinculada, `ipv4` viene vacío y están en `linkedIp.servers`."""
    return setup.get("ipv4") or (setup.get("linkedIp") or {}).get("servers") or []


def _ts_ms(ts: str) -> int:
    try:
        return int(datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp() * 1000)
    except (ValueError, AttributeError):
        return 0


@api.get("/logs")
def live_logs(since: int | None = None, limit: int = 50):
    """Últimas consultas, de la más nueva a la más antigua. `since` (ms) pide solo las posteriores.

    La pantalla «Directo» lo consulta cada pocos segundos. No se devuelve la IP de cada aparato.
    """
    pid = net_profile()
    params = {"limit": max(10, min(limit, 100)), "from": since + 1 if since else "-10m"}
    rows = _wrap(lambda: client().get(f"/profiles/{pid}/logs", **params)) or []
    out = [{"ts": _ts_ms(r.get("timestamp", "")), "timestamp": r.get("timestamp"), "domain": r.get("domain", ""),
            "status": r.get("status", "default"), "reasons": [{"id": x.get("id"), "name": x.get("name")} for x in r.get("reasons") or []],
            "device": ({"id": r["device"].get("id"), "name": r["device"].get("name")} if r.get("device") else None),
            "protocol": r.get("protocol"), "encrypted": r.get("encrypted")} for r in rows]
    out.sort(key=lambda r: r["ts"], reverse=True)
    return [r for r in out if not since or r["ts"] > since]


@api.get("/setup")
def setup():
    pid = net_profile()
    d = _wrap(lambda: client().get(f"/profiles/{pid}/setup")) or {}
    linked = d.get("linkedIp") or {}
    return {"servers": _servers(d), "ipv6": d.get("ipv6", []), "doh": f"https://dns.nextdns.io/{pid}",
            "linkedIp": {"ip": linked.get("ip"), "ddns": linked.get("ddns")}}  # updateToken nunca sale


@api.get("/access")
def access():
    pid = net_profile()
    return [{"email": a.get("email"), "role": a.get("role"), "pending": a.get("pending", False)}
            for a in (_wrap(lambda: client().get(f"/profiles/{pid}/access")) or [])]


# ---- ajustes -----------------------------------------------------------------------------

_SECTIONS = {"security": "security", "privacy": "privacy", "parental": "parentalControl"}
_ID_LISTS = ("blocklists", "natives")  # dentro de privacy: array de {id}, se editan alta a alta
_MISC = {"blockPage": ("settings/blockPage", "enabled"), "cacheBoost": ("settings/performance", "cacheBoost"),
         "cnameFlattening": ("settings/performance", "cnameFlattening"), "ecs": ("settings/performance", "ecs"),
         "web3": ("settings/web3", None)}


def _ids(items) -> list[str]:
    """NextDNS devuelve blocklists y natives como [{"id": ...}]; la interfaz trabaja con la lista de ids."""
    return [i["id"] if isinstance(i, dict) else str(i) for i in (items or [])]


@api.get("/settings")
def get_settings():
    pid = net_profile()
    d = _wrap(lambda: client().get(f"/profiles/{pid}")) or {}
    s = d.get("settings") or {}
    perf = s.get("performance") or {}
    privacy = dict(d.get("privacy") or {})
    for k in _ID_LISTS:
        privacy[k] = _ids(privacy.get(k))
    return {"security": d.get("security", {}), "privacy": privacy, "parental": d.get("parentalControl", {}),
            "logs": s.get("logs", {}), "misc": {"blockPage": (s.get("blockPage") or {}).get("enabled"), **{k: perf.get(k) for k in ("cacheBoost", "cnameFlattening", "ecs")}, "web3": s.get("web3")}}


class SettingBody(BaseModel):
    path: str
    value: object


@api.patch("/settings")
def patch_settings(body: SettingBody):
    pid = net_profile()
    section, _, key = body.path.partition(".")
    if section == "privacy" and key in _ID_LISTS:
        if not isinstance(body.value, list) or not all(isinstance(v, str) for v in body.value):
            raise HTTPException(400, "Se esperaba una lista de identificadores")
        current = _ids((_wrap(lambda: client().get(f"/profiles/{pid}")) or {}).get("privacy", {}).get(key))
        for add in [v for v in dict.fromkeys(body.value) if v not in current]:
            _wrap(lambda add=add: client().post(f"/profiles/{pid}/privacy/{key}", {"id": add}))
        for rm in [v for v in current if v not in body.value]:
            _wrap(lambda rm=rm: client().delete(f"/profiles/{pid}/privacy/{key}/{rm}"))
        return {"ok": True}
    if section in _SECTIONS and key:
        url, payload = f"/profiles/{pid}/{_SECTIONS[section]}", {key: body.value} if "." not in key else None
        if payload is None:
            raise HTTPException(400, "Ajuste no soportado")
    elif section == "logs" and key:
        url, payload = f"/profiles/{pid}/settings/logs", {key.split(".")[0]: body.value} if "." not in key else {"drop": {key.split(".")[1]: body.value}}
    elif section == "misc" and key in _MISC:
        path, field = _MISC[key]
        url, payload = f"/profiles/{pid}/{path}", (body.value if field is None else {field: body.value})
    else:
        raise HTTPException(400, "Ajuste no soportado")
    _wrap(lambda: client().patch(url, payload))
    return {"ok": True}


# ---- control parental (aplicaciones y categorías) -------------------------------------------

_PARENTAL = ("services", "categories")


class ParentalBody(BaseModel):
    id: str
    active: bool = True
    recreation: bool = False


class ParentalPatch(BaseModel):
    active: bool | None = None
    recreation: bool | None = None


def _kind(k: str) -> str:
    if k not in _PARENTAL:
        raise HTTPException(404, "Tipo desconocido")
    return k


@api.post("/parental/{k}")
def parental_add(k: str, body: ParentalBody):
    pid = net_profile()
    _wrap(lambda: client().post(f"/profiles/{pid}/parentalControl/{_kind(k)}",
                                {"id": body.id.strip().lower(), "active": body.active, "recreation": body.recreation}))
    return {"ok": True}


@api.patch("/parental/{k}/{item}")
def parental_patch(k: str, item: str, body: ParentalPatch):
    pid = net_profile()
    payload = body.model_dump(exclude_none=True)
    if payload:
        _wrap(lambda: client().patch(f"/profiles/{pid}/parentalControl/{_kind(k)}/{item}", payload))
    return {"ok": True}


@api.delete("/parental/{k}/{item}")
def parental_delete(k: str, item: str):
    pid = net_profile()
    _wrap(lambda: client().delete(f"/profiles/{pid}/parentalControl/{_kind(k)}/{item}"))
    return {"ok": True}


# ---- catálogo (nombres en español de lo que se puede añadir) -----------------------------------

_CATALOG = {
    "blocklists": [
        {"id": "nextdns-recommended", "name": "NextDNS Ads & Trackers Blocklist", "desc": "Publicidad y rastreadores, equilibrada"},
        {"id": "oisd", "name": "OISD", "desc": "Lista muy mantenida contra publicidad y malware"},
        {"id": "hagezi-light", "name": "HaGeZi Light", "desc": "Suave: pocos falsos positivos"},
        {"id": "hagezi-pro", "name": "HaGeZi Pro", "desc": "Más agresiva que la recomendada"},
        {"id": "hagezi-pro-plus", "name": "HaGeZi Pro++", "desc": "Aún más agresiva"},
        {"id": "hagezi-ultimate", "name": "HaGeZi Ultimate", "desc": "La más estricta; puede romper webs"},
        {"id": "adguard-dns-filter", "name": "AdGuard DNS filter", "desc": "Publicidad, rastreo y dominios maliciosos"},
        {"id": "1hosts-lite", "name": "1Hosts Lite", "desc": "Publicidad y rastreo, ligera"},
        {"id": "1hosts-pro", "name": "1Hosts Pro", "desc": "Más completa que Lite"},
        {"id": "easylist", "name": "EasyList", "desc": "Publicidad"},
        {"id": "easyprivacy", "name": "EasyPrivacy", "desc": "Rastreadores"},
    ],
    "natives": [{"id": i, "name": n} for i, n in (("apple", "Apple"), ("windows", "Windows"), ("samsung", "Samsung"), ("xiaomi", "Xiaomi"),
                                                 ("huawei", "Huawei"), ("roku", "Roku"), ("sonos", "Sonos"), ("alexa", "Alexa"))],
    "services": ["tiktok", "youtube", "netflix", "instagram", "facebook", "snapchat", "twitch", "roblox", "fortnite", "whatsapp",
                 "telegram", "discord", "twitter", "reddit", "spotify", "steam", "pinterest"],
    "categories": [["social-networks", "Redes sociales"], ["gambling", "Juegos de azar"], ["porn", "Contenido adulto"], ["dating", "Citas"],
                   ["piracy", "Piratería"], ["games", "Videojuegos"], ["video-streaming", "Vídeo en streaming"]],
}


_CAT_PATHS = {"blocklists": "/privacy/blocklists", "natives": "/privacy/natives",
              "services": "/parentalControl/services", "categories": "/parentalControl/categories"}
_live: dict = {"at": 0.0, "data": None}
_PRETTY = {"tiktok": "TikTok", "youtube": "YouTube", "whatsapp": "WhatsApp", "onlyfans": "OnlyFans", "roblox": "Roblox", "9gag": "9GAG"}


def _pretty(i: str) -> str:
    return _PRETTY.get(i) or i.replace("-", " ").replace("_", " ").capitalize()


def _entries(raw) -> list[dict]:
    """Elementos de un catálogo de NextDNS (cadenas u objetos con id) como {id, name, desc}."""
    out = []
    for r in raw if isinstance(raw, list) else []:
        if isinstance(r, str) and r:
            out.append({"id": r, "name": "", "desc": ""})
        elif isinstance(r, dict) and isinstance(r.get("id"), str) and r["id"]:
            out.append({"id": r["id"], "name": str(r.get("name") or r.get("title") or ""),
                        "desc": str(r.get("description") or r.get("desc") or "")})
    return out


def _live_catalog() -> dict | None:
    """El catálogo real de NextDNS (las rutas sin perfil), guardado una hora. None si no se puede leer."""
    if _live["data"] is not None and time.time() - _live["at"] < 3600:
        return _live["data"]
    got = {}
    for key, path in _CAT_PATHS.items():
        try:
            got[key] = _entries(client().get(path))
        except (NextDnsError, HTTPException):
            got[key] = []
    data = got if any(got.values()) else None
    _live.update(at=time.time(), data=data)
    return data


@api.get("/catalog")
def catalog():
    net_profile()  # mismo requisito que el resto: NextDNS configurado
    live = _live_catalog() or {}
    cats_es = dict(_CATALOG["categories"])
    out = {"source": "nextdns" if live else "local",
           "blocklists": [{"id": e["id"], "name": e["name"] or _pretty(e["id"]), "desc": e["desc"]} for e in live.get("blocklists", [])] or _CATALOG["blocklists"],
           "natives": [{"id": e["id"], "name": e["name"] or _pretty(e["id"])} for e in live.get("natives", [])] or _CATALOG["natives"],
           "services": [e["id"] for e in live.get("services", [])] or _CATALOG["services"],
           "service_names": {e["id"]: e["name"] for e in live.get("services", []) if e["name"]},
           "categories": [[e["id"], cats_es.get(e["id"]) or e["name"] or _pretty(e["id"])] for e in live.get("categories", [])] or [list(c) for c in _CATALOG["categories"]]}
    return out


# ---- listas y nombres ----------------------------------------------------------------------

class ItemBody(BaseModel):
    id: str
    active: bool = True


class ActiveBody(BaseModel):
    active: bool


def _list(which: str) -> str:
    if which not in ("allow", "deny"):
        raise HTTPException(404, "Lista desconocida")
    return "allowlist" if which == "allow" else "denylist"


@api.get("/lists/{which}")
def get_list(which: str):
    pid = net_profile()
    return [{"id": r["id"], "active": r.get("active", True)} for r in (_wrap(lambda: client().get(f"/profiles/{pid}/{_list(which)}")) or [])]


_DOMAIN = re.compile(r"^(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")


def _clean_domain(raw: str) -> str:
    """Un dominio o un dominio de primer nivel («zip») en minúsculas, sin punto ni comodín delante."""
    d = raw.strip().lower().removeprefix("*.").lstrip(".")
    d = d.removeprefix("http://").removeprefix("https://").split("/")[0]
    try:
        d = d.encode("idna").decode("ascii")  # los nombres con eñes, acentos… van en punycode
    except UnicodeError:
        pass
    if not d or len(d) > 253 or not _DOMAIN.match(d):
        raise HTTPException(400, f"«{raw.strip()}» no parece un dominio válido")
    return d


@api.post("/lists/{which}")
def add_item(which: str, body: ItemBody):
    pid = net_profile()
    _wrap(lambda: client().post(f"/profiles/{pid}/{_list(which)}", {"id": _clean_domain(body.id), "active": body.active}))
    return {"ok": True}


@api.patch("/lists/{which}/{item}")
def toggle_item(which: str, item: str, body: ActiveBody):
    pid = net_profile()
    _wrap(lambda: client().patch(f"/profiles/{pid}/{_list(which)}/hex:{item.encode().hex()}", {"active": body.active}))
    return {"ok": True}


@api.delete("/lists/{which}/{item}")
def delete_item(which: str, item: str):
    pid = net_profile()
    _wrap(lambda: client().delete(f"/profiles/{pid}/{_list(which)}/hex:{item.encode().hex()}"))
    return {"ok": True}


class RewriteBody(BaseModel):
    name: str
    content: str


@api.get("/rewrites")
def get_rewrites():
    pid = net_profile()
    return [{"id": r["id"], "name": r["name"], "type": r.get("type", "A"), "content": r["content"]} for r in (_wrap(lambda: client().get(f"/profiles/{pid}/rewrites")) or [])]


@api.post("/rewrites")
def add_rewrite(body: RewriteBody):
    pid = net_profile()
    _wrap(lambda: client().post(f"/profiles/{pid}/rewrites", {"name": body.name.strip().lower(), "content": body.content.strip()}))
    return {"ok": True}


@api.delete("/rewrites/{rid}")
def delete_rewrite(rid: str):
    pid = net_profile()
    _wrap(lambda: client().delete(f"/profiles/{pid}/rewrites/{rid}"))
    return {"ok": True}


@api.delete("/logs")
def clear_logs():
    pid = net_profile()
    _wrap(lambda: client().delete(f"/profiles/{pid}/logs"))
    return {"ok": True}


@api.get("/health")
def health():
    """Comprobaciones que cruzan el router y NextDNS."""
    from . import network, router
    pid = net_profile()
    nd = _wrap(lambda: client().get(f"/profiles/{pid}/setup")) or {}
    servers = _servers(nd)
    dhcp = network.overview()["dhcp"]["dns_servers"]
    wan = (router.wan() or {}).get("ipv4")
    cfg = _wrap(lambda: client().get(f"/profiles/{pid}/settings")) or {}
    logs = (cfg.get("logs") or {})
    linked = (nd.get("linkedIp") or {}).get("ip")
    checks = []
    if dhcp and servers and all(d in servers for d in dhcp):
        checks.append({"id": "dhcp", "tone": "ok", "title": "El router reparte los DNS de NextDNS", "detail": ", ".join(dhcp)})
    else:
        checks.append({"id": "dhcp", "tone": "warn", "title": "El router no reparte los DNS de NextDNS",
                       "detail": f"Reparte {', '.join(dhcp) or 'ninguno'}; tu red no pasa por NextDNS.",
                       "action": {"label": "Usar NextDNS en toda la red", "to": "dns/servidores"}})
    if linked and linked == wan:
        checks.append({"id": "linked", "tone": "ok", "title": "La IP vinculada es tu IP pública", "detail": wan})
    else:
        checks.append({"id": "linked", "tone": "warn", "title": "La IP vinculada no coincide con tu IP pública",
                       "detail": f"Vinculada: {linked or 'ninguna'} · pública: {wan or 'desconocida'}", "action": {"label": "Ver perfiles", "to": "dns/perfiles"}})
    on = logs.get("enabled", True)
    checks.append({"id": "logs", "tone": "ok" if on else "warn", "title": "Los registros están activados" if on else "Los registros están desactivados",
                   "detail": "Las analíticas están disponibles" if on else "Sin registros no hay analíticas ni historial"})
    return {"profile": next(p["name"] for p in profiles() if p["id"] == pid), "checked_at": int(time.time()), "checks": checks}
