# Playing the Godot game with a gamepad

The names are those on the Steam Deck. While the gamepad is in use, the screen shows the button for each action. The mouse,
the trackpads, the touchscreen and the keyboard keep working, and the signs go away when you use one of those.

**Steam Deck:** if the buttons do nothing or act like a mouse, Steam is translating them. In the game's controller settings in
Steam, choose the Gamepad template.

## In a duel

| Button | What it does |
|---|---|
| D-pad or left stick | Move to the next card in that direction. Hold to keep going |
| A | Play or use the card, choose the target, or pick an attacker, a blocker or a discard. On a graveyard, look through it |
| B | Cancel what you started |
| X | The large button: Attack, End turn, Pass, Confirm blocks |
| Y | The small button above it, such as End turn, Attack with all or Mulligan |
| L1, R1 | Go to the previous or next card you can use, or the next target |
| Menu button | The settings, and giving up the duel |
| View button | The duel log. Up and down scroll it |

- To block, press A on your creature, then A on the attacker.
- For a spell with X, left and right change the number and A casts it.
- A target choice starts on something of the opponent's. You come last.

## On the map

| Button | What it does |
|---|---|
| Left stick or D-pad | Walk |
| Right stick up and down, or R2 and L2 | Zoom |
| A | Enter the place you stand on |
| X | Your deck |
| R1 | World Magics and relics |
| Y | Go to the nearest attack |
| Menu button | The menu |
| View button | The chronicle. Up and down scroll it, and the same button closes it |

## In the deck window

| Button | What it does |
|---|---|
| A | Move the card between the deck and the collection, or switch a color on or off |
| Y | Letters to search with. B closes them |
| X | Sort by cost, name or type |
| L1, R1 | Show the deck, the collection or both |
| B | Close the window |

The window where you sell cards has the same search, without L1 and R1.

## In menus and windows

The D-pad or left stick moves, A chooses, and B goes back where that costs nothing. B never quits the game or withdraws from
a fight. Y on the start screen opens the updates.

## In the code

- `godot/Scripts/Pad/Pad.cs`: the button assignments, and whether the gamepad was used last
- `godot/Scripts/Pad/PadBadge.cs`, `PadHints.cs`, `PadCursor.cs`: what is shown on the screen
- `godot/Scripts/Duel/PlayerInput.Pad.cs`: duels
- `godot/Scripts/Pad/PadCheck.cs`, `PadTour.cs`: the checks behind `--autoplay=pad` and `--tour`
