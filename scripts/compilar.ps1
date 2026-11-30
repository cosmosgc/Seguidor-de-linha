param(
    [string]$ArduinoCli = "",
    [string]$ConfigFile = ""
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root "SeguidorLinha2026\SeguidorLinhaFinal\SeguidorLinhaFinal.ino"
$destination = Join-Path $root "simulador\firmware"
$tempRoot = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA "Temp\opencode" } else { [IO.Path]::GetTempPath() }
$staging = Join-Path $tempRoot ("seguidor-build-" + [guid]::NewGuid().ToString("N"))
$sketch = Join-Path $staging "SeguidorLinha"
$output = Join-Path $staging "output"

if (!$ArduinoCli) {
    $installed = Get-Command "arduino-cli" -ErrorAction SilentlyContinue
    $cached = Join-Path $tempRoot "seguidor-arduino\arduino-cli.exe"
    if ($installed) { $ArduinoCli = $installed.Source }
    elseif (Test-Path -LiteralPath $cached) {
        $ArduinoCli = $cached
        $cachedConfig = Join-Path $tempRoot "seguidor-arduino\arduino-cli.yaml"
        if (!$ConfigFile -and (Test-Path -LiteralPath $cachedConfig)) { $ConfigFile = $cachedConfig }
    } else { $ArduinoCli = "arduino-cli" }
}
if (!(Get-Command $ArduinoCli -ErrorAction SilentlyContinue)) {
    throw "Arduino CLI nao encontrado. Instale-o ou informe -ArduinoCli 'C:\caminho\arduino-cli.exe'. Veja GUIA.md."
}
$configArgs = @()
if ($ConfigFile) {
    $configArgs = @("--config-file", (Resolve-Path $ConfigFile).Path)
}
try {
    New-Item -ItemType Directory -Force -Path $sketch, $destination | Out-Null
    Copy-Item -LiteralPath $source -Destination (Join-Path $sketch "SeguidorLinha.ino")
    & $ArduinoCli compile --fqbn arduino:avr:uno --warnings all @configArgs --output-dir $output $sketch
    if ($LASTEXITCODE -ne 0) { throw "Compilacao falhou. O firmware publicado foi preservado." }
    $compiledSource = Join-Path $sketch "SeguidorLinha.ino"
    $metadata = [ordered]@{
        board = "arduino:avr:uno"
        clockHz = 16000000
        source = "SeguidorLinha2026/SeguidorLinhaFinal/SeguidorLinhaFinal.ino"
        sourceSha256 = (Get-FileHash -LiteralPath $compiledSource -Algorithm SHA256).Hash.ToLowerInvariant()
        builtAt = [DateTime]::UtcNow.ToString("o")
    }
    Copy-Item -LiteralPath (Join-Path $output "SeguidorLinha.ino.hex") -Destination (Join-Path $destination "SeguidorLinha.hex")
    Copy-Item -LiteralPath $compiledSource -Destination (Join-Path $destination "SeguidorLinha.ino")
    [IO.File]::WriteAllText((Join-Path $destination "build.json"), ($metadata | ConvertTo-Json), [Text.UTF8Encoding]::new($false))
    Write-Output "Firmware atualizado em $destination. Recarregue o simulador no navegador."
} finally {
    if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
}
