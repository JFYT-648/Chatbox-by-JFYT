# Snapshot everything an install/uninstall can touch, so "leftovers" can be shown by
# diffing two snapshots instead of being eyeballed.
#
#   powershell -File snapshot-install.ps1 -Out before.txt
#   ... install / uninstall ...
#   powershell -File snapshot-install.ps1 -Out after.txt
#   Compare-Object (Get-Content before.txt) (Get-Content after.txt)
#
# It only reads registry keys whose name matches the app identities we care about,
# and never touches the user's real Chatbox data directory contents.
param(
    [string]$Out = "",
    [string]$InstallDir = "C:\Program Files\Chatbox_by_JFYT",
    [string]$Scheme = "jfyt-chatbox",
    [string]$AppId = "jfyt.chatbox.app"
)

$lines = New-Object System.Collections.ArrayList
function Emit($text) { [void]$lines.Add($text) }

Emit "### install dir: $InstallDir"
if (Test-Path $InstallDir) {
    Emit "  EXISTS"
    Get-ChildItem $InstallDir -Force -ErrorAction SilentlyContinue |
        Sort-Object Name |
        ForEach-Object { Emit ("  " + $(if ($_.PSIsContainer) { "DIR  " } else { "file " }) + $_.Name) }
    $sz = (Get-ChildItem $InstallDir -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
    Emit ("  SIZE {0:N1} MB" -f ($sz / 1MB))
} else {
    Emit "  ABSENT"
}

Emit ""
Emit "### per-user Programs (the perMachine=false fallback location)"
$perUser = Join-Path $env:LOCALAPPDATA "Programs\Chatbox_by_JFYT"
Emit "  $perUser : $(if (Test-Path $perUser) { 'EXISTS' } else { 'ABSENT' })"

Emit ""
Emit "### uninstall registry entries (Add/Remove Programs)"
$uninstallRoots = @(
    "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
    "HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
    "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"
)
foreach ($root in $uninstallRoots) {
    Get-ChildItem $root -ErrorAction SilentlyContinue | ForEach-Object {
        $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
        if ($p.DisplayName -and ($p.DisplayName -match 'Chatbox' -or $_.PSChildName -match 'chatbox|jfyt')) {
            Emit "  [$($_.PSChildName)]"
            Emit "    DisplayName  = $($p.DisplayName)"
            Emit "    Publisher    = $($p.Publisher)"
            Emit "    DisplayVersion = $($p.DisplayVersion)"
            Emit "    InstallLocation = $($p.InstallLocation)"
            Emit "    UninstallString = $($p.UninstallString)"
        }
    }
}

Emit ""
Emit "### app identity keys (Software\<appId> and Software\<guid>)"
foreach ($hive in @("HKLM:", "HKCU:")) {
    foreach ($sub in @($AppId, "jfyt.chatbox.app")) {
        $k = "$hive\SOFTWARE\$sub"
        if (Test-Path $k) {
            Emit "  $k EXISTS"
            (Get-Item $k).GetValueNames() | ForEach-Object { Emit "    $_ = $((Get-ItemProperty $k).$_)" }
        }
    }
    # electron-builder writes Software\<APP_GUID>; the guid is a v5 uuid of the appId,
    # so scan for any key that carries our InstallLocation instead of guessing it.
    Get-ChildItem "$hive\SOFTWARE" -ErrorAction SilentlyContinue | ForEach-Object {
        $props = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
        if ($props.InstallLocation -and $props.InstallLocation -like "*Chatbox_by_JFYT*") {
            Emit "  $($_.PSPath.Replace('Microsoft.PowerShell.Core\Registry::',''))"
            Emit "    InstallLocation = $($props.InstallLocation)"
            if ($props.UninstallString) { Emit "    UninstallString = $($props.UninstallString)" }
        }
    }
}

Emit ""
Emit "### URL scheme registration: $Scheme"
foreach ($k in @("Registry::HKEY_CLASSES_ROOT\$Scheme", "HKCU:\SOFTWARE\Classes\$Scheme")) {
    if (Test-Path $k) {
        Emit "  $k EXISTS"
        $cmd = (Get-ItemProperty "$k\shell\open\command" -ErrorAction SilentlyContinue).'(default)'
        if ($cmd) { Emit "    command = $cmd" }
    } else {
        Emit "  $k ABSENT"
    }
}
foreach ($k in @('Registry::HKEY_CLASSES_ROOT\chatbox', 'HKCU:\SOFTWARE\Classes\chatbox')) {
    Emit "  (upstream scheme) $k : $(if (Test-Path $k) { 'EXISTS' } else { 'ABSENT' })"
}

Emit ""
Emit "### shortcuts (.lnk only, top two levels — never recurse the whole Desktop)"
# Shortcuts live at the top level, or one folder deep under Start Menu\Programs.
# Recursing the Desktop would walk the user's entire desktop tree, so it is capped.
$shortcutDirs = @(
    @{ Path = [Environment]::GetFolderPath('Desktop'); Depth = 0 },
    @{ Path = [Environment]::GetFolderPath('CommonDesktopDirectory'); Depth = 0 },
    @{ Path = (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'); Depth = 1 },
    @{ Path = (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs'); Depth = 1 }
)
foreach ($d in $shortcutDirs) {
    if (-not $d.Path -or -not (Test-Path $d.Path)) { continue }
    Get-ChildItem $d.Path -Filter '*.lnk' -Recurse -Depth $d.Depth -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match 'Chatbox' -or $_.Name -match 'JFYT' } |
        ForEach-Object { Emit "  $($_.FullName)" }
}

Emit ""
Emit "### app data directories (names + sizes only)"
Get-ChildItem $env:APPDATA -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match 'chatbox|jfyt' } |
    ForEach-Object {
        $sz = (Get-ChildItem $_.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
        Emit ("  {0,-28} {1,8:N1} MB" -f $_.Name, ($sz / 1MB))
    }

Emit ""
Emit "### running processes"
Get-Process -ErrorAction SilentlyContinue |
    Where-Object { $_.ProcessName -match 'Chatbox|JFYT' } |
    ForEach-Object { Emit "  $($_.ProcessName) (pid $($_.Id))" }

$text = $lines -join "`r`n"
if ($Out) {
    $text | Set-Content -Path $Out -Encoding utf8
    Write-Output "snapshot written: $Out ($($lines.Count) lines)"
} else {
    Write-Output $text
}
