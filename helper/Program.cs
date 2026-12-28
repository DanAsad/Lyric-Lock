namespace LyricLock;

static class Program
{
    const int GameCheckMs = 2000;

    [STAThread]
    static int Main(string[] args)
    {
        var config = Config.Load();
        var options = Options.Parse(args, config);
        if (options.Wait) return Waiter.Run(options, args);

        ApplicationConfiguration.Initialize();
        return options.Play || options.Demo ? Play(config, options) : SetupWindow.Run(options);
    }

    static int Play(Config config, Options options)
    {
        using var single = new Mutex(true, options.MutexName("Play"), out var first);
        if (!first) return 0;
        using var stop = StopSignal.Listen(options);

        var settings = new Settings(Path.Combine(options.Data, "settings.json"));
        using var media = options.Demo ? null : new MediaSource(
            new LrclibClient(new SocketsHttpHandler(), Path.Combine(options.Data, "cache")), settings, new Journal(Path.Combine(options.Data, Journal.FileName)));
        ILyricsSource source = media ?? (ILyricsSource)new DemoSource(settings);

        using var rawMouse = options.Demo ? null : new RawMouse(options.Game);
        using var server = new LyricsServer(config.BridgeOrigin, options.Port, source, rawMouse ?? (IMouse)new DemoMouse());
        try
        {
            server.Start();
        }
        catch (IOException error)
        {
            MessageBox.Show($"Another program is using port {options.Port}, so lyrics can't reach the game.\n\n{error.Message}", "Lyric Lock Player");
            return 1;
        }

        media?.Start();
        using var tray = new Tray(source, settings);
        using var timer = new System.Windows.Forms.Timer { Interval = GameCheckMs };
        timer.Tick += (_, _) =>
        {
            if (stop.WaitOne(0) || options.Play && Game.Find(options.Game) is null) Application.Exit();
        };
        timer.Start();
        Application.Run();
        return 0;
    }
}
