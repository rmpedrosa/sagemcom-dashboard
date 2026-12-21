# Detiene el dashboard arrancado con iniciar.ps1.
param([int]$Port = 0, [switch]$Quiet)

$root = $PSScriptRoot
$pidFile = Join-Path $root 'data\server.pid'
$ids = @()

# Puerto real (8765 en local o el de PANEL_PORT con HTTPS): lo dice la propia configuración
if (-not $Port) {
    $Port = 8765
    $python = Join-Path $root '.venv\Scripts\python.exe'
    if (Test-Path $python) {
        Push-Location $root
        try { $q = (& $python -m app.serve --port 2>$null | Select-Object -First 1); if ($q) { $Port = [int]$q } } catch { }
        Pop-Location
    }
}

# El python.exe del venv es un lanzador que crea otro proceso: se para el que escucha en el puerto y el lanzador.
$ids += Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess
if (Test-Path $pidFile) { $ids += [int](Get-Content $pidFile) }

$stopped = $false
foreach ($id in ($ids | Sort-Object -Unique)) {
    $proc = Get-Process -Id $id -ErrorAction SilentlyContinue
    if ($proc -and $proc.ProcessName -like 'python*') {
        Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
        $stopped = $true
    }
}
Remove-Item $pidFile -ErrorAction SilentlyContinue

if ($Quiet) { if ($stopped) { 'Detenido' } else { 'No estaba en marcha' }; exit }
Add-Type -AssemblyName PresentationFramework
$msg = if ($stopped) { 'Dashboard detenido.' } else { 'El dashboard no estaba en marcha.' }
[void][System.Windows.MessageBox]::Show($msg, 'Router Dashboard', 'OK', 'Information')
