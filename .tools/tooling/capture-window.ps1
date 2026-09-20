# Enumerate top-level windows for a process and capture each to a PNG, so the
# renderer can be checked without a human looking at the screen.
# NOTE: Chromium surfaces need PrintWindow's PW_RENDERFULLCONTENT flag, and the
# window must actually be visible (WS_VISIBLE) or the capture comes out blank.
param(
    [string]$OutDir = "$PSScriptRoot\..\evidence\shots",
    [string]$ProcessName = "electron"
)

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public class Win32Cap {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }
}
"@

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$targetPids = @(Get-Process -Name $ProcessName -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
Write-Output "target pids ($ProcessName): $($targetPids -join ', ')"
if ($targetPids.Count -eq 0) { Write-Output "no matching process"; exit 0 }

$found = New-Object System.Collections.ArrayList
$callback = [Win32Cap+EnumWindowsProc] {
    param($hWnd, $lParam)
    $windowPid = [uint32]0
    [void][Win32Cap]::GetWindowThreadProcessId($hWnd, [ref]$windowPid)
    if ($targetPids -contains [int]$windowPid) {
        $len = [Win32Cap]::GetWindowTextLength($hWnd)
        $sb = New-Object System.Text.StringBuilder ($len + 2)
        [void][Win32Cap]::GetWindowText($hWnd, $sb, $sb.Capacity)
        $rect = New-Object Win32Cap+RECT
        [void][Win32Cap]::GetWindowRect($hWnd, [ref]$rect)
        [void]$found.Add([pscustomobject]@{
            Handle  = $hWnd
            WinPid  = $windowPid
            Title   = $sb.ToString()
            Visible = [Win32Cap]::IsWindowVisible($hWnd)
            Min     = [Win32Cap]::IsIconic($hWnd)
            X = $rect.Left; Y = $rect.Top
            W = ($rect.Right - $rect.Left); H = ($rect.Bottom - $rect.Top)
        })
    }
    return $true
}
[void][Win32Cap]::EnumWindows($callback, [IntPtr]::Zero)

$candidates = @($found | Where-Object { $_.W -gt 500 -and $_.H -gt 400 })
if ($candidates.Count -eq 0) {
    Write-Output "all windows found (none big enough):"
    $found | Format-Table Handle,WinPid,Visible,Min,W,H,Title -AutoSize
    exit 0
}

$candidates | Format-Table Handle,WinPid,Visible,Min,W,H,Title -AutoSize

$i = 0
foreach ($win in $candidates) {
    $i++
    $path = Join-Path $OutDir ("window-{0}.png" -f $i)
    $bmp = New-Object System.Drawing.Bitmap($win.W, $win.H)
    $gfx = [System.Drawing.Graphics]::FromImage($bmp)
    $hdc = $gfx.GetHdc()
    # PW_RENDERFULLCONTENT (2) captures Chromium/Electron surfaces that plain
    # PrintWindow leaves blank.
    $ok = [Win32Cap]::PrintWindow($win.Handle, $hdc, 2)
    $gfx.ReleaseHdc($hdc)
    $gfx.Dispose()
    if ($ok) {
        $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
        Write-Output "captured: $path  ($($win.W)x$($win.H))  title='$($win.Title)' visible=$($win.Visible)"
    } else {
        Write-Output "PrintWindow failed for handle $($win.Handle)"
    }
    $bmp.Dispose()
}
