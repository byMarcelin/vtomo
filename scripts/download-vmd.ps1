$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path "temp_vmd" | Out-Null
for ($i = 1; $i -le 24; $i++) {
    $target = "temp_vmd/$i.vmd"
    if (Test-Path $target) {
        $len = (Get-Item $target).Length
        if ($len -gt 1000) {
            Write-Host "Already have $i.vmd ($len bytes)"
            continue
        }
    }
    Write-Host "Downloading $i.vmd..."
    $url = "https://raw.githubusercontent.com/bear0830/mmd/master/$i.vmd"
    Invoke-WebRequest -Uri $url -OutFile $target
    $len = (Get-Item $target).Length
    Write-Host "Downloaded $i.vmd ($len bytes)"
}
Write-Host "All 24 VMD files downloaded!"
