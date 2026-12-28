// Plain console tests, so nothing extra has to be downloaded.
// Usage: dotnet run --project tests/helper            (offline)
//        dotnet run --project tests/helper -- --live  (one real LRCLIB lookup)
using System.Drawing;
using System.Net;
using System.Text;
using System.Text.Json;
using LyricLock;
using Microsoft.Win32;
using Windows.Media;

if (args.Contains("--live"))
{
    var folder = Directory.CreateTempSubdirectory("lyriclock-live-").FullName;
    var known = Track.Create("Never Gonna Give You Up - Remastered", "Rick Astley", "Whenever You Need Somebody", TimeSpan.FromSeconds(213));
    var text = await new LrclibClient(new SocketsHttpHandler(), folder).FindAsync(known, default);
    Directory.Delete(folder, recursive: true);
    var timed = Lrc.Parse(text ?? "");
    Console.WriteLine($"live lookup: {timed.Count} timed lines, from {timed.FirstOrDefault()?.T} to {timed.LastOrDefault()?.T} ms");
    return timed.Count > 10 ? 0 : 1;
}

var failed = 0;
async Task Test(string name, Func<Task> body)
{
    try { await body(); Console.WriteLine("ok    " + name); }
    catch (Exception error) { failed++; Console.WriteLine($"FAIL  {name}\n      {error.Message}"); }
}
Task Sync(string name, Action body) => Test(name, () => { body(); return Task.CompletedTask; });
static void Equal<T>(T expected, T actual, string? what = null)
{
    if (!EqualityComparer<T>.Default.Equals(expected, actual)) throw new Exception($"{what} expected <{expected}> but got <{actual}>");
}
static void Near(double expected, double actual, double slack = 1)
{
    if (Math.Abs(expected - actual) > slack) throw new Exception($"expected about {expected} but got {actual}");
}
static string Show(IEnumerable<LyricLine> lines) => string.Join(" ", lines.Select(l => $"{l.T}={l.Text}"));

// ---- LRC
await Sync("LRC: times, fractions, metadata and Windows line ends", () =>
    Equal("1000=one 62500=two 63045=three 3600000=four",
        Show(Lrc.Parse("[ar:Someone]\r\n[00:01]one\r\n[01:02.5] two\r\nplain text\r\n[01:03.045]three\r\n[60:00.00]four"))));
await Sync("LRC: repeated stamps and lines out of order are sorted", () =>
    Equal("1000=chorus 5000=verse 9000=chorus", Show(Lrc.Parse("[00:09.00][00:01.00]chorus\n[00:05.00]verse"))));
await Sync("LRC: blank lines and note symbols become gaps", () =>
    Equal("1000=a 2000= 3000=", Show(Lrc.Parse("[00:01.00]a\n[00:02.00]\n[00:03.00] ♪ "))));
await Sync("LRC: offset tag shifts lines, never below zero", () =>
    Equal("0=a 1500=b", Show(Lrc.Parse("[offset:+500]\n[00:00.20]a\n[00:02.00]b"))));
await Sync("LRC: word timings are removed, brackets in lyrics are kept", () =>
    Equal("1000=slow (down) [x2]", Show(Lrc.Parse("[00:01.00]<00:01.00>slow <00:01.50>(down) [x2]"))));
await Sync("LRC: two lines at one time keep the first", () =>
    Equal("1000=first", Show(Lrc.Parse("[00:01.00]\n[00:01.00]first\n[00:01.00]translation"))));
await Sync("LRC: junk gives nothing", () => Equal(0, Lrc.Parse("no stamps\n[xx:yy]z\n").Count));

