# Lyric Lock

Synced lyrics for whatever you're listening to, inside Deadlock.

Play a song in Spotify, Apple Music, YouTube Music or almost any other music app on Windows. Its lyrics write themselves onto your screen in time with
the music, faded into the background, then drift away.

![Lyrics beside the crosshair, in the album's colour with a strong glow](docs/images/lyrics.jpg)

*Both pictures on this page are mock-ups made in a web browser over a game screenshot, so the game will look a little different.*

**[Download the latest version](https://github.com/DanAsad/Lyric-Lock/releases/latest)**

- [Set up](#set-up)
- [Change the look](#change-the-look)
- [Which music works](#which-music-works)
- [If something doesn't work](#if-something-doesnt-work)
- [Privacy](#privacy)
- [Remove](#remove)
- [How it works](#how-it-works)
- [Build it yourself](#build-it-yourself)

## Set up

You need Windows 10 (version 2004 or later) or Windows 11, Deadlock and [Deadlock Mod Manager](https://deadlockmods.app).

There are two files because a Deadlock mod can't see what Windows is playing and can't start a program. `LyricLock-mod.zip` draws the lyrics.
`LyricLock-player.zip` holds Lyric Lock Player, which finds out what's playing and fetches them.

1. Download both files from the [latest release](https://github.com/DanAsad/Lyric-Lock/releases/latest).
2. In Deadlock Mod Manager, add `LyricLock-mod.zip` as a local mod and turn it on.
3. Open `LyricLock-player.zip`, double-click `LyricLock.exe` inside it and choose **Set up**. You only do this once, and can delete the zip afterwards.
4. Start Deadlock and play music.

After that there is nothing to run or close. The player opens with the game and closes with it. Between games a small part of it stays
running to notice when Deadlock starts, using about 8 MB of memory.

**If Windows warns you about the file:** it isn't signed, so Windows can't tell who made it. All the code is on this page if you'd rather check it or build it yourself.

**If it asks for .NET:** the player needs the .NET 10 **Desktop** Runtime and the **ASP.NET Core** Runtime, both x64. Get them from
[Microsoft](https://dotnet.microsoft.com/download/dotnet/10.0), or run these two commands in a terminal:

    winget install Microsoft.DotNet.DesktopRuntime.10
    winget install Microsoft.DotNet.AspNetCore.10

**To update,** download the new files, replace the mod in Deadlock Mod Manager, then open the new `LyricLock.exe` and choose **Update**. Your settings and saved lyrics are kept.

## Change the look

In a match, press **Esc** and choose **Lyric Lock**. A preview shows each change, and everything saves by itself.

![The Lyric Lock menu, open on its presets](docs/images/menu.png)

**Ctrl+Alt+L** hides or shows the lyrics at any time.

### Presets

| Preset | Look |
| --- | --- |
| Cinematic | The default. Written letter by letter, hovering in the background |
| Block Party | Bold album colour, bouncy words, lots of sparkle |
| Dream | Soft and slow, drifting close |
| Sing Along | Word by word, spread over each line |
| Poster | Loud capitals in even rows |
| One Word | A single word at a time |
| Quiet | Small and faint, for ranked games |
| Subtitles | One plain line, low on the screen |

### Options

| Page | What you can change |
| --- | --- |
| Text | Size, font, bold, capitals, letter spacing, visibility, solid letters |
| Colour | The album cover's colour, amber, white or your own; colour strength, glow, sparkles |
| Layout | Stack (big and small words), even rows, one line or one word; line width, size of the big words |
| Writing | Letter by letter or word by word. Each has its own style, movement, speed, order and timing |
| Animation | How lines leave and how long that takes, longest time on screen, hovering, swaying with the mouse |
| Position | Beside your aim, low centre, top centre or lower left; side, distance, height, 3D depth, turn |
| Song | Lyrics on or off, song title, sync for all songs and for the current one |

The writing styles are Fade, Rise, Wave, Pop, Drop, Slide, Flip, Spin and Focus.

## Which music works

- **Music apps:** Spotify, Apple Music, iTunes, TIDAL, Deezer, Amazon Music, Qobuz, Plexamp, Cider, foobar2000, MusicBee, Winamp, AIMP and Windows Media Player.
  They need to show up in Windows' own media controls (the pop-up with the song name when you change the volume). Some older ones need a plugin for that.
- **Browsers:** only if the tab names an album, as YouTube Music and Spotify's web player do, or if it's an automatic "Topic" channel on YouTube. Ordinary videos are ignored on purpose, so what you watch is never looked up.
- **Lyrics** come from [LRCLIB](https://lrclib.net), a free library that anyone can add to. If it has no synced lyrics for a song, nothing is shown.
  You can add missing ones there, and Lyric Lock checks again after three days.

## If something doesn't work

**No lyrics for any song**

1. Look for the Lyric Lock Player icon near the clock while Deadlock is open. It may be behind the small arrow. If it isn't there, open `LyricLock.exe` from the download again and choose **Update**.
2. Right-click the icon. The first two lines name the song it sees and what happened when it looked for lyrics. Check that **Show lyrics** is ticked.
3. Check that the mod is on in Deadlock Mod Manager, then restart Deadlock.

**No lyrics for one song**

Open `%LOCALAPPDATA%\LyricLock\log.txt`. It lists the last songs looked up, with one of these:

| The log says | What it means |
| --- | --- |
| `42 lines` | Lyrics were found |
| `no synced lyrics` | LRCLIB doesn't have them, or has them only for a version with a different length |
| `failed, will try again` | LRCLIB couldn't be reached. It keeps trying while the song plays |
| The song isn't there | The app didn't tell Windows what's playing, or it was treated as a video |

**Lyrics are early or late:** use **Sync, this song** on the Song page, or **Sync, all songs** if every song is off by the same amount.

**Still stuck?** [Open an issue](https://github.com/DanAsad/Lyric-Lock/issues) with the song, the music app and what you saw. If you paste the log, remember that it lists what you've been listening to.

### After a game update

Usually there is nothing to do. If the lyrics or the menu stop showing, check that the mod is still on, then look for a new version here.
The mod replaces one game file, `hud_screen_effects_low_health.xml`, so another mod that replaces the same file will clash with it.

### What it can't do

- Lyrics can't go behind walls, troopers or heroes. The game always draws its HUD on top of the world.
- They can't follow the camera either, because a HUD mod isn't told where you're looking. Swaying with the mouse is the closest thing.

## Privacy

- **What it reads:** while Deadlock is open, the player reads the song's title, artist, album, length, position and cover from Windows.
- **What it sends:** the title, artist, album and length go to [lrclib.net](https://lrclib.net) to find the lyrics. Answers are kept on your PC, so each song is normally asked for once.
- **The hidden page:** the mod loads [a small page](index.html) from GitHub, which passes the lyrics from the player to the game. GitHub can see that the page was opened, as with any website.
  Your songs and settings aren't sent to it. The page keeps your look settings in the game's own browser storage.
- **Your mouse:** for **Sway with the mouse**, the player reads how far your mouse moves, only while Deadlock is the window in front and lyrics are playing. It never reads clicks or keys, and nothing is stored or sent online.
  Set the option to 0% and the mouse isn't read at all.
- **The log:** `log.txt` keeps up to 200 lines about songs it looked up. It is never sent anywhere.
- **Other programs:** the player only accepts connections from your own PC, and refuses web pages other than its own.

Lyric Lock only draws on the HUD. It doesn't inject code, read the game's memory, press keys for you or use any information about the match.
It isn't made or approved by Valve, so, as with any mod, you use it at your own risk.

## Remove

1. Open `LyricLock.exe`, from the download or from `%LOCALAPPDATA%\LyricLock`, and choose **Remove**. This deletes the player, its start-with-Windows entry, its settings, its log and its saved lyrics from `%LOCALAPPDATA%\LyricLock`.
2. Turn off or delete the mod in Deadlock Mod Manager.

## How it works

```mermaid
flowchart LR
    A[Your music app] -->|song and position| B[Lyric Lock Player]
    C[lrclib.net] -->|timed lyrics| B
    B -->|on your PC only| D[Hidden web page in the game]
    D -->|its title| E[The mod, on your HUD]
```

1. **The player** (`helper/`, C#) asks Windows what's playing, finds the lyrics and offers the current state at `127.0.0.1:38917`.
2. **The hidden page** (`index.html`) is a nearly invisible, 2-pixel web page inside the game. It reads the player's state, works out which line is due and puts it in the page's title.
   Deadlock mods can't make web requests, but they can see a web page's title change.
3. **The mod** (`mod/`, Panorama) reads that title and draws the line. It moves every letter itself, frame by frame.

[docs/NOTES.md](docs/NOTES.md) lists what we learned about Panorama along the way, which may help if you're making your own HUD mod.

### Files

| Path | What it is |
| --- | --- |
| `mod/` | The Deadlock mod. All options and presets are in `dl_options.js`; fixed style values are at the top of each `.css` |
| `helper/` | Lyric Lock Player |
| `index.html` | The hidden page, published with GitHub Pages at the address in `config.json` |
| `config.json` | The page's address and the player's port |
| `tests/` | Tests for all three parts |
| `tools/` | Scripts that pack the mod and draw the icon |
| `build.ps1`, `package.ps1` | Build the mod, or everything |

## Build it yourself

You need Windows, the .NET 10 SDK, [Reduced CSDK 13](https://deadlockmodding.pages.dev) and Steam running. Node.js 22 or later is needed for most of the tests.
[Source2Viewer-CLI](https://github.com/ValveResourceFormat/ValveResourceFormat/releases) is optional and checks the finished mod.

    .\package.ps1

This writes the two downloads, `LyricLock-mod.zip` and `LyricLock-player.zip`, to `release\`, along with a plain `LyricLock.exe` for the tests. It never touches the game's folder. If your tools aren't in `D:\Tools`, change the paths at the top of `build.ps1`.

If you fork this, publish `index.html` on your own GitHub Pages and put its address in `config.json`. The port is in both `config.json` and `index.html`.

Tests:

    node --test tests/panorama.test.js                      the mod, against a stand-in for the game
    dotnet run --project tests/helper                       lyrics, titles, timing, settings, set-up
    node tests/chain.e2e.js release/LyricLock.exe           player and page together, in a real browser
    node tests/lifecycle.e2e.js release/LyricLock.exe       opens and closes with the game

### When Valve changes the game

1. Extract `panorama/layout/hud_screen_effects_low_health.xml` from `game/citadel/pak01_dir.vpk` and compare it with the copy in `mod/panorama/layout/`.
   Copy over anything Valve changed and keep the `dl_` lines.
2. Add `-condebug` to the launch options, play a song and look for `[DLLyrics]` in `game/citadel/console.log`. Those lines say which step failed.
   The panels the mod needs are `HudCore`, `gameplay_hud` and `EscapeMenu`.
3. Run `package.ps1` and add the new zip in Deadlock Mod Manager.

A **Steam** update can matter too. Deadlock's built-in browser is Chrome 126. From version 142, Chrome asks permission before a web page may reach a program on your PC,
and nobody can answer that inside the game. If `console.log` says "no player" for every song while the player is running, that is the likely cause.

## Credits

- Lyrics from [LRCLIB](https://lrclib.net).
- The look was inspired by the Minecraft mod *Show the Lyrics*. None of its code is used.
- Built with the community's Reduced CSDK and [Source 2 Viewer](https://github.com/ValveResourceFormat/ValveResourceFormat).

## Licence

[MIT](LICENSE): use, change and share the code as you like, as long as you keep the copyright notice.
That covers Lyric Lock's own code, not anything of Valve's, such as the game scenery in the pictures and the game layout file the mod extends.

Deadlock, Steam and Valve are trademarks of Valve Corporation. Lyrics belong to their owners and aren't included in this project.
