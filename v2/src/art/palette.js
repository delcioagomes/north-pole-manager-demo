/**
 * North Pole Manager — Stipulated Master Christmas SNES Palette
 * Anchored strictly to the Director's 4 pixel-art color variations:
 *   #1 pineHearth       — Classic Pine & Hearth (default)
 *   #2 twilightFrost    — Twilight Lavender / Midnight Frost
 *   #3 crimsonEmber     — Crimson Ember / Candlelight
 *   #4 goldenStorybook  — Golden Amber / Nostalgic Storybook
 *
 * Every sprite, tile, portrait, letter, and UI frame pulls from these semantic tokens
 * so the entire 16-bit SNES diorama shares 100% visual cohesion.
 */

export const PALETTES = {
  pineHearth: {
    id: 'pineHearth',
    name: 'Classic Pine & Hearth',
    shortName: '#1 Pine & Hearth',
    mood: 'Cozy hearth firelight against crisp winter pine & teal snow',
    // Core required semantic tokens
    bg: '#1b141a',
    woodDark: '#3b241d',
    woodMid: '#6b422c',
    woodLight: '#9c6644',
    parchment: '#f5ead6',
    ink: '#24181e',
    pine: '#3f6e44',
    pineLight: '#6fa35b',
    crimson: '#c93038',
    crimsonBright: '#e85656',
    gold: '#ffd966',
    ember: '#f49d2a',
    skyDeep: '#1c3f73',
    skyMid: '#4da6e8',
    snow: '#c8e7ff',
    outline: '#1b1218',
    // Extended 16-bit shading & portrait tokens
    parchmentShade: '#dfd0b4',
    skin: '#f2c4a2',
    skinShade: '#d49572',
    hair: '#5c3424',
    hairLight: '#995c38',
    warmGlow: '#ffb84d',
    coldBlue: '#3675b8',
    coldGlow: '#8fd3ff',
    hearthBrick: '#59332b',
    hearthBrickDark: '#361c1a',
    uiPanel: '#2b1d1b',
    uiBorder: '#c9975b',
  },

  twilightFrost: {
    id: 'twilightFrost',
    name: 'Twilight Frost',
    shortName: '#2 Twilight Frost',
    mood: 'Midnight indigo & lavender frost for cold belief or silent nights',
    // Core required semantic tokens
    bg: '#141122',
    woodDark: '#2f2238',
    woodMid: '#513c5e',
    woodLight: '#7c628c',
    parchment: '#f0e4f7',
    ink: '#1e1630',
    pine: '#4a5582',
    pineLight: '#7b89ba',
    crimson: '#b82c6a',
    crimsonBright: '#eb5c98',
    gold: '#ffe08a',
    ember: '#f28b50',
    skyDeep: '#192f78',
    skyMid: '#4782ff',
    snow: '#d4e6ff',
    outline: '#161024',
    // Extended 16-bit shading & portrait tokens
    parchmentShade: '#d4c3e3',
    skin: '#ebb8d4',
    skinShade: '#bf82a8',
    hair: '#4a2947',
    hairLight: '#824d78',
    warmGlow: '#ffad73',
    coldBlue: '#345ed4',
    coldGlow: '#9ec2ff',
    hearthBrick: '#462c4d',
    hearthBrickDark: '#291833',
    uiPanel: '#211830',
    uiBorder: '#9787ba',
  },

  crimsonEmber: {
    id: 'crimsonEmber',
    name: 'Crimson Ember',
    shortName: '#3 Crimson Ember',
    mood: 'Candlelit honey timber & bright hearth gold against cool slate-indigo twilight',
    // Core required semantic tokens (Era 1: Dawn Hearth — crisp figure-ground split)
    bg: '#131924',
    woodDark: '#3a2518',
    woodMid: '#7a5031',
    woodLight: '#bd844e',
    parchment: '#fbf0da',
    ink: '#211915',
    pine: '#2f5e3e',
    pineLight: '#62a165',
    crimson: '#b82830',
    crimsonBright: '#e35449',
    gold: '#ffda6b',
    ember: '#f2902e',
    skyDeep: '#1a3052',
    skyMid: '#4d76ab',
    snow: '#d6e6f5',
    outline: '#14151c',
    // Extended 16-bit shading & portrait tokens
    parchmentShade: '#e4d2b2',
    skin: '#f5c5a3',
    skinShade: '#d4936e',
    hair: '#5e3422',
    hairLight: '#9e5b34',
    warmGlow: '#ffc152',
    coldBlue: '#366399',
    coldGlow: '#98c9f2',
    hearthBrick: '#7a3f30',
    hearthBrickDark: '#45211b',
    uiPanel: '#1f2533',
    uiBorder: '#d49b57',
  },

  goldenStorybook: {
    id: 'goldenStorybook',
    name: 'Golden Storybook',
    shortName: '#4 Golden Storybook',
    mood: 'Nostalgic amber lantern warmth & sunlit storybook parchment',
    // Core required semantic tokens
    bg: '#1d140f',
    woodDark: '#472a18',
    woodMid: '#7d4b24',
    woodLight: '#b57636',
    parchment: '#fcf0cc',
    ink: '#26180f',
    pine: '#496e35',
    pineLight: '#7fa653',
    crimson: '#cf3529',
    crimsonBright: '#f26144',
    gold: '#ffe169',
    ember: '#f59b1a',
    skyDeep: '#2c4b8c',
    skyMid: '#6691d9',
    snow: '#dceaff',
    outline: '#1e130f',
    // Extended 16-bit shading & portrait tokens
    parchmentShade: '#e6d29c',
    skin: '#f5b97a',
    skinShade: '#d68949',
    hair: '#783c18',
    hairLight: '#bd6c28',
    warmGlow: '#ffc94d',
    coldBlue: '#446eb8',
    coldGlow: '#a8c9ff',
    hearthBrick: '#69391e',
    hearthBrickDark: '#402011',
    uiPanel: '#301e13',
    uiBorder: '#deaa52',
  },
};

