param(
    [string]$CredentialsPath = (Join-Path $env:USERPROFILE '.android\bo-quran-release\credentials.json')
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$names = @('JAVA_HOME', 'ANDROID_HOME', 'ANDROID_SDK_ROOT', 'BO_QURAN_STORE_FILE', 'BO_QURAN_STORE_PASSWORD', 'BO_QURAN_KEY_ALIAS', 'BO_QURAN_KEY_PASSWORD')
$previous = @{}
foreach ($name in $names) { $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
try {
    if (-not (Test-Path -LiteralPath $CredentialsPath)) { throw 'The existing EAS signing credentials must be downloaded and secured first.' }
    $key = (Get-Content -LiteralPath $CredentialsPath -Raw | ConvertFrom-Json).android.keystore
    $keyPath = $key.keystorePath
    if (-not [IO.Path]::IsPathRooted($keyPath)) { $keyPath = Join-Path (Split-Path $CredentialsPath -Parent) $keyPath }
    $env:BO_QURAN_STORE_FILE = $keyPath
    $env:BO_QURAN_STORE_PASSWORD = $key.keystorePassword
    $env:BO_QURAN_KEY_ALIAS = $key.keyAlias
    $env:BO_QURAN_KEY_PASSWORD = if ($key.keyPassword) { $key.keyPassword } else { $key.keystorePassword }
    if (-not $env:JAVA_HOME) { $env:JAVA_HOME = 'C:\Program Files\Java\jdk-17.0.21.1' }
    if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
    $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
    $native = Join-Path $repo 'android\app\build.gradle'
    $gradle = Get-Content -LiteralPath $native -Raw
    if (-not $gradle.Contains('android-release-signing.gradle')) { throw 'The native project must apply scripts/android-release-signing.gradle before a local release build.' }
    if ($gradle -notmatch 'versionCode\s+10\b' -or $gradle -notmatch 'versionName\s+"1\.1\.4"') { throw 'Native release version must be 1.1.4 (10).' }
    Push-Location (Join-Path $repo 'android')
    try {
        & .\gradlew.bat :app:assembleRelease --no-daemon --console=plain
        if ($LASTEXITCODE -ne 0) { throw "Local Gradle release build failed (exit $LASTEXITCODE)." }
    } finally { Pop-Location }
} finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
    $key = $null
}
