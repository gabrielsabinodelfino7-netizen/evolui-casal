param(
  [int]$Port = 8080,
  [string]$Root = (Join-Path $PSScriptRoot "public")
)

$ErrorActionPreference = "Stop"
$resolvedRoot = (Resolve-Path $Root).Path

$mimeTypes = @{
  ".html"        = "text/html; charset=utf-8"
  ".css"         = "text/css; charset=utf-8"
  ".js"          = "text/javascript; charset=utf-8"
  ".mjs"         = "text/javascript; charset=utf-8"
  ".json"        = "application/json; charset=utf-8"
  ".webmanifest" = "application/manifest+json; charset=utf-8"
  ".svg"         = "image/svg+xml; charset=utf-8"
  ".png"         = "image/png"
  ".jpg"         = "image/jpeg"
  ".jpeg"        = "image/jpeg"
  ".webp"        = "image/webp"
  ".ico"         = "image/x-icon"
}

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()
Write-Output ("Evolui Casal server running at http://localhost:{0}/ (root: {1})" -f $Port, $resolvedRoot)

function Send-HttpResponse {
  param(
    [System.IO.Stream]$Stream,
    [int]$StatusCode,
    [string]$StatusText,
    [string]$ContentType,
    [byte[]]$BodyBytes,
    [string]$ExtraHeaders = ""
  )

  $headerText = "HTTP/1.1 $StatusCode $StatusText`r`n" +
                "Content-Type: $ContentType`r`n" +
                "Content-Length: $($BodyBytes.Length)`r`n" +
                "Cache-Control: no-cache`r`n" +
                "Connection: close`r`n" +
                $ExtraHeaders +
                "`r`n"
  $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headerText)
  $Stream.Write($headerBytes, 0, $headerBytes.Length)
  if ($BodyBytes.Length -gt 0) {
    $Stream.Write($BodyBytes, 0, $BodyBytes.Length)
  }
  $Stream.Flush()
}

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $client.ReceiveTimeout = 5000
      $client.SendTimeout = 10000
      $stream = $client.GetStream()
      $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
      $requestLine = $reader.ReadLine()
      if ([string]::IsNullOrWhiteSpace($requestLine)) {
        $client.Close()
        continue
      }

      # Drain request headers
      while ($true) {
        $line = $reader.ReadLine()
        if ([string]::IsNullOrEmpty($line)) { break }
      }

      $parts = $requestLine.Split(" ")
      if ($parts.Length -lt 2) {
        $err = [System.Text.Encoding]::UTF8.GetBytes("Bad Request")
        Send-HttpResponse -Stream $stream -StatusCode 400 -StatusText "Bad Request" -ContentType "text/plain; charset=utf-8" -BodyBytes $err
        continue
      }

      $method = $parts[0].ToUpperInvariant()
      $rawPath = $parts[1]
      $qIndex = $rawPath.IndexOf("?")
      if ($qIndex -ge 0) { $rawPath = $rawPath.Substring(0, $qIndex) }
      $decodedPath = [System.Uri]::UnescapeDataString($rawPath)
      if ($decodedPath -eq "/" -or [string]::IsNullOrEmpty($decodedPath)) {
        $decodedPath = "/index.html"
      }

      $relPath = $decodedPath.TrimStart("/").Replace("/", [System.IO.Path]::DirectorySeparatorChar)
      $candidate = [System.IO.Path]::GetFullPath((Join-Path $resolvedRoot $relPath))

      if (-not $candidate.StartsWith($resolvedRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
        $forbidden = [System.Text.Encoding]::UTF8.GetBytes("Forbidden")
        Send-HttpResponse -Stream $stream -StatusCode 403 -StatusText "Forbidden" -ContentType "text/plain; charset=utf-8" -BodyBytes $forbidden
        continue
      }

      if (Test-Path $candidate -PathType Container) {
        $candidate = Join-Path $candidate "index.html"
      }

      if (-not (Test-Path $candidate -PathType Leaf)) {
        # Fallback to index.html for unknown app routes without extension
        if ([string]::IsNullOrEmpty([System.IO.Path]::GetExtension($candidate))) {
          $candidate = Join-Path $resolvedRoot "index.html"
        }
      }

      if (Test-Path $candidate -PathType Leaf) {
        $ext = [System.IO.Path]::GetExtension($candidate).ToLowerInvariant()
        $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { "application/octet-stream" }
        $bytes = if ($method -eq "HEAD") { [byte[]]@() } else { [System.IO.File]::ReadAllBytes($candidate) }
        Send-HttpResponse -Stream $stream -StatusCode 200 -StatusText "OK" -ContentType $contentType -BodyBytes $bytes
      } else {
        $notFound = [System.Text.Encoding]::UTF8.GetBytes("Not Found")
        Send-HttpResponse -Stream $stream -StatusCode 404 -StatusText "Not Found" -ContentType "text/plain; charset=utf-8" -BodyBytes $notFound
      }
    } catch {
      # Ignore transient client socket disconnects
    } finally {
      $client.Close()
    }
  }
} finally {
  $listener.Stop()
}
