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
    for _ in range(auth.MAX_FAILS):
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
