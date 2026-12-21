# Activa HTTPS en la red de casa con un certificado local (mkcert). Se ejecuta UNA vez, en el PC del panel.
#   powershell -ExecutionPolicy Bypass -File scripts\https-setup.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\https-setup.ps1 -Firewall   (como administrador: abre el puerto solo en red privada)
# Qué hace: instala mkcert si falta, crea la autoridad local, emite el certificado de router.home
# (y de la IP del PC, localhost y 127.0.0.1) en data\certs y lo activa en .env (PANEL_HTTPS=1).
# La clave de la autoridad (rootCA-key.pem) se queda en la carpeta de mkcert: nunca se copia ni se sube a Git.
param([string]$HostName = 'router.home', [int]$Port = 443, [switch]$Firewall)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$certs = Join-Path $root 'data\certs'
$envFile = Join-Path $root '.env'

$mk = Get-Command mkcert -ErrorAction SilentlyContinue
if (-not $mk) {
    Write-Host 'Instalando mkcert con winget...'
    winget install -e --id FiloSottile.mkcert --accept-source-agreements --accept-package-agreements
    Write-Host ''
    Write-Host 'mkcert instalado. Cierra esta ventana de PowerShell, abre otra y vuelve a ejecutar este script.'
    exit 0
}

# IP del PC en la red de casa: la interfaz de la ruta por defecto
$route = Get-NetRoute -DestinationPrefix 0.0.0.0/0 -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1
$ip = $null
if ($route) {
    $ip = (Get-NetIPAddress -InterfaceIndex $route.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1).IPAddress
}
if (-not $ip) { Write-Warning 'No he podido detectar la IP del PC; el certificado solo valdrá para el nombre y localhost.' }

& mkcert -install
New-Item -ItemType Directory -Force $certs | Out-Null
$names = @($HostName, 'localhost', '127.0.0.1', '::1')
if ($ip) { $names = @($HostName, $ip, 'localhost', '127.0.0.1', '::1') }
& mkcert -cert-file (Join-Path $certs 'panel.pem') -key-file (Join-Path $certs 'panel-key.pem') @names

# Solo el certificado PÚBLICO de la autoridad, para que los demás aparatos lo descarguen en /ca
$caroot = (& mkcert -CAROOT).Trim()
Copy-Item (Join-Path $caroot 'rootCA.pem') (Join-Path $certs 'rootCA.pem') -Force

# .env: quita las claves antiguas y añade las nuevas (sin BOM)
$keep = @()
if (Test-Path $envFile) { $keep = @(Get-Content $envFile | Where-Object { $_ -notmatch '^\s*(PANEL_HOST|PANEL_HTTPS|PANEL_PORT)\s*=' }) }
$keep += "PANEL_HOST=$HostName"
$keep += 'PANEL_HTTPS=1'
if ($Port -ne 443) { $keep += "PANEL_PORT=$Port" }
[System.IO.File]::WriteAllLines($envFile, [string[]]$keep, (New-Object System.Text.UTF8Encoding $false))

if ($Firewall) {
    $rule = 'Router Dashboard HTTPS'
    Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    New-NetFirewallRule -DisplayName $rule -Direction Inbound -Protocol TCP -LocalPort $Port -Profile Private -Action Allow | Out-Null
    Write-Host "Cortafuegos: puerto $Port abierto solo en redes privadas."
}

$suffix = if ($Port -eq 443) { '' } else { ":$Port" }
Write-Host ''
Write-Host 'Listo. Falta:'
Write-Host "  1. Reiniciar el panel (detener.ps1 y luego iniciar.ps1)."
Write-Host "  2. Dar una IP fija al PC (reserva DHCP en el router)$(if ($ip) { ": ahora es $ip" })."
Write-Host "  3. Que $HostName apunte a esa IP: en NextDNS (Ajustes > Reescrituras) o en el DNS del router."
Write-Host "  4. En cada móvil/PC de casa: abre https://$HostName$suffix/ca e instala el certificado."
if (-not $Firewall) { Write-Host "  5. Sin -Firewall, Windows puede bloquear las conexiones de otros aparatos al puerto $Port." }
Write-Host ''
Write-Host "La primera vez, crea tu contraseña desde este PC en https://localhost$suffix (no desde $HostName)."
Write-Host 'El certificado caduca en unos 2 años: vuelve a ejecutar este script para renovarlo.'
