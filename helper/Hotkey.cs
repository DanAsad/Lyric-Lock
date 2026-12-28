using System.Runtime.InteropServices;

namespace LyricLock;

/// <summary>Ctrl+Alt+L anywhere in Windows.</summary>
sealed class Hotkey : NativeWindow, IDisposable
{
    const int WmHotkey = 0x0312;
    const uint Alt = 1, Control = 2, NoRepeat = 0x4000;

    readonly Action pressed;

    public const string Name = "Ctrl+Alt+L";

    /// <summary>False if another program already uses the shortcut.</summary>
    public bool Registered { get; }

    public Hotkey(Action pressed)
    {
        this.pressed = pressed;
        CreateHandle(new CreateParams());
        Registered = RegisterHotKey(Handle, 1, Alt | Control | NoRepeat, (uint)Keys.L);
    }

    protected override void WndProc(ref Message message)
    {
        if (message.Msg == WmHotkey) pressed();
        base.WndProc(ref message);
    }

    public void Dispose()
    {
        if (Registered) UnregisterHotKey(Handle, 1);
        DestroyHandle();
    }

    [DllImport("user32.dll")]
    static extern bool RegisterHotKey(nint window, int id, uint modifiers, uint key);

    [DllImport("user32.dll")]
    static extern bool UnregisterHotKey(nint window, int id);
}
