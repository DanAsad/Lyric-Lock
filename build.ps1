# Compiles mod\ with the CSDK and packs it into dist\pak98_dir.vpk. Never touches the game folder.
# Steam must be running.
param(
    [string] $Csdk = 'D:\Tools\Reduced_CSDK_13',
    [string] $Viewer = 'D:\Tools\Source2Viewer-CLI-21.2\Source2Viewer-CLI.exe',
    [int] $Pak = 98
)
$ErrorActionPreference = 'Stop'

$compiler = "$Csdk\game\bin\win64\resourcecompiler.exe"
$content = "$Csdk\content\citadel_addons\dl_lyrics"
$compiled = "$Csdk\game\citadel_addons\dl_lyrics"
$stage = "$PSScriptRoot\dist\stage"
$vpk = "$PSScriptRoot\dist\pak$($Pak.ToString('00'))_dir.vpk"

if (-not (Test-Path $compiler)) { throw "Compiler not found: $compiler" }
if (-not (Get-Process steam -ErrorAction SilentlyContinue)) { throw 'Steam must be running to compile.' }

# These folders belong to this script, so old output can't leak into a build.
foreach ($folder in $content, $compiled, $stage) {
    if (Test-Path $folder) { Remove-Item $folder -Recurse -Force }
    New-Item -ItemType Directory -Force $folder | Out-Null
}
Copy-Item "$PSScriptRoot\mod\*" $content -Recurse

$bridgeUrl = (Get-Content "$PSScriptRoot\config.json" -Raw | ConvertFrom-Json).bridgeUrl
if ($bridgeUrl -notmatch '^https://[\w./-]+$') { throw "config.json: bridgeUrl must be a plain https address, got '$bridgeUrl'" }
if ($bridgeUrl -match '^https://example\.') { Write-Warning 'config.json still has the placeholder bridgeUrl, so this build cannot show lyrics.' }
$script = "$content\panorama\scripts\dl_lyrics.js"
[IO.File]::WriteAllText($script, [IO.File]::ReadAllText($script).Replace('%BRIDGE_URL%', $bridgeUrl))

# Write the @define values into the rules, so nothing depends on how the game looks them up.
$definePattern = '(?m)^@define\s+(\w+)\s*:\s*([^;]+);'
foreach ($style in Get-ChildItem "$content\panorama\styles" -Filter *.css) {
    $css = [IO.File]::ReadAllText($style.FullName)
    $defines = [regex]::Matches($css, $definePattern)
    $css = [regex]::Replace($css, $definePattern, '')
    foreach ($define in $defines) {
        $name = $define.Groups[1].Value
        if ($css -cnotmatch "\b$name\b") { throw "$($style.Name): $name is defined but never used" }
        $css = $css -creplace "\b$name\b", $define.Groups[2].Value.Trim()
    }
    if ($css -cmatch ':[^;{}]*\b((?:lyric|menu)[A-Z]\w*)') { throw "$($style.Name): $($Matches[1]) is used but not defined" }
    [IO.File]::WriteAllText($style.FullName, $css)
}

$sources = Get-ChildItem $content -Recurse -File
$list = "$PSScriptRoot\dist\filelist.txt"
[IO.File]::WriteAllLines($list, [string[]] $sources.FullName)
& $compiler -nop4 -f -game "$Csdk\game\citadel" -filelist $list
if ($LASTEXITCODE -ne 0) { throw "resourcecompiler failed with exit code $LASTEXITCODE" }

# Every source must have produced its compiled twin: x.xml -> x.vxml_c
foreach ($source in $sources) {
    $relative = $source.FullName.Substring($content.Length + 1)
    $target = [IO.Path]::ChangeExtension($relative, '.v' + $source.Extension.TrimStart('.') + '_c')
    if (-not (Test-Path "$compiled\$target")) { throw "Not compiled: $relative" }
    New-Item -ItemType Directory -Force (Split-Path "$stage\$target") | Out-Null
    Copy-Item "$compiled\$target" "$stage\$target"
}

& "$PSScriptRoot\tools\Pack-Vpk.ps1" -Source $stage -Output $vpk
if (Test-Path $Viewer) {
    & $Viewer -i $vpk --vpk_verify
    if ($LASTEXITCODE -ne 0) { throw 'VPK verification failed.' }
}
