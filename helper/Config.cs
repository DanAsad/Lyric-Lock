using System.Text.Json;

namespace LyricLock;

/// <summary>Build-time settings from config.json, which the mod is built from too.</summary>
sealed record Config(string BridgeUrl, int Port)
{
    public string BridgeOrigin => new Uri(BridgeUrl).GetLeftPart(UriPartial.Authority);

    public static Config Load()
    {
        using var stream = typeof(Config).Assembly.GetManifestResourceStream("config.json")!;
        return JsonSerializer.Deserialize<Config>(stream, JsonSerializerOptions.Web)!;
    }
}