// ---- Titles
foreach (var (dirty, clean) in new[]
{
    ("Song - Remastered", "Song"), ("Song - Remastered 2011", "Song"), ("Song - 2011 Remaster", "Song"), ("Song (2009 Digital Remaster)", "Song"),
    ("Song (Remastered)", "Song"), ("Song (feat. Someone Else)", "Song"), ("Song feat. Someone", "Song"), ("Song [ft. A & B] - Remastered 2020", "Song"),
    ("Song (with Someone)", "Song"), ("Song (Official Music Video)", "Song"), ("Song [Official Video] [HD]", "Song"), ("Song (Lyrics)", "Song"),
    ("Song - Mono", "Song"), ("The Artist - Song (Official Audio)", "Song"),
    // Part of the real title, or a different recording
    ("Song - Live at the Hall", "Song - Live at the Hall"), ("Song (Acoustic)", "Song (Acoustic)"), ("Song (Slow Remix)", "Song (Slow Remix)"),
    ("Left (Right)", "Left (Right)"), ("Official Girl", "Official Girl"), ("Craft", "Craft"), ("Other - Song", "Other - Song"), ("(Remastered)", "(Remastered)"),
}) await Sync($"title: {dirty}", () => Equal(clean, Track.CleanTitle(dirty, "The Artist")));
foreach (var (dirty, clean) in new[] { ("Name - Topic", "Name"), ("NameVEVO", "Name"), ("Name — Some Album", "Name"), ("Name feat. Other", "Name"), ("A-ha", "A-ha") })
    await Sync($"artist: {dirty}", () => Equal(clean, Track.CleanArtist(dirty)));
await Sync("matching ignores case and accents, and accepts one shared artist", () =>
{
    var track = Track.Create("Déjà Vu", "Beyoncé, Other", "", TimeSpan.FromSeconds(200));
    Equal(true, track.Matches("deja vu (feat. Other)", "BEYONCE"));
    Equal(false, track.Matches("deja vu", "Someone"));
    Equal(false, track.Matches("deja vu again", "Beyoncé"));
});

// ---- Position
var t0 = new DateTimeOffset(2026, 1, 1, 12, 0, 0, TimeSpan.Zero);
DateTimeOffset At(double s) => t0.AddSeconds(s);
PositionSample Pos(double position, double updated, bool playing = true, double rate = 1) =>
    new(TimeSpan.FromSeconds(position), At(updated), playing, rate, TimeSpan.FromSeconds(200));

await Sync("position runs on between reports", () =>
{
    var p = new PositionTracker();
    p.Update("a", Pos(10, 0), At(3));
    Near(13_000, p.PositionMs(At(3)));
    p.Update("a", Pos(10, 0), At(5));
    Near(17_500, p.PositionMs(At(7.5)));
});
await Sync("pause without a new report freezes, resume carries on", () =>
{
    var p = new PositionTracker();
    p.Update("a", Pos(10, 0), At(0));
    p.Update("a", Pos(10, 0, playing: false), At(5));
    Near(15_000, p.PositionMs(At(60)));
    p.Update("a", Pos(10, 0), At(60));
    Near(17_000, p.PositionMs(At(62)));
});
await Sync("seeking jumps straight there, both ways", () =>
{
    var p = new PositionTracker();
    p.Update("a", Pos(10, 0), At(0));
    p.Update("a", Pos(90, 5), At(5.2));
    Near(90_200, p.PositionMs(At(5.2)));
    p.Update("a", Pos(3, 8), At(8.1));
    Near(3_100, p.PositionMs(At(8.1)));
    p.Update("a", Pos(50, 9, playing: false), At(9.1));
    Near(50_000, p.PositionMs(At(20)));
});
await Sync("small jitter is smoothed", () =>
{
    var p = new PositionTracker();
    p.Update("a", Pos(10, 0), At(0));
    p.Update("a", Pos(14.8, 5), At(5));
    Near(14_950, p.PositionMs(At(5)));
});
await Sync("skip: an old report is not used for the new song", () =>
{
    var p = new PositionTracker();
    p.Update("a", Pos(150, 0), At(0));
    p.Update("b", Pos(150, 0), At(10));
    Near(0, p.PositionMs(At(10)));
    p.Update("b", Pos(0.5, 10.4), At(10.6));
    Near(700, p.PositionMs(At(10.6)));
});
await Sync("skip: a report that came just before the title is kept", () =>
{
    var p = new PositionTracker();
    p.Update("a", Pos(150, 0), At(0));
    p.Update("a", Pos(0, 10), At(10.1));
    p.Update("b", Pos(0, 10), At(10.3));
    Near(300, p.PositionMs(At(10.3)));
});
await Sync("empty time stamps, playback speed and the end of the song", () =>
{
    var p = new PositionTracker();
    p.Update("a", new PositionSample(TimeSpan.FromSeconds(10), new DateTimeOffset(1601, 1, 1, 0, 0, 0, TimeSpan.Zero), true, 1, TimeSpan.FromSeconds(200)), At(0));
    Near(12_000, p.PositionMs(At(2)));
    p.Update("a", Pos(100, 5, rate: 1.5), At(5));
    Near(103_000, p.PositionMs(At(7)));
    Near(200_000, p.PositionMs(At(900)));
});

