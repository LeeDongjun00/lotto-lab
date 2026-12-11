param(
    [Parameter(Mandatory=$true)][string]$Serial,
    [Parameter(Mandatory=$true)][string]$SdkRoot,
    [Parameter(Mandatory=$true)][string]$PlatformDirectory,
    [Parameter(Mandatory=$true)][string]$JavaHome,
    [string]$AdbPath
)
$ErrorActionPreference = 'Stop'
if (-not $Serial.StartsWith('emulator-')) { throw 'Smoke tests create disposable records and must only run on an emulator.' }
if (-not $AdbPath) { $AdbPath = (Get-Command adb).Source }
$buildTools = Get-ChildItem -LiteralPath (Join-Path $SdkRoot 'build-tools') -Directory | Where-Object { $_.Name -match '^\d+\.\d+\.\d+$' } | Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
$androidJar = Join-Path $PlatformDirectory 'android.jar'
$output = Join-Path $PSScriptRoot 'build\tests'
$classes = Join-Path $output 'classes'
$dex = Join-Path $output 'dex'
foreach ($directory in @($output, $classes, $dex)) { New-Item -ItemType Directory -Path $directory -Force | Out-Null }
function Invoke-TestTool {
    param([string]$Tool, [string[]]$Arguments)
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Test tool failed ($LASTEXITCODE): $Tool" }
}
$testUnsigned = Join-Path $output 'tests-unsigned.apk'
$testAligned = Join-Path $output 'tests-aligned.apk'
$testApk = Join-Path $output 'tests.apk'
$testJar = Join-Path $output 'tests.jar'
Invoke-TestTool -Tool (Join-Path $buildTools.FullName 'aapt2.exe') -Arguments @('link', '-I', $androidJar, '--manifest', (Join-Path $PSScriptRoot 'tests\AndroidManifest.xml'), '-o', $testUnsigned)
Invoke-TestTool -Tool (Join-Path $JavaHome 'bin\javac.exe') -Arguments @('-encoding', 'UTF-8', '--release', '8', '-classpath', $androidJar, '-d', $classes, (Join-Path $PSScriptRoot 'tests\SmokeTest.java'))
Invoke-TestTool -Tool (Join-Path $JavaHome 'bin\jar.exe') -Arguments @('cf', $testJar, '-C', $classes, '.')
Invoke-TestTool -Tool (Join-Path $JavaHome 'bin\java.exe') -Arguments @('-cp', (Join-Path $buildTools.FullName 'lib\d8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '26', '--lib', $androidJar, '--output', $dex, $testJar)
Invoke-TestTool -Tool (Join-Path $JavaHome 'bin\jar.exe') -Arguments @('uf', $testUnsigned, '-C', $dex, 'classes.dex')
Invoke-TestTool -Tool (Join-Path $buildTools.FullName 'zipalign.exe') -Arguments @('-f', '4', $testUnsigned, $testAligned)
Invoke-TestTool -Tool (Join-Path $JavaHome 'bin\java.exe') -Arguments @('-jar', (Join-Path $buildTools.FullName 'lib\apksigner.jar'), 'sign', '--ks', (Join-Path $PSScriptRoot 'keys\luckylab-debug.keystore'), '--ks-key-alias', 'androiddebugkey', '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--out', $testApk, $testAligned)
Invoke-TestTool -Tool $AdbPath -Arguments @('-s', $Serial, 'install', '-r', $testApk)
$testOutput = & $AdbPath -s $Serial shell am instrument -w com.luckylab.tests/com.luckylab.tests.SmokeTest
$testOutput | Set-Content -LiteralPath (Join-Path $output 'results.txt') -Encoding UTF8
$testOutput | Write-Output
if (($testOutput -join "`n") -notmatch 'INSTRUMENTATION_RESULT: result=PASS') { throw 'Android smoke tests did not pass.' }
