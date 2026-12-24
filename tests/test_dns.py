import pytest
from fastapi.testclient import TestClient

from app import dns
from app.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


class Fake:
    key = "k"

    def __init__(self):
        self.calls = []

    def get(self, path, **params):
        self.calls.append(("GET", path, params))
        if path == "/profiles":
            return [{"id": "abc123", "name": "Casa"}, {"id": "def456", "name": "Móvil"}]
        if path.endswith("/analytics/status"):
            return [{"status": "default", "queries": 900}, {"status": "blocked", "queries": 100}]
        if path.endswith("/setup"):
            return {"ipv4": ["45.90.28.0"], "ipv6": [], "linkedIp": {"ip": "1.2.3.4", "ddns": None, "updateToken": "SECRETO"}}
        if path.endswith("/logs"):
            return [{"timestamp": "2026-12-21T10:00:01.000Z", "domain": "a.example", "status": "blocked", "clientIp": "192.168.1.50",
                     "reasons": [{"id": "blocklist:x", "name": "Lista X"}], "device": {"id": "D1", "name": "iPhone"}, "protocol": "DNS-over-HTTPS", "encrypted": True},
                    {"timestamp": "2026-12-21T10:00:03.500Z", "domain": "b.example", "status": "default", "clientIp": "192.168.1.51", "reasons": [], "protocol": "UDP", "encrypted": False}]
        if path == "/profiles/abc123":
            return {"privacy": {"blocklists": [{"id": "oisd"}, {"id": "hagezi-pro"}], "natives": [{"id": "apple"}], "disguisedTrackers": True},
                    "parentalControl": {"services": [], "categories": []}}
        if path.endswith("/denylist"):
            return [{"id": "ads.example.com", "active": True}]
        if path.endswith("/analytics/devices"):
            return [{"id": "ID1", "name": "iPhone", "model": "iPhone 15", "localIp": "192.168.1.40", "queries": 5}]
        return {}

    def get_full(self, path, **params):
        return {"data": [{"status": "default", "queries": [5, 6]}, {"status": "blocked", "queries": [1, 2]}],
                "meta": {"series": {"times": [1700000000, 1700000900], "interval": 900}}}

    def patch(self, path, body):
        self.calls.append(("PATCH", path, body))

    def post(self, path, body):
        self.calls.append(("POST", path, body))

    def delete(self, path):
        self.calls.append(("DELETE", path))


@pytest.fixture
def fake(monkeypatch):
    f = Fake()
    monkeypatch.setenv("NEXTDNS_API_KEY", "k")
    monkeypatch.setattr(dns, "_client", f)
    return f


def test_without_key_is_404(client, monkeypatch):
    monkeypatch.delenv("NEXTDNS_API_KEY", raising=False)
    assert client.get("/api/dns/overview").status_code == 404


def test_overview_and_series(client, fake):
    o = client.get("/api/dns/overview").json()
    assert o["queries"] == 1000 and o["blocked_pct"] == 10.0 and o["profile"]["id"] == "abc123"
    s = client.get("/api/dns/series?hours=24").json()
    assert s["total"] == [6, 8] and s["blocked"] == [1, 2]


def test_setup_never_leaks_update_token(client, fake):
    r = client.get("/api/dns/setup")
    assert "SECRETO" not in r.text and r.json()["linkedIp"]["ip"] == "1.2.3.4"


def test_settings_patch_maps_sections(client, fake):
    assert client.patch("/api/dns/settings", json={"path": "security.cryptojacking", "value": True}).status_code == 200
    assert ("PATCH", "/profiles/abc123/security", {"cryptojacking": True}) in fake.calls
    client.patch("/api/dns/settings", json={"path": "misc.blockPage", "value": False})
    assert ("PATCH", "/profiles/abc123/settings/blockPage", {"enabled": False}) in fake.calls
    assert client.patch("/api/dns/settings", json={"path": "nada.x", "value": 1}).status_code == 400


def test_lists_and_devices(client, fake):
    assert client.get("/api/dns/lists/deny").json() == [{"id": "ads.example.com", "active": True}]
    assert client.get("/api/dns/lists/otra").status_code == 404
    client.post("/api/dns/lists/deny", json={"id": "Malo.COM"})
    assert ("POST", "/profiles/abc123/denylist", {"id": "malo.com", "active": True}) in fake.calls
    assert client.get("/api/dns/devices").json()[0]["localIp"] == "192.168.1.40"


def test_health(client, fake):
    h = client.get("/api/dns/health").json()
    assert {c["id"] for c in h["checks"]} == {"dhcp", "linked", "logs"}


def test_setup_uses_linked_ip_servers_when_ipv4_is_empty(client, fake, monkeypatch):
    # Forma real vista con la sonda: con IP vinculada, `ipv4` llega vacío y los servidores van en linkedIp.servers
    real = {"ipv4": [], "ipv6": [], "linkedIp": {"servers": ["45.90.28.1", "45.90.30.1"], "ip": "1.2.3.4", "ddns": None}}
    monkeypatch.setattr(fake, "get", lambda path, **p: real if path.endswith("/setup") else [{"id": "abc123", "name": "Casa"}] if path == "/profiles" else {})
    assert client.get("/api/dns/setup").json()["servers"] == ["45.90.28.1", "45.90.30.1"]


def test_live_logs_newest_first_without_client_ip(client, fake):
    rows = client.get("/api/dns/logs").json()
    assert [r["domain"] for r in rows] == ["b.example", "a.example"]
    assert rows[1]["device"] == {"id": "D1", "name": "iPhone"} and rows[0]["device"] is None
    assert "192.168" not in str(rows)
    call = next(c for c in fake.calls if c[1].endswith("/logs"))
    assert call[2]["from"] == "-10m"


