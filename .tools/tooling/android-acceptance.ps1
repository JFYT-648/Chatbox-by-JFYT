#requires -Version 5.1
<#
.SYNOPSIS
  Runs the full Android acceptance pass against a connected device.

.DESCRIPTION
  Exercises the same sequence on a physical device or an emulator and prints raw
  command output at each step, so the result is a transcript rather than a summary:

    install -> present in package list -> launch -> process alive -> foreground
    -> screenshot -> crash scan -> deep link -> navigation evidence
    -> data directory -> uninstall -> confirm removal -> reinstall -> final uninstall

  Written as a script because this was run by hand several times and the interesting
  failures were always in the details (a device that reports `unauthorized`, a
  package that survives uninstall, a deep link that resolves but never routes).

.PARAMETER Device
  adb serial. Use `adb devices` to list. Defaults to the only connected device.

.PARAMETER Apk
  APK to install. Defaults to the debug build.

.PARAMETER DeepLink
  Deep link to dispatch. Defaults to the provider-import link.

.PARAMETER Untrusted
  Skip the destructive steps (uninstall at the end). Use when the device holds data
  you want to keep.

.EXAMPLE
  powershell -File .tools\tooling\android-acceptance.ps1 -Device <你的设备序列号>
#>
param(
  [string]$Device,
  [string]$Apk,
  [string]$DeepLink = 'jfyt-chatbox://provider/import?config=dGVzdA==',
  [switch]$Untrusted
)

$ErrorActionPreference = 'Continue'

$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
if (-not $Apk) { $Apk = Join-Path $repo 'android\app\build\outputs\apk\debug\app-debug.apk' }
$adb = 'D:\work2\android-sdk\platform-tools\adb.exe'
if (-not (Test-Path $adb)) { $adb = 'adb' }

$AppId = 'jfyt.chatbox.app'
$Activity = "$AppId/.MainActivity"
$shotDir = 'D:\work2'

$script:failures = @()
$script:stepNo = 0

function Step($title) {
  $script:stepNo++
  Write-Host ''
  Write-Host ("=" * 78) -ForegroundColor DarkGray
  Write-Host ("[{0}] {1}" -f $script:stepNo, $title) -ForegroundColor Cyan
  Write-Host ("=" * 78) -ForegroundColor DarkGray
}

<#
  Wraps adb so the device serial is not repeated at every call site.

  Takes its arguments as ONE string and splits them, rather than using
  [Parameter(ValueFromRemainingArguments = $true)]. That attribute looks like the
  natural way to forward arbitrary options, but on Windows PowerShell 5.1 it makes the
  invocation hang forever instead of failing — measured on this machine: the same
  `logcat -b crash -d` call returned instantly through a plain [string[]] parameter
  and never returned through ValueFromRemainingArguments. A silent hang is the worst
  possible failure mode for a script meant to run unattended.

  Note also that a parameter here must not be named $Args: that is an automatic
  variable inside a function, and declaring it collides with the automatic one.
#>
function Invoke-Adb {
  param([string]$AdbCommandLine)
  $parts = $AdbCommandLine -split '\s+' | Where-Object { $_ -ne '' }
  if ($Device) { & $adb -s $Device @parts 2>&1 } else { & $adb @parts 2>&1 }
}

function Fail($what, $detail) {
  $script:failures += [pscustomobject]@{ Step = $what; Detail = $detail }
  Write-Host "  FAIL: $what -- $detail" -ForegroundColor Red
}

function Pass($what) { Write-Host "  OK: $what" -ForegroundColor Green }

# ---------------------------------------------------------------- preconditions

Step 'Preconditions'
if (-not (Test-Path $Apk)) { Fail 'APK exists' $Apk; exit 2 }
$apkItem = Get-Item $Apk
Write-Host ("  apk    : {0}" -f $apkItem.FullName)
Write-Host ("  size   : {0:N0} B ({1:N2} MB)" -f $apkItem.Length, ($apkItem.Length / 1MB))
Write-Host ("  sha256 : {0}" -f (Get-FileHash -Algorithm SHA256 $apkItem.FullName).Hash)

$devices = @(& $adb devices 2>&1 | Select-String -Pattern '^\S+\s+device$')
if (-not $Device) {
  if ($devices.Count -eq 0) { Fail 'device connected' 'no device in "device" state'; exit 2 }
  $Device = ($devices[0].Line -split '\s+')[0]
  Write-Host "  device : $Device (auto-selected)"
} else {
  Write-Host "  device : $Device"
}

