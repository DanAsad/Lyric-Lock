namespace LyricLock;

/// <summary>
/// No arguments: the set-up window. --wait: wait for Deadlock, and run --play while it is open.
/// --demo: invented lines instead of your music; on its own it doesn't need Deadlock.
/// Tests use --data, --port and --game so they never touch your settings or a running copy.
/// </summary>
sealed record Options(bool Wait, bool Play, bool Demo, string Data, int Port, string Game)
{
    public static Options Parse(string[] args, Config config)
    {
        string? After(string name) => Array.IndexOf(args, name) is >= 0 and var i && i + 1 < args.Length ? args[i + 1] : null;
        return new(args.Contains("--wait"), args.Contains("--play"), args.Contains("--demo"),
            After("--data") ?? Files.DataFolder,
            int.TryParse(After("--port"), out var port) ? port : config.Port,
            After("--game") ?? "deadlock");
    }

    /// <summary>One waiting copy and one playing copy at a time.</summary>
    public string MutexName(string role) => $@"Local\LyricLock.{Port}.{role}";
}
