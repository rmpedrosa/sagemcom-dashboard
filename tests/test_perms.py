import pytest
from fastapi.testclient import TestClient
from fastapi.routing import APIRoute

from app import auth, history, perms
from app.main import app

PW = "una-clave-larga-123"


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setenv("AUTH_DISABLED", "0")
    monkeypatch.setattr(auth, "_is_local", lambda request: True)
    auth._ip_fails.clear()
    auth._ensure(); perms._ensure()
    with auth._db() as db:
        db.execute("DELETE FROM sessions"); db.execute("DELETE FROM grants")
        db.execute("DELETE FROM users WHERE name NOT IN ('rodrigo','admin')")
        db.execute("UPDATE users SET pw_hash=NULL, failed=0, locked_until=0, disabled=0, must_change=0")
    admin = TestClient(app, follow_redirects=False)
    assert admin.post("/api/auth/setup", json={"name": "rodrigo", "password": PW}).status_code == 200
    macs = [h["mac"] for h in admin.get("/api/hosts").json()]
    return admin, macs


def login(name, pw):
    c = TestClient(app, follow_redirects=False)
    r = c.post("/api/auth/login", json={"name": name, "password": pw})
    assert r.status_code == 200, r.text
    return c


def new_user(admin, name, grants=None, **kw):
    r = admin.post("/api/users", json={"name": name, "password": "provisional-1234", **kw})
    assert r.status_code == 200, r.text
    c = TestClient(app, follow_redirects=False)
    c.post("/api/auth/login", json={"name": name, "password": "provisional-1234"})
    assert c.post("/api/auth/password", json={"current": "provisional-1234", "new": PW}).status_code == 200
    if grants is not None:
        assert admin.put(f"/api/users/{name}/grants", json={"grants": grants}).status_code == 200
    return c


def test_every_route_has_a_rule_with_known_action():
    for r in app.routes:
        if isinstance(r, APIRoute) and r.path.startswith("/api/") and not r.path.startswith(("/api/auth/", "/api/users")):
            for m in r.methods - {"HEAD"}:
                rule = perms.match_rule(m, r.path.replace("{", "{"))
                assert rule, f"{m} {r.path} sin regla de permisos"
                assert rule[0] == perms.SELF or rule[0] in perms.ACTIONS, rule


def test_new_user_without_grants_can_do_nothing(env):
    admin, macs = env
    c = new_user(admin, "lorenzo", grants=[])
    assert c.get("/api/hosts").status_code == 403
    assert c.get("/api/wifi").status_code == 403
    assert c.get("/api/auth/me").status_code == 200
    assert c.get("/api/users").status_code == 403       # no está en la tabla: solo admin
    assert c.get("/api/xpath?path=Device").status_code == 403


def test_owner_sees_only_own_devices_and_can_edit_them(env):
    admin, macs = env
    own, other = macs[0], macs[1]
    uid = {h["mac"]: h["uid"] for h in admin.get("/api/hosts").json()}
    for m, o in ((own, "Lorenzo"), (other, "Rodrigo")):
        assert admin.put(f"/api/hosts/{uid[m]}/details", json={"owner": o}).status_code == 200
    c = new_user(admin, "lorenzo", template="basico")
    seen = [h["mac"] for h in c.get("/api/hosts").json()]
    assert seen == [own]
    assert c.put(f"/api/hosts/{uid[own]}/details", json={"notes": "mi play"}).status_code == 200
    assert c.put(f"/api/hosts/{uid[other]}/details", json={"notes": "x"}).status_code == 403
    assert c.put(f"/api/hosts/{uid[own]}/details", json={"owner": "Rodrigo"}).status_code == 403  # no puede reasignar
    assert c.post(f"/api/hosts/{uid[own]}/block", json={"blocked": True}).status_code == 403      # la plantilla no lo da
    assert c.post("/api/ping", json={"host": "1.1.1.1", "count": 1}).status_code == 200            # diagnóstico sí


