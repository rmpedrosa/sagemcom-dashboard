"""Arranque del servidor.

Por defecto: HTTP solo en este PC (127.0.0.1:8765), como siempre. Con HTTPS activado
(`PANEL_HTTPS=1` en `.env`, lo deja `scripts/https-setup.ps1`) escucha en la red de casa con TLS,
por el puerto 443 salvo que se indique `PANEL_PORT`, con el certificado de mkcert.

    python -m app.serve            arranca el servidor
    python -m app.serve --url      imprime la URL para comprobar que responde (desde este PC)
    python -m app.serve --open-url imprime la URL con la que se abre el navegador (IP de la red local)
    python -m app.serve --port     imprime el puerto en el que escucha
"""

import os
import sys
from pathlib import Path

from . import config


def cert_dir() -> Path:
    return Path(os.environ.get("CERT_DIR", config.ROOT / "data" / "certs"))


def cert_files() -> tuple[Path, Path]:
    d = cert_dir()
    return d / "panel.pem", d / "panel-key.pem"


def panel_host() -> str:
    """Nombre con el que se entra al panel desde la red (p. ej. router.home); vacío si no hay."""
    return os.environ.get("PANEL_HOST", "").strip().lower()


def https_enabled() -> bool:
    return os.environ.get("PANEL_HTTPS", "").strip().lower() in ("1", "true", "yes", "si", "sí")


def listen_host() -> str:
    return os.environ.get("PANEL_BIND", "").strip() or ("0.0.0.0" if https_enabled() else "127.0.0.1")


def port() -> int:
    default = 443 if https_enabled() else 8765
    return int(os.environ.get("PANEL_PORT", "").strip() or default)


def local_url() -> str:
    scheme = "https" if https_enabled() else "http"
    default = 443 if https_enabled() else 80
    p = port()
    return f"{scheme}://127.0.0.1" + ("" if p == default else f":{p}")


def lan_ip() -> str:
    """IP de este PC en la red de casa ('' si no se averigua). No envía ningún paquete."""
    import socket
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sk:
            sk.connect(("192.0.2.1", 9))
            ip = sk.getsockname()[0]
        return "" if ip.startswith(("127.", "0.")) else ip
    except OSError:
        return ""


def open_url() -> str:
    """URL para abrir el navegador: la IP local solo si el servidor escucha en la red (HTTPS activado).
    Sin HTTPS el servidor solo escucha en 127.0.0.1 y la IP local no respondería."""
    if listen_host() in ("127.0.0.1", "localhost"):
        return local_url()
    ip = lan_ip()
    if not ip:
        return local_url()
    scheme = "https" if https_enabled() else "http"
    default = 443 if https_enabled() else 80
    p = port()
    return f"{scheme}://{ip}" + ("" if p == default else f":{p}")


def uvicorn_args() -> dict:
    args = {"host": listen_host(), "port": port()}
    if https_enabled():
        cert, key = cert_files()
        missing = [str(p) for p in (cert, key) if not p.exists()]
        if missing:
            raise SystemExit("PANEL_HTTPS=1 pero faltan los certificados: " + ", ".join(missing)
                             + "\nCrea los certificados con scripts\\https-setup.ps1")
        args.update(ssl_certfile=str(cert), ssl_keyfile=str(key))
    return args


def main(argv: list[str]) -> None:
    if "--url" in argv:
        print(local_url())
    elif "--open-url" in argv:
        print(open_url())
    elif "--port" in argv:
        print(port())
    else:
        import uvicorn
        uvicorn.run("app.main:app", **uvicorn_args())


if __name__ == "__main__":
    main(sys.argv[1:])
