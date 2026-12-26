# Updates from inside the game (Godot)

The Godot game updates itself from the repo's GitHub Releases, on the Steam Deck and on Windows. The design comes from
Golem Factory (`docs/updates-design.md` there).

## Install once

**Steam Deck**
1. In Desktop Mode, download `ShandalarModern-<version>-linux.zip` from the repo's Releases page.
2. Extract it and move the `ShandalarModern` folder to where it should stay, such as `~/Games/ShandalarModern`.
3. In Steam, choose Games, Add a Non-Steam Game, and pick `ShandalarModern.x86_64` in that folder.

**Windows**
1. Download `ShandalarModern-<version>-windows.zip` and extract it anywhere outside `Program Files`.
2. Open `ShandalarModern.exe`. Windows may warn about an unknown publisher the first time.

A build from before 0.4.0 can't update itself, so it has to be replaced once. The campaign is not in the game's folder
and stays.

## Update

The start screen shows the version in the bottom right corner. It turns green when there is a newer one, and Updates in the
menu becomes "Update to" that version. Choose that, click the corner, or press Y on a gamepad or U on a keyboard. Then choose Update. Then quit and start the game again. The same page can check at any
time, stop checking at the start, and go back to the version before.

## Make a release

| Step | Command or action |
|---|---|
| 1. Build and sign | `npm run godot:release -- 0.4.1` |
| 2. Try it | Run the build in `godot/build/windows` or `godot/build/deck` |
| 3. Commit and push | `godot/project.godot` now has the new version |
| 4. Publish | `npm run godot:release -- publish 0.4.1` |

Only step 4 puts anything online. It makes a draft, uploads everything, checks that it is complete, and only then makes it
public. It refuses if `godot`, `src` or `scripts` have uncommitted changes, or if the commit isn't pushed, so the tag always has the
source of what was published.

**Licenses.** The export puts a `licenses` folder into the build, with the license of the game, Godot, the fonts and every library.
It goes by the build's own list of libraries, and stops if one has no license (`scripts/godot-licenses.mjs`). Version 0.4.0
was published without this folder.

**The key.** The list of files in a release is signed with `~/.shandalar-modern/release-key.pem`, which exists only on the
computer that makes releases. The game has the public half in `godot/Core/Updates/ReleaseKey.cs` and refuses anything else.
Back the key up. If it is lost, everybody has to install again. Never commit it.

## How it works

- A release has a list of files for each system (`manifest-linux.json`, `manifest-windows.json`) with sizes and
  checksums, a signature for each list, both zips, and every file that no earlier release has. A normal change uploads and
  downloads about 10 MB, not the whole 235 MB.
- The game reads the newest list, checks its signature, and compares it with its own folder. It downloads what differs into
  `update-staging/`, checks every file, and then swaps them all in. If anything fails, the folder is left or put back as it was.
- The replaced files are kept in `previous/` until the next update.
- **Nothing may be loaded after the swap.** Godot opens its pack again for each file it loads. With a new pack in
  place, a running game reads the wrong bytes: in a trial, the next duel crashed. So the update page can't be left while it
  downloads, and afterwards it only offers to quit. Never start an update from anywhere the player can go on playing.
- File names may only have letters, digits, dots, dashes and underscores. GitHub changes other signs, such as spaces, and the
  game would not find the file. The release tool refuses such a name.
- An older release must stay on GitHub, because newer lists point to files in it.
- The game contacts only GitHub, and sends nothing about the player. It never does so from the editor or in `--walk` checks.

| Part | Where |
|---|---|
| Rules: versions, list, signature, download, swap | `godot/Core/Updates/`, tested in `Core.Tests` |
| The corner and the page | `godot/Scripts/Updates/UpdatePanel.cs` |
| Release script and tool | `scripts/godot-release.mjs`, `tools/release/` |

## Try an update without publishing

A folder can stand in for GitHub. It holds one folder for each release, as `godot/build/release` does. The files must be signed with
the real key. Make the second version with `--last=<folder of the first>`, so that it only holds what is new:

```sh
npm run godot:release -- 0.4.1 --last=godot/build/release/v0.4.0
# in a folder with 0.4.0 unzipped, with the full path to the releases:
ShandalarModern.exe -- --releases=C:/path/to/godot/build/release --update=check --shots=C:/some/folder
```

It updates through the buttons and exits 0 or 1. Started again with `--update=check --previous`, it goes back.