// ---- Privacy: what counts as music
await Sync("only music is looked up", () =>
{
    Equal(true, MediaSource.LooksLikeMusic("Spotify.exe", "", "A", null), "player");
    Equal(true, MediaSource.LooksLikeMusic("Chrome", "Album", "A", MediaPlaybackType.Music), "web player with album");
    Equal(true, MediaSource.LooksLikeMusic("Chrome", "", "A - Topic", MediaPlaybackType.Music), "auto-made music channel");
    Equal(false, MediaSource.LooksLikeMusic("Chrome", "", "Some Channel", MediaPlaybackType.Music), "web video");
    Equal(false, MediaSource.LooksLikeMusic(null, null, "A", MediaPlaybackType.Video), "video");
});

// ---- Album colour
await Sync("album colour: main colour wins, grey and dark covers have none", () =>
{
    static int? Hue(params (Color Colour, int Share)[] stripes)
    {
        using var cover = new Bitmap(100, 100);
        using var g = Graphics.FromImage(cover);
        var x = 0;
        foreach (var (colour, share) in stripes) { using var brush = new SolidBrush(colour); g.FillRectangle(brush, x, 0, share, 100); x += share; }
        return AlbumColor.FindHue(cover);
    }
    Equal(0, Hue((Color.FromArgb(230, 20, 25), 100)), "red");
    Equal(0, Hue((Color.FromArgb(230, 20, 40), 100)), "red from the pink side");
    Equal(8, Hue((Color.FromArgb(30, 40, 220), 60), (Color.Orange, 40)), "mostly blue");
    Equal(4, Hue((Color.White, 80), (Color.Lime, 20)), "white with a green part");
    Equal(null, Hue((Color.Gray, 50), (Color.White, 50)), "grey");
    Equal(null, Hue((Color.FromArgb(20, 5, 5), 100)), "nearly black");
});

// ---- LRCLIB, against a fake server
var temp = Directory.CreateTempSubdirectory("lyriclock-tests-").FullName;
var song = Track.Create("Paper Boats - Remastered", "The Harbour", "First Light", TimeSpan.FromSeconds(200));
object Song(double seconds, string? synced, string title = "Paper Boats", bool instrumental = false, string artist = "The Harbour") =>
    new { trackName = title, artistName = artist, duration = seconds, instrumental, syncedLyrics = synced };
LrclibClient Client(FakeServer server, string? folder = null) => new(server, folder ?? Path.Combine(temp, Guid.NewGuid().ToString("N")), TimeSpan.FromMilliseconds(1));