def test_live_logs_since_only_returns_newer(client, fake):
    first = client.get("/api/dns/logs").json()
    newest = first[0]["ts"]
    assert client.get(f"/api/dns/logs?since={newest}").json() == []
    mid = first[1]["ts"]
    assert [r["domain"] for r in client.get(f"/api/dns/logs?since={mid}").json()] == ["b.example"]
    assert [c for c in fake.calls if c[1].endswith("/logs")][-1][2]["from"] == mid + 1


def test_settings_turns_id_objects_into_plain_ids(client, fake):
    d = client.get("/api/dns/settings").json()
    assert d["privacy"]["blocklists"] == ["oisd", "hagezi-pro"]
    assert d["privacy"]["natives"] == ["apple"]
    assert d["privacy"]["disguisedTrackers"] is True


def test_blocklists_patch_adds_and_removes_one_by_one(client, fake):
    r = client.patch("/api/dns/settings", json={"path": "privacy.blocklists", "value": ["oisd", "easylist"]})
    assert r.status_code == 200
    writes = [c for c in fake.calls if c[0] in ("POST", "DELETE")]
    assert ("POST", "/profiles/abc123/privacy/blocklists", {"id": "easylist"}) in writes
    assert ("DELETE", "/profiles/abc123/privacy/blocklists/hagezi-pro") in writes
    assert len(writes) == 2
    assert client.patch("/api/dns/settings", json={"path": "privacy.natives", "value": "apple"}).status_code == 400


def test_catalog_and_parental_routes_exist(client, fake):
    cat = client.get("/api/dns/catalog").json()
    assert cat["blocklists"][0]["id"] and cat["categories"][0][1]
    assert client.post("/api/dns/parental/services", json={"id": "TikTok"}).status_code == 200
    assert ("POST", "/profiles/abc123/parentalControl/services", {"id": "tiktok", "active": True, "recreation": False}) in fake.calls
    assert client.patch("/api/dns/parental/categories/gambling", json={"recreation": True}).status_code == 200
    assert ("PATCH", "/profiles/abc123/parentalControl/categories/gambling", {"recreation": True}) in fake.calls
    assert client.delete("/api/dns/parental/services/tiktok").status_code == 200
    assert client.post("/api/dns/parental/otra", json={"id": "x"}).status_code == 404


def test_catalog_uses_nextdns_when_it_answers_and_falls_back_when_not(client, fake, monkeypatch):
    dns._live.update(at=0.0, data=None)
    d = client.get("/api/dns/catalog").json()
    assert d["source"] == "local" and "tiktok" in d["services"]          # el Fake no devuelve catálogo
    real = {"/privacy/blocklists": [{"id": "oisd", "name": "OISD", "description": "x"}], "/privacy/natives": [{"id": "apple"}],
            "/parentalControl/services": [{"id": "tiktok", "name": "TikTok"}, {"id": "bereal", "name": "BeReal"}],
            "/parentalControl/categories": [{"id": "porn", "name": "Porn"}, {"id": "ai-chat", "name": "AI chat"}]}
    orig = fake.get
    monkeypatch.setattr(fake, "get", lambda path, **p: real[path] if path in real else orig(path, **p))
    dns._live.update(at=0.0, data=None)
    d = client.get("/api/dns/catalog").json()
    assert d["source"] == "nextdns" and d["services"] == ["tiktok", "bereal"] and d["service_names"]["bereal"] == "BeReal"
    assert ["porn", "Contenido adulto"] in d["categories"] and ["ai-chat", "AI chat"] in d["categories"]
    assert d["blocklists"][0]["name"] == "OISD" and d["natives"][0]["name"] == "Apple"
    dns._live.update(at=0.0, data=None)


def test_domains_and_tlds_are_cleaned_before_going_to_nextdns(client, fake):
    for raw, sent in ((" Ejemplo.COM ", "ejemplo.com"), (".zip", "zip"), ("*.tiktok.com", "tiktok.com"), ("https://x.example/ruta", "x.example"), ("ñandú.es", "xn--and-6ma2c.es")):
        assert client.post("/api/dns/lists/deny", json={"id": raw}).status_code == 200
        assert fake.calls[-1] == ("POST", "/profiles/abc123/denylist", {"id": sent, "active": True})
    n = sum(c[0] == "POST" for c in fake.calls)
    for bad in ("", "con espacios.com", "a..b", "-malo.com"):
        assert client.post("/api/dns/lists/deny", json={"id": bad}).status_code == 400
    assert sum(c[0] == "POST" for c in fake.calls) == n          # nada inválido llega a NextDNS


def test_create_and_delete_profiles(client, fake, monkeypatch):
    monkeypatch.setattr(fake, "post", lambda path, body: (fake.calls.append(("POST", path, body)), {"data": {"id": "zzz999"}})[1])
    assert client.post("/api/dns/profiles", json={"name": "  Lorenzo "}).json() == {"id": "zzz999", "name": "Lorenzo"}
    assert fake.calls[-1] == ("POST", "/profiles", {"name": "Lorenzo"})
    assert client.post("/api/dns/profiles", json={"name": "  "}).status_code == 400
    assert client.delete("/api/dns/profiles/abc123").status_code == 400      # es el del router
    assert client.delete("/api/dns/profiles/nope").status_code == 404
    assert client.delete("/api/dns/profiles/def456").json()["ok"] is True
    assert fake.calls[-1] == ("DELETE", "/profiles/def456")
