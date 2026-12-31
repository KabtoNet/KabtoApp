# Installs the kabto command for you alone, on Windows:
#   irm https://raw.githubusercontent.com/KabtoNet/KabtoApp/main/install.ps1 | iex
# It takes the latest release from GitHub, compares it with the published SHA-256 sum, puts the program in
# %LOCALAPPDATA%\Kabto\bin and the app for "kabto open" in %LOCALAPPDATA%\Kabto\dist, and adds the first folder to your
# own PATH. It needs no administrator. To remove all of it:
#   $env:KABTO_UNINSTALL = 1; irm https://raw.githubusercontent.com/KabtoNet/KabtoApp/main/install.ps1 | iex
# Everything is inside one block, so that a download that stops halfway does nothing.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'   # the progress bar of Windows PowerShell makes downloads many times slower
  $repo = 'KabtoNet/KabtoApp'
  $file = 'Kabto-command-windows-x64.zip'
  $from = if ($env:KABTO_FROM) { $env:KABTO_FROM } else { "https://github.com/$repo/releases/latest/download" }
  $home_ = Join-Path $env:LOCALAPPDATA 'Kabto'
  $bin = Join-Path $home_ 'bin'
  $dist = Join-Path $home_ 'dist'

  # The PATH as it is written, with its %NAMES%, so that nothing else in it changes.
  $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
  $path = [string]$key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
  $parts = @($path -split ';' | Where-Object { $_ })
  function Set-UserPath($list) {
    $key.SetValue('Path', ($list -join ';'), [Microsoft.Win32.RegistryValueKind]::ExpandString)
    # Tells the open windows that a variable changed: setting and removing one does that.
    [Environment]::SetEnvironmentVariable('KABTO_TMP', '1', 'User'); [Environment]::SetEnvironmentVariable('KABTO_TMP', $null, 'User')
  }

  if ($env:KABTO_UNINSTALL) {
    Remove-Item Env:KABTO_UNINSTALL
    if (-not (Test-Path "$bin\kabto.exe") -and -not (Test-Path $dist)) { Write-Host "There is no kabto in $home_. Nothing was removed."; return }
    try {
      if (Test-Path "$bin\kabto.exe") { Remove-Item -Force "$bin\kabto.exe" }
      if (Test-Path $dist) { Remove-Item -Recurse -Force $dist }
    } catch { Write-Host 'kabto: a file is in use. Close the windows in which kabto runs, then try again.'; return }
    foreach ($d in $bin, $home_) { if ((Test-Path $d) -and -not (Get-ChildItem -Force $d)) { Remove-Item $d } }
    if ($parts -contains $bin) { Set-UserPath @($parts | Where-Object { $_ -ne $bin }) }
    Write-Host "Removed kabto from $home_ and from your PATH. The models you made are files of yours, and stay."
    return
  }

  if (-not [Environment]::Is64BitOperatingSystem) { Write-Host 'kabto: there is no file for a 32-bit Windows.'; return }
  $dir = Join-Path ([IO.Path]::GetTempPath()) ([IO.Path]::GetRandomFileName())
  New-Item -ItemType Directory $dir | Out-Null
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    foreach ($f in $file, 'SHA256SUMS.txt') {
      try { Invoke-WebRequest -UseBasicParsing "$from/$f" -OutFile (Join-Path $dir $f) } catch {
        $code = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
        if ($code -in 401, 403, 404) { Write-Host 'kabto: there is nothing to download at the moment: the releases of Kabto are not public. Nothing was installed. The app works in the browser: https://www.kabto.cloud/app/' }
        elseif ($code) { Write-Host "kabto: $f could not be downloaded: the server answered $code. Try again later. Nothing was installed." }
        else { Write-Host "kabto: $f could not be downloaded: there is no way to $from. Are you online? Nothing was installed." }
        return
      }
    }
    $want = Get-Content (Join-Path $dir 'SHA256SUMS.txt') | ForEach-Object { $p = $_ -split '\s+', 2; if ($p.Count -eq 2 -and $p[1].TrimStart('*').Trim() -eq $file) { $p[0] } } | Select-Object -First 1
    $have = (Get-FileHash (Join-Path $dir $file) -Algorithm SHA256).Hash
    if (-not $want) { Write-Host "kabto: the list of sums does not name $file. Nothing was installed."; return }
    if ($want -ne $have) { Write-Host 'kabto: the file is not the one that was published: its SHA-256 sum is another one. Nothing was installed.'; return }

    $new = Join-Path $dir 'new'
    Expand-Archive (Join-Path $dir $file) $new
    $version = & (Join-Path $new 'kabto.exe') version
    if ($LASTEXITCODE -ne 0) { Write-Host 'kabto: the program does not run on this system. Nothing was installed.'; return }
    New-Item -ItemType Directory -Force $bin | Out-Null
    try { Copy-Item -Force (Join-Path $new 'kabto.exe') "$bin\kabto.exe" } catch { Write-Host 'kabto: the old program is in use. Close the windows in which kabto runs, then try again.'; return }
    Write-Host "$version is in $bin"
    if (Test-Path (Join-Path $new 'dist\app\index.html')) {
      if (Test-Path $dist) { Remove-Item -Recurse -Force $dist }
      Copy-Item -Recurse (Join-Path $new 'dist') $dist
      Write-Host "The app is in $dist. To open it: kabto open"
    }
    if ($parts -notcontains $bin) { Set-UserPath ($parts + $bin) }
    Write-Host 'Open a new terminal, then type: kabto help'
  } finally { Remove-Item -Recurse -Force $dir }
}
