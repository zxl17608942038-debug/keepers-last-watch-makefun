# The Keeper's Last Watch

[![make.fun bounty](https://make.fun/badge/best-escape-room-game-20261221-1600.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)
[![rank](https://make.fun/badge/best-escape-room-game-20261221-1600/zxl17608942038-debug/keepers-last-watch-makefun/rank.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)
[![reward](https://make.fun/badge/best-escape-room-game-20261221-1600/zxl17608942038-debug/keepers-last-watch-makefun/reward.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)

An original one-room escape game built for the
[make.fun bounty](https://make.fun/bounty/best-escape-room-game-20261221-1600).
The storm has locked you in a lighthouse keeper's cottage for the night.
The door wears three locks — brass, iron, and a chained padlock — and every
clue is hidden in plain sight: the grandfather clock stopped at 11:47, three
tide heights circled in red pencil, and writing on the chimney breast that
only lamplight reveals.

## How to play

- **Click** objects to examine and use them (hover shows a label), or cycle
  hotspots with **Tab / arrow keys** and press **Enter**. Number keys
  **1–5** select inventory items; **H** gives a contextual hint, **R**
  restarts, **M** mutes the synthesised rain, fire and lock sounds.
- **The chain of locks:** the stopped clock's hour opens the desk drawer's
  keypad (brass key + matches inside); matches light the oil lamp, whose
  light reveals the sea's order — moon · star · wave — for the three dials
  of the wall safe behind the painting (the iron key); the tide chart's
  circled heights set the chain padlock's wheels. The keeper's log on the
  desk ties the clues together, and Biscuit the cat guards a lucky coin.
- Open all three locks, click the door, and greet the dawn. Your time,
  hints used and grade (S/A/B/C) are shown at the end.

## Run it

Plain static files, no build step, no network. Serve `game/` any way, e.g.:

```sh
node serve.ts        # then open http://localhost:8080
```

| File | Job |
| --- | --- |
| `game/index.html` | Page frame |
| `game/style.css` | Page styling |
| `game/src/main.js` | The whole game: hand-drawn canvas room, puzzle chain, inventory, keypad/dial/wheel overlays, synthesised audio, screenshot states (`?shot=title\|play\|keypad\|win`) |
| `main.ts` | Hand-in: copies `game/` + `screenshots/`, writes `dossier.json` |
| `vendor/makefun-game.ts` | The make.fun kit library, unchanged |

Verify the hand-in locally: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`

Licensed under the MIT License (see `LICENSE`).
