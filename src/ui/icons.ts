/**
 * The interface's pictograms, drawn by hand on a 24 by 24 grid as plain path data: no image files. In the HUD every one is
 * drawn as a cartoon sticker, its lines heavier and an ink silhouette under it (iconPaths); the map canvas draws the bare shapes.
 *
 * Every icon is a list of parts, `mode:path`, joined by `|`:
 *   f  solid pieces (each subpath is drawn on its own, so overlapping pieces simply join up)
 *   x  one solid compound shape whose later subpaths cut holes in it
 *   g  like f, but in the glow colour: the lit, coloured part of the thing (CSS variable --glow, else the text colour)
 *   y  like x, in the glow colour
 *   d  like f, at a third of the strength (the buttons that are NOT meant on a gamepad glyph)
 *   s  a line in the text colour, h a line in the glow colour; a number after the letter is the line width
 * Weapons are side-on silhouettes with the muzzle to the right and match the hand models in render/weapons.ts.
 */

const n = (v: number): number => +v.toFixed(2);
const oval = (x: number, y: number, rx: number, ry: number): string => `M${n(x - rx)} ${y}a${rx} ${ry} 0 1 1 ${n(rx * 2)} 0a${rx} ${ry} 0 1 1 ${n(-rx * 2)} 0z`;
const circle = (x: number, y: number, r: number): string => oval(x, y, r, r);
/** A raked pistol grip hanging from (x, y). */
const grip = (x: number, y: number, len = 6.6): string => `M${x} ${y}h3.8l-1.1 ${len}a1 1 0 0 1-1 .8h-2.1a1 1 0 0 1-1-1.2z`;
/** A closed zigzag between two radii: cogs, stars, sparkles and bangs. */
function burst(x: number, y: number, points: number, r0: number, r1: number, flat = false, turn = -Math.PI / 2): string {
  let d = '';
  const steps = points * (flat ? 4 : 2);
  for (let i = 0; i < steps; i++) {
    const a = turn + ((i - (flat ? 0.5 : 0)) / steps) * Math.PI * 2;
    const r = (flat ? i % 4 < 2 : i % 2 === 0) ? r1 : r0;
    d += `${i ? 'L' : 'M'}${n(x + Math.cos(a) * r)} ${n(y + Math.sin(a) * r)}`;
  }
  return d + 'z';
}
/** A slice of a ring between two compass angles in degrees (0 is up, clockwise). */
function sector(x: number, y: number, r0: number, r1: number, a0: number, a1: number): string {
  const at = (r: number, a: number): string => `${n(x + Math.sin((a * Math.PI) / 180) * r)} ${n(y - Math.cos((a * Math.PI) / 180) * r)}`;
  const big = a1 - a0 > 180 ? 1 : 0;
  return `M${at(r1, a0)}A${r1} ${r1} 0 ${big} 1 ${at(r1, a1)}L${at(r0, a1)}A${r0} ${r0} 0 ${big} 0 ${at(r0, a0)}z`;
}
const spark = (x: number, y: number, r: number): string => burst(x, y, 4, r * 0.32, r);
const star = (x: number, y: number, r: number): string => burst(x, y, 5, r * 0.42, r);

/** Gamepad face buttons by where they sit, so the glyph is right for every make of pad. */
const FACE: [number, number][] = [[12, 18.3], [18.3, 12], [5.7, 12], [12, 5.7]];
const face = (on: number): string => `d:${FACE.filter((_, i) => i !== on).map(([x, y]) => circle(x, y, 2.3)).join(' ')}|f:${circle(FACE[on]![0], FACE[on]![1], 4.1)}`;
const ARM = { up: 'M9.4 3.2h5.2v6.4H9.4z', down: 'M9.4 14.4h5.2v6.4H9.4z', left: 'M3.2 9.4h6.4v5.2H3.2z', right: 'M14.4 9.4h6.4v5.2h-6.4z' };
const dpad = (...on: (keyof typeof ARM)[]): string => `d:M9.4 3.2h5.2v6.2h6.2v5.2h-6.2v6.2H9.4v-6.2H3.2V9.4h6.2z|f:${on.map((k) => ARM[k]).join(' ')}`;
const BUMPER = 's1.6:M2.6 16v-3.2a4.6 4.6 0 0 1 4.6-4.6h9.6a4.6 4.6 0 0 1 4.6 4.6V16z';
const TRIGGER = 's1.6:M5.2 20.4V9.6a6.8 6.8 0 0 1 13.6 0v10.8z';
const STICK = `s1.6:${circle(12, 12, 8.6)}`;
const MOUSE = 'M7 8.6a5 5 0 0 1 10 0v6.8a5 5 0 0 1-10 0z';

