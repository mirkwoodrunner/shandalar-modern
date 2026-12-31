// src/session/testDecks.js
// Sets of cards for the owner to try by hand, offered in the sandbox. Whoever changes how cards work writes one here,
// and takes it out again once the cards have been checked.
//
// Each has: id, name, `check` (what to look for, one line each), `deck` and `opponent` (deck ids), `hand` (what the
// player starts with), and `foeHand` if the opponent gets cards too. Moxes are in the hands so that nobody waits for land.
// The opponent is the goblins, who have no counterspells and nothing that removes a creature or an enchantment.

export const TEST_DECKS = [];