# `unauthorized` is a device-side prompt, not a tooling problem, so say so plainly.
$state = @(& $adb devices 2>&1 | Select-String -Pattern "^$Device\s+(\S+)")
if ($state.Count -gt 0 -and $state[0].Line -match 'unauthorized') {
  Fail 'device authorized' 'device is unauthorized - accept the USB debugging prompt on the phone'
  exit 2
}

$model = (Invoke-Adb 'shell getprop ro.product.model' | Select-Object -First 1).Trim()
$sdk = (Invoke-Adb 'shell getprop ro.build.version.sdk' | Select-Object -First 1).Trim()
$abi = (Invoke-Adb 'shell getprop ro.product.cpu.abi' | Select-Object -First 1).Trim()
$webview = (Invoke-Adb 'shell dumpsys webviewupdate' | Select-String 'Current WebView package' | Select-Object -First 1)
Write-Host "  model  : $model   sdk=$sdk   abi=$abi"
if ($webview) { Write-Host "  webview: $($webview.Line.Trim())" }

# ---------------------------------------------------------------- screen state
#
# A sleeping/locked device makes `screencap` return an all-black frame of a constant
# size (~19 KB) with no OCR text. That is not a cosmetic problem: it silently turns
# every visual check into a pass, because "no text found" is indistinguishable from
# "nothing to assert". This was observed on the target device — the same script
# reported a clean pass while both of its screenshots were blank.
#
# So the screen state is a precondition, and it is a hard failure rather than a
# warning. `input keyevent 26` (POWER) is attempted as a best effort; on MIUI it
# reports a SecurityException for INJECT_EVENTS yet still wakes the screen, so the
# exit status is ignored and the resulting state is what decides.
Step 'Screen awake (required for any visual assertion)'
$wakefulness = (Invoke-Adb 'shell dumpsys power' | Select-String 'mWakefulness=' | Select-Object -First 1)
$dreaming = (Invoke-Adb 'shell dumpsys window' | Select-String 'mDreamingLockscreen' | Select-Object -First 1)
Write-Host "  $($wakefulness.Line.Trim())"
Write-Host "  $($dreaming.Line.Trim())"

if ($wakefulness.Line -notmatch 'Awake') {
  Write-Host '  attempting to wake via POWER key...'
  Invoke-Adb 'shell input keyevent 26' | Out-Null
  Start-Sleep -Seconds 3
  $wakefulness = (Invoke-Adb 'shell dumpsys power' | Select-String 'mWakefulness=' | Select-Object -First 1)
  $dreaming = (Invoke-Adb 'shell dumpsys window' | Select-String 'mDreamingLockscreen' | Select-Object -First 1)
  Write-Host "  now: $($wakefulness.Line.Trim())"
}

$screenLocked = ($dreaming.Line -match 'mDreamingLockscreen=true')
if ($wakefulness.Line -match 'Awake' -and -not $screenLocked) {
  Pass 'screen awake and unlocked'
} else {
  Fail 'screen state' 'device is asleep or locked - screenshots would be blank and every visual check would pass vacuously. Keep the screen on and unlocked, then re-run.'
  Write-Host '  (continuing so the non-visual steps still produce evidence)' -ForegroundColor Yellow
}

# ---------------------------------------------------------------- install
#
# Snapshot the crash buffer before anything is launched, so the scan at the end can
# tell this app's crashes apart from unrelated history (see the crash scan step).
$script:crashBaseline = @(Invoke-Adb 'logcat -b crash -d')

Step 'Install'
$out = @(Invoke-Adb "install -r $Apk")
$out | ForEach-Object { Write-Host "  $_" }
if (($out -join ' ') -match 'Success') { Pass 'install succeeded' } else { Fail 'install' ($out -join ' ') }

Step 'Package present'
$pkgs = @(Invoke-Adb 'shell pm list packages') -join "`n"
if ($pkgs -match [regex]::Escape($AppId)) { Pass "package $AppId installed" } else { Fail 'package list' 'not found' }

# ---------------------------------------------------------------- launch

Step 'Launch'
$out = @(Invoke-Adb "shell am start -n $Activity")
$out | ForEach-Object { Write-Host "  $_" }

