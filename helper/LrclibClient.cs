using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace LyricLock;

/// <summary>
/// Looks up synced lyrics on LRCLIB (https://lrclib.net/docs). Requests go one at a time with a pause between them,
/// and answers are kept on disk, so each song is normally asked for once.
/// </summary>
sealed class LrclibClient(HttpMessageHandler handler, string cacheFolder, TimeSpan? gap = null)
{
    sealed record Song(string? TrackName, string? ArtistName, double Duration, bool Instrumental, string? SyncedLyrics);

    sealed record CacheEntry(DateTimeOffset SavedAt, string? SyncedLyrics);

    const int DurationToleranceSeconds = 2;
    const int MaxResponseBytes = 4 * 1024 * 1024;
    static readonly TimeSpan RecheckMissing = TimeSpan.FromDays(3);

    readonly HttpClient http = CreateClient(handler);
    readonly SemaphoreSlim one = new(1, 1);
    readonly TimeSpan gap = gap ?? TimeSpan.FromMilliseconds(400);
    DateTimeOffset notBefore;

    static HttpClient CreateClient(HttpMessageHandler handler)
    {
        var client = new HttpClient(handler)
        {
            BaseAddress = new Uri("https://lrclib.net/"),
            Timeout = TimeSpan.FromSeconds(15),
            MaxResponseContentBufferSize = MaxResponseBytes,
        };
        var version = typeof(LrclibClient).Assembly.GetName().Version!.ToString(3);
        client.DefaultRequestHeaders.UserAgent.ParseAdd($"LyricLock/{version} (https://github.com/DanAsad/Lyric-Lock)");
        return client;
    }

    /// <summary>
    /// The song's LRC text, or null if LRCLIB has no synced lyrics for it.
    /// Throws HttpRequestException or OperationCanceledException if it could not be asked, so the caller can try later.
    /// </summary>
    public async Task<string?> FindAsync(Track track, CancellationToken cancel)
    {
        var file = Path.Combine(cacheFolder, Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(track.Key)))[..32] + ".json");
        if (ReadCache(file) is { } cached) return cached.SyncedLyrics;

        await one.WaitAsync(cancel);
        try
        {
            var lyrics = await AskAsync(track, cancel);
            WriteCache(file, new CacheEntry(DateTimeOffset.UtcNow, lyrics));
            return lyrics;
        }
        finally
        {
            one.Release();
        }
    }

    async Task<string?> AskAsync(Track track, CancellationToken cancel)
    {
        var title = Uri.EscapeDataString(track.Title);
        var artist = Uri.EscapeDataString(track.Artist);
        var known = track.Seconds > 0;
        var get = $"api/get?track_name={title}&artist_name={artist}";
        if (known) get += $"&duration={track.Seconds.ToString(CultureInfo.InvariantCulture)}";
        if (track.Album != "") get += $"&album_name={Uri.EscapeDataString(track.Album)}";

        // Without a length, only the album tells versions of a song apart.
        var exact = known || track.Album != "" ? await RequestAsync<Song>(get, cancel) : null;
        if (exact is not null && RightLength(exact))
        {
            if (exact.Instrumental) return null;
            if (!string.IsNullOrWhiteSpace(exact.SyncedLyrics)) return exact.SyncedLyrics;
        }

        var found = await RequestAsync<Song[]>($"api/search?track_name={title}&artist_name={artist}", cancel) ?? [];
        var usable = found
            .Where(s => !string.IsNullOrWhiteSpace(s.SyncedLyrics) && RightLength(s) && track.Matches(s.TrackName ?? "", s.ArtistName ?? ""))
            .ToList();
        // Not knowing the length, take the one most entries agree on: that is the usual version.
        var length = known ? track.Seconds : usable.MaxBy(s => usable.Count(other => Near(other.Duration, s.Duration)))?.Duration ?? 0;
        return usable.MinBy(s => Math.Abs(s.Duration - length))?.SyncedLyrics;

        bool RightLength(Song song) => !known || Near(song.Duration, track.Seconds);
        static bool Near(double a, double b) => Math.Abs(a - b) <= DurationToleranceSeconds;
    }

    /// <summary>Null means "not found".</summary>
    async Task<T?> RequestAsync<T>(string path, CancellationToken cancel) where T : class
    {
        var wait = notBefore - DateTimeOffset.UtcNow;
        if (wait > TimeSpan.Zero) await Task.Delay(wait, cancel);
        notBefore = DateTimeOffset.UtcNow + gap;

        using var response = await http.GetAsync(path, cancel);
        notBefore = DateTimeOffset.UtcNow + gap;

        if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.BadRequest) return null;
        if (response.StatusCode is HttpStatusCode.TooManyRequests or HttpStatusCode.ServiceUnavailable)
        {
            var retry = response.Headers.RetryAfter;
            var pause = retry?.Delta ?? retry?.Date - DateTimeOffset.UtcNow ?? TimeSpan.FromSeconds(30);
            notBefore = DateTimeOffset.UtcNow + pause + TimeSpan.FromMilliseconds(Random.Shared.Next(250, 1500));
        }
        response.EnsureSuccessStatusCode();
        if (response.Content.Headers.ContentType?.MediaType != "application/json")
            throw new HttpRequestException("LRCLIB sent something other than JSON.");
        try
        {
            return await response.Content.ReadFromJsonAsync<T>(cancel);
        }
        catch (JsonException error)
        {
            throw new HttpRequestException("LRCLIB sent JSON that could not be read.", error);
        }
    }

    static CacheEntry? ReadCache(string file)
    {
        try
        {
            var entry = JsonSerializer.Deserialize<CacheEntry>(File.ReadAllText(file));
            var expired = entry is { SyncedLyrics: null } && DateTimeOffset.UtcNow - entry.SavedAt > RecheckMissing;
            return expired ? null : entry;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }

    static void WriteCache(string file, CacheEntry entry)
    {
        try
        {
            Files.WriteAtomically(file, JsonSerializer.Serialize(entry));
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            // Lyrics still work without the cache.
        }
    }
}
