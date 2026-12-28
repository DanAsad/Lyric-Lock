namespace LyricLock;

/// <summary>What you see when you double-click the program.</summary>
static class SetupWindow
{
    const string What =
        "It starts with Windows and waits quietly for Deadlock. While the game is open it reads the name and position of the song you're playing. When you close the game, that part closes too.\n\n" +
        "To find lyrics, it sends the song's title, artist, album and length to lrclib.net. Nothing else about you or your music leaves your PC.\n\n" +
        "To sway the lyrics, it reads how far your mouse moves while Deadlock is in front. It never reads clicks or keys. You can turn this off in the game: press Esc, then Lyric Lock, then Animation.";

    public static int Run(Options options)
    {
        var installation = new Installation(options);
        var setUp = new TaskDialogButton(installation.IsSetUp ? "Update" : "Set up");
        var remove = new TaskDialogButton("Remove");
        var page = new TaskDialogPage
        {
            Caption = "Lyric Lock Player",
            Heading = installation.IsSetUp ? "Lyric Lock Player is set up" : "Show your music's lyrics in Deadlock",
            Text = What,
            Icon = new TaskDialogIcon(AppIcon.Load(32)),
            AllowCancel = true,
            Buttons = installation.IsSetUp ? [remove, setUp, TaskDialogButton.Close] : [setUp, TaskDialogButton.Cancel],
            DefaultButton = installation.IsSetUp ? TaskDialogButton.Close : setUp,
        };
        var choice = TaskDialog.ShowDialog(page);
        try
        {
            if (choice == setUp)
            {
                installation.SetUp(Environment.ProcessPath!);
                installation.Start();
                Tell("All set", "Add the Lyric Lock mod in Deadlock Mod Manager if you haven't yet, then start Deadlock and play some music.\n\nThe look is up to you: press Esc in a match and choose Lyric Lock.");
            }
            else if (choice == remove)
            {
                installation.Remove();
                Tell("Lyric Lock Player is removed", "To remove the lyrics from the game too, turn off the Lyric Lock mod in Deadlock Mod Manager.");
            }
            return 0;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or System.Security.SecurityException or System.ComponentModel.Win32Exception)
        {
            Tell("That didn't work", error.Message);
            return 1;
        }
    }

    static void Tell(string heading, string text) => TaskDialog.ShowDialog(new TaskDialogPage
    {
        Caption = "Lyric Lock Player", Heading = heading, Text = text, Buttons = [TaskDialogButton.OK], AllowCancel = true,
    });
}

static class AppIcon
{
    public static Icon Load(int size) => Icon.ExtractIcon(Environment.ProcessPath!, 0, size) ?? SystemIcons.Application;
}
