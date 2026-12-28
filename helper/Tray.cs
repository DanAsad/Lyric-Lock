namespace LyricLock;

sealed class Tray : IDisposable
{
    readonly ILyricsSource source;
    readonly Settings settings;
    readonly NotifyIcon icon;
    readonly Hotkey hotkey;
    readonly ContextMenuStrip menu = new();
    readonly ToolStripMenuItem song = new() { Enabled = false };
    readonly ToolStripMenuItem status = new() { Enabled = false };
    readonly ToolStripMenuItem show = new("Show lyrics");

    public Tray(ILyricsSource source, Settings settings)
    {
        this.source = source;
        this.settings = settings;

        hotkey = new Hotkey(Toggle);
        show.ShortcutKeyDisplayString = hotkey.Registered ? Hotkey.Name : Hotkey.Name + " is taken by another app";
        show.Click += (_, _) => Toggle();
        menu.Items.AddRange([song, status, new ToolStripSeparator(), show,
            new ToolStripMenuItem("Look and sync: Esc in game, then Lyric Lock") { Enabled = false }, new ToolStripSeparator()]);
        menu.Items.Add("Exit until the next game", null, (_, _) => Application.Exit());
        menu.Opening += (_, _) => Refresh();
        Refresh();

        icon = new NotifyIcon { Icon = AppIcon.Load(16), Text = "Lyric Lock Player", ContextMenuStrip = menu, Visible = true };
    }

    void Toggle()
    {
        settings.Show = !settings.Show;
        Refresh();
    }

    void Refresh()
    {
        var track = source.Track;
        song.Text = track is null ? "Lyric Lock Player" : Shorten($"{track.Title} – {track.Artist}").Replace("&", "&&");
        status.Text = source.Status;
        show.Checked = settings.Show;
    }

    static string Shorten(string text) => text.Length <= 60 ? text : text[..59] + "…";

    public void Dispose()
    {
        icon.Visible = false;
        icon.Dispose();
        menu.Dispose();
        hotkey.Dispose();
    }
}
