using System.Diagnostics;
using System.Runtime.InteropServices;

namespace LyricLock;

/// <summary>How far the mouse has moved in all, for swaying the lyrics. Counts only while someone is listening.</summary>
interface IMouse
{
    (long X, long Y) Total { get; }

    IDisposable Listen();
}

/// <summary>
/// Movement only: never buttons, never the pointer's place, and only while the game is the window in front.
/// It uses the Windows feature for reading a mouse directly, because the pointer itself stands still while you aim.
/// It doesn't touch the game, and nothing is stored.
/// </summary>
sealed class RawMouse : NativeWindow, IMouse, IDisposable
{
    const int WmInput = 0x00FF, WmListen = 0x8001;
    const uint ReadInput = 0x10000003, EvenInBackground = 0x100, Remove = 0x1;
    const int FrontCheckMs = 200;

    readonly string game;
    readonly nint handle;
    long x, y;
    int listeners;
    bool reading, inFront;
    long nextFrontCheck;
    uint lastFront;

    public RawMouse(string game)
    {
        this.game = game;
        CreateHandle(new CreateParams());
        handle = Handle;
    }

    public (long X, long Y) Total => (Interlocked.Read(ref x), Interlocked.Read(ref y));

    public IDisposable Listen()
    {
        Interlocked.Increment(ref listeners);
        PostMessage(handle, WmListen, 0, 0); // only the thread that owns the window may start and stop reading
        return new Listener(() =>
        {
            Interlocked.Decrement(ref listeners);
            PostMessage(handle, WmListen, 0, 0);
        });
    }

    protected override void WndProc(ref Message message)
    {
        if (message.Msg == WmListen) Read(Volatile.Read(ref listeners) > 0);
        else if (message.Msg == WmInput && reading && GameInFront()) Add(message.LParam);
        base.WndProc(ref message);
    }

    void Read(bool on)
    {
        if (on == reading) return;
        var mouse = new Device { Page = 1, Usage = 2, Flags = on ? EvenInBackground : Remove, Window = on ? handle : 0 };
        if (RegisterRawInputDevices([mouse], 1, (uint)Marshal.SizeOf<Device>())) reading = on;
    }

    void Add(nint input)
    {
        Span<byte> data = stackalloc byte[128];
        var size = (uint)data.Length;
        if (GetRawInputData(input, ReadInput, ref MemoryMarshal.GetReference(data), ref size, HeaderSize) is 0 or uint.MaxValue) return;
        if (Movement(data) is not var (dx, dy)) return;
        Interlocked.Add(ref x, dx);
        Interlocked.Add(ref y, dy);
    }

    static uint HeaderSize => (uint)(8 + 2 * nint.Size);

    /// <summary>The movement in one Windows RAWINPUT record, or null if it isn't a mouse that reports movement.</summary>
    internal static (int X, int Y)? Movement(ReadOnlySpan<byte> record)
    {
        const int Mouse = 0, Absolute = 1;
        var body = record[(int)HeaderSize..];
        if (MemoryMarshal.Read<int>(record) != Mouse || (MemoryMarshal.Read<ushort>(body) & Absolute) != 0) return null;
        return (MemoryMarshal.Read<int>(body[12..]), MemoryMarshal.Read<int>(body[16..]));
    }

    bool GameInFront()
    {
        var now = Environment.TickCount64;
        if (now < nextFrontCheck) return inFront;
        nextFrontCheck = now + FrontCheckMs;
        GetWindowThreadProcessId(GetForegroundWindow(), out var id);
        if (id == lastFront) return inFront;
        lastFront = id;
        try
        {
            using var process = Process.GetProcessById((int)id);
            inFront = process.ProcessName.Equals(game, StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException)
        {
            inFront = false; // it closed just now
        }
        return inFront;
    }

    public void Dispose()
    {
        Read(false);
        DestroyHandle();
    }

    [StructLayout(LayoutKind.Sequential)]
    struct Device
    {
        public ushort Page, Usage;
        public uint Flags;
        public nint Window;
    }

    [DllImport("user32.dll")]
    static extern bool RegisterRawInputDevices(Device[] devices, uint count, uint size);

    [DllImport("user32.dll")]
    static extern uint GetRawInputData(nint input, uint command, ref byte data, ref uint size, uint headerSize);

    [DllImport("user32.dll")]
    static extern bool PostMessage(nint window, int message, nint a, nint b);

    [DllImport("user32.dll")]
    static extern nint GetForegroundWindow();

    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(nint window, out uint process);
}

/// <summary>An invented hand moving side to side, for the demo.</summary>
sealed class DemoMouse : IMouse
{
    readonly Stopwatch clock = Stopwatch.StartNew();

    public (long X, long Y) Total => ((long)(600 * Math.Sin(clock.Elapsed.TotalSeconds * 2)), (long)(200 * Math.Sin(clock.Elapsed.TotalSeconds * 3)));

    public IDisposable Listen() => new Listener(() => { });
}

sealed class Listener(Action stop) : IDisposable
{
    Action? stop = stop;

    public void Dispose() => Interlocked.Exchange(ref stop, null)?.Invoke();
}
