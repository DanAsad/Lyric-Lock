using System.Text.Json;

namespace LyricLock;

/// <summary>Whether lyrics are shown. Everything about how they look is set in the game and kept by the bridge page.</summary>
sealed class Settings
{
    sealed record Data(bool Show = true);

    readonly string? file;
    volatile bool show = true;

    /// <param name="file">Null keeps settings in memory only.</param>
    public Settings(string? file)
    {
        this.file = file;
        if (file is null || !File.Exists(file)) return;
        try
        {
            show = JsonSerializer.Deserialize<Data>(File.ReadAllText(file))?.Show ?? true;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException)
        {
            // Unreadable settings: carry on with defaults.
        }
    }

    public bool Show
    {
        get => show;
        set
        {
            show = value;
            if (file is null) return;
            try
            {
                Files.WriteAtomically(file, JsonSerializer.Serialize(new Data(value)));
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                // The choice still applies until exit.
            }
        }
    }
}
