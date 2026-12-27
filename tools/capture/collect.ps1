$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
$out = Get-Item -LiteralPath $env:ASTERLOOP_CAPTURE_DIR
function Assert-PrivateFolder($dir) {
    while ($null -ne $dir) {
        if (($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            (Test-Path -LiteralPath (Join-Path $dir.FullName ".stfolder")) -or
            (Test-Path -LiteralPath (Join-Path $dir.FullName ".stignore"))) {
            throw "请使用同步目录外的普通本机文件夹。"
        }
        $dir = $dir.Parent
    }
}
try {
    Assert-PrivateFolder $out
    $guide = 'https://docs.chaldea.center/zh/guide/import_https/mitmproxy_mumu12'
    $login = '请在模拟器重启 FGO，从标题界面重新登录才能捕获 toplogin。'
    $tool = $null
    # Only inspect local bundles in this private output directory and its immediate children.
    $folders = @($out) + @(Get-ChildItem -LiteralPath $out.FullName -Directory | Where-Object {
        -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint)
    })
    foreach ($folder in $folders) {
        $run = Join-Path $folder.FullName 'run.bat'
        $cap = Join-Path $folder.FullName 'fgo_cap.py'
        $start = Join-Path $folder.FullName 'start.cmd'
        if ((Test-Path -LiteralPath $run -PathType Leaf) -and (Test-Path -LiteralPath $cap -PathType Leaf) -and
            -not ((Get-Item -LiteralPath $cap).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            $tool = $run
        } elseif ($folder.Name -eq 'Chaldea' -and (Test-Path -LiteralPath $start -PathType Leaf)) {
            $tool = $start
        } else { continue }
        Assert-PrivateFolder $folder
        if ((Get-Item -LiteralPath $tool).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Invalid tool' }
        break
    }
    if ($tool) {
        $yes = [Windows.Forms.MessageBox]::Show("确认来源可信后再启动本机工具。`n$tool`n$login`n是否启动？", "星回 · MuMu 12", "YesNo")
        if ($yes -eq "Yes") { Start-Process -FilePath $tool -WorkingDirectory (Split-Path $tool) }
        $hint = "请将登录响应导出至已打开的本机目录。"
    } else {
        $hint = "未检测到 Chaldea MuMu 12 工具。请按文档配置环境，将完整工具包解压到输出目录下的 Chaldea 文件夹，或在星回抓包设置中另选本机程序。"
    }
    Start-Process -FilePath explorer.exe -ArgumentList ('"' + $out.FullName + '"')
    $latest = Get-ChildItem -LiteralPath $out.FullName -File | Where-Object {
        ($_.Name -match '^toplogin[^.]*$|\.(json|txt|toplogin)$') -and
        $_.Length -gt 0 -and $_.Length -le 64MB -and -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint)
    } | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
    $status = if ($latest) {
        "检测到候选文件（$($latest.LastWriteTime)）。请核对时间，确认是本次登录响应后回到星回导入最新文件。"
    } else {
        "尚未检测到输出文件。完成登录后请回到星回点击「导入目录中最新抓包文件」。"
    }
    $message = "$hint`n$login`n$status`n操作文档 $guide"
    Write-Host $message
    $choose = [Windows.Forms.MessageBox]::Show("$message`n`n是否从其他本机目录选择已导出的文件？", "星回 · toplogin", "YesNo")
    if ($choose -ne "Yes") { exit 0 }
    $pick = New-Object Windows.Forms.OpenFileDialog
    $pick.Filter = "toplogin|toplogin*;*.json;*.txt;*.toplogin"
    if ($pick.ShowDialog() -ne "OK") { exit 0 }
    $file = Get-Item -LiteralPath $pick.FileName
    if ($file.Length -gt 64MB -or $file.Length -eq 0 -or $file.FullName.StartsWith('\\') -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "请选择有效的本机文件。" }
    Assert-PrivateFolder $file.Directory
    if ($file.DirectoryName -ne $out.FullName) {
        $dest = Join-Path $out.FullName ("toplogin-" + [Guid]::NewGuid().ToString("N") + ".json")
        try {
            [IO.File]::Copy($file.FullName, $dest, $false)
            [IO.File]::SetLastWriteTimeUtc($dest,[DateTime]::UtcNow)
        } catch { if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest }; throw }
    }
    [Windows.Forms.MessageBox]::Show("请回到星回导入最新文件。","星回") | Out-Null
} catch {
    [Windows.Forms.MessageBox]::Show("启动或收取失败，请检查工具位置和本地目录。","星回") | Out-Null
    exit 1
}
