namespace LyricLock;

/// <summary>A short log of which songs were looked up and what came of it, for finding out why a song has no lyrics. It never leaves this PC.</summary>
sealed class Journal(string file)
{
    public const string FileName = "log.txt";
    const int KeepLines = 200;

    readonly Lock gate = new();
    string last = "";

    public void Write(string text)
    {
        lock (gate)
        {
            if (text == last) return; // the same trouble five times a second says nothing new
            last = text;
            try
            {
                var lines = File.Exists(file) ? File.ReadAllLines(file) : [];
                Files.WriteAtomically(file, string.Join('\n', lines.TakeLast(KeepLines - 1).Append($"{DateTime.Now:yyyy-MM-dd HH:mm:ss}  {text.ReplaceLineEndings(" ")}")) + "\n");
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                // Lyrics matter more than the log.
            }
        }
    }
}
