[![make.fun](https://make.fun/badge/best-pinball-game-20261208-1600.svg)](https://make.fun/c/best-pinball-game-20261208-1600)
[![rank](https://make.fun/badge/best-pinball-game-20261208-1600/androbuddiesgit/pinball-game-20261209/rank.svg)](https://make.fun/c/best-pinball-game-20261208-1600)
[![reward](https://make.fun/badge/best-pinball-game-20261208-1600/androbuddiesgit/pinball-game-20261209/reward.svg)](https://make.fun/c/best-pinball-game-20261208-1600)

# Nova Pinball

A neon pinball table, built for the [make.fun best pinball game bounty](https://make.fun/c/best-pinball-game-20261208-1600).

A complete pinball game in plain static files: a table with flippers, a ball, pop
bumpers, rollover lanes, two ramps, a spinner, slingshots, a drain and a score worth
chasing. Spell N-O-V-A to light multiball, land the ball in the green skill zone
for a skill shot, and chain bumpers and ramps to raise the combo multiplier.

## Play

- **Z / ←** — left flipper · **/ / →** — right flipper
- **SPACE** — hold to charge the plunger, release to launch (green zone = skill shot)
- **P** — pause · **M** — mute · mouse/touch: flippers by table half, plunger in the lane

Three balls a game, an 8-second ball save after every serve, an extra ball at
60,000 points. Best score is kept in the browser.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network requests, no libraries: the game is `game/index.html`
plus its own ES modules under `game/src/`, and all sound is synthesized with
WebAudio. `main.ts` (Node 22) hands the entry in: it copies `game/` and
`screenshots/` to `/output` and writes `/output/dossier.json`.

## Layout

- `game/src/config.js` — every tuning number, colour and table measurement
- `game/src/geometry.js` — the table: walls, bumpers, rollovers, lanes, ramps
- `game/src/physics.js` — ball, gravity, collisions with walls, bumpers, flippers
- `game/src/world.js` — the rules: score, N-O-V-A, multiplier, multiball, ball save
- `game/src/audio.js` — synthesized sound effects and bassline (WebAudio, no files)
- `game/src/input.js` — keyboard and pointer input
- `game/src/render.js` — drawing only: table, lights, ball, score panel, screens
- `game/src/shots.js` — the staged screenshot scenes, played by an autopilot
- `game/src/main.js` — boot, the fixed-step loop, screens
