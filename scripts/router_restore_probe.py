"""Solo lectura: averigua cómo restaura una copia la web del router, para poder hacerlo desde el panel.

Qué hace (no escribe nada en el router):
  1. Descarga la página de entrada del router y los .js que carga (son públicos, los mismos que usa tu navegador).
  2. Busca ahí las palabras de la restauración (cgi/upload, restore, importConfig…) y enseña el trozo de código.
  3. Si hay contraseña en .env, lee el nodo Device/DeviceInfo/VendorConfigFiles.

Uso, en el PC y con el panel parado o no (da igual):
    python scripts/router_restore_probe.py > restaurar.txt
Pega el contenido de restaurar.txt en la conversación. No incluye contraseñas.
"""

import re
import sys
from pathlib import Path
from urllib.parse import urljoin

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.config import settings  # noqa: E402

KEYWORDS = re.compile(r"cgi/upload|restoreConfig|importConfig|uploadConfig|restore|saveConfiguration|backupConfig|VendorConfigFile|multipart|FormData", re.I)
BASE = f"{settings.scheme}://{settings.host}"


def get(url: str) -> str:
    r = requests.get(url, timeout=10)
    r.raise_for_status()
    return r.text


def scripts_of(html: str, base: str) -> list[str]:
    return [urljoin(base + "/", m) for m in re.findall(r'<script[^>]+src=["\']([^"\']+)["\']', html, re.I)]


def main():
    print(f"# Router: {BASE}")
    try:
        index = get(BASE + "/")
    except Exception as e:
        sys.exit(f"No se pudo abrir {BASE}: {e}")
    urls = scripts_of(index, BASE)
    # Algunos GUI cargan más .js desde los primeros: un nivel más
    for u in list(urls):
        try:
            urls += [x for x in scripts_of(get(u), u.rsplit("/", 1)[0]) if x not in urls]
            urls += [urljoin(u, m) for m in re.findall(r"""["']([\w./-]+\.js)["']""", get(u)) if urljoin(u, m) not in urls]
        except Exception:
            pass
    print(f"# {len(urls)} archivos .js encontrados")
    shown = 0
    for u in dict.fromkeys(urls):
        try:
            text = get(u)
        except Exception as e:
            print(f"\n## {u}: no se pudo leer ({e})")
            continue
        hits = list(KEYWORDS.finditer(text))
        if not hits:
            continue
        print(f"\n## {u} ({len(text)} bytes, {len(hits)} coincidencias)")
        last = -1000
        for m in hits:
            if m.start() - last < 400 or shown >= 40:
                continue
            last = m.start()
            shown += 1
            ctx = text[max(0, m.start() - 200): m.end() + 300].replace("\n", " ")
            print(f"- …{ctx}…")
    if settings.password and not settings.mock:
        from sagemcom import SagemcomClient
        try:
            c = SagemcomClient(settings.host, settings.user, settings.password, scheme=settings.scheme)
            print("\n## Device/DeviceInfo/VendorConfigFiles")
            print(c.get_value("Device/DeviceInfo/VendorConfigFiles"))
            c.logout()
        except Exception as e:
            print(f"\n## No se pudo leer VendorConfigFiles: {e}")


if __name__ == "__main__":
    main()
