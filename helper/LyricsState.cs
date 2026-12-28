namespace LyricLock;

sealed record LyricLine(int T, string Text);

/// <summary>
/// What the bridge page sees. Id changes whenever Lines change. Lines is null when the page already has them,
/// or when the song has no lyrics (Id is null then too). Hue is the album colour, see AlbumColor.
/// Song names the song for per-song sync, or is null when nothing is playing.
/// </summary>
sealed record LyricsState(string? Id, bool Playing, int PositionMs, int DurationMs, int? Hue,
    string? Song, string? Title, string? Artist, IReadOnlyList<LyricLine>? Lines)
{
    public int V => 2;

    public static readonly LyricsState Nothing = new(null, false, 0, 0, null, null, null, null, null);
}

interface ILyricsSource
{
    LyricsState Read();

    /// <summary>For the tray menu.</summary>
    string Status { get; }

    /// <summary>For the tray menu: the song, if any.</summary>
    Track? Track { get; }
}
