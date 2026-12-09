# Wormhole Heights: roadmap

Kept by the Director and updated after every task. Last updated 2026-12-09.

Published state: `main` at `92210d4`, in step with GitHub. Its CI run passed on 2026-12-08.

## Done

Published (each line is one commit on `main`):

- `06f84e2` (2026-12-07): first playable slice: garage lab, house, street, two switchable characters.
- `82ae052` (2026-12-07): full town, vehicles and the saucer, portal gun, items, weapons, missions, split-screen, audio.
- `743d0c9` (2026-12-08): ink-line art, denser town, rebuilt house, weapon wheel and new weapons, walk-in portals, story prologue, new score and UI.
- `0db3bb5` (2026-12-08): enterable town, the academy, Mick and Forty, portal destination wheel, new HUD and effects.
- `92210d4` (2026-12-08): ten-floor bunker with its lift, shadows, rebuilt house, bigger academy, drivable cars, new animals.

Team practice run (2026-12-08 to 2026-12-09), nothing published:

- Broom climb 16 to 18 m/s with one unit test, written by GameplayDev. The Director checked it (typecheck, 918 of 918 unit tests, build) and Reviewer found nothing blocking. The owner then asked for it to be undone, and it was: both files are back to `92210d4`, and typecheck and 917 of 917 unit tests pass again.
- This file was created.

## Next

Requested by the owner on 2026-12-09. Budget: the API limit is 200 dollars, to be used sparingly; short rounds, one QA pass and one Reviewer pass per round, one fix round at most before going back to the owner.

