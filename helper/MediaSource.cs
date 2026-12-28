using System.Runtime.InteropServices;
using Windows.Media;
using Windows.Media.Control;

namespace LyricLock;

using Session = GlobalSystemMediaTransportControlsSession;
using SessionManager = GlobalSystemMediaTransportControlsSessionManager;
using PlaybackStatus = GlobalSystemMediaTransportControlsSessionPlaybackStatus;

/// <summary>Follows whatever Windows says is playing, and fetches its lyrics.</summary>
sealed class MediaSource(LrclibClient lyrics, Settings settings, Journal journal) : ILyricsSource, IDisposable
{
    // A line takes 0.6 s to fade in, so it starts a little early to be readable on time.
    const int FadeLeadMs = 200;

    static readonly TimeSpan PollEvery = TimeSpan.FromMilliseconds(200);
    static readonly TimeSpan SettleTime = TimeSpan.FromSeconds(1); // skipping through songs shouldn't look each one up
    static readonly TimeSpan LengthTime = TimeSpan.FromSeconds(2); // some players name the song first and its length later, or never
    static readonly TimeSpan[] RetryAfter = [TimeSpan.FromSeconds(3), TimeSpan.FromSeconds(8), TimeSpan.FromSeconds(20), TimeSpan.FromSeconds(60)];

    // Anything else, such as a browser, must name an album. Video sites don't, and what you watch is not sent anywhere.
    static readonly string[] MusicApps =
        ["spotify", "foobar2000", "musicbee", "itunes", "applemusic", "winamp", "aimp", "tidal", "deezer", "amazonmusic", "zunemusic", "qobuz", "plexamp", "cider"];

    readonly Lock gate = new();
    readonly PositionTracker position = new();
    readonly CancellationTokenSource stop = new();
    CancellationTokenSource? lookup;
    Track? track;
    bool playing;
    IReadOnlyList<LyricLine>? lines;
    int? hue;
    string status = "Nothing playing";

    public string Status { get { lock (gate) return status; } }

    public Track? Track { get { lock (gate) return track; } }

    public void Start() => _ = Task.Run(RunAsync);

    public void Dispose() => stop.Cancel();

    public LyricsState Read()
    {
        lock (gate)
        {
            if (track is null) return LyricsState.Nothing;
            var ms = position.PositionMs(DateTimeOffset.UtcNow) + FadeLeadMs;
            var id = lines is null ? null : track.Key;
            return new LyricsState(id, playing && settings.Show, (int)ms, track.Seconds * 1000, hue, track.SongKey, track.Title, track.Artist, lines);
        }
    }

    async Task RunAsync()
    {
        SessionManager? manager = null;
        using var timer = new PeriodicTimer(PollEvery);
        try
        {
            do
            {
                try
                {
                    manager ??= await SessionManager.RequestAsync();
                    await PollAsync(manager);
                }
                catch (Exception error) when (error is not OperationCanceledException)
                {
                    journal.Write($"Can't read what's playing. {error.GetType().Name}: {error.Message}");
                    // A player closing mid-read throws all sorts of COM errors. Look again next time.
                    Clear("Can't read what's playing");
                    manager = null;
                }
            } while (await timer.WaitForNextTickAsync(stop.Token));
        }
        catch (OperationCanceledException)
        {
        }
    }

    async Task PollAsync(SessionManager manager)
    {
        var ignored = false;
        foreach (var session in InOrder(manager))
        {
            var media = await session.TryGetMediaPropertiesAsync();
            var artist = string.IsNullOrWhiteSpace(media.Artist) ? media.AlbumArtist : media.Artist;
            if (string.IsNullOrWhiteSpace(media.Title) || string.IsNullOrWhiteSpace(artist)) continue;
            if (LooksLikeMusic(session.SourceAppUserModelId, media.AlbumTitle, artist, session.GetPlaybackInfo().PlaybackType))
            {
                Follow(session, media.Title, artist, media.AlbumTitle ?? "");
                return;
            }
            ignored = true;
        }
        Clear(ignored ? "Ignoring a video or an unknown app" : "Nothing playing");
    }

