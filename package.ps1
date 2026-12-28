# Builds the two downloads into release\, and LyricLock.exe on its own for the tests:
#   LyricLock-mod.zip      for Deadlock Mod Manager
#   LyricLock-player.zip   Lyric Lock Player
# Works offline. Never touches the game folder. Steam must be running (see build.ps1).
param([string] $Dotnet = 'C:\Program Files\dotnet\dotnet.exe')
$ErrorActionPreference = 'Stop'

& "$PSScriptRoot\build.ps1"

$release = "$PSScriptRoot\release"
$work = "$PSScriptRoot\dist\player"
New-Item -ItemType Directory -Force $release, "$work\no-downloads" | Out-Null

# One file that uses the .NET 10 already on the PC. The empty package source makes the build fail rather than download.
& $Dotnet publish "$PSScriptRoot\helper" -c Release -r win-x64 -p:SelfContained=false -p:PublishSingleFile=true `
    -p:EnableSingleFileAnalyzer=false -p:DebugType=none "-p:RestoreSources=$work\no-downloads" --artifacts-path "$work\build" -o "$work\out" -v quiet
if ($LASTEXITCODE -ne 0) { throw 'The player did not build.' }
Copy-Item "$work\out\LyricLock.exe" $release -Force
Compress-Archive "$PSScriptRoot\dist\pak98_dir.vpk" "$release\LyricLock-mod.zip" -Force
Compress-Archive "$release\LyricLock.exe" "$release\LyricLock-player.zip" -Force

Get-ChildItem $release | ForEach-Object { '{0,-20} {1,12:N0} bytes  {2}' -f $_.Name, $_.Length, (Get-FileHash $_.FullName).Hash.Substring(0, 16) }
