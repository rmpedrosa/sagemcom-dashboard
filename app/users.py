"""Administración de usuarios y permisos (solo administradores; lo que no está en perms.RULES lo es)."""

import json
import time

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from . import auth, history, perms, router
from .history import _db

api = APIRouter(prefix="/api/users", tags=["usuarios"])


def _row(name: str):
    u = auth._user(name)
    if not u:
        raise LookupError(f"No existe el usuario «{name}»")
    return u


def _public(u) -> dict:
    state = "desactivada" if u["disabled"] else "sin contraseña" if not u["pw_hash"] else "bloqueada" if u["locked_until"] > time.time() else "activa"
    return {"name": u["name"], "display": u["display"] or u["name"], "role": u["role"], "state": state,
            "must_change": bool(u["must_change"]), "last_login": u["last_login"], "created": u["created"]}


def _admins_left(excluding: int) -> int:
    with _db() as db:
        return db.execute("SELECT COUNT(*) FROM users WHERE role='admin' AND disabled=0 AND pw_hash IS NOT NULL AND id != ?", (excluding,)).fetchone()[0]


def _who(request: Request) -> str:
    return request.state.user["name"] if getattr(request.state, "user", None) else "local"


class NewUser(BaseModel):
    name: str = Field(pattern=r"^[a-z0-9_.-]{2,32}$")
    display: str = Field("", max_length=60)
    password: str = Field(max_length=200)  # provisional: tendrá que cambiarla al entrar
    role: str = Field("user", pattern="^(user|admin)$")
    template: str | None = None
    owners: list[str] = []


class Patch(BaseModel):
    display: str | None = Field(None, max_length=60)
    role: str | None = Field(None, pattern="^(user|admin)$")
    disabled: bool | None = None
    must_change: bool | None = None


class Reset(BaseModel):
    password: str = Field(max_length=200)


@api.get("")
def list_users():
    auth._ensure()
    with _db() as db:
        return [_public(u) for u in db.execute("SELECT * FROM users ORDER BY id")]


class PolicyBody(BaseModel):
    min_length: int | None = None
    require_upper: bool | None = None
    require_lower: bool | None = None
    require_digit: bool | None = None
    require_symbol: bool | None = None
    forbid_username: bool | None = None
    forbid_common: bool | None = None
    max_age_days: int | None = None
    max_attempts: int | None = None


@api.get("/policy")
def get_policy():
    return {"policy": auth.policy(), "rules": auth.policy_rules(), "defaults": auth.POLICY_DEFAULTS,
            "limits": {k: list(v) for k, v in auth.POLICY_LIMITS.items()}}


@api.put("/policy")
def put_policy(body: PolicyBody, request: Request):
    new = auth.save_policy(body.model_dump(exclude_none=True))
    perms.audit(_who(request), "usuario.politica_contraseñas", json.dumps(new, sort_keys=True), ip=auth._client_ip(request))
    return {"policy": new, "rules": auth.policy_rules(new)}


@api.get("/actions")
def actions():
    return [{"id": a, "label": v[0], "risk": v[1], "per_device": v[2]} for a, v in perms.ACTIONS.items()]


@api.post("")
def create(body: NewUser, request: Request):
    if auth._user(body.name):
        raise ValueError(f"Ya existe «{body.name}»")
    auth.check_password_rules(body.name, body.password)
    with _db() as db:
        db.execute("INSERT INTO users (name, display, role, created, must_change) VALUES (?,?,?,?,1)",
                   (body.name, body.display or body.name, body.role, time.time()))
    auth.set_password(body.name, body.password, must_change=True)
    u = _row(body.name)
    if body.template and body.role != "admin":
        perms.set_grants(u["id"], perms.template(body.template, body.owners or [body.name]))
    perms.audit(_who(request), "usuario.crear", body.name, ip=auth._client_ip(request))
    return _public(_row(body.name))