def test_tutor_manages_lorenzo_except_one_device_and_deny_wins(env):
    admin, macs = env
    uid = {h["mac"]: h["uid"] for h in admin.get("/api/hosts").json()}
    a, b, c_ = macs[0], macs[1], macs[2]
    for m in (a, b, c_):
        admin.put(f"/api/hosts/{uid[m]}/details", json={"owner": "Lorenzo"})
    padre = new_user(admin, "padre", grants=[
        {"effect": "allow", "actions": ["dispositivos.ver", "dispositivos.bloquear"], "target": {"owners": ["lorenzo"]}, "exclude": {"devices": [b]}},
        {"effect": "deny", "actions": ["dispositivos.bloquear"], "target": {"devices": [c_]}},
    ])
    assert {h["mac"] for h in padre.get("/api/hosts").json()} == {a, c_}          # b excluido de ver
    assert padre.post(f"/api/hosts/{uid[a]}/block", json={"blocked": True}).status_code == 200
    assert padre.post(f"/api/hosts/{uid[b]}/block", json={"blocked": True}).status_code == 403  # excepción
    assert padre.post(f"/api/hosts/{uid[c_]}/block", json={"blocked": True}).status_code == 403  # denegar gana
    # un aparato nuevo con propietario Lorenzo entra solo
    n = macs[3]
    admin.put(f"/api/hosts/{uid[n]}/details", json={"owner": "lorenzo"})
    assert padre.post(f"/api/hosts/{uid[n]}/block", json={"blocked": True}).status_code == 200


def test_group_and_device_selectors_and_all_scope(env):
    admin, macs = env
    uid = {h["mac"]: h["uid"] for h in admin.get("/api/hosts").json()}
    admin.put(f"/api/hosts/{uid[macs[0]]}/details", json={"groups": ["salon"]})
    c = new_user(admin, "visita", grants=[
        {"effect": "allow", "actions": ["dispositivos.ver"], "target": {"groups": ["salon"], "devices": [macs[1]]}},
    ])
    assert {h["mac"] for h in c.get("/api/hosts").json()} == {macs[0], macs[1]}
    assert c.get("/api/hosts/links").status_code == 403                      # «todos» no basta con un grupo
    assert c.post("/api/hosts/bulk", json={}).status_code == 403


def test_wifi_password_only_with_wifi_clave(env):
    admin, _ = env
    sin = new_user(admin, "sin", grants=[{"effect": "allow", "actions": ["wifi.ver"], "target": {}}])
    con = new_user(admin, "con", grants=[{"effect": "allow", "actions": ["wifi.ver", "wifi.clave"], "target": {}}])
    assert "password" not in str(sin.get("/api/wifi/details").json())
    assert "password" in str(con.get("/api/wifi/details").json())
    alias = admin.get("/api/wifi").json()["ssids"][0]["alias"]
    assert sin.get(f"/api/wifi/{alias}/qr.svg").status_code == 403
    assert con.get(f"/api/wifi/{alias}/qr.svg").status_code == 200
    assert con.patch(f"/api/wifi/{alias}", json={"visible": True}).status_code == 403  # ver la clave no es cambiarla


def test_must_change_blocks_api_until_new_password(env):
    admin, _ = env
    admin.post("/api/users", json={"name": "nuevo", "password": "provisional-1234", "role": "user"})
    c = login("nuevo", "provisional-1234")
    r = c.get("/api/auth/me"); assert r.json()["user"]["must_change"]
    assert c.get("/api/wifi").status_code == 403 and c.get("/api/wifi").json().get("must_change")
    assert c.post("/api/auth/password", json={"current": "provisional-1234", "new": PW}).status_code == 200
    assert c.get("/api/auth/me").json()["user"]["must_change"] is False


