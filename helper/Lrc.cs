using System.Globalization;
using System.Text.RegularExpressions;

namespace LyricLock;

static partial class Lrc
{
    [GeneratedRegex(@"^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]")]
    private static partial Regex Stamp();

    [GeneratedRegex(@"^\s*\[offset:\s*([+-]?\d{1,6})\s*\]", RegexOptions.IgnoreCase)]
    private static partial Regex Offset();

    // Word timings in "enhanced" LRC
    [GeneratedRegex(@"<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>")]
    private static partial Regex WordStamp();

    /// <summary>Timed lines in order. Blank lines are kept, because they mark instrumental gaps.</summary>
    public static IReadOnlyList<LyricLine> Parse(string lrc)
    {
        var lines = new List<LyricLine>();
        var offset = 0;
        foreach (var raw in lrc.Split('\n'))
        {
            if (Offset().Match(raw) is { Success: true } tag)
            {
                offset = int.Parse(tag.Groups[1].Value, CultureInfo.InvariantCulture);
                continue;
            }

            var rest = raw;
            var times = new List<int>();
            while (Stamp().Match(rest) is { Success: true } stamp)
            {
                var fraction = stamp.Groups[3].Value.PadRight(3, '0');
                times.Add(int.Parse(stamp.Groups[1].Value) * 60_000 + int.Parse(stamp.Groups[2].Value) * 1000 + int.Parse(fraction));
                rest = rest[stamp.Length..];
            }
            if (times.Count == 0) continue;

            var text = WordStamp().Replace(rest, "").Trim();
            if (!text.Any(char.IsLetterOrDigit)) text = ""; // "♪", "..." and the like
            lines.AddRange(times.Select(t => new LyricLine(t, text)));
        }

        // A positive offset tag means the lyrics should come sooner. Lines sharing a time are usually translations.
        return lines
            .Select(l => l with { T = Math.Max(0, l.T - offset) })
            .OrderBy(l => l.T)
            .GroupBy(l => l.T)
            .Select(g => g.FirstOrDefault(l => l.Text != "") ?? g.First())
            .ToList();
    }
}
