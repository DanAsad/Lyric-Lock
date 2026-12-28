# Notes on Deadlock's HUD

What we learned while making Lyric Lock, checked in December 2026 against Deadlock build 6965. Valve can change any of it.
Where something is a guess from what we saw, it says so.

## Getting data in

- `AsyncWebRequest` isn't in the client, so a script can't make web requests. `CitadelHTMLPanel` is there, and so are `SetURL` and the `HTMLTitle` event.
  A page in such a panel can fetch data and hand it over in its title.
- An `https` page in that panel can fetch from `http://127.0.0.1`. The game's browser is Chrome 126. Chrome 142 and later ask the user first, so a Steam update could break this.
- To send something back, the mod changes the part of the page's address after `#`. That doesn't reload the page.
- Titles set quickly one after another can be merged, so lyric titles are kept 60 ms apart.
- The page's `localStorage` is kept between games, so it's a good place for settings.

## Panels and styles

- A panel only gets a stylesheet if it is created while its parents are under the layout that includes it. It keeps the style after `SetParent`.
  So we create every panel up front, then move it.
- A panel that is fading, blurred or partly see-through is cut to its own box. Glows need padding inside every such box.
- The HUD is hidden while the Escape menu is open, so the options menu has its own preview.
- The HUD is rebuilt on map load and reconnect. Check `IsValid()` before using a panel you kept.

## Text and movement

- **A panel at `opacity: 0` is skipped.** It isn't placed, and its transitions don't run. Waiting letters are at 0.01, in a colour that is all but clear.
- **Fully clear text** (alpha `00`) seemed to be left where it was in an earlier line. With alpha `01`, plus a 0.1px change to its margin when its turn comes, it is placed again. The cause is a guess.
- **Transitions** between a "waiting" and a "shown" class gave no visible movement. It looks as if the game times the change by the class being left. The script sets position, opacity and blur every frame instead.
- **`visibility: collapse`** is risky for reused panels. Some that came out of it had no place, or an old one. Spare letters are now empty instead, and spare rows take no room.
- **Fading the panel round a line** wasn't visible in the game, so each letter fades itself.
- **Glows** have to wait until the word's last letter is written. Shown earlier, they give the word away and look like a smudge.
- **Letters** are one label each. Text with joined letters, two-part accents or emoji moves as whole words.

## What a HUD mod can't do

- **Go behind objects or characters.** The game has real in-world panels (`point_clientui_world_panel`), but maps place them, and a UI mod can't add or move one.
- **Know where the camera is looking.** We tried reading the player's own minimap marker. It stayed at 0 degrees.
- **Read the mouse.** We found no call for it, so the player reads raw mouse movement and streams it from `/v1/mouse`. The page passes on the running total in its title.
- **Start a program.** Deadlock Mod Manager can't either: it only takes the `.vpk` files out of an archive.

## Finding lyrics

- LRCLIB had synced lyrics for 33 of 34 popular songs we tried.
- Some apps report the song before its length, or never report a length. The player waits up to 3 seconds, then searches without one and takes the length most entries agree on.
