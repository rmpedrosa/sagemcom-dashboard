"""Cliente mínimo de la API de NextDNS (https://api.nextdns.io, en beta).

Solo vive en el servidor: la clave nunca llega al navegador. Respeta los límites (300 lecturas y
60 escrituras por minuto y perfil) con un contador sencillo, y trata como error las respuestas
200 que traen `errors[]`.
"""

import threading
import time
from collections import defaultdict, deque

import requests

BASE = "https://api.nextdns.io"
LIMITS = {"read": 300, "write": 60}


class NextDnsError(Exception):
    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


class Client:
    def __init__(self, api_key: str, base: str = BASE, session: requests.Session | None = None):
        self.key, self.base = api_key, base.rstrip("/")
        self.http = session or requests.Session()
        self._hits: dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def _throttle(self, kind: str, bucket: str):
        with self._lock:
            q, now = self._hits[f"{kind}:{bucket}"], time.monotonic()
            while q and now - q[0] > 60:
                q.popleft()
            if len(q) >= LIMITS[kind]:
                raise NextDnsError("Demasiadas peticiones a NextDNS; espera un minuto", 429)
            q.append(now)

    def request(self, method: str, path: str, *, params=None, body=None):
        bucket = path.split("/")[2] if path.startswith("/profiles/") else "-"
        self._throttle("read" if method == "GET" else "write", bucket)
        try:
            r = self.http.request(method, self.base + path, params=params, json=body,
                                  headers={"X-Api-Key": self.key}, timeout=15)
        except requests.RequestException as e:
            raise NextDnsError(f"No se pudo contactar con NextDNS: {type(e).__name__}") from None
        try:
            data = r.json() if r.content else {}
        except ValueError:
            data = {}
        errs = data.get("errors") if isinstance(data, dict) else None
        if r.status_code >= 400 or errs:
            code = (errs or [{}])[0].get("code", "") if errs else ""
            raise NextDnsError(f"NextDNS: {code or r.status_code}", 502 if r.status_code < 400 else r.status_code)
        return data

    def get(self, path, **params):
        return self.request("GET", path, params=params or None).get("data")

    def get_full(self, path, **params):
        return self.request("GET", path, params=params or None)

    def patch(self, path, body):
        return self.request("PATCH", path, body=body)

    def post(self, path, body):
        return self.request("POST", path, body=body)

    def delete(self, path):
        return self.request("DELETE", path)
