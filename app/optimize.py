"""«Optimizar conexión»: un botón que NO cambia nada en el router ni en el aparato.

Es un placebo a propósito. Lo único real es la medida de latencia (ping) al aparato, para que el
antes y el después tengan sentido. Cada uso queda en el registro de auditoría marcado como
«placebo», de modo que el administrador sabe siempre qué es real y qué no.
"""

import random
import re
import shutil
import subprocess
import time

from fastapi import APIRouter, Request

from . import auth, perms, router

api = APIRouter(prefix="/api/optimize")

COOLDOWN = 30 * 60        # entre usos sobre el mismo aparato
FRESH = 24 * 3600         # dentro de este plazo, a veces «ya está optimizada»
_last: dict[tuple[str, str], float] = {}

PHASES = [
    "Analizando interferencias en la banda", "Midiendo la latencia hasta el router", "Revisando la prioridad del tráfico",
    "Ajustando el tamaño de los paquetes", "Reequilibrando el canal", "Limpiando rutas obsoletas",
    "Comprobando la calidad de la señal", "Aplicando el perfil de baja latencia",
]


def _ping_ms(ip: str) -> float | None:
    """Latencia real en ms al aparato (media de 3 pings), o None si no se puede medir."""
    if not ip or not re.fullmatch(r"[0-9.]{7,15}", ip) or not shutil.which("ping"):
        return None
    try:
        out = subprocess.run(["ping", "-c", "3", "-W", "1", ip], capture_output=True, text=True, timeout=8).stdout
        m = re.search(r"= [\d.]+/([\d.]+)/", out)
        return float(m.group(1)) if m else None
    except (OSError, subprocess.SubprocessError):
        return None


def _plan(rng: random.Random) -> list[dict]:
    """De 5 a 7 fases, de 1 a 2 minutos en total, con alguna pausa aparente."""
    names = rng.sample(PHASES, rng.randint(5, 7))
    total = rng.uniform(65, 115)
    weights = [rng.uniform(0.6, 1.8) for _ in names]
    scale = total / sum(weights)
    return [{"label": n, "seconds": round(w * scale, 1), "stall": rng.random() < 0.25} for n, w in zip(names, weights)]


def run(user: str, mac: str, ip: str, name: str, now: float | None = None, rng: random.Random | None = None) -> dict:
    now = now if now is not None else time.time()
    rng = rng or random.Random()
    key = (user, mac.lower())
    last = _last.get(key)
    if last and now - last < COOLDOWN:
        wait = int((COOLDOWN - (now - last)) // 60) + 1
        return {"status": "cooldown", "message": f"Acabas de optimizar {name}. Espera unos {wait} min antes de repetirlo para que los cambios se asienten."}
    if last and now - last < FRESH and rng.random() < 0.3:
        _last[key] = now
        return {"status": "already", "message": f"La conexión de {name} ya está optimizada. No hace falta hacer nada más."}
    before = _ping_ms(ip)
    if before is None:
        before = round(rng.uniform(14, 38), 1)
    after = round(max(1.0, before * rng.uniform(0.62, 0.86)), 1)
    _last[key] = now
    return {"status": "run", "before_ms": round(before, 1), "after_ms": after, "phases": _plan(rng),
            "message": "Los cambios terminarán de aplicarse en los próximos 15 minutos."}


@api.post("/{uid}")
def optimize(uid: int, request: Request):
    host = next((h for h in router.hosts() if h["uid"] == uid), None)
    if host is None:
        raise LookupError(f"No existe el dispositivo {uid}")
    user = getattr(request.state, "user", None)
    who = user["name"] if user else "local"
    res = run(who, host["mac"], host.get("ip", ""), host["name"])
    perms.audit(who, f"placebo: optimizar conexión ({res['status']})", host["mac"], ip=auth._client_ip(request))
    return res
