using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace LyricLock;

/// <summary>
/// Serves the lyric state, and mouse movement for swaying, on loopback only. Every request must carry the exact Host we listen on
/// (stops DNS rebinding) and the bridge page's Origin (stops other websites reading it).
/// </summary>
sealed class LyricsServer : IDisposable
{
    const int MouseMs = 30;

    readonly WebApplication app;

    public LyricsServer(string origin, int port, ILyricsSource source, IMouse mouse)
    {
        var host = $"127.0.0.1:{port}";

        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(kestrel =>
        {
            kestrel.AddServerHeader = false;
            kestrel.Listen(IPAddress.Loopback, port);
        });
        app = builder.Build();

        app.Run(async context =>
        {
            var request = context.Request;
            var response = context.Response;
            response.Headers.CacheControl = "no-store";
            response.Headers.Vary = "Origin";

            if (request.Host.Value != host || request.Headers.Origin != origin)
            {
                response.StatusCode = StatusCodes.Status403Forbidden;
                return;
            }
            response.Headers.AccessControlAllowOrigin = origin;

            if (request.Path != "/v1/state" && request.Path != "/v1/mouse")
            {
                response.StatusCode = StatusCodes.Status404NotFound;
                return;
            }
            if (HttpMethods.IsOptions(request.Method))
            {
                // Newer Chromium asks before a public page may call a local address.
                response.Headers.AccessControlAllowMethods = "GET";
                response.Headers["Access-Control-Allow-Private-Network"] = "true";
                response.StatusCode = StatusCodes.Status204NoContent;
                return;
            }
            if (!HttpMethods.IsGet(request.Method))
            {
                response.StatusCode = StatusCodes.Status405MethodNotAllowed;
                return;
            }

            if (request.Path == "/v1/mouse")
            {
                await SendMouse(response, mouse, context.RequestAborted);
                return;
            }

            var state = source.Read();
            if (state.Id is not null && request.Query["have"] == state.Id) state = state with { Lines = null };
            await response.WriteAsJsonAsync(state);
        });
    }

    /// <summary>Sends "x y" lines, how far the mouse moved since the last one, until the page hangs up.</summary>
    async Task SendMouse(HttpResponse response, IMouse mouse, CancellationToken hungUp)
    {
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(hungUp, app.Lifetime.ApplicationStopping);
        using var listening = mouse.Listen();
        using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(MouseMs));
        response.ContentType = "text/plain";
        try
        {
            await response.Body.FlushAsync(stop.Token); // so the page knows it is connected
            for (var (sentX, sentY) = mouse.Total; await timer.WaitForNextTickAsync(stop.Token);)
            {
                var (x, y) = mouse.Total;
                if (x == sentX && y == sentY) continue;
                await response.WriteAsync($"{x - sentX} {y - sentY}\n", stop.Token);
                (sentX, sentY) = (x, y);
            }
        }
        catch (OperationCanceledException) { }
    }

    public void Start() => app.StartAsync().GetAwaiter().GetResult();

    public void Dispose()
    {
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(2));
        // Off the UI thread, so shutdown can't wait on a message loop that has ended.
        Task.Run(() => app.StopAsync(limit.Token)).GetAwaiter().GetResult();
    }
}
