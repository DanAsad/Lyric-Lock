# Draws helper\LyricLock.ico: a note beside two lines of text. Only needed if the icon changes.
param([string] $Out = "$PSScriptRoot\..\helper\LyricLock.ico", [string] $Preview)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function New-RoundBox([single] $x, [single] $y, [single] $w, [single] $h, [single] $r) {
    $path = New-Object Drawing.Drawing2D.GraphicsPath
    $path.AddArc($x, $y, 2 * $r, 2 * $r, 180, 90)
    $path.AddArc($x + $w - 2 * $r, $y, 2 * $r, 2 * $r, 270, 90)
    $path.AddArc($x + $w - 2 * $r, $y + $h - 2 * $r, 2 * $r, 2 * $r, 0, 90)
    $path.AddArc($x, $y + $h - 2 * $r, 2 * $r, 2 * $r, 90, 90)
    $path.CloseFigure()
    , $path
}

$sizes = 256, 64, 48, 32, 24, 20, 16
$images = foreach ($size in $sizes) {
    $bitmap = New-Object Drawing.Bitmap $size, $size
    $g = [Drawing.Graphics]::FromImage($bitmap)
    $g.SmoothingMode = 'AntiAlias'
    $g.ScaleTransform($size / 16, $size / 16)
    $dark = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(28, 21, 15))
    $amber = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(232, 161, 74))
    $cream = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(255, 239, 215))
    $g.FillPath($dark, (New-RoundBox 0 0 16 16 3.4))
    $g.FillEllipse($amber, 2.4, 9.4, 4.2, 3.5)
    $g.FillRectangle($amber, 5.4, 3.2, 1.2, 8)
    $points = 'System.Drawing.PointF'
    $flag = @((New-Object $points 5.4, 3.2), (New-Object $points 9.6, 4.6), (New-Object $points 9.6, 6.6), (New-Object $points 6.6, 5.7))
    $g.FillPolygon($amber, [Drawing.PointF[]] $flag)
    $g.FillPath($cream, (New-RoundBox 8.4 8 5 1.3 0.6))
    $g.FillPath($cream, (New-RoundBox 8.4 10.8 3.6 1.3 0.6))
    $g.Dispose()
    $stream = New-Object IO.MemoryStream
    $bitmap.Save($stream, [Drawing.Imaging.ImageFormat]::Png)
    if ($Preview -and $size -eq 256) { $bitmap.Save($Preview) }
    , $stream.ToArray()
}

$writer = New-Object IO.BinaryWriter ([IO.File]::Create($Out))
$writer.Write([uint16] 0); $writer.Write([uint16] 1); $writer.Write([uint16] $sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
    $edge = [byte] ($sizes[$i] % 256)
    $writer.Write($edge); $writer.Write($edge); $writer.Write([uint16] 0)
    $writer.Write([uint16] 1); $writer.Write([uint16] 32)
    $writer.Write([uint32] $images[$i].Length); $writer.Write([uint32] $offset)
    $offset += $images[$i].Length
}
foreach ($image in $images) { $writer.Write([byte[]] $image) }
$writer.Close()
