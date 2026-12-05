param(
    [string]$InstallDirectory = (Join-Path $PSScriptRoot '../.local/whisper')
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$staging = Join-Path ([IO.Path]::GetTempPath()) ('vtomo-whisper-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $staging | Out-Null
try {
    $archive = Join-Path $staging 'whisper.zip'
    $model = Join-Path $staging 'ggml-tiny.en.bin'
    Invoke-WebRequest -UseBasicParsing 'https://github.com/ggml-org/whisper.cpp/releases/download/v1.8.3/whisper-bin-x64.zip' -OutFile $archive -TimeoutSec 180
    if ((Get-FileHash $archive).Hash -ne 'd824b1e37599f882b396e73f1ee0bfd5d0529f700314c48311dcbd00b803321d') {
        throw 'Whisper archive checksum mismatch.'
    }
    Invoke-WebRequest -UseBasicParsing 'https://huggingface.co/ggerganov/whisper.cpp/resolve/fb5ed9369c26eaf08392504d8446da431e0fffb9/ggml-tiny.en.bin?download=true' -OutFile $model -TimeoutSec 300
    if ((Get-FileHash $model -Algorithm SHA1).Hash -ne 'c78c86eb1a8faa21b369bcd33207cc90d64ae9df') {
        throw 'Whisper model checksum mismatch.'
    }
    Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $staging 'runtime')
    $server = Get-ChildItem (Join-Path $staging 'runtime') -Filter whisper-server.exe -Recurse | Select-Object -First 1
    if (!$server) { throw 'Whisper server executable is missing from the archive.' }
    New-Item -ItemType Directory -Path $InstallDirectory -Force | Out-Null
    Get-ChildItem -LiteralPath $server.DirectoryName -File | Where-Object { $_.Extension -eq '.dll' -or $_.Name -eq 'whisper-server.exe' } | Copy-Item -Destination $InstallDirectory -Force
    Copy-Item -LiteralPath $model -Destination $InstallDirectory -Force
    Write-Output 'English Whisper is ready.'
} finally {
    $temp = (Resolve-Path -LiteralPath ([IO.Path]::GetTempPath())).Path
    $resolvedStaging = Get-Item -LiteralPath $staging
    if ($resolvedStaging.Parent.FullName.TrimEnd('\') -eq $temp.TrimEnd('\') -and $resolvedStaging.Name -like 'vtomo-whisper-*') {
        Remove-Item -LiteralPath $resolvedStaging.FullName -Recurse -Force
    }
}
