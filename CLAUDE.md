# Wormhole Heights

Original 3D cartoon sandbox (TypeScript, three.js, Vite). Deploys to GitHub Pages from `main` via `.github/workflows/ci.yml`.
Everything in it is original: no characters, places, art or audio from existing shows or games.

## Commands
- `npm run typecheck`, `npm test` (Vitest), `npm run build`
- `npm run e2e`: Playwright against a dev server on port 5191 (`E2E_PORT=5200 npm run e2e` for another), using the installed Chrome.
- `node scripts/shot.mjs --help`: screenshots. `node scripts/shot.mjs "show=npc&kind=wizard" /abs/out.png` renders one model or block set from `preview.html`; `node scripts/shot.mjs --game "" /abs/out.png --eval "__wh.warp(0,-60,0.3,60)"` shoots the real game at full quality. It starts its own server and browser.

## Layout
- `src/world/`: the world is data, a list of axis-aligned blocks that is both drawn and collided with.
  - `terrain.ts` (ground height, the crag, `BOUNDS`), `kit.ts` (prefab helpers, `STREETS`, `Spot`), `town.ts` (`buildWorld` puts it all together: places, seats, stalls, shop `doors`, home `homes`).
  - `house.ts` (the heroes' house and garage lab), `homes.ts` (furnished suburban homes), `shops.ts` (downtown, 34 walk-in businesses), `streetlife.ts` (kerb furniture, parked cars, stalls), `castle.ts` (Thistlewick Academy, `CASTLE`), `dimensions.ts` (three pocket worlds).
  - Block flags: `ghost` (drawn, never collided), `inside` (interiors, drawn within 48 m), `detail` (outdoor clutter, drawn within 105 m). Anything that looks solid and stands where a player walks must collide.
- `src/sim/`: pure game logic, no three.js; unit tests in `tests/` mirror it. `life.ts` (pavement graph, townsfolk errands), `traffic.ts` (lanes and cars), `flight.ts` (broom flight paths), `npc.ts`, `combat.ts`, `portals.ts`, `vehicles.ts`, `story.ts`, `missions.ts`.
- `src/systems/`: self-running parts of the game behind one contract (`system.ts`: `GameCtx`, `System`, `Fx`, `Noise`): `life.ts` (townsfolk, pets, pigeons), `traffic.ts`, `wizards.ts` (walkers, broom flyers, the ring race). `game.ts` builds the ctx, calls `step` then empties `ctx.noises`, and calls `render` with the eye positions.
- `src/render/`, `src/ui/`, `src/game.ts` need WebGL or the DOM: cover them with `e2e/`. `render/fx.ts` is every explosion, impact and muzzle flash; `render/props.ts` builds and animates creatures, rides and traffic cars; `ui/icons.ts` holds the HUD's SVG icons.
- `window.__wh` is a peek at the simulation for browser tests (players, `warp`, `look`, `aimAt`, `fire`, `setDest`, `spawn`, `blasts`, `draw`, `doors`, `homes`, `parked`, `benches`, `solidAt`, ...).

## Notes
- The heroes are Mick (tall professor, `mick`) and Forty (small kid, `forty`). Player one: WASD, mouse, F/click fire, G second portal end, hold X weapon wheel, hold Z destination wheel (a tap steps), E ride, Tab swap, 2 toggles two players. Player two shares the keyboard (I J K L, U O turn, Enter fire, 0 and . for the wheels) or takes any standard gamepad.
- Everything is drawn through `src/render/ink.ts` (screen-space ink lines). Set `userData.noInk` on glowing or transparent effects.
- Without a graphics card (or with `?lite` in the address) the game draws at half size without ink, with fewer creatures, and lets the simulation catch up on slow frames; the browser tests rely on this. `?full` forces full quality.
- Draw budget at full quality: about 1.3 million triangles and 700 draw calls per pass (each view is drawn twice, colour and ink). `__wh.draw` reports the whole frame. The knobs are `REACH` and the shape tessellation in `render/worldMesh.ts`, and `NPC_DRAW` in `game.ts`. Call `worldMesh.cull(eye)` before drawing each view. The ink (normals) pass is drawn at shorter range through `ink.trim` (set in `game.ts`): ink is invisible that far off.
- A ride nobody is on is a solid block in the index (tag `ride`, `park`/`unpark` in `game.ts`); creatures push heroes apart with `separate` (`sim/npc.ts`); `keepIn` holds heroes and rides inside the town or the pocket world they are in. A dialled portal opens at most `DOOR_REACH` (6 m) ahead.
- Creatures come into the world only through `spawnNpc` in `game.ts` (also `ctx.spawnNpc`), are drawn with `animateNpc` from their `pose`, and blow up through `burstNpc` when they die: nothing just vanishes.
- Rides are data in `src/sim/vehicles.ts`; brooms stand at every `CASTLE.brooms` spot and one lies on the home lawn.
- Story mode lives in `src/sim/story.ts` (chapters of spoken lines and goals); the prologue there is a placeholder until the real script arrives.
- Weapons are data in `src/sim/inventory.ts`, their hand and shot models in `src/render/weapons.ts`, their pickup spots in `src/game.ts` (`weaponSpots`).
