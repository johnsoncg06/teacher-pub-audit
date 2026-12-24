# Windows 實機測試：啟動桌面版，視窗出現後立刻用滑鼠連續點擊，確認視窗一直有回應、沒有閃退。
# 用法：./tests/win_click.ps1 -Exe <TeacherPubAudit.exe>
param([Parameter(Mandatory)][string]$Exe, [string[]]$ExeArgs = @(), [int]$Clicks = 30)
Add-Type @"
using System;using System.Runtime.InteropServices;
public class U{[DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);
[DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,uint d,IntPtr e);
[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")]public static extern bool MoveWindow(IntPtr h,int x,int y,int w,int g,bool b);}
"@
$err = [IO.Path]::GetTempFileName()
$sp = @{ FilePath = $Exe; PassThru = $true; RedirectStandardError = $err }
if ($ExeArgs.Count) { $sp.ArgumentList = $ExeArgs }
$sw = [Diagnostics.Stopwatch]::StartNew()
$p = Start-Process @sp; $null = $p.Handle
while ($sw.Elapsed.TotalSeconds -lt 60) { $p.Refresh(); if ($p.HasExited -or $p.MainWindowHandle -ne 0) { break }; Start-Sleep -Milliseconds 100 }
$h = $p.MainWindowHandle
Write-Host "視窗出現：$([math]::Round($sw.Elapsed.TotalSeconds,1)) 秒"
[U]::MoveWindow($h, 0, 0, 1024, 740, $true) | Out-Null
$bad = 0; $last = 0
$pts = @(@(110, 170), @(110, 215), @(600, 300), @(110, 130), @(850, 700), @(600, 450))
for ($i = 1; $i -le $Clicks; $i++) {
  $p.Refresh(); if ($p.HasExited) { break }
  [U]::SetForegroundWindow($h) | Out-Null
  $q = $pts[$i % 6]; [U]::SetCursorPos($q[0], $q[1]) | Out-Null
  [U]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); [U]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 500
  $p.Refresh(); if (-not $p.HasExited -and -not $p.Responding) { $bad++; $last = $sw.Elapsed.TotalSeconds }
}
Start-Sleep 2; $p.Refresh(); $exited = $p.HasExited
$mem = if ($exited) { 0 } else { [math]::Round($p.WorkingSet64 / 1MB) }
if (-not $exited) { Stop-Process $p -Force; Start-Sleep 1 }
$n = @(Get-Content $err -ErrorAction SilentlyContinue | Where-Object { $_ -match 'Error while processing' }).Count
Write-Host "點擊 $Clicks 次：閃退=$exited 沒有回應=$bad 次（最後在第 $([math]::Round($last,1)) 秒） 掃描錯誤=$n 記憶體=${mem}MB"
if ($exited -or $bad -gt 2 -or $n -gt 0) { Write-Host '結果：未通過'; exit 1 }
Write-Host '結果：通過'; exit 0
