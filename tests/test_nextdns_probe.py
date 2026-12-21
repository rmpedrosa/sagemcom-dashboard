import importlib.util
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

spec = importlib.util.spec_from_file_location("probe", Path(__file__).parent.parent / "scripts" / "nextdns_probe.py")
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)


def test_shape_oculta_textos_y_conserva_lo_tecnico():
    data = {"data": [{"id": "abc123", "name": "iPhone de Ana", "role": "owner",
                      "devices": [{"id": "X", "localIp": "192.168.1.40", "queries": 7},
                                  {"id": "Y", "localIp": "81.2.3.4"}]}]}
    out = probe.shape(data)
    p = out["data"][0]
    assert p["role"] == "owner" and p["id"].startswith("<texto") and p["name"].startswith("<texto")
    assert p["devices"][0]["localIp"] == "192.168.1.40" and p["devices"][0]["queries"] == 7
    assert p["devices"][1]["localIp"].startswith("<texto")
    assert "Ana" not in json.dumps(out) and "abc123" not in json.dumps(out)


def test_sonda_solo_lee_y_no_filtra_el_token(monkeypatch, capsys):
    seen = []

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            seen.append(("GET", self.path, self.headers.get("X-Api-Key")))
            body = {"data": [{"id": "p1", "role": "owner"}]} if self.path == "/profiles" else \
                {"data": {"linkedIp": {"updateToken": "SECRETO", "ip": "1.2.3.4"}}}
            raw = json.dumps(body).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(raw)

        def do_POST(self): seen.append(("POST", self.path, None)); self.send_response(500); self.end_headers()
        do_PUT = do_PATCH = do_DELETE = do_POST

        def log_message(self, *a): pass

    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    monkeypatch.setattr(probe, "BASE", f"http://127.0.0.1:{srv.server_port}")
    monkeypatch.setenv("NEXTDNS_API_KEY", "CLAVE-DE-PRUEBA")
    assert probe.main() == 0
    srv.shutdown()
    out = capsys.readouterr().out
    assert {m for m, _, _ in seen} == {"GET"}
    assert all(k == "CLAVE-DE-PRUEBA" for _, _, k in seen)
    assert "SECRETO" not in out and "CLAVE-DE-PRUEBA" not in out and "1.2.3.4" not in out