<#
  Wait for the renderer to be ready rather than sleeping a fixed amount.

  A fixed wait is what made the first version of this script report failures that were
  not real: at 8 s the app had a live process and was the focused activity, but the
  WebView had not painted (screenshots came out blank, ~19 KB with no OCR text) and the
  React tree had not registered the navigation callback yet. That produced a "UI not
  visible" screenshot and a spurious "navigation callback was not registered" on the
  deep-link step. Readiness is observable: src/renderer/index.tsx calls
  SplashScreen.hide() once bootstrap finishes, and that reaches logcat.
#>
Write-Host '  waiting for renderer readiness (SplashScreen.hide in logcat)...'
$readySeconds = 0
$ready = $false
while ($readySeconds -lt 45) {
  $line = @(Invoke-Adb 'logcat -d' | Select-String 'SplashScreen' | Select-Object -Last 1)
  if ($line.Count -gt 0) { $ready = $true; break }
  Start-Sleep -Seconds 3
  $readySeconds += 3
}
if ($ready) { Pass "renderer ready after ~${readySeconds}s" } else { Write-Host "  (no readiness marker after ${readySeconds}s - continuing anyway)" }
Start-Sleep -Seconds 3

Step 'Process alive'
$pid1 = (Invoke-Adb "shell pidof $AppId" | Select-Object -First 1).Trim()
if ($pid1) { Pass "pid=$pid1" } else { Fail 'pidof' 'no process' }

Step 'Foreground activity'
# API 35 no longer prints mResumedActivity, so check what it does print.
$fg = @(Invoke-Adb 'shell dumpsys activity activities' | Select-String 'topResumedActivity|mFocusedApp' | Select-Object -First 2)
$fg | ForEach-Object { Write-Host "  $($_.Line.Trim())" }
if (($fg | Out-String) -match [regex]::Escape($AppId)) { Pass 'app is the focused activity' } else { Fail 'foreground' 'app not focused' }

Step 'Screenshot'
$shot = Join-Path $shotDir ("android-acceptance-{0}.png" -f (Get-Date -Format 'HHmmss'))
$adbPrefix = if ($Device) { "-s $Device " } else { '' }
& cmd /c "`"$adb`" $adbPrefix exec-out screencap -p > `"$shot`"" 2>&1 | Out-Null
if (Test-Path $shot) {
  $bytes = [System.IO.File]::ReadAllBytes($shot)
  $isPng = ($bytes.Length -gt 8 -and $bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50 -and $bytes[2] -eq 0x4E -and $bytes[3] -eq 0x47)
  $hash = (Get-FileHash -Algorithm SHA256 $shot).Hash
  Write-Host ("  {0}  {1:N0} B  png={2}  sha256={3}" -f $shot, (Get-Item $shot).Length, $isPng, $hash.Substring(0, 16))
  if ($isPng) { Pass 'screenshot captured' } else { Fail 'screenshot' 'not a PNG' }
  $script:lastShotHash = $hash
  $script:lastShotPath = $shot
} else { Fail 'screenshot' 'file not written' }

Step 'Crash scan'
<#
  Scan for crashes from THIS app only.

  Two traps here, both hit in practice:

  1. A non-empty crash buffer is not automatically this app's fault. Running
     `svc power stayon` while probing the screen state left an AndroidRuntime
     SecurityException in the buffer from `com.android.commands.svc`, and a naive
     "buffer non-empty => fail" reported it as a failure of the app under test.

  2. The buffer is not cleared by `logcat -c` before the app starts, so it can hold
     unrelated history from before the run.

  So the crash buffer is snapshotted before the app is launched and again at the end,
  and only newly-appeared entries that name the app's package are failures.
#>
$crashNow = @(Invoke-Adb 'logcat -b crash -d')
$newCrashes = @($crashNow | Where-Object { $_ -and ($script:crashBaseline -notcontains $_) })
$appCrashes = @($newCrashes | Where-Object { $_ -match [regex]::Escape($AppId) -or $_ -match [regex]::Escape($Activity) })
if ($appCrashes.Count -gt 0) {
  $appCrashes | Select-Object -First 20 | ForEach-Object { Write-Host "  $_" }
  Fail 'app crashes' "$($appCrashes.Count) new crash line(s) naming the app"
} elseif ($newCrashes.Count -gt 0) {
  Write-Host "  ($($newCrashes.Count) new crash line(s) from other processes - not this app)"
  $newCrashes | Select-Object -First 3 | ForEach-Object { Write-Host "    $($_.ToString().Trim())" }
  Pass 'no app crashes'
} else {
  Pass 'no new crash entries'
}

