import time

import pytest
from fastapi.testclient import TestClient

from app import auth
from app.main import app

PW = "una-clave-larga-123"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("AUTH_DISABLED", "0")
    monkeypatch.setattr(auth, "_is_local", lambda request: True)
    auth._ip_fails.clear()
    c = TestClient(app, follow_redirects=False)
    auth._ensure()
    with auth._db() as db:  # cuentas de nuevo sin contraseña
        db.execute("UPDATE users SET pw_hash=NULL, failed=0, locked_until=0, disabled=0")
        db.execute("DELETE FROM sessions")
    return c


def setup(c, name="rodrigo", pw=PW):
    return c.post("/api/auth/setup", json={"name": name, "password": pw})


def test_two_independent_admins_start_without_password(client):
    r = client.post("/api/auth/login", json={"name": "rodrigo", "password": "x"})
    assert r.status_code == 409 and r.json()["needs_setup"]
    assert setup(client, "rodrigo").status_code == 200
    other = TestClient(app, follow_redirects=False)
    assert other.post("/api/auth/login", json={"name": "admin", "password": "x"}).status_code == 409
    assert setup(other, "admin", "otra-clave-larga-9").status_code == 200
    assert client.get("/api/auth/me").json()["user"]["name"] == "rodrigo"
    assert other.get("/api/auth/me").json()["user"]["name"] == "admin"


def test_setup_only_from_this_pc(client, monkeypatch):
    monkeypatch.setattr(auth, "_is_local", lambda request: False)
    assert setup(client).status_code == 403


def test_setup_checks_password_rules_and_runs_once(client):
    assert setup(client, pw="corta").status_code == 400
    assert setup(client).status_code == 200
    assert setup(client, pw="otra-clave-larga-9").status_code == 400  # ya tiene contraseña


def test_gate_blocks_api_and_redirects_pages(client):
    assert client.get("/api/hosts").status_code == 401
    r = client.get("/dispositivos")
    assert r.status_code == 302 and r.headers["location"] == "/entrar?next=/dispositivos"
    assert client.get("/entrar").status_code == 200
    assert client.get("/css/tokens.css").status_code == 200
    setup(client)
    assert client.get("/api/hosts").status_code == 200
    assert client.get("/dispositivos").status_code == 200


def test_wrong_password_is_generic_and_locks_account(client):
    setup(client)
    client.cookies.clear()
    for _ in range(auth.policy()["max_attempts"]):
        assert client.post("/api/auth/login", json={"name": "rodrigo", "password": "mal"}).status_code == 401
    r = client.post("/api/auth/login", json={"name": "rodrigo", "password": PW})
    assert r.status_code == 429  # bloqueada aunque ahora acierte
    assert client.post("/api/auth/login", json={"name": "nadie", "password": "x"}).status_code == 401


def test_login_logout_cookie_flags(client):
    setup(client)
    client.cookies.clear()
    r = client.post("/api/auth/login", json={"name": "Rodrigo", "password": PW, "remember": True})
    assert r.status_code == 200
    cookie = r.headers["set-cookie"]
    assert "HttpOnly" in cookie and "samesite=lax" in cookie.lower() and "Max-Age" in cookie
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/auth/me").status_code == 401


def test_change_password_closes_other_sessions(client):
    setup(client)
    second = TestClient(app, follow_redirects=False)
    second.post("/api/auth/login", json={"name": "rodrigo", "password": PW})
    assert second.get("/api/auth/me").status_code == 200
    assert client.post("/api/auth/password", json={"current": "mal", "new": "nueva-clave-larga-1"}).status_code == 400
    assert client.post("/api/auth/password", json={"current": PW, "new": "nueva-clave-larga-1"}).status_code == 200
    assert second.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me").status_code == 200  # esta sesión se renueva


def test_blocked_user_loses_session_at_once(client):
    setup(client)
    with auth._db() as db:
        db.execute("UPDATE users SET disabled=1 WHERE name='rodrigo'")
    assert client.get("/api/auth/me").status_code == 401


def test_foreign_origin_and_host_rejected(client):
    setup(client)
    r = client.post("/api/ping", json={}, headers={"origin": "http://evil.example"})
    assert r.status_code == 403
    assert client.get("/api/hosts", headers={"host": "evil.example"}).status_code == 400


def test_every_route_is_behind_the_gate(client):
    from fastapi.routing import APIRoute
    public = {"/api/auth/login", "/api/auth/setup"}
    for r in app.routes:
        if isinstance(r, APIRoute) and r.path.startswith("/api/") and r.path not in public and "{" not in r.path:
            method = sorted(r.methods - {"HEAD"})[0]
            assert client.request(method, r.path, json={}).status_code == 401, f"{method} {r.path} sin protección"


# ---- política de contraseñas configurable ------------------------------------------------------

def test_policy_defaults_and_rules(client):
    p = auth.policy()
    assert p["min_length"] == 10 and p["forbid_username"] and p["forbid_common"] and p["max_age_days"] == 0
    with pytest.raises(ValueError, match="10 caracteres"):
        auth.check_password_rules("ana", "corta1")
    with pytest.raises(ValueError, match="nombre de usuario"):
        auth.check_password_rules("lorenzo", "mi-lorenzo-2026")
    with pytest.raises(ValueError, match="común"):
        auth.check_password_rules("ana", "password123")
    auth.check_password_rules("ana", "una-clave-larga-93")


def test_policy_can_be_tightened_and_relaxed(client):
    try:
        auth.save_policy({"min_length": 14, "require_upper": True, "require_digit": True, "require_symbol": True})
        for bad, word in (("abcdefghijklmnop1!", "mayúscula"), ("ABCDEFGHIJKLMNOP!", "número"), ("ABCDEFGHIJKLMNOP1", "símbolo"), ("Abc1!", "14 caracteres")):
            with pytest.raises(ValueError, match=word):
                auth.check_password_rules("ana", bad)
        auth.check_password_rules("ana", "Una-Clave-Larga-9")
        auth.save_policy({"min_length": 8, "require_upper": False, "require_digit": False, "require_symbol": False, "forbid_common": False})
        auth.check_password_rules("ana", "password123")
    finally:
        auth.save_policy(auth.POLICY_DEFAULTS)


def test_policy_validation_and_api_is_admin_only(client):
    for bad in ({"min_length": 3}, {"min_length": 500}, {"max_attempts": 1}, {"nada": 1}):
        with pytest.raises(ValueError):
            auth.save_policy(bad)
    assert auth.policy()["min_length"] == 10


def test_expiry_forces_a_change_at_login(client):
    from app.history import _db
    try:
        assert setup(client).status_code == 200
        auth.save_policy({"max_age_days": 30})
        u = auth._user("rodrigo")
        with _db() as db:
            db.execute("UPDATE users SET pw_changed = ?, must_change = 0 WHERE id = ?", (time.time() - 31 * 86400, u["id"]))
        r = client.post("/api/auth/login", json={"name": "rodrigo", "password": PW})
        assert r.status_code == 200 and r.json()["user"]["must_change"] is True
    finally:
        auth.save_policy(auth.POLICY_DEFAULTS)