const I: Record<string, string> = {
  // --- Weapons ---------------------------------------------------------------------------------------------------
  portal: `f:M6.4 8h10.4v5H6.4z M8.3 6.9h1.3v7.2H8.3z M10.9 6.9h1.3v7.2h-1.3z M13.5 6.9h1.3v7.2h-1.3z M10.4 4.2h3V6h-3z M11.4 5.8h1v1.4h-1z ${grip(7.4, 13)}|y:${oval(19.7, 10.5, 2.5, 5.4)}${oval(19.7, 10.5, 1.1, 3.6)}|g:${circle(4.6, 10.5, 2.4)} M11.45 2.3h.9v1.9h-.9z`,
  wrench: `f:M20.58 5.83A4.8 4.8 0 1 1 18.17 3.42L14.57 7.02L16.98 9.43Z|x:M12.1 9.5 14.5 11.9 6.4 20A1.7 1.7 0 0 1 4 17.6z${circle(5.2, 18.8, 0.75)}`,
  laser: `f:M4.6 10A3.4 3.4 0 0 1 8 6.6h2l9 1.5v3.8l-9 1.5H8A3.4 3.4 0 0 1 4.6 10z M12 5.8h1.5v8.4H12z M14.8 6.5h1.4v7h-1.4z M17.3 7.2h1.3v5.6h-1.3z M6.6 4.4h3.6v1.3H6.6z M7.8 5.6H9v1.2H7.8z ${grip(6, 13)}|s1.5:M10 13.7c2 0 2.8 1 2.4 2.5-.3 1.1-1.4 1.5-2.9 1.3|g:${circle(21.2, 10, 1.6)}`,
  arc: `f:M4.8 9.2h7.6v4.4H4.8z M6 3.2h5v1.5H6z ${grip(6, 13.4)}|s1.5:M12.2 9.9l7.2.9M12.2 12.9l7.2-.9|g:M6.6 5h3.8v4H6.6z ${circle(20.9, 11.4, 1.7)}|h1.2:M13.3 11.5l1.7-1.3 1.1 2.3 1.7-1.2`,
  scatter: `f:M7 7.8h12.4v2.1H7z M7 10.3h12.4v2.1H7z M4.2 7.4h4.2v5.4H4.2z M4.6 8 1.9 9.6a1 1 0 0 0-.5.9v3a.6.6 0 0 0 .9.5l2.3-1.4z M10.4 12.4h5.2v1.4a.9.9 0 0 1-.9.9h-3.4a.9.9 0 0 1-.9-.9z ${grip(5.2, 12.6, 6)}|g:${circle(21.6, 6.3, 1)}${circle(22.4, 10.1, 1)}${circle(21.6, 13.9, 1)}`,
  goo: `f:M4.6 9.4 16 7.8v7.8L4.6 14z M15.6 6.8h2.2v9.8h-2.2z M8.4 8h2.4v1.6H8.4z ${grip(6, 13.8)}|g:M5.6 7.9a4 4 0 0 1 8 0v.4h-8z ${circle(20.7, 11.6, 1.8)}${circle(20.3, 16, 0.9)}`,
  freeze: `f:M4.8 9.3h10.4v3.8H4.8z M14.4 9.6 19 6v10.4l-4.6-3.6z M6.2 5.9A1.8 1.8 0 0 1 8 4.1h4.6a1.8 1.8 0 0 1 0 3.6H8a1.8 1.8 0 0 1-1.8-1.8z M9.4 7.6H11v1.8H9.4z ${grip(6, 13)}|h1.3:M21.6 8.4V14M19.5 9.8l4.2 2.8M19.5 12.6l4.2-2.8`,
  shrinkray: `f:${circle(6, 10.8, 3.3)} M7 7.3 19.6 9.8v2L7 14.3z ${grip(5.4, 13.6)}|h1.4:M10.6 5.9v9.8M14.2 7.1v7.4M17.6 8.3v5|g:${circle(22, 10.8, 1.1)}`,
  rocket: `f:M2.4 8.2h17.2v6H2.4z M4 7.3h1.9v7.8H4z M16 7.3h1.9v7.8H16z M8.6 4.6H12v1.3H8.6z M9.7 5.8h1.2v2.6H9.7z ${grip(9.4, 14, 5.4)} M13.8 14h1.9v2.6a.95.95 0 0 1-1.9 0z|g:M19.6 9h1.9a1.2 1.2 0 0 1 1.2 1.2v2a1.2 1.2 0 0 1-1.2 1.2h-1.9z`,

  // --- Items -----------------------------------------------------------------------------------------------------
  brew: `x:M6 9.6h10v8.9a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 6 18.5z M8.5 12.4h1.3v4.8H8.5z M12.2 12.4h1.3v4.8h-1.3z|s1.8:M16 11.6h1.7a2 2 0 0 1 2 2V15a2 2 0 0 1-2 2H16|g:M5.4 9.4a2.2 2.2 0 0 1 1.7-3.5 3.1 3.1 0 0 1 5.6-.9 2.5 2.5 0 0 1 3.9 2.4 1.5 1.5 0 0 1-.2 2.9H6.2a1.4 1.4 0 0 1-.8-.9z`,
  drops: `x:M8 11h8v7.5a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 8 18.5z${circle(12, 15.4, 1.7)}|f:M10.2 8.2h3.6V11h-3.6z M10.8 2.6h2.4a1 1 0 0 1 1 1V7H9.8V3.6a1 1 0 0 1 1-1z M9.4 6.8h5.2v1.6H9.4z|g:M19.4 8.4c1.1 1.6 1.7 2.6 1.7 3.5a1.7 1.7 0 0 1-3.4 0c0-.9.6-1.9 1.7-3.5z M4.7 12.6c.8 1.1 1.2 1.9 1.2 2.5a1.2 1.2 0 0 1-2.4 0c0-.6.4-1.4 1.2-2.5z`,
  leaf: `f:M20 4c.8 8.6-3.4 14.7-11.6 15C6.4 12.4 10.6 5.2 20 4z|s1.7:M4.4 21.2 8.8 16.8|h1.3:M8.8 16.8C11 13 14 9.8 17.4 7.2M11.5 13.2l-.4-3M14.2 10.4l3 .3`,
  bulk: `f:M9.1 10.1 4.86 14.34A3.4 3.4 0 0 0 9.66 19.14L13.9 14.9z|g:M9.1 10.1 13.34 5.86A3.4 3.4 0 0 1 18.14 10.66L13.9 14.9z|s1.6:M5 3.4v4M3 5.4h4M19.6 16.4v4M17.6 18.4h4`,
  shrink: `x:M7.6 7h8.8l.9 1.7v10.1a1.2 1.2 0 0 1-1.2 1.2H7.9a1.2 1.2 0 0 1-1.2-1.2V8.7z M9.5 10.4l2.5 2 2.5-2V12L12 14l-2.5-2z M9.5 17.6l2.5-2 2.5 2V16L12 14l-2.5 2z|f:M8.2 5h7.6v1.3H8.2z|g:${circle(18.8, 3.9, 1.3)}${circle(20.6, 7.4, 0.9)}${circle(4.6, 4.6, 1)}`,
  turbo: `x:M7 10.4h10l-1 8.7a1.2 1.2 0 0 1-1.2 1H9.2a1.2 1.2 0 0 1-1.2-1z M12.7 11.8l-2.4 3.6H12l-.7 2.8 2.6-3.8h-1.7z|f:M6 9h12v1.5H6z|g:M6.8 8.4a5.2 4.4 0 0 1 10.4 0z|s1.6:M12.6 5.6 15.2 1.8h2.6|s1.5:M1.6 12.8H5M.9 15.8h4.6M2.4 18.8h3.2`,

  // --- Where a portal can lead -------------------------------------------------------------------------------------
  pair: `x:${oval(6.4, 13.4, 3.6, 6.2)}${oval(6.4, 13.4, 1.9, 4.4)}|y:${oval(17.6, 13.4, 3.6, 6.2)}${oval(17.6, 13.4, 1.9, 4.4)}|s1.5:M7 4.8C9.6 1.6 14.4 1.6 17 4.8M17.2 2.1v2.8h-2.8`,
  home: `f:M5.6 11.2 12 5.6l6.4 5.6v7.6a1.2 1.2 0 0 1-1.2 1.2h-3v-5.2H9.8V20h-3a1.2 1.2 0 0 1-1.2-1.2z M15.6 3.8h2.2v3.6l-2.2-1.9z|s2:M3 11.4 12 3.5l9 7.9`,
  world: `f:${circle(12, 12, 5.8)}|h1.7:M2.13 15.59A10.5 3.2 -20 0 0 21.87 8.41|g:${spark(19.6, 3.8, 1.8)}`,
  candy: `f:${circle(12, 8.8, 6.3)}|s1.9:M12 15v6.6|h1.5:M12 8.8a1.4 1.4 0 0 1 1.4 1.4 2.6 2.6 0 0 1-2.7 1.3 3.3 3.3 0 0 1-2-4.1 4.2 4.2 0 0 1 5.2-2.5 4.7 4.7 0 0 1 2.8 4.6`,
  mall: `f:M4.8 3.6h14.4v11.6a1.2 1.2 0 0 1-1.2 1.2H6a1.2 1.2 0 0 1-1.2-1.2z|s1.7:M8.6 16.6v1.2a3.4 3.4 0 0 0 6.8 0v-1.2|g:M12 13 8.6 9.2h2.1V6.2h2.6v3h2.1z`,
  moon: `x:M15.4 3.4a8.8 8.8 0 1 0 5.4 13 7.2 7.2 0 0 1-5.4-13z${circle(9.4, 12, 1.4)}${circle(12.4, 16.8, 1)}|g:${spark(19, 5.6, 2.1)}`,
  lab: `x:M9.4 3h5.2v1.6h-.8v4.3l4.9 8.5a1.8 1.8 0 0 1-1.6 2.7H6.9a1.8 1.8 0 0 1-1.6-2.7l4.9-8.5V4.6h-.8z${circle(10.4, 15.8, 1.1)}${circle(13.6, 17.3, 0.8)}|g:${circle(17.8, 5, 1.2)}${circle(20, 8.2, 0.8)}`,
  diner: `f:M4 10.4a8 6.2 0 0 1 16 0z M4.2 14.4h15.6v1.7H4.2z M4.4 16.9h15.2v.9a2 2 0 0 1-2 2H6.4a2 2 0 0 1-2-2z|g:M3.4 11.2h17.2v1.2l-1.5 1.3-1.6-1-1.6 1-1.6-1-1.7 1-1.6-1-1.6 1-1.6-1-1.6 1-1.6-1-1.2.9z`,
  pizza: `x:M12 21.6 4.9 8.3a13.4 13.4 0 0 1 14.2 0z${circle(10.3, 11.2, 1.3)}${circle(13.7, 12.8, 1.1)}${circle(11.8, 16, 1)}|h2:M4 6.3a15 15 0 0 1 16 0`,
  arcade: `f:M5 16.6h14a1.6 1.6 0 0 1 1.6 1.6v2.2H3.4v-2.2A1.6 1.6 0 0 1 5 16.6z M15.6 14.6h3v2.2h-3z|s2.2:M11 16.4V9.6|g:${circle(11, 6.4, 3.2)}`,
  gas: `x:M4.8 4.6A1.6 1.6 0 0 1 6.4 3h6A1.6 1.6 0 0 1 14 4.6v14.8H4.8z M6.8 5.4H12v4.2H6.8z|f:M3.6 19.4h11.6V21H3.6z|s1.6:M14 10h1.4a1.6 1.6 0 0 1 1.6 1.6v5.2a1.6 1.6 0 0 0 3.2 0V8.8L17.6 6|g:M9.4 11.6c.9 1.3 1.4 2.1 1.4 2.9a1.4 1.4 0 0 1-2.8 0c0-.8.5-1.6 1.4-2.9z`,
  school: `x:M3.6 11.2h16.8V20H3.6z M10.7 15.2h2.6V20h-2.6z M5.6 13.4h2.6V16H5.6z M15.8 13.4h2.6V16h-2.6z|f:M7.6 11.4 12 7.4l4.4 4z|s1.4:M12 7.6V2.8|g:M12.2 2.6h4l-1.1 1.4 1.1 1.4h-4z`,
  junk: `x:${burst(12, 12, 8, 6.3, 8.9, true)}${circle(12, 12, 2.7)}`,
  lake: `f:M2.6 7.6h11.8v1.9H2.6z M4.6 9.4h1.7V14H4.6z M10.4 9.4h1.7V14h-1.7z|s1.8:M2.4 16.8c1.6-1.5 3.2-1.5 4.8 0s3.2 1.5 4.8 0 3.2-1.5 4.8 0 3.2 1.5 4.8 0M2.4 20.6c1.6-1.5 3.2-1.5 4.8 0s3.2 1.5 4.8 0 3.2-1.5 4.8 0 3.2 1.5 4.8 0|g:${circle(18.6, 6, 2.6)}`,
  crash: `f:M4.25 10.12A8 2.6 25 1 1 18.75 16.88A8 2.6 25 1 1 4.25 10.12z M2 20h20v1.4H2z|g:M8.9 10.3a4 4 0 0 1 7.3 3.4z|s1.4:M17.6 7.6c1.5-.6 1.5-2.5 0-3.1M20.6 9.6c1.1-.5 1.1-1.9 0-2.4`,
  observatory: `x:M4.8 13a7.2 7.2 0 0 1 14.4 0z M11.2 6.2V13h2.6V6.6z|x:M4.4 13.8h15.2V20H4.4z M10.8 16h2.4v4h-2.4z|s1.9:M12.6 11.2 18.4 4.8|g:${spark(5, 4.8, 1.8)}`,
  academy: `x:M9.4 8.8h5.2V20H9.4z M11 20v-3.2a1 1 0 0 1 2 0V20z M11.4 10.8h1.2V13h-1.2z|f:M8.4 9 12 2.8 15.6 9z M2.8 13h1.5v1.2h1.5V13h1.5v1.2h2.3V20H2.8z M14.4 14.2h2.3V13h1.5v1.2h1.5V13h1.5v7h-6.8z|g:${spark(19.2, 6.2, 2.1)}${spark(4.8, 8.2, 1.3)}`,
  post: `x:M3 6.6a1.2 1.2 0 0 1 1.2-1.2h15.6A1.2 1.2 0 0 1 21 6.6v10.8a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 17.4z M4.6 7.4 12 12.9l7.4-5.5.9 1.2-8.3 6.3-8.3-6.3z`,
  shop: `f:M3.6 4.4h16.8L21.6 9a2.4 2.4 0 0 1-4.8 0a2.4 2.4 0 0 1-4.8 0a2.4 2.4 0 0 1-4.8 0a2.4 2.4 0 0 1-4.8 0z|x:M4.4 12.6h15.2V20H4.4z M13.4 14.4h3.8V20h-3.8z M6.4 14.4h4.8v3.2H6.4z`,
  park: `f:M12 2.6a4.7 4.7 0 0 1 4.5 6 4.5 4.5 0 0 1-1.3 8.8H8.8a4.5 4.5 0 0 1-1.3-8.8 4.7 4.7 0 0 1 4.5-6z M11 17h2v4.6h-2z`,
  police: `x:M12 2.6l7.4 2.8v6c0 4.6-3 8-7.4 10-4.4-2-7.4-5.4-7.4-10v-6z${star(12, 11.4, 4)}`,
  hospital: `x:M4.4 5.6a1.2 1.2 0 0 1 1.2-1.2h12.8a1.2 1.2 0 0 1 1.2 1.2v12.8a1.2 1.2 0 0 1-1.2 1.2H5.6a1.2 1.2 0 0 1-1.2-1.2z M10.4 7.2h3.2v3.2h3.2v3.2h-3.2v3.2h-3.2v-3.2H7.2v-3.2h3.2z`,
  bank: `f:M2.6 9.4 12 3.4l9.4 6v1.4H2.6z M5 12h2.5v6H5z M10.75 12h2.5v6h-2.5z M16.5 12H19v6h-2.5z M3 18.8h18V21H3z`,
  hotel: `f:M3 7.6h1.9V20H3z M4.9 14.4H21V20h-1.9v-2.4H4.9z M10.6 10.4H18a3 3 0 0 1 3 3v1H10.6z ${circle(7.6, 11.8, 1.9)}`,
  fire: `f:M12 2.6c.6 3.4 5.4 5.6 5.4 11a5.4 5.4 0 0 1-10.8 0c0-2.2 1-3.6 2.2-4.8.2 1.6.9 2.4 1.8 2.6C10 8.6 10.6 5 12 2.6z`,
  pin: `x:M12 2.6A6.4 6.4 0 0 1 18.4 9c0 4.4-4.2 9-6.4 12.4C9.8 18 5.6 13.4 5.6 9A6.4 6.4 0 0 1 12 2.6z${circle(12, 9, 2.4)}`,
  unknown: `x:M12 4.6 19.4 12 12 19.4 4.6 12z M12 8.4 15.6 12 12 15.6 8.4 12z`,

  // --- Rides -----------------------------------------------------------------------------------------------------
  saucer: `f:M2 13.4c0-2.2 4.5-4 10-4s10 1.8 10 4-4.5 4-10 4-10-1.8-10-4z|g:M7.4 10a4.6 4.6 0 0 1 9.2 0z|s1.5:M8 18.6l-1.2 2.2M16 18.6l1.2 2.2M12 19v2.2`,
  broom: `s1.9:M2.8 3.6 13.2 12.4|f:M14.7 11.1l6.9 3.4-1.9 1.6 2.3 2-2.7.5 1.2 2.8-3.1-1.5-.5 2.3-1.8-2.7-3.2-5.6z|h1.8:M12 14l2.8-3`,
  car: `x:M3 13.2l1.8-4.6a2 2 0 0 1 1.9-1.2h10.6a2 2 0 0 1 1.9 1.2l1.8 4.6a1.6 1.6 0 0 1 1 1.5v2.9h-2.2v1.2a1 1 0 0 1-1 1h-1.2a1 1 0 0 1-1-1v-1.2H7.4v1.2a1 1 0 0 1-1 1H5.2a1 1 0 0 1-1-1v-1.2H2v-2.9a1.6 1.6 0 0 1 1-1.5z M6.9 9.2h10.2l1.3 3.4H5.6z|g:${circle(5.6, 15.2, 1)}${circle(18.4, 15.2, 1)}`,
  board: `f:M3 11.4h18a2.4 2.4 0 0 1-2.4 2.4H5.4A2.4 2.4 0 0 1 3 11.4z|h1.5:M6.4 17h3.2M14.4 17h3.2M8 19.8h8`,

  // --- Interface -------------------------------------------------------------------------------------------------
  heart: 'f:M12 20.6C5.2 15.8 3 12.4 3 9.2a4.7 4.7 0 0 1 9-2 4.7 4.7 0 0 1 9 2c0 3.2-2.2 6.6-9 11.4z',
  bolt: 'f:M13.4 2.4 5 13.4h5.6l-1.2 8.2L18 10.2h-5.6z',
  lock: 'x:M6 10.6a1.4 1.4 0 0 1 1.4-1.4h9.2a1.4 1.4 0 0 1 1.4 1.4v8a1.4 1.4 0 0 1-1.4 1.4H7.4A1.4 1.4 0 0 1 6 18.6z M12 12.2a1.4 1.4 0 0 1 .7 2.6V17h-1.4v-2.2a1.4 1.4 0 0 1 .7-2.6z|s2:M8.6 9.2V7.4a3.4 3.4 0 0 1 6.8 0v1.8',
  check: 's2.4:M5 12.6l4.4 4.4L19 7.4',
  cross: 's2.2:M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6',
  star: `f:${star(12, 12.6, 9.4)}`,
  burst: `f:${burst(12, 12, 8, 4.6, 9.6)}`,
  range: 's1.8:M3.4 12h17.2M16.6 7.6 21 12l-4.4 4.4M3.4 7.6v8.8',
  target: `s1.7:${circle(12, 12, 6.8)}M12 2.4v4.2M12 17.4v4.2M2.4 12h4.2M17.4 12h4.2|f:${circle(12, 12, 1.7)}`,
  flag: 'f:M6.4 4h11.4l-2.3 3.6 2.3 3.6H6.4z|s1.9:M6 3.4V21',
  user: `f:${circle(12, 7.6, 3.7)} M4.8 20.4a7.2 6.6 0 0 1 14.4 0z`,
  users: `f:${circle(7.6, 8.6, 2.9)} M2.4 19.6a5.2 5.6 0 0 1 10.4 0z|g:${circle(16.4, 8.6, 2.9)} M11.2 19.6a5.2 5.6 0 0 1 10.4 0z`,
  pad: `x:M7.4 6.6h9.2a5 5 0 0 1 4.9 4l1 5.2a2.6 2.6 0 0 1-4.6 2.1L15.6 15H8.4l-2.3 2.9a2.6 2.6 0 0 1-4.6-2.1l1-5.2a5 5 0 0 1 4.9-4z M7 8.8h1.6v1.6h1.6V12H8.6v1.6H7V12H5.4v-1.6H7z${circle(15.2, 12, 1.05)}${circle(17.9, 9.9, 1.05)}`,
  keyboard: 'x:M2.6 7.2a1.6 1.6 0 0 1 1.6-1.6h15.6a1.6 1.6 0 0 1 1.6 1.6v9.6a1.6 1.6 0 0 1-1.6 1.6H4.2a1.6 1.6 0 0 1-1.6-1.6z M5 8h2.2v2.2H5z M8.6 8h2.2v2.2H8.6z M12.2 8h2.2v2.2h-2.2z M15.8 8H19v2.2h-3.2z M5 11.4h3.2v2.2H5z M9.6 11.4h2.2v2.2H9.6z M13.2 11.4h2.2v2.2h-2.2z M16.8 11.4H19v2.2h-2.2z M7.4 14.8h9.2v1.5H7.4z',
  mouse: `s1.7:${MOUSE}|f:M11.2 6h1.6v3.4h-1.6z`,
  'mouse:left': `s1.7:${MOUSE}M12 3.8v6.6M7 10.4h10|f:M7 10.4V8.6a5 5 0 0 1 5-5v6.8z`,
  'mouse:right': `s1.7:${MOUSE}M12 3.8v6.6M7 10.4h10|f:M17 10.4V8.6a5 5 0 0 0-5-5v6.8z`,
  'mouse:wheel': `s1.7:${MOUSE}|f:M10.9 5.4h2.2v4.6h-2.2z|s1.4:M19.6 6.6l1.6-1.8 1.6 1.8M19.6 10.6l1.6 1.8 1.6-1.8`,
  key: 's1.7:M3.6 6a2.4 2.4 0 0 1 2.4-2.4h12A2.4 2.4 0 0 1 20.4 6v12a2.4 2.4 0 0 1-2.4 2.4H6A2.4 2.4 0 0 1 3.6 18zM7 6.6h10v8.4H7z',
  music: `f:${circle(7.6, 17.6, 2.7)}${circle(17, 15.8, 2.7)} M10.2 6.2l9.4-2.2v2.9l-9.4 2.2z|s1.8:M9.4 17.6V6.4M18.8 15.8V4.2`,
  volume: 'f:M3.4 9.4h3.4L11.6 5v14l-4.8-4.4H3.4z|s1.7:M14.8 9.2a4 4 0 0 1 0 5.6M17.4 6.6a7.6 7.6 0 0 1 0 10.8',
  map: 'x:M3 6.2 8.6 4l6.8 2.4L21 4.2v13.6L15.4 20l-6.8-2.4L3 19.8z M8.2 6v10.2h.9V6z M14.9 7.8V18h.9V7.8z',
  pause: 'f:M6.4 4.6h3.8v14.8H6.4z M13.8 4.6h3.8v14.8h-3.8z',
  play: 'f:M7.4 4.2 19.4 12l-12 7.8z',
  chevron: 's2.2:M9.4 5.6 15.8 12l-6.4 6.4',
  north: 'f:M12 3l6 16-6-3.6L6 19z',
  swap: 's1.9:M4.4 8.6h13.2M14 5l3.8 3.6-3.8 3.6M19.6 15.4H6.4M10 11.8l-3.8 3.6 3.8 3.6',
  info: `x:${circle(12, 12, 9)} M11 10.6h2v6.6h-2z${circle(12, 7.6, 1.25)}`,
  tip: 'x:M12 2.8a6.2 6.2 0 0 1 3.6 11.2c-.6.5-1 1.2-1 2v.6H9.4V16c0-.8-.4-1.5-1-2A6.2 6.2 0 0 1 12 2.8z|f:M9.6 18h4.8v1.4H9.6z M10.4 20.2h3.2v1.2h-3.2z',
  door: 'x:M5.6 3h12.8v18H5.6z M7.4 4.8h9.2V21H7.4z|f:M7.4 4.8l6 2.2v12.4l-6 1.6z|g:M13.4 7h3.2v12.4h-3.2z',
  // --- The bunker: its lift and its floors -------------------------------------------------------------------------
  lift: 'x:M4.6 2.6h14.8v18.8H4.6z M6.6 4.6v14.8h4.6V4.6z M12.8 4.6v14.8h4.6V4.6z|h1.5:M8.9 14.4V9.8M7.5 11.2l1.4-1.5 1.4 1.5M15.1 9.6v4.6M13.7 12.8l1.4 1.5 1.4-1.5',
  gym: 'f:M2.4 9.4h2.3v5.2H2.4z M5.3 6.6h3.1v10.8H5.3z M15.6 6.6h3.1v10.8h-3.1z M19.3 9.4h2.3v5.2h-2.3z|h2.3:M8.4 12h7.2',
  plant: 'f:M6.8 15.2h10.4l-1.2 5.4a1 1 0 0 1-1 .8H9a1 1 0 0 1-1-.8z|s1.7:M12 15.2V8.6|g:M12 9.6C12 6.2 9.6 4.3 5.8 4.5 5.8 8 8.3 9.9 12 9.6z M12 12c0-2.7 2.1-4.3 5.6-4.1 0 2.9-2.1 4.5-5.6 4.1z',
  paw: `f:${oval(12, 15.8, 4.7, 3.9)}|g:${circle(6.2, 11, 1.9)}${circle(9.9, 7.2, 1.9)}${circle(14.1, 7.2, 1.9)}${circle(17.8, 11, 1.9)}`,
  frost: 'h1.8:M12 2.8v18.4M4 7.4l16 9.2M4 16.6l16-9.2|s1.4:M9.7 4.6 12 6.7l2.3-2.1M9.7 19.4 12 17.3l2.3 2.1M4.4 10.4l2.9-.9-.7-3M19.6 13.6l-2.9.9.7 3M4.4 13.6l2.9.9-.7 3M19.6 10.4l-2.9-.9.7-3',
  sushi: `f:M4.4 9.6a7.6 3.7 0 0 1 15.2 0v5.6a7.6 3.7 0 0 1-15.2 0z|g:${oval(12, 9.6, 4.7, 2)}|s1.4:M2.6 21.4 21.4 18.6`,
  vault: `x:${circle(12, 12, 9.4)}${circle(12, 12, 6.2)}|f:${circle(12, 12, 2.3)}|s1.7:M12 6.6v3.1M12 14.3v3.1M6.6 12h3.1M14.3 12h3.1|g:${circle(12, 3.9, 0.9)}${circle(12, 20.1, 0.9)}${circle(3.9, 12, 0.9)}${circle(20.1, 12, 0.9)}`,
  core: `g:${circle(12, 12, 2.7)}|s1.4:${oval(12, 12, 9.6, 3.7)}M7.2 3.69A9.6 3.7 60 1 0 16.8 20.31A9.6 3.7 60 1 0 7.2 3.69zM16.8 3.69A9.6 3.7 120 1 0 7.2 20.31A9.6 3.7 120 1 0 16.8 3.69z`,
  wheel: `f:${[0, 1, 2].map((i) => sector(12, 12, 4, 9.6, i * 90 + 50, i * 90 + 130)).join(' ')}|g:${sector(12, 12, 4, 10.6, -40, 40)}`,

  // --- The two heroes ----------------------------------------------------------------------------------------------
  // The inventor as his model is: a long face, round glasses, a flat cap with its peak.
  'face:bram': `x:${oval(12, 13.4, 4.6, 6.4)}${circle(9.9, 12.8, 1.9)}${circle(14.1, 12.8, 1.9)}|f:${circle(9.9, 12.8, 0.75)}${circle(14.1, 12.8, 0.75)} M6.4 8.9C6.4 4.3 17.6 4.3 17.6 8.9z M5.8 8.5h14.4a.8.8 0 0 1 0 1.6H5.8z M5.4 23.4a6.6 2.8 0 0 1 13.2 0z`,
  'face:pip': `x:${circle(12, 10.8, 7.4)}${circle(9.4, 12.4, 1.2)}${circle(14.6, 12.4, 1.2)} M5.5 9.9C7.8 7 16.2 7 18.5 9.9l-.8.6C15.7 8 8.3 8 6.3 10.5z|f:M10.2 4l1-2.6 1 1.9 1.4-1.6.4 2.5z M6.6 23.4a5.4 3.6 0 0 1 10.8 0z`,

  // --- Gamepad glyphs ----------------------------------------------------------------------------------------------
  'pad:south': face(0), 'pad:east': face(1), 'pad:west': face(2), 'pad:north': face(3),
  'pad:l1': `${BUMPER}|s1.5:M7.6 10.2v3.9h2.5M13.3 11.2l1.6-1.1v4.1`,
  'pad:r1': `${BUMPER}|s1.5:M7.2 14.2v-4h1.9a1.2 1.2 0 0 1 0 2.4H7.2M9.3 12.7l1.2 1.5M13.7 11.2l1.6-1.1v4.1`,
  'pad:l2': `${TRIGGER}|s1.5:M8.2 10.4v4.6h2.4M12.7 11.6a1.4 1.4 0 0 1 2.8 0c0 1.2-2.8 2-2.8 3.4h2.9`,
  'pad:r2': `${TRIGGER}|s1.5:M7.6 15v-4.6h2a1.3 1.3 0 0 1 0 2.6h-2M9.8 13.1 11 15M13.1 11.6a1.4 1.4 0 0 1 2.8 0c0 1.2-2.8 2-2.8 3.4H16`,
  'pad:ls': `${STICK}|x:${circle(12, 12, 5)} M10.4 9.6h1.5v3.3h2v1.5h-3.5z`,
  'pad:rs': `${STICK}|x:${circle(12, 12, 5)} M10.2 9.5h2.2a1.6 1.6 0 0 1 .8 3l1 2h-1.6l-.8-1.7h-.1v1.7h-1.5z`,
  'pad:l3': `s2.6:${circle(12, 12, 8.2)}|x:${circle(12, 12, 4.8)} M10.4 9.6h1.5v3.3h2v1.5h-3.5z`,
  'pad:r3': `s2.6:${circle(12, 12, 8.2)}|x:${circle(12, 12, 4.8)} M10.2 9.5h2.2a1.6 1.6 0 0 1 .8 3l1 2h-1.6l-.8-1.7h-.1v1.7h-1.5z`,
  'pad:dpad': dpad('up', 'down', 'left', 'right'),
  'pad:dpad-up': dpad('up'), 'pad:dpad-down': dpad('down'), 'pad:dpad-left': dpad('left'), 'pad:dpad-right': dpad('right'),
  'pad:dpad-ud': dpad('up', 'down'), 'pad:dpad-lr': dpad('left', 'right'),
  'pad:start': 's2:M6.4 8h11.2M6.4 12h11.2M6.4 16h11.2',
  'pad:back': 's1.7:M4.6 6.8h10v7.4h-10zM9.4 10.2h10v7.4h-10z',
};