def test_user_admin_rules(env):
    admin, _ = env
    assert admin.patch("/api/users/rodrigo", json={"disabled": True}).status_code == 400  # no a ti mismo
    c = new_user(admin, "luis", grants=[])
    assert admin.patch("/api/users/luis", json={"disabled": True}).status_code == 200
    assert c.get("/api/auth/me").status_code == 401                                      # sesión cortada al instante
    assert admin.post("/api/users", json={"name": "luis", "password": PW}).status_code == 400
    assert admin.put("/api/users/luis/grants", json={"grants": [{"effect": "allow", "actions": ["no.existe"], "target": {}}]}).status_code == 400
    assert admin.put("/api/users/luis/grants", json={"grants": [{"effect": "allow", "actions": ["dispositivos.ver"], "target": {}}]}).status_code == 400  # sin aparatos
    assert any(a["action"] == "usuario.crear" for a in admin.get("/api/users/audit/log").json())


def test_effective_matrix_explains_rule(env):
    admin, macs = env
    new_user(admin, "ana", grants=[{"effect": "allow", "actions": ["dispositivos.ver"], "target": {"devices": [macs[0]]}}])
    eff = admin.get("/api/users/ana/effective").json()
    row = next(a for a in eff["actions"] if a["action"] == "dispositivos.ver")
    assert row["devices"][macs[0]]["allowed"] and row["devices"][macs[0]]["rule"]
    assert not row["devices"][macs[1]]["allowed"]


def test_form_resending_unchanged_fields_does_not_need_extra_permissions(env):
    admin, macs = env
    h = admin.get("/api/hosts").json()[0]
    admin.put(f"/api/hosts/{h['uid']}/details", json={"owner": "lorenzo", "groups": ["salon"]})
    c = new_user(admin, "lorenzo", template="basico")
    body = {"name": "Mi Play", "fixed_ip": None, "type": h["type"], "notes": "", "groups": ["salon"], "owner": "lorenzo"}
    assert c.put(f"/api/hosts/{h['uid']}/details", json=body).status_code == 200
    assert c.put(f"/api/hosts/{h['uid']}/details", json={**body, "groups": ["otro"]}).status_code == 403


def test_bulk_owner_needs_its_own_permission(env):
    admin, macs = env
    c = new_user(admin, "lote", grants=[{"effect": "allow", "actions": ["dispositivos.ver", "dispositivos.lote"], "target": {"all": True}}])
    r = c.post("/api/hosts/bulk", json={"macs": [macs[0]], "action": "set_owner", "value": "lorenzo"})
    assert r.status_code == 403 and "propietario" in r.json()["detail"].lower()
    assert c.post("/api/hosts/bulk", json={"macs": [macs[0]], "action": "known"}).status_code == 200  # lo demás sigue permitido
    assert admin.post("/api/hosts/bulk", json={"macs": [macs[0]], "action": "set_owner", "value": "lorenzo"}).status_code == 200


def test_optimize_needs_permission_and_is_audited_as_placebo(env):
    from app import optimize
    optimize._last.clear()
    admin, macs = env
    uid = {h["mac"]: h["uid"] for h in admin.get("/api/hosts").json()}
    admin.post("/api/hosts/bulk", json={"macs": [macs[0]], "action": "set_owner", "value": "nieto"})
    c = new_user(admin, "nieto", template="basico", owners=["nieto"])
    assert c.post(f"/api/optimize/{uid[macs[0]]}").status_code == 200           # su aparato
    assert c.post(f"/api/optimize/{uid[macs[1]]}").status_code == 403           # el de otro
    from app.history import _db
    with _db() as db:
        rows = [r[0] for r in db.execute("SELECT action FROM audit WHERE user = 'nieto'")]
    assert any(a.startswith("placebo: optimizar conexión") for a in rows)


def test_password_policy_is_admin_only(env):
    admin, _ = env
    c = new_user(admin, "curiosa", grants=[])
    assert c.get("/api/users/policy").status_code == 403
    assert c.put("/api/users/policy", json={"min_length": 8}).status_code == 403
    assert c.get("/api/auth/policy").status_code == 200            # las reglas sí las ve cualquiera con sesión
    assert admin.put("/api/users/policy", json={"min_length": 12}).status_code == 200
    assert c.get("/api/auth/policy").json()["min_length"] == 12
    assert admin.put("/api/users/policy", json={"min_length": 2}).status_code == 400
    admin.put("/api/users/policy", json={"min_length": 10})