@api.patch("/{name}")
def patch(name: str, body: Patch, request: Request):
    u = _row(name)
    me = getattr(request.state, "user", None)
    losing_admin = u["role"] == "admin" and ((body.role == "user") or body.disabled)
    if losing_admin and _admins_left(u["id"]) == 0:
        raise ValueError("Tiene que quedar al menos un administrador activo")
    if me and me["id"] == u["id"] and body.disabled:
        raise ValueError("No puedes desactivar tu propia cuenta")
    with _db() as db:
        if body.display is not None:
            db.execute("UPDATE users SET display=? WHERE id=?", (body.display.strip() or u["name"], u["id"]))
        if body.role is not None:
            db.execute("UPDATE users SET role=? WHERE id=?", (body.role, u["id"]))
        if body.must_change is not None:
            db.execute("UPDATE users SET must_change=? WHERE id=?", (int(body.must_change), u["id"]))
        if body.disabled is not None:
            db.execute("UPDATE users SET disabled=? WHERE id=?", (int(body.disabled), u["id"]))
            if body.disabled:
                db.execute("DELETE FROM sessions WHERE user_id=?", (u["id"],))  # le corta la sesión al instante
    perms.audit(_who(request), "usuario.editar", name, ip=auth._client_ip(request))
    return _public(_row(name))


@api.post("/{name}/password")
def reset_password(name: str, body: Reset, request: Request):
    u = _row(name)
    auth.set_password(u["name"], body.password, must_change=True)
    perms.audit(_who(request), "usuario.restablecer_clave", name, ip=auth._client_ip(request))
    return _public(_row(name))


@api.post("/{name}/sessions/revoke")
def revoke(name: str, request: Request):
    u = _row(name)
    with _db() as db:
        n = db.execute("DELETE FROM sessions WHERE user_id=?", (u["id"],)).rowcount
    perms.audit(_who(request), "usuario.cerrar_sesiones", name, ip=auth._client_ip(request))
    return {"closed": n}


@api.delete("/{name}")
def delete(name: str, request: Request):
    u = _row(name)
    me = getattr(request.state, "user", None)
    if me and me["id"] == u["id"]:
        raise ValueError("No puedes borrar tu propia cuenta")
    if u["role"] == "admin" and _admins_left(u["id"]) == 0:
        raise ValueError("Tiene que quedar al menos un administrador activo")
    with _db() as db:
        db.execute("DELETE FROM sessions WHERE user_id=?", (u["id"],))
        db.execute("DELETE FROM grants WHERE user_id=?", (u["id"],))
        db.execute("DELETE FROM users WHERE id=?", (u["id"],))
    perms.audit(_who(request), "usuario.borrar", name, ip=auth._client_ip(request))
    return {"ok": True}


@api.get("/{name}/grants")
def get_grants(name: str):
    return perms.grants_of(_row(name)["id"])


class Grants(BaseModel):
    grants: list[dict]


@api.put("/{name}/grants")
def put_grants(name: str, body: Grants, request: Request):
    out = perms.set_grants(_row(name)["id"], body.grants)
    perms.audit(_who(request), "permisos.guardar", name, ip=auth._client_ip(request))
    return out


@api.get("/{name}/effective")
def effective(name: str):
    """Qué puede hacer realmente: por acción, en general y aparato a aparato, y qué concesión lo decide."""
    u = _row(name)
    ctx, grants = perms.Ctx(), perms.grants_of(u["id"])
    from . import hosts_table
    hosts = hosts_table.enriched_hosts()
    out = []
    for a, (label, risk, per_dev) in perms.ACTIONS.items():
        ok, why = perms.decide(u, a, None, ctx, grants)
        row = {"action": a, "label": label, "risk": risk, "per_device": per_dev, "allowed": ok, "rule": why}
        if per_dev:
            row["devices"] = {h["mac"]: {"allowed": d[0], "rule": d[1]} for h in hosts for d in [perms.decide(u, a, h["mac"], ctx, grants)]}
        out.append(row)
    return {"user": _public(u), "actions": out,
            "devices": [{"mac": h["mac"], "name": h["name"], "owner": h.get("owner", "")} for h in hosts]}


@api.get("/templates/{name}")
def get_template(name: str, owners: str = ""):
    return perms.template(name, [o for o in owners.split(",") if o])


@api.get("/audit/log")
def audit_log(limit: int = 200):
    perms._ensure()
    with _db() as db:
        return [dict(r) for r in db.execute("SELECT * FROM audit ORDER BY id DESC LIMIT ?", (min(limit, 1000),))]
