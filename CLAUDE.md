# Wormhole Heights

Original 3D cartoon sandbox (TypeScript, three.js, Vite). Deploys to GitHub Pages from `main` via `.github/workflows/ci.yml`.
Everything in it is original: no characters, places, art or audio from existing shows or games.

## Commands
- `npm run typecheck`, `npm test` (Vitest), `npm run build`
- `npm run e2e`: Playwright against a dev server on port 5191, using the installed Chrome.

## Layout
- `src/world/`: the world is data, a list of axis-aligned blocks that is both drawn and collided with.
- `src/sim/`: pure game logic, no three.js; unit tests in `tests/` mirror it.
- `src/render/`, `src/ui/`, `src/game.ts` need WebGL or the DOM: cover them with `e2e/`.
- `window.__wh` is a read-only peek at the simulation for browser tests.
