param([string]$ProcessName = "electron")

Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public class Win32List {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }
}
"@

$targetPids = @(Get-Process -Name $ProcessName -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
$rows = New-Object System.Collections.ArrayList

$cb = [Win32List+EnumWindowsProc] {
    param($hWnd, $lParam)
    $windowPid = [uint32]0
    [void][Win32List]::GetWindowThreadProcessId($hWnd, [ref]$windowPid)
    if ($targetPids -contains [int]$windowPid) {
        $len = [Win32List]::GetWindowTextLength($hWnd)
        $sb = New-Object System.Text.StringBuilder ($len + 2)
        [void][Win32List]::GetWindowText($hWnd, $sb, $sb.Capacity)
        $r = New-Object Win32List+RECT
        [void][Win32List]::GetWindowRect($hWnd, [ref]$r)
        $style = [Win32List]::GetWindowLong($hWnd, -16)   # GWL_STYLE
        $exStyle = [Win32List]::GetWindowLong($hWnd, -20) # GWL_EXSTYLE
        [void]$rows.Add([pscustomobject]@{
            Handle   = ('0x{0:X}' -f $hWnd.ToInt64())
            WinPid   = $windowPid
            Visible  = [Win32List]::IsWindowVisible($hWnd)
            Min      = [Win32List]::IsIconic($hWnd)
            Parent   = ('0x{0:X}' -f ([Win32List]::GetParent($hWnd)).ToInt64())
            W        = ($r.Right - $r.Left)
            H        = ($r.Bottom - $r.Top)
            WS_VISIBLE  = [bool]($style -band 0x10000000)
            WS_MINIMIZE = [bool]($style -band 0x20000000)
            EX_TOOLWIN  = [bool]($exStyle -band 0x00000080)
            Title    = $sb.ToString()
        })
    }
    return $true
}
[void][Win32List]::EnumWindows($cb, [IntPtr]::Zero)

$rows | Sort-Object -Property W -Descending | Format-Table -AutoSize
