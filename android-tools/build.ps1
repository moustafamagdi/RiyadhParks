param([string]$SigningDirectory = "$env:USERPROFILE/.codex/secrets/riyadhparks-android")
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
if (-not $env:JAVA_HOME -or -not $env:ANDROID_HOME) { throw 'Set JAVA_HOME to JDK 17 and ANDROID_HOME to the Android SDK.' }
$javaBin = Join-Path $env:JAVA_HOME 'bin'
$buildTools = Join-Path $env:ANDROID_HOME 'build-tools/36.0.0'
$credentials = Get-Content -LiteralPath (Join-Path $SigningDirectory 'upload-credentials.json') -Raw | ConvertFrom-Json
$keystore = Join-Path $SigningDirectory 'upload.jks'
if (-not (Test-Path -LiteralPath $keystore)) { throw 'The original upload keystore is required; do not generate a replacement for app updates.' }
$env:RP_UPLOAD_PASSWORD = $credentials.password
try {
    & "$projectRoot/android/gradlew.bat" -p "$projectRoot/android" --no-daemon assembleRelease bundleRelease lintRelease
    if ($LASTEXITCODE) { throw 'Android build or lint failed.' }
    & "$buildTools/zipalign.exe" -f -p 4 "$projectRoot/android/app/build/outputs/apk/release/app-release-unsigned.apk" "$projectRoot/android/app-release-aligned.apk"
    if ($LASTEXITCODE) { throw 'APK alignment failed.' }
    & "$buildTools/apksigner.bat" sign --ks $keystore --ks-key-alias $credentials.alias --ks-pass env:RP_UPLOAD_PASSWORD --key-pass env:RP_UPLOAD_PASSWORD --out "$projectRoot/android/riyadhparks-1.0.0.apk" "$projectRoot/android/app-release-aligned.apk"
    if ($LASTEXITCODE) { throw 'APK signing failed.' }
    Copy-Item -LiteralPath "$projectRoot/android/app/build/outputs/bundle/release/app-release.aab" -Destination "$projectRoot/android/riyadhparks-1.0.0.aab" -Force
    & "$javaBin/jarsigner.exe" -keystore $keystore -storepass:env RP_UPLOAD_PASSWORD -keypass:env RP_UPLOAD_PASSWORD "$projectRoot/android/riyadhparks-1.0.0.aab" $credentials.alias
    if ($LASTEXITCODE) { throw 'AAB signing failed.' }
    & "$buildTools/apksigner.bat" verify --verbose --print-certs "$projectRoot/android/riyadhparks-1.0.0.apk"
    if ($LASTEXITCODE) { throw 'APK signature verification failed.' }
    & "$javaBin/jarsigner.exe" -verify "$projectRoot/android/riyadhparks-1.0.0.aab"
    if ($LASTEXITCODE) { throw 'AAB signature verification failed.' }
    Get-FileHash -Algorithm SHA256 -LiteralPath "$projectRoot/android/riyadhparks-1.0.0.apk", "$projectRoot/android/riyadhparks-1.0.0.aab"
} finally { Remove-Item Env:RP_UPLOAD_PASSWORD -ErrorAction SilentlyContinue }
