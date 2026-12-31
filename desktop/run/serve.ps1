# Serves the Kabto folder to this computer only, then opens it in the browser. Nothing is installed.
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'kabto'))
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.mjs'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.json'='application/json; charset=utf-8'; '.webmanifest'='application/manifest+json'; '.svg'='image/svg+xml'; '.png'='image/png'; '.webp'='image/webp'; '.jpg'='image/jpeg'; '.ico'='image/x-icon'; '.woff2'='font/woff2'; '.wasm'='application/wasm'; '.txt'='text/plain; charset=utf-8'; '.md'='text/plain; charset=utf-8'; '.mp4'='video/mp4' }
# The same rules as vercel.json; tests/run_test.py compares them.
$rules = [ordered]@{ 'X-Content-Type-Options'='nosniff'; 'X-Frame-Options'='DENY'; 'Referrer-Policy'='no-referrer'; 'Permissions-Policy'='accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), hid=(), magnetometer=(), microphone=(self), midi=(), payment=(), publickey-credentials-get=(), serial=(), usb=()'; 'Cross-Origin-Opener-Policy'='same-origin'; 'Cross-Origin-Resource-Policy'='same-origin' }
$forApp = 'default-src ''none''; script-src ''self'' ''wasm-unsafe-eval''; style-src ''self''; font-src ''self''; img-src ''self'' data:; media-src blob:; manifest-src ''self''; worker-src ''self''; connect-src ''self'' https: http://localhost:* http://127.0.0.1:*; base-uri ''none''; form-action ''none''; frame-ancestors ''none'''
$forSite = 'default-src ''none''; script-src ''self''; style-src ''self''; font-src ''self''; img-src ''self'' data:; media-src ''self''; manifest-src ''self''; connect-src ''self'' https://api.github.com https://rpc.xlayer.tech https://xlayerrpc.okx.com; base-uri ''none''; form-action ''self''; frame-ancestors ''none'''
$server = $null
foreach ($port in 4680..4699) {
  try { $s = New-Object Net.HttpListener; $s.Prefixes.Add("http://localhost:$port/"); $s.Start(); $server = $s; break } catch { }
}
if (-not $server) { Write-Host 'Kabto could not start: ports 4680 to 4699 are busy.'; Read-Host 'Press Enter to close'; exit 1 }
$url = "http://localhost:$port/"
Write-Host "Kabto is running at $url"
Write-Host 'Keep this window open while you use it. Close it to stop.'
if (-not $env:KABTO_NO_OPEN) { Start-Process ($url + 'app/') }
while ($server.IsListening) {
  $c = $server.GetContext(); $r = $c.Response
  try {
    $path = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath)
    $file = [IO.Path]::GetFullPath((Join-Path $root $path.TrimStart('/')))
    $inside = $file -eq $root -or $file.StartsWith($root + [IO.Path]::DirectorySeparatorChar)
    if ($inside -and [IO.Directory]::Exists($file)) {
      if (-not $path.EndsWith('/')) { $r.StatusCode = 302; $r.RedirectLocation = $path + '/'; continue }
      $file = Join-Path $file 'index.html'
    }
    foreach ($k in $rules.Keys) { $r.Headers[$k] = $rules[$k] }
    $r.Headers['Cache-Control'] = 'no-cache'
    if ($path.StartsWith('/app/')) { $r.Headers['Content-Security-Policy'] = $forApp; $r.Headers['Cross-Origin-Embedder-Policy'] = 'require-corp' } else { $r.Headers['Content-Security-Policy'] = $forSite }
    if ($c.Request.HttpMethod -notin 'GET','HEAD') { $r.StatusCode = 405 }
    elseif ($inside -and [IO.File]::Exists($file)) {
      $t = $types[[IO.Path]::GetExtension($file).ToLower()]; if (-not $t) { $t = 'application/octet-stream' }
      $r.ContentType = $t; $b = [IO.File]::ReadAllBytes($file); $r.ContentLength64 = $b.Length
      if ($c.Request.HttpMethod -eq 'GET') { $r.OutputStream.Write($b, 0, $b.Length) }
    } else { $r.StatusCode = 404 }
  } catch { try { $r.StatusCode = 500 } catch { } } finally { try { $r.Close() } catch { } }
}
