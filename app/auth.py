"""Usuarios locales, sesiones y puerta única de acceso.

Sin servicios externos: contraseñas con hash argon2, sesiones guardadas en el servidor
(SQLite) y una cookie opaca. Por ahora hay dos administradores independientes (el tuyo y
uno de emergencia); los permisos finos llegan en la fase siguiente (docs/PLAN-AUTH.md).

Primer arranque: las cuentas existen sin contraseña y la primera vez se elige una, solo
desde el propio PC (127.0.0.1). Recuperación sin correo: `python -m app.auth set-password NOMBRE`.
"""

import hashlib
import json
import ipaddress
import os
import secrets
import sys
import threading
import time
from urllib.parse import quote, urlparse

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, Field

from . import history
from .history import _db

COOKIE = "sid"
IDLE = 12 * 3600            # sesión normal: caduca tras 12 h sin usar
IDLE_REMEMBER = 30 * 86400  # «recordarme»
# Política de contraseñas por defecto; el administrador la cambia en Usuarios → Contraseñas.
POLICY_DEFAULTS = {
    "min_length": 10, "require_upper": False, "require_lower": False, "require_digit": False, "require_symbol": False,
    "forbid_username": True, "forbid_common": True,
    "max_age_days": 0,       # 0 = no caduca
    "max_attempts": 5,       # intentos fallidos seguidos antes de bloquear la cuenta unos minutos
}
POLICY_LIMITS = {"min_length": (8, 64), "max_age_days": (0, 730), "max_attempts": (3, 10)}
COMMON = {
    "password", "contrasena", "contraseña", "123456789", "1234567890", "12345678910", "qwertyuiop", "qwerty123", "qwerty1234", "abc123456",
    "iloveyou", "letmein123", "welcome123", "admin12345", "administrator", "passw0rd", "password1", "password12", "password123",
    "contrasena1", "contrasena123", "123456abc", "1q2w3e4r5t", "1qaz2wsx3edc", "monkey1234", "football123", "baseball123", "dragon1234",
    "picture1", "sagemcom123", "router12345", "wifi123456", "mimovil123", "mivida1234", "yoigo12345", "masmovil123",
}
SEEDED = [("rodrigo", "Rodrigo"), ("admin", "Administrador de emergencia")]
PUBLIC_PREFIXES = ("/css/", "/js/", "/vendor/", "/fonts/")
PUBLIC_PATHS = {"/entrar", "/api/auth/login", "/api/auth/setup", "/ca", "/ca/rootCA.pem"}

api = APIRouter(prefix="/api/auth", tags=["acceso"])
_hasher = PasswordHasher()
_DUMMY = _hasher.hash("sin-usuario")  # para tardar lo mismo cuando el usuario no existe
_ready: set[str] = set()
_ip_fails: dict[str, list[float]] = {}
_ip_lock = threading.Lock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS auth_settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, display TEXT, role TEXT DEFAULT 'admin',
    pw_hash TEXT, disabled INTEGER DEFAULT 0, must_change INTEGER DEFAULT 0, failed INTEGER DEFAULT 0,
    locked_until REAL DEFAULT 0, created REAL, last_login REAL);
CREATE TABLE IF NOT EXISTS sessions (
    sid_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created REAL, last_seen REAL, expires REAL,
    ttl REAL, ip TEXT, ua TEXT);