# ---------------------------------------------------------------- deep link

Step 'Deep link: scheme registered'
$scheme = @(Invoke-Adb "shell dumpsys package $AppId" | Select-String 'jfyt-chatbox')
if ($scheme.Count -gt 0) { $scheme | ForEach-Object { Write-Host "  $($_.Line.Trim())" }; Pass 'scheme claimed by this app' } else { Fail 'scheme' 'not registered' }

Step 'Deep link: dispatch'
Invoke-Adb 'logcat -c' | Out-Null
$out = @(Invoke-Adb "shell am start -a android.intent.action.VIEW -d `"$DeepLink`"")
$out | ForEach-Object { Write-Host "  $_" }
Start-Sleep -Seconds 6

<#
  Judge the deep link by where it lands, not by the absence of a log line.

  The renderer logs "App URL opened" when the URL arrives and "Unhandled deep link"
  when no handler matches. Those two are the real signal: before the routing fix, a
  provider link produced "Unhandled deep link" on Android, and it no longer does.

  "Navigation callback was not registered" is NOT a valid failure signal and was
  removed as one: triggerNavigation() logs it whenever the callback slot is still
  empty, which is normal when an intent is delivered before React mounts. Treating it
  as a failure produced a false negative on a device where the link demonstrably
  worked. The rendered screen is the authoritative evidence, so that is what is
  checked below. Text is read out of the screenshot with Windows' own OCR so the check
  works regardless of which model drives the run; a vision-capable model should read
  the same PNG directly instead, because OCR only sees glyphs — it renders "Claude" as
  "CIaude" and cannot judge layout or colour.
#>
Step 'Deep link: handled'
<#
  Do NOT assert on "App URL opened" here.

  That line is a renderer console.log (mobile_platform.ts), and the mobile logger writes
  to files/chatbox-app.log through Capacitor Filesystem instead of to logcat
  (mobile_logger.ts). A WebView console only reaches logcat when the APK is debuggable,
  and the release APK deliberately is not (verified: aapt2 dump badging shows
  application-debuggable on the debug build and omits it on release). So on release this
  assertion could never pass - measured as the single failure in an otherwise 17/17 run
  whose deep link demonstrably worked.

  The buffer is still read, because one thing it CAN establish is that the app did not
  report the link unhandled. Where it landed is judged by OCR below.
#>
$log = @(Invoke-Adb 'logcat -d') -join "`n"
if ($log -match 'Unhandled deep link') {
  Fail 'deep link routing' 'the app reported the link as unhandled'
} else {
  Pass 'not reported unhandled'
  if ($log -notmatch 'App URL opened') {
    Write-Host '  (no "App URL opened" in logcat - expected: that line goes to the log file, not logcat, on non-debuggable builds)'
  }
}

Step 'Deep link: screenshot + OCR of where it landed'
$shot2 = Join-Path $shotDir ("android-deeplink-{0}.png" -f (Get-Date -Format 'HHmmss'))
& cmd /c "`"$adb`" $adbPrefix exec-out screencap -p > `"$shot2`"" 2>&1 | Out-Null
if (Test-Path $shot2) {
  $size = (Get-Item $shot2).Length
  $hash2 = (Get-FileHash -Algorithm SHA256 $shot2).Hash
  Write-Host ("  {0}  {1:N0} B  sha256={2}" -f $shot2, $size, $hash2.Substring(0, 16))

  <#
    Detect a frame that did not change.

    A blank capture is not merely low-quality evidence, it is a false pass: with no
    glyphs to find, the OCR assertion below cannot distinguish "the expected screen is
    absent" from "there is nothing to look at". Measured on this device, every capture
    taken while it was asleep was byte-identical — nine files, 19,233 bytes each, all
    sharing one SHA256 — while captures of the live UI were all distinct and 3-5x
    larger. Comparing hashes catches that directly, where a size threshold only
    suspects it.
  #>
  if ($script:lastShotHash -and $hash2 -eq $script:lastShotHash) {
    Fail 'screenshot changed' "this capture is byte-identical to the previous one ($($script:lastShotPath)) - the UI did not redraw, so any visual check would be vacuous"
  } else {
    Write-Host '  (differs from the launch screenshot)'
  }

  $ocrScript = Join-Path $repo '.tools\tooling\ocr.ps1'
  if (Test-Path $ocrScript) {
    $ocrText = & "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -File $ocrScript -Path $shot2 -Lang 'zh-Hans-CN' 2>&1 | Out-String
    $ocrText -split "`n" | Where-Object { $_ -match '^\[' } | Select-Object -First 15 | ForEach-Object { Write-Host "    $($_.Trim())" }
    # The provider-import link must land on the provider settings screen.
    # Anchor on entries that are both provider names and cannot collide with app text
    # ("设置" alone is too weak - the screenshot may carry a status bar). Three anchors
    # must agree: a stray OCR misread cannot fake all of them.
    $anchors = @('OpenAI', 'Ollama', 'SiliconFlow')
    $found = @($anchors | Where-Object { $ocrText -match [regex]::Escape($_) })
    if ($found.Count -ge 3) {
      Pass "OCR shows the provider settings screen ($($found -join ', ')) - deep link routed end to end"
    } else {
      # This is the authoritative assertion for the deep link, so it must be able to
      # FAIL. It previously only printed a note, which made the check vacuous: a deep
      # link that silently stayed on the home screen would still have been reported OK.
      Fail 'deep link landed on provider settings' "OCR found $($found.Count)/3 provider anchors (missing: $(($anchors | Where-Object { $_ -notin $found }) -join ', ')) - inspect $shot2"
    }
  } else {
    Fail 'deep link landing check' "ocr.ps1 not found at $ocrScript, so where the link landed cannot be read"
  }
} else { Fail 'deeplink screenshot' 'file not written' }

# ---------------------------------------------------------------- data

Step 'Data directory'
$out = @(Invoke-Adb "shell run-as $AppId ls -la /data/data/$AppId")
$out | Select-Object -First 12 | ForEach-Object { Write-Host "  $_" }
if (($out | Out-String) -match 'databases') { Pass 'databases/ present' } else { Write-Host '  (run-as unavailable or no databases yet - not fatal on release builds)' }

# ---------------------------------------------------------------- uninstall

if ($Untrusted) {
  Write-Host ''
  Write-Host 'Skipping uninstall (-Untrusted).' -ForegroundColor Yellow
} else {
  Step 'Uninstall'
  $out = @(Invoke-Adb "uninstall $AppId")
  $out | ForEach-Object { Write-Host "  $_" }
  if (($out -join ' ') -match 'Success') { Pass 'uninstalled' } else { Fail 'uninstall' ($out -join ' ') }

  Step 'Uninstall left nothing behind'
  $pkgs = @(Invoke-Adb 'shell pm list packages') -join "`n"
  if ($pkgs -match [regex]::Escape($AppId)) { Fail 'package removed' 'still listed' } else { Pass 'package gone from package list' }
  $leftover = @(Invoke-Adb "shell ls /data/data/$AppId") -join "`n"
  if ($leftover -match 'No such file') { Pass 'data directory removed' } else { Write-Host "  $leftover"; Fail 'data removed' 'directory still present' }

  Step 'Reinstall and relaunch (repeatability)'
  $out = @(Invoke-Adb "install -r $Apk")
  if (($out -join ' ') -match 'Success') { Pass 'reinstalled' } else { Fail 'reinstall' ($out -join ' ') }
  Invoke-Adb "shell am start -n $Activity" | Out-Null
  Start-Sleep -Seconds 8
  $pid2 = (Invoke-Adb "shell pidof $AppId" | Select-Object -First 1).Trim()
  if ($pid2) { Pass "relaunched, pid=$pid2" } else { Fail 'relaunch' 'no process' }

  Step 'Final teardown'
  $out = @(Invoke-Adb "uninstall $AppId")
  if (($out -join ' ') -match 'Success') { Pass 'final uninstall' } else { Fail 'final uninstall' ($out -join ' ') }
  Invoke-Adb 'forward --remove-all' | Out-Null
}

# ---------------------------------------------------------------- summary

Write-Host ''
Write-Host ('=' * 78) -ForegroundColor DarkGray
if ($script:failures.Count -eq 0) {
  Write-Host 'ACCEPTANCE PASSED - all steps succeeded' -ForegroundColor Green
  exit 0
} else {
  Write-Host ("ACCEPTANCE FAILED - {0} problem(s):" -f $script:failures.Count) -ForegroundColor Red
  $script:failures | ForEach-Object { Write-Host ("  - [{0}] {1}" -f $_.Step, $_.Detail) -ForegroundColor Red }
  exit 1
}
