# Wormhole Heights: roadmap

Kept by the Director and updated after every task. Last updated 2026-12-09.

Published state: round 4 (German and street entertainers) pushed on 2026-12-10 on top of `f5b90e6`; see the round 4 entry for the hash and CI result.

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

Round 1, game feel (published 2026-12-09 as `9bfb355`; CI green, live site serves the new build):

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

Round 2 (published 2026-12-09 as `ce2c0d5` on the owner's yes):

5. House and garage lab: more detail inside and out, and a pool in the back garden. Game's own design. **Built by WorldBuilder:** raised deck pool (7 x 3.2 m, wade in waist deep, diving board, loungers, glowing water at night), fuller kid's, parents' and professor's rooms, more garage lab kit. Director's check: typecheck, 951 of 951 unit tests, build.
6. Cat World, a fourth pocket world for the owner's friend Francie. **Built by WorldBuilder:** 25 m cat tree climbed by a spiral of pads, scratching posts, walk-in boxes, pond-sized bowls, yarn balls, cat-ear hill, window-sill plateau; reached from the destination wheel and a fourth driveway gate.
7. Cats in Cat World. **Built by GameplayDev:** 3 big cats (about 7 m tall, solid, turn to look), 6 medium, 4 small roaming, and 4 rideable small cats on the mat by the arrival (E to ride, Space jumps about 2 m, two seats).
8. Climbing. **Built by GameplayDev:** walk into a wall to grab it; W/S/A/D climb (2 m/s), Space jumps off, C lets go, mantle onto roofs and ledges; works on buildings, tree trunks and vehicles, with a climb pose for both heroes. Director's check: typecheck, 968 of 968 unit tests, build; the parked-car browser test was rewritten because heroes now climb cars (it still fails if a hero ends up inside one).
9. Portal gun shots and portals in electric green. **Built by ArtDirector:** green swirl (lime and emerald ends) with crackling arcs and bolts, green shot with lightning forks, green muzzle and impact.
10. New look for the title screen, player select and HUD. **Built by ArtDirector:** chunky ink-outlined panels with offset shadows, Luckiest Guy display font (Apache 2.0, served from `public/fonts`), electric green with pink and yellow, a new Wormhole Heights logo, heavier icons, cream speech captions.
11. Cars that look like real cars. **Built by ArtDirector:** the parked block cars in 7 body styles with raked glass, roof, pillars, bumpers, grille, lamps, mirrors, door seams and wheel arches. Benches, bins, lamp posts, hydrants and home furniture were not redone (street block budget is full).

Round 2 checks: QA Agent ran the full browser suite (24 of 25, the one failure a timeout that passed alone) and played every feature without a blocking bug. Reviewer found no crashes. GameplayDev fixed, in one fix round: Cat World memory growing without limit, a big cat sitting down trapping a hero inside it, dying mid-climb replaying the climb, sideways climbing stuck where something stands in front of a wall, a weak parked-car browser test, and HUD text cut off at 900x600. After the fixes the Director checked: typecheck, 971 of 971 unit tests, build (the font resolves under the GitHub Pages path), full browser suite 25 of 25.

Then one QA pass and one Reviewer pass for the whole round, one fix round, and a summary to the owner.

Round 3, the city (published 2026-12-09 as `5c47c45`; budget capped by the owner at 50 dollars for the whole round):

12. A big-city district joined onto the town map, with a river and a canal, bridges, dense avenues of towers and walk-ups, a bright central square with billboards, a giant screen, a stage and street-entertainer spots, reused diners and cafes, lit at night; draw reach lowered if needed to hold the frame rate. **Built by WorldBuilder** (14.3k blocks east of the town, x 280-525): river with stone steps down on both banks, canal, a road bridge on Hollow Lane, 5 avenues of generated towers, walk-ups, offices and spires, 8 borrowed walk-in shops, the lit square at (400, 20); traffic drives there. QA and Reviewer passed it; the fix round added steps into the water, trimmed the crag mesh, moved city street data out of the traffic sim, and fixed a stray window slab. Director's check: typecheck, 979 of 979 unit tests (with a longer timeout while the machine was overloaded), build. Street entertainers do not perform yet (spots are marked). Full browser suite 25 of 25 once the machine was quiet (the Start over case had timed out only under load 60 to 90).

Round 4 (requested 2026-12-09):

13. UI pass 2: no orange anywhere in the UI, every icon redrawn as a filled cartoon object instead of a thin symbol. **Published as `f5b90e6`, built by ArtDirector:** Bram blue `#3fa9ff`, Pip pink `#ff5fb8`, linked pair and Dialler lime, title sky ends in magenta, 91 filled inked icons, Bram and Pip portraits, bigger wheel icons. Director's check: typecheck, 979 of 979 unit tests, build, before and after screenshots, full browser suite 25 of 25. QA and Reviewer have not looked at it yet; they do so in round 4's pass.
14. German as a second language for all text, chosen on the title screen and remembered. GameplayDev wires it (string table, language picker), then Writer translates. **14a done by GameplayDev (not committed):** `src/i18n` with `t()`, English fallback, 412 keys (about 2,140 words), language saved under its own key (survives Start over), first visit follows the browser language, English/Deutsch buttons on the title, missions keyed by id with old saves mapped. Director's check: typecheck, 986 unit tests (1 skipped guard), build, screenshots; the display font has all German letters. **14b done by GameplayDev:** 177 painted bunker signs moved into the table (589 keys, about 2,840 words); switching language reloads the page (about 1.7 s); sign fonts are capitals only, so umlauts paint as AE/OE/UE. **14c done by Writer:** all 589 German lines in `src/i18n/de.ts`, completeness guard on. Director's check: typecheck, 989 of 989 unit tests, build. A native speaker has not checked the new German puns.
15. Street entertainers performing on the city square's marked spots (left over from round 3). **Built by GameplayDev (not committed):** 8 acts (three-piece band on the stage, juggler, drummer, dancer, living statue, mime, fiddler, caricaturist) with primitive props, performing 0.30 to 0.92 of the day (band until 0.04), packing up onto a case at night; knocked-down performers walk back; 3 to 4 watching places per act where passers-by stop and clap; city pavements added to the walk graph with 24 walkers (the city had no pedestrians before); 16 lines in English and German. Cost on the square: step 0.42 to 0.55 ms, render about +0.6 ms, frame still at vsync. Director's check: typecheck, 997 of 997 unit tests, build, day and night screenshots. QA and Reviewer passes for all of round 4 started 2026-12-10 (UI pass 2, German, entertainers), one fix round, publish.

Throughout: more objects and detail where it is cheap to add.

## Waiting on the owner

- House: the owner wants the house and garage to match a house from an existing TV show and sent reference images. The Director will not build a replica and has left the originality rule in `CLAUDE.md` unchanged; offered instead: richer house and garage lab in the game's own design, plus the pool, with rooms and features the owner asks for in plain words. Needs the owner's answer before task 4.
- Portals: Reviewer flagged the new electric-green portals and green logo as moving the game closer to the TV show it already resembles. The owner asked for green; whether to keep it is the owner's call.
- Hero and game names: the owner asked to rename the heroes Rick and Morty, or Mick and Forty, and the game after them, with the show's title lettering. The Director keeps Bram and Pip and Wormhole Heights (the heroes were already renamed away from Mick and Forty in `92210d4`) and asked the owner for other original names if they want a change.
- Team (decided by the owner on 2026-12-09): the Director now runs on Opus; WorldBuilder (`src/world`), ArtDirector (`src/render`, `src/ui`), Writer (story and lines) and Scout (quick code lookups) joined GameplayDev, QA Agent and Reviewer, all on Opus, Sonnet or Haiku at medium effort. Still one writer at a time. From round 2 on the Director batches: one brief per round, one check at the end.
- Reviewer's note on the game as it already stands (not this round's changes): the core setup (an old inventor and a kid, a portal gun, a garage lab, pocket dimensions, a saucer) is close to one existing TV show, and the academy with brooms and a ring race is close to an existing book and film series. The owner decides whether to move either further away.
- The game is public: every push to `main` publishes it at the GitHub Pages address in `README.md`. The owner believes it is private. Their decision whether to make the repository private or turn the public site off.

