using System.Diagnostics;
using Microsoft.Win32;

namespace LyricLock;

/// <summary>Setting up means: one copy of this program in your user folder, and one "start with Windows" entry.</summary>
sealed class Installation(Options options, string runKey = @"Software\Microsoft\Windows\CurrentVersion\Run")
{
    const string EntryName = "Lyric Lock";
    static readonly TimeSpan StopLimit = TimeSpan.FromSeconds(8);

    public string Program => Path.Combine(options.Data, "LyricLock.exe");

    public bool IsSetUp
    {
        get
        {
            using var key = Registry.CurrentUser.OpenSubKey(runKey);
            return key?.GetValue(EntryName) is string && File.Exists(Program);
        }
    }

    /// <summary>Also updates an older copy.</summary>
    public void SetUp(string source)
    {
        Stop();
        Directory.CreateDirectory(options.Data);
        if (!Path.GetFullPath(source).Equals(Path.GetFullPath(Program), StringComparison.OrdinalIgnoreCase))
            Retry(() => File.Copy(source, Program, overwrite: true));
        using var key = Registry.CurrentUser.CreateSubKey(runKey);
        key.SetValue(EntryName, $"\"{Program}\" --wait");
    }

    public void Start() => Process.Start(new ProcessStartInfo(Program, "--wait") { WorkingDirectory = options.Data })?.Dispose();

    /// <summary>Removes the entry, the program, its settings, its log and its saved lyrics.</summary>
    public void Remove()
    {
        Stop();
        using (var key = Registry.CurrentUser.OpenSubKey(runKey, writable: true)) key?.DeleteValue(EntryName, throwOnMissingValue: false);
        if (!Directory.Exists(options.Data)) return;
        if (File.Exists(Program))
        {
            // A running program can't delete itself, but Windows lets it move. The temp folder gets cleaned up.
            Retry(() => File.Move(Program, Path.Combine(Path.GetTempPath(), $"LyricLock-removed-{Guid.NewGuid():N}.exe")));
        }
        File.Delete(Path.Combine(options.Data, "settings.json"));
        File.Delete(Path.Combine(options.Data, Journal.FileName));
        var cache = Path.Combine(options.Data, "cache");
        if (Directory.Exists(cache)) Directory.Delete(cache, recursive: true);
        if (!Directory.EnumerateFileSystemEntries(options.Data).Any()) Directory.Delete(options.Data);
    }

    void Stop()
    {
        if (!StopSignal.StopAll(options, StopLimit)) throw new IOException("Lyric Lock is still running. Exit it from the tray, then try again.");
    }

    // The old program file stays locked for a moment after it closes, longer if a virus scanner is looking at it.
    static void Retry(Action action)
    {
        for (var attempt = 1; ; attempt++)
        {
            try { action(); return; }
            catch (Exception error) when (attempt < 20 && error is (IOException or UnauthorizedAccessException)) { Thread.Sleep(200); }
        }
    }
}
