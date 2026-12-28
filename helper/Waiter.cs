using System.Diagnostics;

namespace LyricLock;

/// <summary>The small part that stays running between games. It only looks for Deadlock, and starts the player with it.</summary>
static class Waiter
{
    static readonly TimeSpan CheckEvery = TimeSpan.FromSeconds(2);

    public static int Run(Options options, string[] args)
    {
        using var single = new Mutex(true, options.MutexName("Wait"), out var first);
        if (!first) return 0;
        using var stop = StopSignal.Listen(options);

        var playArgs = args.Select(a => a == "--wait" ? "--play" : a).ToArray();
        int? startedFor = null;
        do
        {
            // Once per game, so choosing Exit in the tray lasts until the next one.
            var game = Game.Find(options.Game);
            if (game is not null && game != startedFor) Process.Start(Environment.ProcessPath!, playArgs).Dispose();
            startedFor = game;
        } while (!stop.WaitOne(CheckEvery));
        return 0;
    }
}

/// <summary>Lets the set-up window ask running copies to close.</summary>
static class StopSignal
{
    public static EventWaitHandle Listen(Options options) => new(false, EventResetMode.ManualReset, options.MutexName("Stop"));

    /// <summary>False if a copy is still running after the time limit.</summary>
    public static bool StopAll(Options options, TimeSpan limit)
    {
        using var signal = Listen(options);
        signal.Set();
        try
        {
            var end = DateTime.UtcNow + limit;
            while (IsRunning(options, "Wait") || IsRunning(options, "Play"))
            {
                if (DateTime.UtcNow > end) return false;
                Thread.Sleep(50);
            }
            return true;
        }
        finally
        {
            signal.Reset();
        }
    }

    static bool IsRunning(Options options, string role)
    {
        if (!Mutex.TryOpenExisting(options.MutexName(role), out var mutex)) return false;
        mutex.Dispose();
        return true;
    }
}
