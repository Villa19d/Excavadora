param(
    [string]$SdkRoot = $env:ANDROID_SDK_ROOT,
    [string]$OutputApk = (Join-Path $PSScriptRoot '..\control-iot\assets\downloads\Mando-IoT-Usuarios-1.11.apk')
)
$ErrorActionPreference = 'Stop'
foreach ($name in 'MANDO_KEYSTORE', 'MANDO_KEY_ALIAS', 'MANDO_KEYSTORE_PASSWORD') {
    if (-not [Environment]::GetEnvironmentVariable($name)) { throw "Falta $name en el entorno." }
}
if (-not $SdkRoot) { throw 'Indica ANDROID_SDK_ROOT o -SdkRoot.' }
$env:ANDROID_HOME = $SdkRoot
$tools = Join-Path $SdkRoot 'build-tools\35.0.0'
& (Join-Path $PSScriptRoot 'gradlew.bat') -p $PSScriptRoot assembleRelease testDebugUnitTest lintRelease --console=plain
if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación o sus comprobaciones.' }
$work = Join-Path ([IO.Path]::GetTempPath()) ('mando-usuarios-' + [guid]::NewGuid())
$null = New-Item -ItemType Directory -Path $work
try {
    $unsigned = (Get-ChildItem (Join-Path $PSScriptRoot 'build\outputs\apk\release') -Filter '*-unsigned.apk' | Select-Object -First 1).FullName
    if (-not $unsigned) { throw 'No se encontró la APK sin firma.' }
    $signed = Join-Path $work 'signed.apk'
    & (Join-Path $tools 'apksigner.bat') sign --ks $env:MANDO_KEYSTORE --ks-key-alias $env:MANDO_KEY_ALIAS --ks-pass env:MANDO_KEYSTORE_PASSWORD --key-pass env:MANDO_KEYSTORE_PASSWORD --out $signed $unsigned
    if ($LASTEXITCODE -ne 0) { throw 'Falló la firma.' }
    $certificate = & (Join-Path $tools 'apksigner.bat') verify --print-certs $signed
    if ($LASTEXITCODE -ne 0) { throw 'La firma no es válida.' }
    $expected = '2859fec97082924edeba22a4840e9783fe45841f91caf9c2eb2f38dd2f7bf3df'
    if (-not ($certificate -match "certificate SHA-256 digest: $expected")) { throw 'La firma no coincide con la original. No se publica.' }
    & (Join-Path $tools 'zipalign.exe') -c -P 16 4 $signed
    if ($LASTEXITCODE -ne 0) { throw 'La APK no está alineada.' }
    Copy-Item -LiteralPath $signed -Destination $OutputApk
    $hash = (Get-FileHash -LiteralPath $OutputApk -Algorithm SHA256).Hash.ToLowerInvariant()
    [IO.File]::WriteAllText($OutputApk + '.sha256', $hash + '  ' + [IO.Path]::GetFileName($OutputApk) + [Environment]::NewLine, [Text.Encoding]::ASCII)
    Write-Output $certificate
    Get-FileHash -LiteralPath $OutputApk -Algorithm SHA256
}
finally {
    $resolvedWork = [IO.Path]::GetFullPath($work)
    $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
    if ($resolvedWork.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase)) { Remove-Item -LiteralPath $resolvedWork -Recurse -Force }
}
