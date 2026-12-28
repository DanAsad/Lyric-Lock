using System.Diagnostics;

namespace LyricLock;

/// <summary>Loops an invented song, so the look can be tuned without music.</summary>
sealed class DemoSource(Settings settings) : ILyricsSource
{
    const int LoopMs = 50_000;

    static readonly LyricLine[] Lines =
    [
        new(1_000, "Lanterns drift along the harbour wall"),
        new(5_000, "Somebody left the evening running"),
        new(9_000, "and the rain keeps better time than I do"),
        // Quick lines
        new(13_000, "Count the windows"),
        new(14_200, "count the doors"),
        new(15_400, "count the quiet"),
        new(16_600, "in between"),
        // Wraps to two rows
        new(18_500, "Every street I ever knew is folded in a paper map that no one thought to bring along tonight"),
        // Held long enough to see it ease down
        new(25_000, "Stay a little, the station clock is slow"),
        // Instrumental gap
        new(34_000, ""),
        // Separators and other scripts
        new(40_000, "Left | right | left again; 50% \"maybe\""),
        new(44_000, "Où va la nuit, пока город спит"),
        new(48_000, ""),
    ];

    readonly Stopwatch clock = Stopwatch.StartNew();

    public string Status => "Demo lines, not your music";

    public Track? Track => null;

    public LyricsState Read()
    {
        var ms = clock.ElapsedMilliseconds;
        // A different album colour each time round, starting with orange
        var hue = (int)((1 + ms / LoopMs * 7) % AlbumColor.Hues);
        return new("demo", settings.Show, (int)(ms % LoopMs), LoopMs, hue, "demo", "Paper Boats", "The Harbour", Lines);
    }
}