/** Which picture stands for a place, by what its name says it is. First match wins. */
const PLACE: [RegExp, string][] = [
  // The bunker's floors, before anything their names might also match (the Rec Deck is no record shop).
  [/\bgym\b/i, 'gym'], [/greenhouse/i, 'plant'], [/menagerie/i, 'paw'], [/\bstill\b/i, 'brew'], [/cold sleep/i, 'frost'], [/sushi/i, 'sushi'], [/rec deck/i, 'arcade'], [/\bvault\b/i, 'vault'], [/\bcore\b/i, 'core'], [/\blift\b/i, 'lift'],
  [/gate|door|portal|rift/i, 'door'], [/academy|castle|wizard|tower|keep\b/i, 'academy'], [/garage|\blab\b|workshop/i, 'lab'], [/pizza/i, 'pizza'], [/police|sheriff|jail/i, 'police'], [/fire/i, 'fire'],
  [/diner|burger|caf[eé]|restaurant|grill|kitchen|bakery|donut|taco|noodle|food/i, 'diner'], [/arcade|game/i, 'arcade'], [/gas|fuel|petrol|station/i, 'gas'],
  [/school|college|library/i, 'school'], [/junk|scrap|dump/i, 'junk'], [/lake|pier|dock|beach|pond|river|harbou?r/i, 'lake'], [/crash|crater|wreck|ufo|saucer/i, 'crash'],
  [/observ|telescope|planetarium/i, 'observatory'], [/post|mail/i, 'post'], [/hospital|clinic|doctor|pharmacy|\bvet\b/i, 'hospital'], [/bank|hall|museum|court/i, 'bank'],
  [/hotel|motel|\binn\b/i, 'hotel'], [/park|garden|wood|forest|green|square|plaza/i, 'park'], [/\bbar\b|\bpub\b|saloon|tavern|brew/i, 'brew'], [/home|house/i, 'home'],
  [/shop|store|market|mart|mall|boutique|record|book|toy|pet|laundr|salon|barber|grocer|deli|cinema|theat/i, 'shop'],
];
const WORLD: [RegExp, string][] = [[/candy|sweet|sugar/i, 'candy'], [/mall/i, 'mall'], [/moon|lunar|gravity/i, 'moon']];
const match = (table: [RegExp, string][], text: string): string | undefined => table.find(([re]) => re.test(text))?.[1];

