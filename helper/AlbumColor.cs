using System.Drawing.Drawing2D;

namespace LyricLock;

static class AlbumColor
{
    public const int Hues = 12;

    const int Sample = 32;
    const double MinColourful = 0.04; // share of the cover that must have a clear colour

    /// <summary>The cover's strongest colour as one of 12 steps round the colour wheel (0 is red), or null if it has none.</summary>
    public static int? FindHue(Image cover)
    {
        using var small = new Bitmap(Sample, Sample);
        using (var graphics = Graphics.FromImage(small))
        {
            graphics.InterpolationMode = InterpolationMode.HighQualityBilinear;
            graphics.DrawImage(cover, 0, 0, Sample, Sample);
        }

        var weights = new double[Hues];
        for (var x = 0; x < Sample; x++)
        for (var y = 0; y < Sample; y++)
        {
            var pixel = small.GetPixel(x, y);
            double high = Math.Max(pixel.R, Math.Max(pixel.G, pixel.B)), low = Math.Min(pixel.R, Math.Min(pixel.G, pixel.B));
            var value = high / 255;
            var saturation = high == 0 ? 0 : (high - low) / high;
            if (saturation < 0.3 || value < 0.2) continue;
            weights[(int)Math.Round(pixel.GetHue() / 360 * Hues) % Hues] += saturation * value;
        }
        var best = Array.IndexOf(weights, weights.Max());
        return weights.Sum() < MinColourful * Sample * Sample ? null : best;
    }
}
