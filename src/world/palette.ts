/**
 * The game's own colours: flat, slightly dusty teal, tangerine and violet over warm suburban neutrals.
 * Big surfaces (ground, pavement, walls, floors) sit in the mid-tones so sunlight has somewhere to go and shade reads
 * as shade; the saturated colours are kept for accents.
 */
export const C = {
  grass: 0x84b070, grassDark: 0x62925a, road: 0x5a5966, roadLine: 0xe8dc9c, sidewalk: 0xbdb7b0,
  wallCream: 0xe0d3b6, wallTeal: 0x74b3ac, wallViolet: 0x9488c0, wallPink: 0xdfa5b4, wallBrick: 0xb8664f,
  roof: 0x6a5180, roofTeal: 0x417f7c, roofRed: 0xa84b3f, wood: 0xa9794d, woodDark: 0x6e4b2e, floorWood: 0xcfa470, floorTile: 0xd3dadb,
  metal: 0x98a3af, metalDark: 0x57606d, concrete: 0xa7a5a8, glass: 0xa9d6e4,
  white: 0xffffff, black: 0x1d1b2a, tangerine: 0xf08b4c, teal: 0x2fa69f, violet: 0x7a5ec6, lime: 0xb5e05c, yellow: 0xf1cf5e, red: 0xd35250, blue: 0x557bd3, pink: 0xec80ae,
  skin1: 0xe8b796, skin2: 0xc68c62, hair: 0xb9bcc6, leaf: 0x4f9d5b, leafAlt: 0x74b47d, trunk: 0x7c583b, water: 0x61afd4, sand: 0xdfcb99,
  portal: 0x7dffb0, portalCore: 0xe6fff0,
  // Suburbia and downtown
  wallSage: 0xa8bc9b, wallBlue: 0x90afc8, wallYellow: 0xe5cf88, wallGrey: 0xb1b2b9, stone: 0xcac3b3, trim: 0xebe6d9,
  roofSlate: 0x56606e, roofBrown: 0x7b5b49, hedge: 0x4a8853, autumn: 0xd58f50, asphalt: 0x5e5d6a, glassDark: 0x4e6e85,
  lamp: 0xfbe9b4, rust: 0xa45a3c, tyre: 0x2c2b36,
} as const;
