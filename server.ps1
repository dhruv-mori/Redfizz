param(
  [int]$Port = 8080
)

$Root = $PSScriptRoot
$Prefix = "http://localhost:$Port/"

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".jpg"  = "image/jpeg"
  ".jpeg" = "image/jpeg"
  ".png"  = "image/png"
  ".svg"  = "image/svg+xml"
  ".webp" = "image/webp"
  ".ico"  = "image/x-icon"
}

$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add($Prefix)
$Listener.Start()
Write-Host "Serving $Root at $Prefix"

try {
  while ($Listener.IsListening) {
    $Context = $Listener.GetContext()
    $Request = $Context.Request
    $Response = $Context.Response

    try {
      $RelPath = [System.Uri]::UnescapeDataString($Request.Url.AbsolutePath.TrimStart('/'))
      if ([string]::IsNullOrWhiteSpace($RelPath)) {
        $RelPath = "index.html"
      }

      # Normalize and guard against directory traversal
      $FullPath = [System.IO.Path]::GetFullPath((Join-Path $Root $RelPath))
      $RootFull = [System.IO.Path]::GetFullPath($Root)
      if (-not $FullPath.StartsWith($RootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
        $Response.StatusCode = 403
        $Response.Close()
        continue
      }

      if ((Test-Path -Path $FullPath -PathType Leaf)) {
        $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
        $ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
        $Response.ContentType = $ContentType

        if ($Ext -eq ".jpg" -or $Ext -eq ".jpeg" -or $Ext -eq ".png" -or $Ext -eq ".webp") {
          $Response.Headers.Add("Cache-Control", "public, max-age=86400")
        } else {
          $Response.Headers.Add("Cache-Control", "no-cache")
        }

        $Bytes = [System.IO.File]::ReadAllBytes($FullPath)
        $Response.ContentLength64 = $Bytes.Length
        $Response.StatusCode = 200
        if ($Request.HttpMethod -ne "HEAD") {
          $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
        }
      } else {
        $Response.StatusCode = 404
        $NotFound = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
        $Response.ContentType = "text/plain; charset=utf-8"
        $Response.ContentLength64 = $NotFound.Length
        $Response.OutputStream.Write($NotFound, 0, $NotFound.Length)
      }
    } catch {
      $Response.StatusCode = 500
    } finally {
      $Response.Close()
    }
  }
} finally {
  $Listener.Stop()
  $Listener.Close()
}
