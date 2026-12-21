# Local, read-only static server for Windows PowerShell 5.1 or later.
# Run start.cmd for the usual double-click launch; no execution policy is changed.
$ErrorActionPreference = 'Stop';
$root = [IO.Path]::GetFullPath($PSScriptRoot);
$crlf = [string][char]13 + [char]10;
$utf8 = [Text.Encoding]::UTF8;
$mime = @{ '.html'='text/html; charset=utf-8'; '.htm'='text/html; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.js'='application/javascript'; '.mjs'='application/javascript'; '.json'='application/json'; '.wasm'='application/wasm'; '.swf'='application/x-shockwave-flash'; '.png'='image/png'; '.jpg'='image/jpeg'; '.jpeg'='image/jpeg'; '.gif'='image/gif'; '.webp'='image/webp'; '.svg'='image/svg+xml'; '.ico'='image/x-icon'; '.ogg'='audio/ogg'; '.oga'='audio/ogg'; '.mp3'='audio/mpeg'; '.wav'='audio/wav'; '.mp4'='video/mp4'; '.webm'='video/webm'; '.woff'='font/woff'; '.woff2'='font/woff2'; '.ttf'='font/ttf'; '.txt'='text/plain; charset=utf-8'; '.xml'='application/xml'; };
function Send-Header($stream, $status, $type, $length) {
    $header = 'HTTP/1.1 ' + $status + $crlf + 'Content-Type: ' + $type + $crlf + 'Content-Length: ' + $length + $crlf + 'Connection: close' + $crlf + 'Cache-Control: no-cache' + $crlf + 'X-Content-Type-Options: nosniff' + $crlf + $crlf;
    $data = [Text.Encoding]::ASCII.GetBytes($header);
    $stream.Write($data, 0, $data.Length);
};
function Send-Error($stream, $status, $head) {
    $data = $utf8.GetBytes($status);
    Send-Header $stream $status 'text/plain; charset=utf-8' $data.Length;
    if (-not $head) { $stream.Write($data, 0, $data.Length); }
};
function Serve-Client($client) {
    $stream = $client.GetStream();
    $stream.ReadTimeout = 5000;
    $stream.WriteTimeout = 30000;
    $request = [Text.StringBuilder]::new();
    while ($request.Length -lt 16384) {
        $byte = $stream.ReadByte();
        if ($byte -lt 0) { return; }
        [void]$request.Append([char]$byte);
        if ($request.Length -ge 4 -and $request.ToString($request.Length - 4, 4) -eq ($crlf + $crlf)) { break; }
    }
    if ($request.Length -ge 16384) { Send-Error $stream '431 Request Header Fields Too Large' $false; return; }
    $line = ($request.ToString() -split $crlf, 2)[0] -split ' ';
    if ($line.Count -ne 3) { Send-Error $stream '400 Bad Request' $false; return; }
    $head = $line[0] -eq 'HEAD';
    if ($line[0] -ne 'GET' -and -not $head) { Send-Error $stream '405 Method Not Allowed' $false; return; }
    if (-not $line[1].StartsWith('/')) { Send-Error $stream '400 Bad Request' $head; return; }
    $path = [Uri]::UnescapeDataString(($line[1] -split '\?', 2)[0]);
    if ($path.Contains('\') -or $path.Contains(':') -or $path.Contains([string][char]0)) { Send-Error $stream '403 Forbidden' $head; return; }
    $parts = @($path.TrimStart('/').Split('/') | Where-Object { $_ -ne '' });
    if (@($parts | Where-Object { $_ -eq '.' -or $_ -eq '..' -or $_.EndsWith('.') -or $_.EndsWith(' ') }).Count -gt 0) { Send-Error $stream '403 Forbidden' $head; return; }
    $file = $root;
    foreach ($part in $parts) {
        $file = [IO.Path]::Combine($file, $part);
        if (-not [IO.File]::Exists($file) -and -not [IO.Directory]::Exists($file)) { Send-Error $stream '404 Not Found' $head; return; }
        if (([IO.File]::GetAttributes($file) -band [IO.FileAttributes]::ReparsePoint) -ne 0) { Send-Error $stream '403 Forbidden' $head; return; }
    }
    $file = [IO.Path]::GetFullPath($file);
    $prefix = $root.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar;
    if ($file -ne $root -and -not $file.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) { Send-Error $stream '403 Forbidden' $head; return; }
    if ([IO.Directory]::Exists($file)) { $file = [IO.Path]::Combine($file, 'index.html'); }
    if (-not [IO.File]::Exists($file)) { Send-Error $stream '404 Not Found' $head; return; }
    if (([IO.File]::GetAttributes($file) -band [IO.FileAttributes]::ReparsePoint) -ne 0) { Send-Error $stream '403 Forbidden' $head; return; }
    $type = $mime[[IO.Path]::GetExtension($file).ToLowerInvariant()];
    if (-not $type) { $type = 'application/octet-stream'; }
    $fileStream = [IO.File]::OpenRead($file);
    try { Send-Header $stream '200 OK' $type $fileStream.Length; if (-not $head) { $fileStream.CopyTo($stream); } }
    finally { $fileStream.Dispose(); }
};
if (-not [IO.File]::Exists([IO.Path]::Combine($root, 'index.html'))) { throw 'index.html is missing. Extract the entire ZIP before launching.'; }
$port = 8765;
$portFile = [IO.Path]::Combine($root, '.local-player-port');
try { $saved = 0; if ([int]::TryParse([IO.File]::ReadAllText($portFile).Trim(), [ref]$saved) -and $saved -ge 8765 -and $saved -le 8864) { $port = $saved; } } catch { }
$listener = $null;
for ($attempt = 0; $attempt -lt 100; $attempt++) {
    $candidate = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $port);
    $candidate.Server.ExclusiveAddressUse = $true;
    try { $candidate.Start(); $listener = $candidate; break; }
    catch [Net.Sockets.SocketException] { $candidate.Stop(); $port++; if ($port -gt 8864) { $port = 8765; } }
}
if ($null -eq $listener) { throw 'No free local port was found between 8765 and 8864.'; }
try { [IO.File]::WriteAllText($portFile, [string]$port, [Text.Encoding]::ASCII); } catch { Write-Host 'Port preference could not be saved; the server will still work.'; }
$url = 'http://127.0.0.1:' + $port + '/';
Write-Host ('Local game server: ' + $url);
Write-Host 'Keep this window open while playing. Press Ctrl+C to stop.';
Write-Host 'Browser saves belong to this address. Keep the same port when possible.';
try {
    try { Start-Process $url; } catch { Write-Host 'Open the address above in your browser.'; }
    while ($true) {
        if (-not $listener.Pending()) { Start-Sleep -Milliseconds 25; continue; }
        $client = $listener.AcceptTcpClient();
        try { Serve-Client $client; }
        catch { Write-Verbose ('Request closed: ' + $_.Exception.Message); }
        finally { $client.Dispose(); }
    }
}
finally { $listener.Stop(); }