    void Follow(Session session, string title, string artist, string album)
    {
        var timeline = session.GetTimelineProperties();
        var playback = session.GetPlaybackInfo();
        var now = DateTimeOffset.UtcNow;
        var duration = timeline.EndTime - timeline.StartTime;
        var current = Track.Create(title, artist, album, duration);
        var isPlaying = playback.PlaybackStatus == PlaybackStatus.Playing;
        var rate = playback.PlaybackRate is > 0 and var r ? r : 1;

        lock (gate)
        {
            position.Update(current.SongKey, new PositionSample(timeline.Position - timeline.StartTime, timeline.LastUpdatedTime, isPlaying, rate, duration), now);
            playing = isPlaying;
            if (current == track) return;
            if (current.SongKey != track?.SongKey)
            {
                lines = null;
                hue = null;
            } // else only the length or album changed: keep what we have until the new answer comes
            track = current;
            StartLookup(current, session);
        }
    }

    /// <summary>Playing sessions first, and among equals the one Windows considers current.</summary>
    static IEnumerable<Session> InOrder(SessionManager manager)
    {
        var current = manager.GetCurrentSession()?.SourceAppUserModelId;
        return manager.GetSessions()
            .OrderByDescending(s => s.GetPlaybackInfo().PlaybackStatus == PlaybackStatus.Playing)
            .ThenByDescending(s => s.SourceAppUserModelId == current)
            .ToList();
    }

    public static bool LooksLikeMusic(string? app, string? album, string artist, MediaPlaybackType? type)
    {
        if (MusicApps.Any(name => app?.Contains(name, StringComparison.OrdinalIgnoreCase) == true)) return true;
        if (type is MediaPlaybackType.Video or MediaPlaybackType.Image) return false;
        return !string.IsNullOrWhiteSpace(album) || artist.EndsWith(" - Topic", StringComparison.Ordinal);
    }

    static async Task<int?> ReadCoverHueAsync(Session session)
    {
        try
        {
            if ((await session.TryGetMediaPropertiesAsync()).Thumbnail is not { } thumbnail) return null;
            using var source = await thumbnail.OpenReadAsync();
            using var stream = source.AsStreamForRead();
            using var copy = new MemoryStream();
            await stream.CopyToAsync(copy);
            using var cover = Image.FromStream(copy);
            return AlbumColor.FindHue(cover);
        }
        catch (Exception error) when (error is COMException or IOException or ArgumentException or InvalidOperationException or UnauthorizedAccessException)
        {
            return null; // no usable cover: the mod has a default colour
        }
    }

    void Clear(string why)
    {
        lock (gate)
        {
            lookup?.Cancel();
            track = null;
            lines = null;
            playing = false;
            status = why;
        }
    }

    void StartLookup(Track wanted, Session session)
    {
        lookup?.Cancel();
        status = "Looking for lyrics";
        lookup = CancellationTokenSource.CreateLinkedTokenSource(stop.Token);
        _ = LookupAsync(wanted, session, lookup.Token);
    }

    async Task LookupAsync(Track wanted, Session session, CancellationToken cancel)
    {
        try
        {
            await Task.Delay(wanted.Seconds > 0 ? SettleTime : SettleTime + LengthTime, cancel);
            // Covers arrive a little after the title, so this waits for the same moment.
            var cover = await ReadCoverHueAsync(session);
            lock (gate)
            {
                if (cancel.IsCancellationRequested || track != wanted) return;
                hue = cover;
            }
            for (var attempt = 0; ; attempt++)
            {
                try
                {
                    var text = await lyrics.FindAsync(wanted, cancel);
                    var parsed = text is null ? [] : Lrc.Parse(text);
                    journal.Write($"{Describe(wanted)}: {(parsed.Count > 0 ? parsed.Count + " lines" : "no synced lyrics")}");
                    Report(parsed.Count > 0 ? "Synced lyrics found" : "No synced lyrics for this song", parsed);
                    return;
                }
                catch (Exception error) when (error is HttpRequestException or OperationCanceledException && !cancel.IsCancellationRequested)
                {
                    journal.Write($"{Describe(wanted)}: failed, will try again. {error.GetType().Name}: {error.Message}");
                    Report("Can't reach LRCLIB, will try again", null);
                    await Task.Delay(RetryAfter[Math.Min(attempt, RetryAfter.Length - 1)], cancel);
                }
            }
        }
        catch (OperationCanceledException)
        {
        }

        static string Describe(Track track) =>
            $"{track.Artist} - {track.Title} ({(track.Seconds > 0 ? track.Seconds + " s" : "no length")})";

        void Report(string text, IReadOnlyList<LyricLine>? found)
        {
            lock (gate)
            {
                if (cancel.IsCancellationRequested || track != wanted) return;
                if (found is not null) lines = found.Count > 0 ? found : null;
                status = text;
            }
        }
    }
}