await Test("lookup: exact hit, cleaned query, polite headers, then cached", async () =>
{
    var server = new FakeServer(_ => FakeServer.Json(Song(201, "[00:01.00]x")));
    var folder = Path.Combine(temp, "shared");
    Equal("[00:01.00]x", await Client(server, folder).FindAsync(song, default));
    Equal("/api/get?track_name=Paper%20Boats&artist_name=The%20Harbour&duration=200&album_name=First%20Light", server.Requests[0]);
    Equal(true, server.UserAgent!.StartsWith("LyricLock/") && server.UserAgent.Contains("github.com/DanAsad/Lyric-Lock") && !server.UserAgent.Contains('@'), "user agent");
    Equal("[00:01.00]x", await Client(server, folder).FindAsync(song, default));
    Equal(1, server.Requests.Count, "requests");
});
await Test("lookup: falls back to search, rejects wrong length, song and artist", async () =>
{
    var server = new FakeServer(path => path.StartsWith("/api/get") ? new HttpResponseMessage(HttpStatusCode.NotFound) : FakeServer.Json(new[]
    {
        Song(203, "too long"), Song(200, "other song", "Paper Planes"), Song(200, "cover", artist: "Tribute"), Song(200, null), Song(202, "near"), Song(199, "best"),
    }));
    Equal("best", await Client(server).FindAsync(song, default));
    Equal(2, server.Requests.Count);
});
await Test("lookup: an exact answer of the wrong length is not trusted", async () =>
{
    var server = new FakeServer(path => path.StartsWith("/api/get") ? FakeServer.Json(Song(210, "wrong")) : FakeServer.Json(Array.Empty<object>()));
    Equal(null, await Client(server).FindAsync(song, default));
});
await Test("lookup: works without a length, by album or by the length most agree on", async () =>
{
    var unknown = Track.Create("Paper Boats", "The Harbour", "First Light", TimeSpan.Zero);
    var byAlbum = new FakeServer(_ => FakeServer.Json(Song(200, "album")));
    Equal("album", await Client(byAlbum).FindAsync(unknown, default));
    Equal("/api/get?track_name=Paper%20Boats&artist_name=The%20Harbour&album_name=First%20Light", byAlbum.Requests[0]);
    var search = new FakeServer(path => path.StartsWith("/api/get") ? new HttpResponseMessage(HttpStatusCode.NotFound) : FakeServer.Json(new[]
    {
        Song(260, "live"), Song(200, "usual"), Song(201, "usual"), Song(199.5, "usual"), Song(200, "cover", artist: "Tribute"), Song(31, "clip"),
    }));
    Equal("usual", await Client(search).FindAsync(unknown, default));
    var none = new FakeServer(_ => FakeServer.Json(Array.Empty<object>()));
    Equal(null, await Client(none).FindAsync(unknown with { Album = "" }, default));
    Equal(1, none.Requests.Count, "no album and no length: only a search makes sense");
});
await Sync("log: short, one line each, no repeats, and trouble writing it does no harm", () =>
{
    var file = Path.Combine(temp, "journal", "log.txt");
    var journal = new Journal(file);
    journal.Write("a\nb"); journal.Write("a\nb");
    Equal(1, File.ReadAllLines(file).Length);
    for (var i = 0; i < 230; i++) journal.Write("song " + i);
    Equal(200, File.ReadAllLines(file).Length);
    Equal(true, File.ReadAllLines(file)[^1].EndsWith("  song 229"));
    new Journal(Path.Combine(temp, "journal", "log.txt", "impossible.txt")).Write("x");
});
await Test("lookup: 'not found' and instrumentals are remembered", async () =>
{
    var server = new FakeServer(_ => FakeServer.Json(Song(200, null, instrumental: true)));
    var client = Client(server);
    Equal(null, await client.FindAsync(song, default));
    Equal(null, await client.FindAsync(song, default));
    Equal(1, server.Requests.Count);
});
await Test("lookup: errors are not remembered, and Retry-After is obeyed", async () =>
{
    var calls = 0;
    var server = new FakeServer(_ =>
    {
        if (++calls > 1) return FakeServer.Json(Song(200, "later"));
        var busy = new HttpResponseMessage(HttpStatusCode.TooManyRequests);
        busy.Headers.RetryAfter = new(TimeSpan.FromSeconds(1));
        return busy;
    });
    var client = Client(server);
    var start = Environment.TickCount64;
    try { await client.FindAsync(song, default); throw new Exception("should have failed"); } catch (HttpRequestException) { }
    Equal("later", await client.FindAsync(song, default));
    Equal(true, Environment.TickCount64 - start >= 1200, "waited");
});
await Test("lookup: a web page instead of JSON is an error, not 'no lyrics'", async () =>
{
    var server = new FakeServer(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("<html>", Encoding.UTF8, "text/html") });
    try { await Client(server).FindAsync(song, default); } catch (HttpRequestException) { return; }
    throw new Exception("should have failed");
});