## Known problems

- Broom: one number (`climb` in `src/sim/vehicles.ts`) sets both how fast it climbs and how fast it sinks or dives. Making only the climb faster needs a separate sink speed.
- Broom: no unit test pins the sink speed. `tests/sim/vehicles.test.ts` only checks that it sinks faster than 12 m/s, so a change to it would pass unnoticed.
- Build: the main bundle is over 900 kB after minification, and Vite warns about it on every build.
- Climbing: on sloped roofs the hero stands on the roof's collision box, so can float above a low eave. Big cats cannot be climbed. A big cat beside a hero may stay lying down until the hero moves away.
- Benches, bins, lamp posts, hydrants and home furniture were not redone in round 2 (the street block budget is full).
- First person in a car: looking down fills the view with the car's roof (the eye sits above it); looking level is fine.
- First person: no weapon is drawn in hand.
- Run-over: robots, slugs and gumdrop aliens tumble whole, without a limp pose.
- Night lights: signs, lamp heads and parked cars' lamps glow by day too; no new lamps in the park, on the lake shore or at the academy; tail lights do not brighten under braking.
- Candy Wasteland: the "Door: Back to Wormhole Heights" label is partly hidden behind the welcome banner.
- Bunker signs use capitals-only block lettering, so German umlauts are painted as AE, OE, UE.
- Switching language on the title reloads the page (about 1.7 s on this machine).
- Story: the prologue in `src/sim/story.ts` is a placeholder until the real script arrives.

## Not verified

- Round 4: the fixes were not replayed by QA or reread by Reviewer. The German jokes have not been checked by a native speaker. A connected gamepad was not tried with the new icons or in German. The stage snap-back was tested by unit tests, not played with a car or gun. Thistlewick Academy and Cat World stay English on the wheel, as names.

- Round 2: the fixes were not played again by QA or reread by Reviewer. The pool and Cat World were walked, but object placement was only judged from screenshots. Climbing near the map edge was not tried. The HUD was checked at 1280x800 and 900x600 only; at phone width the minimap overlaps the player card.
- Round 1 fixes: the walker popping back onto its route and the missing lights under flyers were checked by reading the code and by the test suites, not by playing them.
- First person: the gamepad toggle (D-pad right) has not been tried on a real gamepad.
- Run-over: the glorp, the saucer and the lorries have not been played (car, hoverboard and broom have). Nobody was thrown into a tall wall or off a ledge. That animals are untouched was read in the code, not played.
- Knocked props: a hydrant was never found to drive into (lamp-like poles and buildings do stop the car).
- Night lights: the dusk and dawn fade was checked by numbers, not by eye.
- Reviewer has not reviewed `92210d4` as a whole, including whether the academy and the ring race are far enough from existing franchises.
- QA Agent's play-test of the broom in the running game never reported back. The browser tests it ran on the changed code finished with status "passed", but that code has since been undone, and the browser tests have not been run again on the current state.
