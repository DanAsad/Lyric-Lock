using System.Diagnostics;

namespace LyricLock;

static class Game
{
    /// <summary>The game's process id, or null. Only looks through Windows' process list, and never opens the game itself.</summary>
    public static int? Find(string name)
    {
        var found = Process.GetProcessesByName(name);
        int? id = found.Length > 0 ? found.Min(p => p.Id) : null;
        foreach (var process in found) process.Dispose();
        return id;
    }
}