export const PALETTE_ORDER = [
  'pineHearth',
  'twilightFrost',
  'crimsonEmber',
  'goldenStorybook',
];

/**
 * Automatic 4-Age Color Script mapper (Art Director's locked sequence):
 *   Age 1 (Dawn Hearth)       -> 'crimsonEmber'
 *   Age 2 (Age of Letters)    -> 'goldenStorybook'
 *   Age 3 (World & Guilds)    -> 'pineHearth'
 *   Age 4 (Malls & Future)    -> 'twilightFrost'
 *   Title / Menu (null / 0)   -> 'pineHearth'
 * @param {number|null|undefined} eraId
 * @returns {string}
 */
export function getEraPaletteKey(eraId) {
  const era = Number(eraId);
  if (!Number.isFinite(era) || era <= 0) return 'pineHearth';
  if (era === 1) return 'crimsonEmber';
  if (era === 2) return 'goldenStorybook';
  if (era === 3) return 'pineHearth';
  return 'twilightFrost';
}

/**
 * Resolves a palette by key or returns an already-resolved palette object.
 * Defaults safely to `pineHearth` (#1 Classic Pine & Hearth).
 * @param {string|object} key
 * @returns {object}
 */
export function getPalette(key) {
  if (key && typeof key === 'object' && key.outline && key.parchment) {
    return key;
  }
  return PALETTES[key] || PALETTES.pineHearth;
}

/**
 * Optionally applies all semantic palette tokens as CSS custom properties
 * (e.g. `--npm-parchment`, `--npm-outline`) so DOM chrome stays 100% locked
 * to the active SNES palette.
 * @param {string|object} palOrKey
 * @param {HTMLElement} [root=document.documentElement]
 */
export function applyPaletteToCSS(palOrKey, root) {
  const pal = getPalette(palOrKey);
  const target = root || (typeof document !== 'undefined' ? document.documentElement : null);
  if (!target || !target.style) return pal;
  for (const [k, v] of Object.entries(pal)) {
    if (typeof v === 'string' && v.startsWith('#')) {
      target.style.setProperty(`--npm-${k}`, v);
    }
  }
  return pal;
}
