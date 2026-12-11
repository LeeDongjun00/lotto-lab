param(
    [string]$SdkRoot,
    [string]$PlatformDirectory,
    [string]$JavaHome
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$localConfiguration = Join-Path $PSScriptRoot 'build.local.json'
if (Test-Path -LiteralPath $localConfiguration -PathType Leaf) {
    $configuration = Get-Content -Raw -LiteralPath $localConfiguration | ConvertFrom-Json
    if (-not $SdkRoot) { $SdkRoot = $configuration.sdkRoot }
    if (-not $PlatformDirectory) { $PlatformDirectory = $configuration.platformDirectory }
    if (-not $JavaHome) { $JavaHome = $configuration.javaHome }
}
if (-not $SdkRoot) { $SdkRoot = $env:ANDROID_HOME }
if (-not $JavaHome) { $JavaHome = $env:JAVA_HOME }
if (-not (Test-Path -LiteralPath $SdkRoot -PathType Container)) { throw 'Pass -SdkRoot with an installed Android SDK directory.' }
if (-not (Test-Path -LiteralPath $JavaHome -PathType Container)) { throw 'Pass -JavaHome with an installed JDK 17 or newer directory.' }
$buildTools = Get-ChildItem -LiteralPath (Join-Path $SdkRoot 'build-tools') -Directory | Where-Object { $_.Name -match '^\d+\.\d+\.\d+$' } | Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
if (-not $buildTools) { throw 'Android SDK Build Tools are required.' }
if (-not $PlatformDirectory) {
    $platform = Get-ChildItem -LiteralPath (Join-Path $SdkRoot 'platforms') -Directory | Where-Object { $_.Name -match '^android-\d+$' -and [int]($_.Name -replace '^android-', '') -ge 35 } | Sort-Object { [int]($_.Name -replace '^android-', '') } -Descending | Select-Object -First 1
    if (-not $platform) { throw 'Android SDK Platform 35 or newer is required.' }
    $PlatformDirectory = $platform.FullName
}
$androidJar = Join-Path $PlatformDirectory 'android.jar'
if (-not (Test-Path -LiteralPath $androidJar -PathType Leaf)) { throw 'Android platform android.jar was not found.' }
$env:JAVA_HOME = $JavaHome
$env:PATH = (Join-Path $JavaHome 'bin') + ';' + $env:PATH
$buildDirectory = Join-Path $PSScriptRoot 'build'
$classes = Join-Path $buildDirectory 'classes'
$dex = Join-Path $buildDirectory 'dex'
$generated = Join-Path $buildDirectory 'generated'
$outputDirectory = Join-Path $projectRoot 'dist'
$keysDirectory = Join-Path $PSScriptRoot 'keys'
foreach ($directory in @($buildDirectory, $classes, $dex, $generated, $outputDirectory, $keysDirectory)) { New-Item -ItemType Directory -Path $directory -Force | Out-Null }

function Invoke-BuildTool {
    param([string]$Tool, [string[]]$Arguments)
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Build tool failed ($LASTEXITCODE): $Tool" }
}

Invoke-BuildTool -Tool (Get-Command node).Source -Arguments @((Join-Path $projectRoot 'scripts\prepare-android.mjs'))
$main = Join-Path $PSScriptRoot 'app\src\main'
$resourceZip = Join-Path $buildDirectory 'resources.zip'
$unsignedApk = Join-Path $buildDirectory 'unsigned.apk'
$alignedApk = Join-Path $buildDirectory 'aligned.apk'
$apk = Join-Path $outputDirectory 'LuckyLab-0.5.26.apk'
Invoke-BuildTool -Tool (Join-Path $buildTools.FullName 'aapt2.exe') -Arguments @('compile', '--dir', (Join-Path $main 'res'), '-o', $resourceZip)
Invoke-BuildTool -Tool (Join-Path $buildTools.FullName 'aapt2.exe') -Arguments @('link', '-I', $androidJar, '--manifest', (Join-Path $main 'AndroidManifest.xml'), '--java', $generated, '--auto-add-overlay', '-o', $unsignedApk, $resourceZip)
$sources = @(Get-ChildItem -LiteralPath (Join-Path $main 'java') -Filter '*.java' -Recurse | ForEach-Object { $_.FullName })
Invoke-BuildTool -Tool (Join-Path $JavaHome 'bin\javac.exe') -Arguments (@('-encoding', 'UTF-8', '--release', '8', '-classpath', $androidJar, '-d', $classes) + $sources)
$classesJar = Join-Path $buildDirectory 'classes.jar'
Invoke-BuildTool -Tool (Join-Path $JavaHome 'bin\jar.exe') -Arguments @('cf', $classesJar, '-C', $classes, '.')
Invoke-BuildTool -Tool (Join-Path $JavaHome 'bin\java.exe') -Arguments @('-cp', (Join-Path $buildTools.FullName 'lib\d8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '26', '--lib', $androidJar, '--output', $dex, $classesJar)
Invoke-BuildTool -Tool (Join-Path $JavaHome 'bin\jar.exe') -Arguments @('uf', $unsignedApk, '-C', $dex, 'classes.dex', '-C', $main, 'assets')
Invoke-BuildTool -Tool (Join-Path $buildTools.FullName 'zipalign.exe') -Arguments @('-f', '4', $unsignedApk, $alignedApk)
$keystore = Join-Path $keysDirectory 'luckylab-debug.keystore'
if (-not (Test-Path -LiteralPath $keystore -PathType Leaf)) {
    Invoke-BuildTool -Tool (Join-Path $JavaHome 'bin\keytool.exe') -Arguments @('-genkeypair', '-noprompt', '-keystore', $keystore, '-storepass', 'android', '-keypass', 'android', '-alias', 'androiddebugkey', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Lucky Lab Development,O=Lucky Lab,C=KR')
}
Invoke-BuildTool -Tool (Join-Path $JavaHome 'bin\java.exe') -Arguments @('-jar', (Join-Path $buildTools.FullName 'lib\apksigner.jar'), 'sign', '--ks', $keystore, '--ks-key-alias', 'androiddebugkey', '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--out', $apk, $alignedApk)
Invoke-BuildTool -Tool (Join-Path $buildTools.FullName 'zipalign.exe') -Arguments @('-c', '4', $apk)
Invoke-BuildTool -Tool (Join-Path $JavaHome 'bin\java.exe') -Arguments @('-jar', (Join-Path $buildTools.FullName 'lib\apksigner.jar'), 'verify', '--verbose', $apk)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($apk)
try {
    $entryNames = @($archive.Entries | ForEach-Object { $_.FullName })
    foreach ($requiredEntry in @('AndroidManifest.xml', 'classes.dex', 'assets/www/index.html', 'assets/www/app.js', 'assets/www/enhancements.css', 'assets/www/data/draws.json')) {
        if ($entryNames -notcontains $requiredEntry) { throw "APK is missing $requiredEntry" }
    }
    if ($entryNames | Where-Object { $_.Contains('\') }) { throw 'APK contains non-portable file paths.' }
} finally { $archive.Dispose() }
Write-Output "APK: $apk"
Write-Output "Bytes: $((Get-Item -LiteralPath $apk).Length)"
Write-Output "SHA256: $((Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash)"
