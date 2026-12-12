# Wick & Stone

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/1touhou/best-maze-game/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/1touhou/best-maze-game/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

A lantern maze game in the sunken halls. You are the keeper: your flame
lights only the stone around you, and the chart in the sidebar fills in
wherever the light has been. Brass keys hide in the dead ends — gather
them all, then open the chained coral exit gate before your lantern oil
runs dry.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any
static server). No build step, no network, no dependencies.

- **Move** — WASD / arrow keys (hold to keep walking), click a charted
  tile to pathfind there, or swipe on touch screens.
- **Space** — spend a compass charge: the needle pings toward the
  nearest key, or the exit gate once every key is found.
- **C** — chalk a junction so a wrong turn stays known (press again to
  rub it out). Chalk also shows on the chart.
- **P / Esc** pause, **M** mute, **R** retry the level, **Enter** confirm.

## What makes a run

- **Timed and counted** — every run tracks time (mishaps add seconds),
  steps, and score; best times, steps, and stars per level are kept in
  `localStorage`.
- **Harder for a reason** — each level is a bigger, less-braided maze
  with more keys to gather, faster-draining oil, and new hazards:
  cracked trap tiles (+5s) from level 2, brass shortcut doors that only
  a spare key opens, and wisp sentries from level 3 that drift toward
  your light (+8s and spilled oil on contact).
- **Tools change the route** — compass pings, chalk marks, oil flasks
  that widen the lantern's radius, ember gems in far dead ends, and
  shortcut doors that turn a long walk home into a gamble.
- **Seeded mazes** — `?seed=ember&level=4` deals a reproducible maze;
  `?auto=1` lets the attract-mode keeper play it himself.

## Source layout

- `game/src/maze-gen.js` — carves and stocks each level's maze
- `game/src/state.js` — the run: movement, oil, wisps, scoring, saving
- `game/src/render.js` — the halls, keeper, gate, sidebar, and screens
- `game/src/minimap.js` — the keeper's chart that fills as you explore
- `game/src/input.js` — keyboard, mouse, and swipe intents
- `game/src/audio.js` — all sound synthesized with WebAudio oscillators
- `game/src/rng.js` — deterministic seeded randomness
- `game/src/main.js` — boot, screen routing, and the frame loop

MIT licensed; see `LICENSE`.