Round 1, game feel (published 2026-12-09 on the owner's "publish"):

1. First-person view that can be switched to and back, for shooting. **Built and played by QA.** V for player one, 6 for player two, D-pad right on a gamepad; works on foot and on every ride. Director's check: typecheck clean, 922 of 922 unit tests, build passes. No weapon is drawn in hand in first person.
2. Running over people and aliens (not animals) with any ridden ride: car, lorry, broom, hoverboard, glorp, saucer. **Built and played by QA.** Above 6 m/s the creature is thrown limp, tumbles, lies and gets up (townsfolk unhurt, 2.4 s down); hostile ones take damage that grows with speed. Seated creatures and broom riders on loops are not thrown. Director's check: typecheck clean, 927 of 927 unit tests, build passes.
3. Night lighting. **Built and played by QA.** One clock (`src/sim/daylight.ts`) turns everything on from dusk to dawn, about half the day: 57 more street lamps (254 light pools), porch and shop-front pools, 0.85 of windows lit, headlights and tail lights on traffic and ridden rides. Measured cost at midnight: at most 5% more than before. Director's check: typecheck clean, 931 of 931 unit tests, build passes, downtown midnight screenshot looked at.
4. Knocking over loose street objects with a ride. **Built and played by QA.** 202 props in 9 kinds (road signs, bins, parking meters, news boxes, cones, barriers, trolleys) fly off when a ridden ride hits them at 6 m/s or more; the ride drives on unharmed; they stay gone until reload. Director's check: typecheck clean, 934 of 934 unit tests, build passes.

Round 1 checks (2026-12-09): QA Agent ran the full browser suite (23 of 23) and played all four features at full quality without finding a break. Reviewer read the whole diff: no crashes, saves untouched, two medium and two low bugs plus weak tests. GameplayDev fixed all of them in one fix round, plus one older bug QA found:

- Academy walkers thrown off their route pop back onto it when they get up.
- Flying rides no longer carry headlight and tail-light sheets through the sky.
- A thrown townsperson's plan waits until they are up, so nobody snaps onto a bench in mid-air.
- Lite mode lights the nearest cars.
- A slow bump (under 6 m/s) is one shove with a 0.8 s cooldown: townsfolk unhurt, hostile creatures lose a little once.
- The three weak tests were tightened.

After the fixes the Director checked: typecheck clean, 935 of 935 unit tests, build passes, full browser suite 23 of 23. The fixes themselves were not played by QA or read again by Reviewer (one pass per round, to keep cost down).

Round 2, places close to home:

4. The heroes' house and garage: more detail, and a pool in the back garden (see "Waiting on the owner").
5. Cat World, a fourth pocket world, for the owner's friend Francie: everything cat-themed (cat trees and so on); huge, medium and small cats; only the small ones can be ridden, and they jump.

Round 3, the big one:

6. A metropolitan district with rivers, joined onto the town map (owner's choice): dense blocks, a flashy central square with billboards and street entertainers, restaurants and cafes reused from downtown, lit up at night. Comes with drawing less at once (shorter view range, culling) to hold the frame rate.

Throughout: more objects and detail where it is cheap to add.

## Waiting on the owner

- House: the owner wants the house and garage to match a house from an existing TV show and sent reference images. The Director will not build a replica and has left the originality rule in `CLAUDE.md` unchanged; offered instead: richer house and garage lab in the game's own design, plus the pool, with rooms and features the owner asks for in plain words. Needs the owner's answer before task 4.
- Team (decided by the owner on 2026-12-09): the Director now runs on Opus; WorldBuilder (`src/world`), ArtDirector (`src/render`, `src/ui`), Writer (story and lines) and Scout (quick code lookups) joined GameplayDev, QA Agent and Reviewer, all on Opus, Sonnet or Haiku at medium effort. Still one writer at a time. From round 2 on the Director batches: one brief per round, one check at the end.
- Reviewer's note on the game as it already stands (not this round's changes): the core setup (an old inventor and a kid, a portal gun, a garage lab, pocket dimensions, a saucer) is close to one existing TV show, and the academy with brooms and a ring race is close to an existing book and film series. The owner decides whether to move either further away.
- The game is public: every push to `main` publishes it at the GitHub Pages address in `README.md`. The owner believes it is private. Their decision whether to make the repository private or turn the public site off.

## Known problems

- Broom: one number (`climb` in `src/sim/vehicles.ts`) sets both how fast it climbs and how fast it sinks or dives. Making only the climb faster needs a separate sink speed.
- Broom: no unit test pins the sink speed. `tests/sim/vehicles.test.ts` only checks that it sinks faster than 12 m/s, so a change to it would pass unnoticed.
- Build: the main bundle is over 900 kB after minification, and Vite warns about it on every build.
- First person in a car: looking down fills the view with the car's roof (the eye sits above it); looking level is fine.
- First person: no weapon is drawn in hand.
- Run-over: robots, slugs and gumdrop aliens tumble whole, without a limp pose.
- Night lights: signs, lamp heads and parked cars' lamps glow by day too; no new lamps in the park, on the lake shore or at the academy; tail lights do not brighten under braking.
- Candy Wasteland: the "Door: Back to Wormhole Heights" label is partly hidden behind the welcome banner.
- Story: the prologue in `src/sim/story.ts` is a placeholder until the real script arrives.

## Not verified

- Round 1 fixes: the walker popping back onto its route and the missing lights under flyers were checked by reading the code and by the test suites, not by playing them.
- First person: the gamepad toggle (D-pad right) has not been tried on a real gamepad.
- Run-over: the glorp, the saucer and the lorries have not been played (car, hoverboard and broom have). Nobody was thrown into a tall wall or off a ledge. That animals are untouched was read in the code, not played.
- Knocked props: a hydrant was never found to drive into (lamp-like poles and buildings do stop the car).
- Night lights: the dusk and dawn fade was checked by numbers, not by eye.
- The live site has not been opened and checked since `92210d4` was pushed. Only the CI run was confirmed green.
- Reviewer has not reviewed `92210d4` as a whole, including whether the academy and the ring race are far enough from existing franchises.
- QA Agent's play-test of the broom in the running game never reported back. The browser tests it ran on the changed code finished with status "passed", but that code has since been undone, and the browser tests have not been run again on the current state.