// ---- Settings
await Sync("settings survive a restart, an older version's file and a broken file", () =>
{
    var file = Path.Combine(temp, "settings.json");
    Equal(true, new Settings(file).Show);
    _ = new Settings(file) { Show = false };
    Equal(false, new Settings(file).Show);
    File.WriteAllText(file, """{"Show":false,"OffsetMs":5,"SongOffsets":{"a|b":1},"Style":{"Pos":"lower","Size":26,"Opacity":50},"AlbumColor":true}""");
    Equal(false, new Settings(file).Show, "older file");
    File.WriteAllText(file, "{ broken");
    Equal(true, new Settings(file).Show);
});

// ---- Set-up, in a temporary folder and registry key
await Sync("set up, update and remove leave nothing behind", () =>
{
    const string key = @"Software\LyricLock.Tests";
    var folder = Path.Combine(temp, "installed app");
    var options = Options.Parse(["--data", folder, "--port", "38999"], Config.Load());
    var installation = new Installation(options, key);
    var download = Path.Combine(temp, "download.exe");
    try
    {
        Equal(false, installation.IsSetUp);
        File.WriteAllText(download, "one");
        installation.SetUp(download);
        Equal(true, installation.IsSetUp);
        using (var run = Registry.CurrentUser.OpenSubKey(key)) Equal($"\"{Path.Combine(folder, "LyricLock.exe")}\" --wait", (string?)run!.GetValue("Lyric Lock"));
        File.WriteAllText(download, "two");
        installation.SetUp(download);
        Equal("two", File.ReadAllText(installation.Program));
        installation.SetUp(installation.Program); // run from where it is installed
        _ = new Settings(Path.Combine(folder, "settings.json")) { Show = false };
        Directory.CreateDirectory(Path.Combine(folder, "cache"));
        new Journal(Path.Combine(folder, Journal.FileName)).Write("x");
        installation.Remove();
        Equal(false, installation.IsSetUp);
        Equal(false, Directory.Exists(folder), "folder");
        using (var run = Registry.CurrentUser.OpenSubKey(key)) Equal(0, run!.ValueCount, "entries");
        installation.Remove(); // twice does no harm
    }
    finally
    {
        Registry.CurrentUser.DeleteSubKeyTree(key, throwOnMissingSubKey: false);
        foreach (var left in Directory.GetFiles(Path.GetTempPath(), "LyricLock-removed-*.exe")) if (new FileInfo(left).Length == 3) File.Delete(left);
    }
});
await Sync("removing keeps files that aren't ours", () =>
{
    var folder = Directory.CreateDirectory(Path.Combine(temp, "shared folder")).FullName;
    File.WriteAllText(Path.Combine(folder, "mine.txt"), "x");
    new Installation(Options.Parse(["--data", folder, "--port", "38999"], Config.Load()), @"Software\LyricLock.Tests.None").Remove();
    Equal(true, File.Exists(Path.Combine(folder, "mine.txt")));
});

await Sync("mouse: reads movement, and ignores keyboards and pointers that report a place", () =>
{
    static byte[] Record(int type, ushort flags, int x, int y)
    {
        var record = new byte[48];
        BitConverter.TryWriteBytes(record.AsSpan(0), type);
        BitConverter.TryWriteBytes(record.AsSpan(24), flags);
        BitConverter.TryWriteBytes(record.AsSpan(36), x);
        BitConverter.TryWriteBytes(record.AsSpan(40), y);
        return record;
    }
    Equal((-12, 7), RawMouse.Movement(Record(0, 0, -12, 7)));
    Equal(null, RawMouse.Movement(Record(1, 0, 5, 5)));
    Equal(null, RawMouse.Movement(Record(0, 1, 30000, 30000)));
});

Directory.Delete(temp, recursive: true);
Console.WriteLine(failed == 0 ? "all passed" : $"{failed} failed");
return failed == 0 ? 0 : 1;

sealed class FakeServer(Func<string, HttpResponseMessage> answer) : HttpMessageHandler
{
    public List<string> Requests { get; } = [];
    public string? UserAgent { get; private set; }

    public static HttpResponseMessage Json(object body) =>
        new(HttpStatusCode.OK) { Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json") };

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
    {
        Requests.Add(request.RequestUri!.PathAndQuery);
        UserAgent = request.Headers.UserAgent.ToString();
        return Task.FromResult(answer(request.RequestUri.PathAndQuery));
    }
}