"""


def enabled() -> bool:
    return os.environ.get("AUTH_DISABLED", "").strip().lower() not in ("1", "true", "yes", "si", "sí")


def init():
    with _db() as db:
        db.executescript(SCHEMA)
        if "pw_changed" not in {r[1] for r in db.execute("PRAGMA table_info(users)")}:
            db.execute("ALTER TABLE users ADD COLUMN pw_changed REAL")
        if not db.execute("SELECT 1 FROM users LIMIT 1").fetchone():
            for name, display in SEEDED:
                db.execute("INSERT INTO users (name, display, role, created) VALUES (?,?,?,?)",
                           (name, display, "admin", time.time()))


def _ensure():
    key = str(history.settings.db_path)
    if key not in _ready:
        history.init()  # crea la base y sus tablas si es la primera vez
        init()
        _ready.add(key)


# ---- usuarios y contraseñas ------------------------------------------------------------------

def policy() -> dict:
    """La política vigente: lo guardado, completado con los valores por defecto y dentro de los límites."""
    _ensure()
    with _db() as db:
        row = db.execute("SELECT value FROM auth_settings WHERE key = 'policy'").fetchone()
    try:
        saved = json.loads(row[0]) if row else {}
    except ValueError:
        saved = {}
    return _clean_policy({**POLICY_DEFAULTS, **(saved if isinstance(saved, dict) else {})})


def _clean_policy(raw: dict) -> dict:
    out = {}
    for k, default in POLICY_DEFAULTS.items():
        v = raw.get(k, default)
        if isinstance(default, bool):
            out[k] = bool(v)
        else:
            lo, hi = POLICY_LIMITS[k]
            try:
                out[k] = max(lo, min(hi, int(v)))
            except (TypeError, ValueError):
                out[k] = default
    return out


def save_policy(new: dict) -> dict:
    unknown = set(new) - set(POLICY_DEFAULTS)
    if unknown:
        raise ValueError("Ajuste desconocido: " + ", ".join(sorted(unknown)))
    for k, (lo, hi) in POLICY_LIMITS.items():
        if k in new and not (isinstance(new[k], int) and not isinstance(new[k], bool) and lo <= new[k] <= hi):
            raise ValueError(f"«{k}» debe ser un número entre {lo} y {hi}")
    merged = _clean_policy({**policy(), **new})
    with _db() as db:
        db.execute("INSERT INTO auth_settings (key, value) VALUES ('policy', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                   (json.dumps(merged),))
    return merged


def policy_rules(p: dict | None = None) -> list[str]:
    """Las reglas en palabras, para enseñarlas junto a los campos de contraseña."""
    p = p or policy()
    rules = [f"Al menos {p['min_length']} caracteres"]
    for key, text in (("require_upper", "una mayúscula"), ("require_lower", "una minúscula"), ("require_digit", "un número"), ("require_symbol", "un símbolo")):
        if p[key]:
            rules.append("Lleva " + text)
    if p["forbid_username"]:
        rules.append("No contiene el nombre de usuario")
    if p["forbid_common"]:
        rules.append("No es una contraseña muy común")
    return rules


def check_password_rules(name: str, password: str):
    p = policy()
    problems = []
    if len(password) < p["min_length"]:
        problems.append(f"al menos {p['min_length']} caracteres")
    if p["require_upper"] and not any(c.isupper() for c in password):
        problems.append("una mayúscula")
    if p["require_lower"] and not any(c.islower() for c in password):
        problems.append("una minúscula")
    if p["require_digit"] and not any(c.isdigit() for c in password):
        problems.append("un número")
    if p["require_symbol"] and not any(not c.isalnum() and not c.isspace() for c in password):
        problems.append("un símbolo")
    if problems:
        raise ValueError("La contraseña necesita " + ", ".join(problems))
    low, who = password.lower(), name.strip().lower()
    if p["forbid_username"] and who and (low == who or (len(who) >= 3 and who in low)):
        raise ValueError("La contraseña no puede contener el nombre de usuario")
    if p["forbid_common"] and (low in COMMON or len(set(low)) <= 2):
        raise ValueError("Esa contraseña es demasiado común: elige otra")


def _user(name: str):
    _ensure()
    with _db() as db:
        return db.execute("SELECT * FROM users WHERE name = ?", (name.strip().lower(),)).fetchone()


def set_password(name: str, password: str, must_change: bool = False):
    u = _user(name)
    if not u:
        raise LookupError(f"No existe el usuario «{name}»")
    check_password_rules(u["name"], password)
    with _db() as db:
        db.execute("UPDATE users SET pw_hash=?, must_change=?, failed=0, locked_until=0, pw_changed=? WHERE id=?",
                   (_hasher.hash(password), int(must_change), time.time(), u["id"]))
        db.execute("DELETE FROM sessions WHERE user_id = ?", (u["id"],))  # cierra las sesiones abiertas


def _public_user(u) -> dict:
    return {"name": u["name"], "display": u["display"] or u["name"], "role": u["role"],
            "must_change": bool(u["must_change"])}


# ---- sesiones --------------------------------------------------------------------------------

def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "?"


def _is_local(request: Request) -> bool:
    try:
        return ipaddress.ip_address(_client_ip(request)).is_loopback
    except ValueError:
        return False


def create_session(user_id: int, request: Request, remember: bool) -> str:
    token = secrets.token_urlsafe(32)
    ttl = IDLE_REMEMBER if remember else IDLE
    now = time.time()
    with _db() as db:
        db.execute("DELETE FROM sessions WHERE expires < ?", (now,))
        db.execute("INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?)",
                   (_hash(token), user_id, now, now, now + ttl, ttl, _client_ip(request),
                    (request.headers.get("user-agent") or "")[:200]))
    return token


def session_user(request: Request):
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    _ensure()
    now = time.time()
    with _db() as db:
        row = db.execute("""SELECT u.*, s.ttl AS _ttl, s.last_seen AS _seen FROM sessions s JOIN users u ON u.id = s.user_id
                            WHERE s.sid_hash = ? AND s.expires > ?""", (_hash(token), now)).fetchone()
        if not row or row["disabled"]:
            return None
        if now - row["_seen"] > 60:  # sesión deslizante: se renueva con el uso
            db.execute("UPDATE sessions SET last_seen=?, expires=? WHERE sid_hash=?", (now, now + row["_ttl"], _hash(token)))
    return row


def _set_cookie(response, request: Request, token: str, remember: bool):
    secure = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    response.set_cookie(COOKIE, token, max_age=IDLE_REMEMBER if remember else None, httponly=True,
                        samesite="lax", secure=secure, path="/")


# ---- límite de intentos ----------------------------------------------------------------------

def _ip_blocked(ip: str) -> bool:
    now = time.time()
    with _ip_lock:
        recent = [t for t in _ip_fails.get(ip, []) if now - t < 600]
        _ip_fails[ip] = recent
        return len(recent) >= 20


def _ip_fail(ip: str):
    with _ip_lock:
        _ip_fails.setdefault(ip, []).append(time.time())


def _register_failure(u):
    n = u["failed"] + 1
    limit = policy()["max_attempts"]
    lock = time.time() + min(900, 30 * 2 ** (n - limit)) if n >= limit else 0
    with _db() as db:
        db.execute("UPDATE users SET failed=?, locked_until=? WHERE id=?", (n, lock, u["id"]))


# ---- API -------------------------------------------------------------------------------------

class Login(BaseModel):
    name: str = Field(max_length=40)
    password: str = Field(max_length=200)
    remember: bool = False


class Setup(BaseModel):
    name: str = Field(max_length=40)
    password: str = Field(max_length=200)


class ChangePassword(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(max_length=200)


def _fail(status: int, detail: str, **extra):
    return JSONResponse(status_code=status, content={"detail": detail, **extra})


@api.post("/login")
def login(body: Login, request: Request):
    ip = _client_ip(request)
    if _ip_blocked(ip):
        return _fail(429, "Demasiados intentos desde este dispositivo. Espera unos minutos.")
    u = _user(body.name)
    if u and not u["pw_hash"]:
        return _fail(409, "Esta cuenta aún no tiene contraseña: elige una.", needs_setup=True)
    ok = False
    if u and not u["disabled"] and u["locked_until"] <= time.time():
        try:
            ok = _hasher.verify(u["pw_hash"], body.password)
        except (VerificationError, InvalidHashError):
            ok = False
    else:
        try:
            _hasher.verify(_DUMMY, body.password)
        except VerificationError:
            pass
        if u and u["locked_until"] > time.time():
            return _fail(429, "Cuenta bloqueada unos minutos por demasiados intentos.")
    if not ok:
        _ip_fail(ip)
        if u:
            _register_failure(u)
        return _fail(401, "Usuario o contraseña incorrectos")
    age = policy()["max_age_days"]  # se lee antes de abrir la escritura (dos conexiones a la vez se bloquean)
    with _db() as db:
        db.execute("UPDATE users SET failed=0, locked_until=0, last_login=? WHERE id=?", (time.time(), u["id"]))
        # Caducidad: pasado el plazo, hay que elegir otra al entrar. Las cuentas antiguas empiezan a contar hoy.
        if u["pw_changed"] is None:
            db.execute("UPDATE users SET pw_changed=? WHERE id=?", (time.time(), u["id"]))
        elif age and time.time() - u["pw_changed"] > age * 86400:
            db.execute("UPDATE users SET must_change=1 WHERE id=?", (u["id"],))
    u = _user(body.name)
    if _hasher.check_needs_rehash(u["pw_hash"]):
        set_password(u["name"], body.password, bool(u["must_change"]))
    token = create_session(u["id"], request, body.remember)
    resp = JSONResponse({"user": _public_user(u)})
    _set_cookie(resp, request, token, body.remember)
    return resp


@api.post("/setup")
def first_password(body: Setup, request: Request):
    """Primera contraseña de una cuenta nueva. Solo desde el propio PC, para que nadie de la red la reclame."""
    if not _is_local(request):
        return _fail(403, "La primera contraseña solo se puede elegir desde el propio PC (127.0.0.1). "
                          "Desde otro sitio usa: python -m app.auth set-password " + body.name)
    u = _user(body.name)
    if not u or u["pw_hash"]:
        return _fail(400, "Esta cuenta no necesita configurarse")
    set_password(u["name"], body.password)
    u = _user(body.name)
    token = create_session(u["id"], request, False)
    resp = JSONResponse({"user": _public_user(u)})
    _set_cookie(resp, request, token, False)
    return resp


@api.get("/me")
def me(request: Request):
    if not enabled():
        return {"user": {"name": "local", "display": "Sin acceso protegido", "role": "admin", "must_change": False}, "auth": False,
                "can": {}, "all": True}
    u = session_user(request)
    if not u:
        return _fail(401, "No has iniciado sesión")
    from . import perms
    can = {a: perms.can_any(u, a) for a in perms.ACTIONS}
    return {"user": _public_user(u), "auth": True, "can": can}


@api.get("/policy")
def password_policy(request: Request):
    """Las reglas vigentes, para mostrarlas al elegir una contraseña."""
    p = policy()
    return {"min_length": p["min_length"], "rules": policy_rules(p)}


@api.post("/logout")
def logout(request: Request):
    token = request.cookies.get(COOKIE)
    if token:
        with _db() as db:
            db.execute("DELETE FROM sessions WHERE sid_hash = ?", (_hash(token),))
    resp = JSONResponse({"ok": True})
    resp.delete_cookie(COOKIE, path="/")
    return resp


@api.post("/password")
def change_password(body: ChangePassword, request: Request):
    u = session_user(request)
    if not u:
        return _fail(401, "No has iniciado sesión")
    try:
        _hasher.verify(u["pw_hash"], body.current)
    except (VerificationError, InvalidHashError):
        return _fail(400, "La contraseña actual no es correcta")
    set_password(u["name"], body.new)  # cierra todas las sesiones, también esta
    u = _user(u["name"])
    token = create_session(u["id"], request, False)
    resp = JSONResponse({"ok": True})
    _set_cookie(resp, request, token, False)
    return resp


# ---- puerta única ----------------------------------------------------------------------------

def _host_allowed(host: str) -> bool:
    """Defensa barata contra DNS rebinding: solo se atiende a nombres/IPs propios."""
    name = host.rsplit(":", 1)[0] if not host.startswith("[") else host.split("]")[0].lstrip("[")
    extra = {h.strip().lower() for h in os.environ.get("ALLOWED_HOSTS", "").split(",") if h.strip()}
    if os.environ.get("PANEL_HOST", "").strip():
        extra.add(os.environ["PANEL_HOST"].strip().lower())
    if name.lower() in extra or name.lower() == "localhost":
        return True
    try:
        ip = ipaddress.ip_address(name)
        return ip.is_loopback or ip.is_private
    except ValueError:
        return False


async def gate(request: Request, call_next):
    path = request.url.path
    if not _host_allowed(request.headers.get("host", "")):
        return JSONResponse(status_code=400, content={"detail": "Nombre de servidor no permitido"})
    origin = request.headers.get("origin")
    if request.method not in ("GET", "HEAD", "OPTIONS") and origin and urlparse(origin).netloc != request.headers.get("host"):
        return JSONResponse(status_code=403, content={"detail": "Petición de otro origen rechazada"})
    if enabled() and path not in PUBLIC_PATHS and not path.startswith(PUBLIC_PREFIXES):
        user = session_user(request)
        if not user:
            if path.startswith("/api/"):
                return JSONResponse(status_code=401, content={"detail": "No has iniciado sesión"})
            if request.method in ("GET", "HEAD"):
                nxt = "" if path == "/" else "?next=" + quote(path)
                return RedirectResponse("/entrar" + nxt, status_code=302)
            return JSONResponse(status_code=401, content={"detail": "No has iniciado sesión"})
        request.state.user = user
        if path.startswith("/api/") and not path.startswith("/api/auth/"):
            if user["must_change"]:
                return JSONResponse(status_code=403, content={"detail": "Debes cambiar tu contraseña antes de seguir", "must_change": True})
            from . import perms  # import tardío: perms usa el router
            denied = perms.check_request(user, request.method, path)
            if denied:
                perms.audit(user["name"], f"denegado {request.method}", path, ok=False, ip=_client_ip(request))
                return JSONResponse(status_code=403, content={"detail": denied})
    return await call_next(request)


# ---- recuperación desde el PC ----------------------------------------------------------------

def _cli(argv: list[str]):
    import getpass
    cmd = argv[0] if argv else ""
    if cmd == "list":
        _ensure()
        with _db() as db:
            for u in db.execute("SELECT * FROM users ORDER BY id"):
                state = "sin contraseña" if not u["pw_hash"] else "bloqueada" if u["locked_until"] > time.time() else "desactivada" if u["disabled"] else "activa"
                print(f"{u['name']:12} {u['role']:8} {state}")
    elif cmd == "set-password" and len(argv) == 2:
        pw = getpass.getpass("Nueva contraseña: ")
        if pw != getpass.getpass("Repítela: "):
            sys.exit("No coinciden")
        set_password(argv[1], pw)
        print("Contraseña cambiada y sesiones abiertas cerradas.")
    elif cmd == "unlock" and len(argv) == 2:
        u = _user(argv[1])
        if not u:
            sys.exit("No existe")
        with _db() as db:
            db.execute("UPDATE users SET failed=0, locked_until=0, disabled=0 WHERE id=?", (u["id"],))
        print("Cuenta desbloqueada.")
    else:
        sys.exit("Uso: python -m app.auth list | set-password NOMBRE | unlock NOMBRE")


if __name__ == "__main__":
    _cli(sys.argv[1:])