/**
 * The name of the drawing used for `id`. Ids are weapon and item ids, the names in this file, and the portal
 * destinations "pair", "home", "world:<name>" and "place:<name>"; a bare place or world name works too.
 */
export function iconName(id: string): string {
  if (I[id]) return id;
  const cut = id.indexOf(':'), kind = cut < 0 ? '' : id.slice(0, cut), rest = cut < 0 ? id : id.slice(cut + 1);
  if (kind === 'world') return match(WORLD, rest) ?? 'world';
  if (kind === 'place') return match(PLACE, rest) ?? 'pin';
  const low = rest.toLowerCase();
  if (I[low]) return low;
  if (/^(free aim|linked|pair)/i.test(rest)) return 'pair';
  return match(WORLD, rest) ?? match(PLACE, rest) ?? 'unknown';
}

export interface IconShape { d: string; /** Filled (else a line of `width`). */ fill: boolean; evenodd: boolean; glow: boolean; dim: boolean; width: number }

const parsed = new Map<string, IconShape[]>();
/** The raw shapes of an icon, for drawing it somewhere that is not HTML (the map canvas). */
export function iconShapes(id: string): IconShape[] {
  const name = iconName(id);
  let out = parsed.get(name);
  if (out) return out;
  out = [];
  for (const part of I[name]!.split('|')) {
    const cut = part.indexOf(':'), mode = part[0]!, d = part.slice(cut + 1).trim();
    const base = { glow: mode === 'g' || mode === 'y' || mode === 'h', dim: mode === 'd' };
    if (mode === 's' || mode === 'h') out.push({ ...base, d, fill: false, evenodd: false, width: Number(part.slice(1, cut)) || 1.8 });
    else if (mode === 'x' || mode === 'y') out.push({ ...base, d, fill: true, evenodd: true, width: 0 });
    else for (const piece of d.split(/(?=M)/)) if (piece.trim()) out.push({ ...base, d: piece.trim(), fill: true, evenodd: false, width: 0 });
  }
  parsed.set(name, out);
  return out;
}

