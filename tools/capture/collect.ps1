$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
$title = '星回 · MuMu Android 15 国服'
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
function Assert-LocalPath([string]$path) {
    if ($path -notmatch '^[A-Za-z]:[\\/]' -or
        ([IO.DriveInfo]::new($path.Substring(0, 3))).DriveType -ne [IO.DriveType]::Fixed) {
        throw '请选择本机固定磁盘上的目录或文件。'
    }
}
function Get-PrivateChild($parent, $name) {
    $path = Join-Path $parent.FullName $name
    if (Test-Path -LiteralPath $path -PathType Container) {
        $child = Get-Item -LiteralPath $path
        Assert-PrivateFolder $child
        return $child
    }
}
try {
    Assert-LocalPath $env:ASTERLOOP_CAPTURE_DIR
    $out = Get-Item -LiteralPath $env:ASTERLOOP_CAPTURE_DIR
    Assert-PrivateFolder $out
    $folders = @($out) + @(Get-ChildItem -LiteralPath $out.FullName -Directory | Where-Object {
        -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint)
    })
    $tool = $null
    $scan = @($out)
    foreach ($folder in $folders) {
        try {
            Assert-PrivateFolder $folder
            $results = Get-PrivateChild $folder 'results'
            if ($results) {
                $cn = Get-PrivateChild $results 'CN'
                if ($cn) { $scan += $cn }
            }
        } catch { continue }
        if ($tool) { continue }
        $run = Join-Path $folder.FullName 'run.bat'
        $cap = Join-Path $folder.FullName 'fgo_cap.py'
        $start = Join-Path $folder.FullName 'start.cmd'
        if ((Test-Path -LiteralPath $run -PathType Leaf) -and (Test-Path -LiteralPath $cap -PathType Leaf) -and
            -not ((Get-Item -LiteralPath $cap).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            $tool = $run
        } elseif ($folder.Name -eq 'Chaldea' -and (Test-Path -LiteralPath $start -PathType Leaf)) {
            $tool = $start
        } else { continue }
        if ((Get-Item -LiteralPath $tool).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Invalid tool' }
    }
    if ($tool) {
        $yes = [Windows.Forms.MessageBox]::Show("是否启动已有本机工具？仅在确认来源可信时选择是。`n$tool", $title, "YesNo", "Question", "Button2")
        if ($yes -eq "Yes") { Start-Process -FilePath $tool -WorkingDirectory (Split-Path $tool) }
    }
    Start-Process -FilePath explorer.exe -ArgumentList ('"' + $out.FullName + '"')
    $latest = $scan | ForEach-Object {
        Assert-PrivateFolder $_
        Get-ChildItem -LiteralPath $_.FullName -File
    } | Where-Object {
        ($_.Name -match '^toplogin[^.]*$|\.(json|txt|toplogin)$') -and
        $_.Length -gt 0 -and $_.Length -le 64MB -and -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint)
    } | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
    $status = if ($latest) {
        "最新候选文件（本机时间 $($latest.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))）`n$($latest.FullName)`n请核对来源。子目录文件可手选复制到根目录。"
    } else { "未找到候选文件。可以保存剪贴板正文，或手选本机文件。" }
    $answer = [Windows.Forms.MessageBox]::Show("$status`n`n是否将剪贴板中的本人 toplogin 正文保存为本机明文文件？`n选择「否」可手选文件，「取消」直接退出。", $title, "YesNoCancel", "Question", "Button3")
    if ($answer -eq "Cancel") { exit 0 }
    Assert-PrivateFolder $out
    if ($answer -eq "Yes") {
        $text = [Windows.Forms.Clipboard]::GetText()
        $utf8 = [Text.UTF8Encoding]::new($false, $true)
        if ([string]::IsNullOrWhiteSpace($text) -or $utf8.GetByteCount($text) -gt 64MB) {
            throw '剪贴板为空或正文超过 64 MB。'
        }
        $dest = Join-Path $out.FullName ("toplogin-clipboard-{0:yyyyMMdd-HHmmss}.txt" -f (Get-Date))
        $bytes = $utf8.GetBytes($text)
        $stream = [IO.File]::Open($dest, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
        try {
            try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
        } catch { Remove-Item -LiteralPath $dest; throw }
    } else {
        $pick = New-Object Windows.Forms.OpenFileDialog
        $pick.Filter = "国服数据|toplogin*;*.json;*.txt;*.toplogin"
        $pick.DereferenceLinks = $false
        if ($latest) { $pick.InitialDirectory = $latest.DirectoryName }
        try {
            if ($pick.ShowDialog() -ne "OK") { exit 0 }
            $path = $pick.FileName
        } finally { $pick.Dispose() }
        Assert-LocalPath $path
        $file = Get-Item -LiteralPath $path
        if ($file.Length -gt 64MB -or $file.Length -eq 0 -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "请选择有效的本机文件。" }
        Assert-PrivateFolder $file.Directory
        if ($file.DirectoryName -eq $out.FullName) {
            [Windows.Forms.MessageBox]::Show("文件已在根目录，时间未改变。请直接拖入星回。",$title) | Out-Null
            exit 0
        }
        Assert-PrivateFolder $out
        $dest = Join-Path $out.FullName ("toplogin-" + [Guid]::NewGuid().ToString("N") + ".json")
        [IO.File]::Copy($file.FullName, $dest, $false)
        [IO.File]::SetLastWriteTimeUtc($dest,[DateTime]::UtcNow)
    }
    [Windows.Forms.MessageBox]::Show("已保存到本机：`n$dest`n回到星回点「导入目录中最新抓包文件」，或直接拖入此文件。",$title) | Out-Null
} catch {
    [Windows.Forms.MessageBox]::Show("操作失败。请检查本机目录权限、同步标记及文件大小。剪贴板须有非空文本，同秒保存请稍后重试。",$title) | Out-Null
    exit 1
}
