using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace LyricLock;

/// <summary>A song, with the title and artist tidied up for looking up lyrics.</summary>
sealed partial record Track(string Title, string Artist, string Album, int Seconds)
{
    /// <summary>Same for every play of a song, so sync offsets stick to it.</summary>
    public string SongKey => Normalize(Artist) + "|" + Normalize(Title);

    public string Key => SongKey + "|" + Seconds;

    public static Track Create(string title, string artist, string album, TimeSpan duration)
    {
        artist = CleanArtist(artist);
        return new Track(CleanTitle(title, artist), artist, album.Trim(), (int)Math.Round(duration.TotalSeconds));
    }

    const string Noise =
        @"(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?re-?master(?:ed)?(?:\s+(?:version|edition|\d{4}))*" +
        @"|(?:official\s+)?(?:music\s+|lyrics?\s+|hd\s+|4k\s+)*(?:video|audio|visuali[sz]er)" +
        @"|official|(?:with\s+)?lyrics|explicit|clean|hd|hq|4k|mono|stereo|album\s+version";

    [GeneratedRegex(@"\s*[\(\[](?:" + Noise + @")[\)\]]", RegexOptions.IgnoreCase)]
    private static partial Regex BracketNoise();

    [GeneratedRegex(@"\s+[-–—]\s+(?:" + Noise + @")\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex DashNoise();

    [GeneratedRegex(@"\s*[\(\[]\s*(?:feat\.?|ft\.?|featuring|with)\s[^\)\]]*[\)\]]", RegexOptions.IgnoreCase)]
    private static partial Regex BracketGuest();

    [GeneratedRegex(@"\s+(?:[-–—]\s+)?(?:feat\.|ft\.|featuring)\s.*$", RegexOptions.IgnoreCase)]
    private static partial Regex TrailingGuest();

    [GeneratedRegex(@"\s+-\s+Topic$|(?<=\S)VEVO$")]
    private static partial Regex Channel();

    public static string CleanTitle(string title, string artist = "")
    {
        var clean = title.Trim();
        for (var before = ""; before != clean;)
        {
            before = clean;
            clean = BracketGuest().Replace(clean, "");
            clean = BracketNoise().Replace(clean, "");
            clean = DashNoise().Replace(clean, "");
            clean = TrailingGuest().Replace(clean, "").Trim();
        }
        // Video sites often use "Artist - Title"
        var dash = clean.IndexOf(" - ", StringComparison.Ordinal);
        if (dash > 0 && artist != "" && Normalize(clean[..dash]) == Normalize(artist)) clean = clean[(dash + 3)..].Trim();
        return clean == "" ? title.Trim() : clean;
    }

    public static string CleanArtist(string artist)
    {
        var clean = Channel().Replace(artist.Trim(), "");
        clean = clean.Split(" — ")[0]; // Apple Music reports "Artist — Album"
        return TrailingGuest().Replace(clean, "").Trim();
    }

    /// <summary>Letters and digits only, without case or accents.</summary>
    public static string Normalize(string text)
    {
        var result = new StringBuilder();
        foreach (var c in text.Normalize(NormalizationForm.FormD))
            if (char.IsLetterOrDigit(c)) result.Append(char.ToLowerInvariant(c));
        return result.ToString().Normalize(NormalizationForm.FormC);
    }

    [GeneratedRegex(@"\s*(?:,|;|&|/|\bx\b|\band\b)\s*", RegexOptions.IgnoreCase)]
    private static partial Regex ArtistSeparator();

    /// <summary>True if both name the same song. Artist lists only need one name in common.</summary>
    public bool Matches(string title, string artist)
    {
        if (Normalize(CleanTitle(title, artist)) != Normalize(Title)) return false;
        if (Normalize(artist) == Normalize(Artist)) return true;
        var mine = ArtistSeparator().Split(Artist).Select(Normalize).Where(a => a != "").ToHashSet();
        return ArtistSeparator().Split(CleanArtist(artist)).Select(Normalize).Any(mine.Contains);
    }
}
