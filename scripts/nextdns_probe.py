"""Sonda de solo lectura de la API de NextDNS.

Sirve para comprobar, con tu clave real, qué devuelve la API antes de construir la integración
(docs/PLAN-UI.md, sección 5.5). Solo hace peticiones GET y NO imprime claves, tokens, dominios ni
nombres: los textos se sustituyen por "<texto>" salvo unos campos técnicos sin datos personales.

Uso (desde la carpeta del proyecto):
    .venv\\Scripts\\python scripts\\nextdns_probe.py
La clave se lee de NEXTDNS_API_KEY (variable de entorno o archivo .env). Copia la salida completa.
"""

import json
import os
import sys
from pathlib import Path

import requests

BASE = "https://api.nextdns.io"

# Campos cuyo texto es técnico y no personal: se muestran tal cual
SAFE_TEXT = {"role", "status", "protocol", "location", "type", "interval", "alignment", "code", "pending"}


def _private_ip(s: str) -> bool:
    return s.startswith(("10.", "192.168.")) or (s.startswith("172.") and s.split(".")[1:2] and 16 <= int(s.split(".")[1]) <= 31)


def shape(value, key: str = ""):
    """Devuelve la forma de una respuesta: números y booleanos tal cual, textos ocultos."""
    if isinstance(value, dict):
        return {k: shape(v, k) for k, v in value.items()}
    if isinstance(value, list):
        # Solo los primeros elementos: basta para ver la forma
        return [shape(v, key) for v in value[:3]] + ([f"… {len(value) - 3} más"] if len(value) > 3 else [])
    if isinstance(value, str):
        if key in SAFE_TEXT:
            return value
        if key == "localIp" and _private_ip(value):
            return value  # IP de tu red local: sirve para emparejar aparatos
        return f"<texto de {len(value)} caracteres>" if value else ""
    return value  # números, booleanos, null


def load_key() -> str:
    key = os.environ.get("NEXTDNS_API_KEY", "").strip()
    env = Path(__file__).resolve().parent.parent / ".env"
    if not key and env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if line.strip().startswith("NEXTDNS_API_KEY="):
                key = line.split("=", 1)[1].strip().strip("\"'")
    return key


def get(session: requests.Session, path: str, **params) -> dict:
    """Única forma de hablar con la API: solo GET."""
    r = session.get(BASE + path, params=params or None, timeout=30)
    out = {"http": r.status_code}
    limits = {k: v for k, v in r.headers.items() if "ratelimit" in k.lower() or k.lower() == "retry-after"}
    if limits:
        out["limites"] = limits
    try:
        out["cuerpo"] = shape(r.json())
    except ValueError:
        out["cuerpo"] = f"<respuesta no JSON, {len(r.content)} bytes>"
    return out


def main() -> int:
    key = load_key()
    if not key:
        print("Falta NEXTDNS_API_KEY (variable de entorno o archivo .env).", file=sys.stderr)
        return 1
    s = requests.Session()
    s.headers["X-Api-Key"] = key

    report = {"perfiles": get(s, "/profiles")}
    ids = []
    try:
        r = s.get(BASE + "/profiles", timeout=30)
        ids = [p["id"] for p in r.json().get("data", [])]
    except Exception:
        pass
    for i, pid in enumerate(ids, 1):
        p = f"/profiles/{pid}"
        setup = get(s, f"{p}/setup")
        # El token de vinculación nunca se muestra, ni siquiera ocultado
        if isinstance(setup.get("cuerpo"), dict):
            data = setup["cuerpo"].get("data")
            if isinstance(data, dict):
                data.get("linkedIp", {}).pop("updateToken", None)
        report[f"perfil_{i}"] = {
            "setup": setup,
            "registros_ajustes": get(s, f"{p}/settings/logs"),
            "seguridad": get(s, f"{p}/security"),
            "analiticas_estado_24h": get(s, f"{p}/analytics/status", **{"from": "-1d"}),
            "analiticas_dispositivos_24h": get(s, f"{p}/analytics/devices", **{"from": "-1d"}),
            "analiticas_cifrado_24h": get(s, f"{p}/analytics/encryption", **{"from": "-1d"}),
            "registros_ultimos_10": get(s, f"{p}/logs", limit=10),
        }
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