const inner = new Map<string, string>();
/** How much heavier every drawn line is in the HUD than on the grid (the cartoon look wants chunky strokes). */
const HEAVY = 1.35;
/** The ink edge round every icon, in grid units either side of the outline (half of it shows outside a fill). */
const INK = 2.6;
/**
 * Just the paths of an icon, to nest inside another SVG (give the parent a 24 by 24 viewBox or a matching transform).
 * Drawn like the world: one ink silhouette of every part first (CSS variable --ic-ink, else the ink colour; set it to
 * transparent where the icon already sits on a coloured, outlined chip), then the parts themselves with heavier lines.
 */
export function iconPaths(id: string): string {
  const name = iconName(id);
  let out = inner.get(name);
  if (out !== undefined) return out;
  const shapes = iconShapes(name);
  const ink = shapes.filter((s) => !s.dim).map((s) => `<path d="${s.d}" fill="${s.fill ? 'var(--ic-ink,#0b0d14)' : 'none'}"${s.evenodd ? ' fill-rule="evenodd"' : ''} stroke-width="${n((s.fill ? INK : s.width * HEAVY + INK))}"/>`).join('');
  out = `<g stroke="var(--ic-ink,#0b0d14)" stroke-linecap="round" stroke-linejoin="round">${ink}</g>` + shapes.map((s) => {
    const paint = s.glow ? 'var(--glow,currentColor)' : 'currentColor', faint = s.dim ? ' opacity=".34"' : '';
    return s.fill
      ? `<path d="${s.d}" fill="${paint}"${s.evenodd ? ' fill-rule="evenodd"' : ''}${faint}/>`
      : `<path d="${s.d}" fill="none" stroke="${paint}" stroke-width="${n(s.width * HEAVY)}" stroke-linecap="round" stroke-linejoin="round"${faint}/>`;
  }).join('');
  inner.set(name, out);
  return out;
}

/** An inline SVG for `id` in the current text colour; anything unknown gets a neutral diamond. */
export function icon(id: string): string {
  return `<svg class="wh-ic" viewBox="0 0 24 24" aria-hidden="true">${iconPaths(id)}</svg>`;
}

/** Every drawing by name, for a contact sheet. */
export const ICON_NAMES: readonly string[] = Object.keys(I);
