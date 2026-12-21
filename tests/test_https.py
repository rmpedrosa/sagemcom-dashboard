import pytest
from fastapi.testclient import TestClient

from app import auth, serve
from app.main import app


def test_defaults_are_local_http(monkeypatch):
    for k in ("PANEL_HTTPS", "PANEL_PORT", "PANEL_BIND", "PANEL_HOST"):
        monkeypatch.delenv(k, raising=False)
    assert (serve.listen_host(), serve.port(), serve.local_url()) == ("127.0.0.1", 8765, "http://127.0.0.1:8765")
    assert serve.uvicorn_args() == {"host": "127.0.0.1", "port": 8765}


def test_https_listens_on_lan_443_with_certs(monkeypatch, tmp_path):
    (tmp_path / "panel.pem").write_text("x")
    (tmp_path / "panel-key.pem").write_text("x")
    monkeypatch.setenv("CERT_DIR", str(tmp_path))
    monkeypatch.setenv("PANEL_HTTPS", "1")
    monkeypatch.delenv("PANEL_PORT", raising=False)
    a = serve.uvicorn_args()
    assert a["host"] == "0.0.0.0" and a["port"] == 443 and a["ssl_certfile"].endswith("panel.pem")
    assert serve.local_url() == "https://127.0.0.1"
    monkeypatch.setenv("PANEL_PORT", "8443")
    assert serve.local_url() == "https://127.0.0.1:8443"


def test_https_without_certs_refuses_to_start(monkeypatch, tmp_path):
    monkeypatch.setenv("CERT_DIR", str(tmp_path))
    monkeypatch.setenv("PANEL_HTTPS", "1")
    with pytest.raises(SystemExit):
        serve.uvicorn_args()


def test_panel_host_is_allowed_only_when_configured(monkeypatch):
    monkeypatch.delenv("PANEL_HOST", raising=False)
    monkeypatch.delenv("ALLOWED_HOSTS", raising=False)
    assert not auth._host_allowed("router.home")
    monkeypatch.setenv("PANEL_HOST", "Router.Home")
    assert auth._host_allowed("router.home") and auth._host_allowed("router.home:8443")
    assert not auth._host_allowed("evil.example.com")


def test_ca_page_is_public_and_never_serves_the_key(monkeypatch, tmp_path):
    monkeypatch.setenv("AUTH_DISABLED", "0")
    monkeypatch.setenv("CERT_DIR", str(tmp_path))
    (tmp_path / "rootCA.pem").write_text("-----BEGIN CERTIFICATE-----\npublico\n")
    (tmp_path / "rootCA-key.pem").write_text("SECRETA")
    c = TestClient(app, follow_redirects=False)
    assert c.get("/ca").status_code == 200
    r = c.get("/ca/rootCA.pem")
    assert r.status_code == 200 and "publico" in r.text and "SECRETA" not in r.text
    assert c.get("/ca/rootCA-key.pem").status_code in (302, 401, 404)
    (tmp_path / "rootCA.pem").unlink()
    assert c.get("/ca/rootCA.pem").status_code == 404


def test_open_url_uses_lan_ip_only_when_listening_on_network(monkeypatch):
    from app import serve
    monkeypatch.delenv("PANEL_PORT", raising=False)
    monkeypatch.delenv("PANEL_BIND", raising=False)
    monkeypatch.setattr(serve, "lan_ip", lambda: "192.168.1.50")
    monkeypatch.delenv("PANEL_HTTPS", raising=False)
    assert serve.open_url() == "http://127.0.0.1:8765"  # sin HTTPS no se escucha en la red
    monkeypatch.setenv("PANEL_HTTPS", "1")
    assert serve.open_url() == "https://192.168.1.50"
    monkeypatch.setenv("PANEL_PORT", "8443")
    assert serve.open_url() == "https://192.168.1.50:8443"
    monkeypatch.setattr(serve, "lan_ip", lambda: "")
    assert serve.open_url() == "https://127.0.0.1:8443"
