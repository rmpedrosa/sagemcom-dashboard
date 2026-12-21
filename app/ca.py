"""Descarga del certificado raíz público (rootCA.pem) para que los aparatos de casa confíen en el panel.

Solo se sirve el certificado público, nunca la clave (`rootCA-key.pem` no sale del PC). Es público a
propósito: el aparato aún no confía en el panel cuando lo descarga, y no contiene nada secreto.
"""

from fastapi import APIRouter
from fastapi.responses import FileResponse, HTMLResponse, Response

from . import serve

api = APIRouter(tags=["ca"])

PAGE = """<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Certificado del panel</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem}code{background:#eee;padding:.1em .3em}</style>
<h1>Certificado del panel</h1>
<p>Para que tu navegador no avise de conexión no segura, instala este certificado una vez en cada aparato.</p>
<p><a href="/ca/rootCA.pem"><strong>Descargar rootCA.pem</strong></a></p>
<h2>Cómo instalarlo</h2>
<ul>
<li><b>Windows</b>: doble clic en el archivo → Instalar certificado → Equipo local → «Entidades de certificación raíz de confianza».</li>
<li><b>Mac</b>: ábrelo (Llavero) y, en sus propiedades, pon «Confiar siempre».</li>
<li><b>Android</b>: Ajustes → Seguridad → Cifrado y credenciales → Instalar un certificado → Certificado de CA. Algunas apps no lo aceptan; el navegador sí.</li>
<li><b>iPhone / iPad</b>: abre el archivo e instala el perfil; después, Ajustes → General → Información → Ajustes de confianza de certificados → activa la confianza.</li>
</ul>
<p>Solo instala este certificado si lo has descargado de tu propio panel.</p>
</html>"""


def _pem():
    return serve.cert_dir() / "rootCA.pem"


@api.get("/ca", include_in_schema=False)
def page():
    return HTMLResponse(PAGE)


@api.get("/ca/rootCA.pem", include_in_schema=False)
def root_pem():
    p = _pem()
    if not p.exists():
        return Response("Todavía no hay certificado: ejecuta scripts\\https-setup.ps1 en el PC", status_code=404, media_type="text/plain; charset=utf-8")
    return FileResponse(p, media_type="application/x-x509-ca-cert", filename="rootCA.pem")
