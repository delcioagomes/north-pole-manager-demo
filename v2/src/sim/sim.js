// North Pole Manager v2 — Headless Deterministic Simulation Core
// 100% pure JS, zero DOM/Canvas references, seeded PRNG (mulberry32).

import {
  DIFFICULTIES,
  resolveDifficulty,
  ERAS,
  ROLES,
  DELIVERY_MODES,
  SLEIGH_TUNES,
  ELF_RANKS,
  ELF_RANK_XP,
  ELF_TRAITS,
  INITIAL_HELPERS,
  HIREABLE_ELVES,
  REGIONS,
  TOY_TIERS,
  UPGRADES,
  LETTER_POOL,
  STOP_TEMPLATES,
  SANTA_LINEAGE,
  HQ_EXCAVATE_COST,
  HQ_ROOM_TYPES,
  HQ_ROOM_SIZES,
  PRESENT_RECIPES,
  SANTA_STAT_KEYS,
  SANTA_STAT_LABELS,
  ECONOMY_TIERS,
  SUPPLY_TRADES,
  WINTER_EVENTS,
} from './data.js';

export { SANTA_STAT_KEYS, SANTA_STAT_LABELS, HQ_ROOM_SIZES, ECONOMY_TIERS, SUPPLY_TRADES };

export function mulberry32(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function stepRng(state) {
  let a = ((state.rngState >>> 0) + 0x6d2b79f5) >>> 0;
  state.rngState = a;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function round2(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

function sanitizeSantaStats(rawStats = {}) {
  const out = {};
  for (const key of SANTA_STAT_KEYS) {
    const val = Number(rawStats?.[key]);
    out[key] = Number.isFinite(val) ? clamp(Math.round(val), 1, 10) : 6;
  }
  return out;
}

function getSantaEnduranceMult(state) {
  const santaEndurance = clamp(Number(state?.santaStats?.endurance ?? 6), 1, 10);
  const baseMult = clamp(1 - (santaEndurance - 5) * 0.06, 0.5, 1.4);
  const mrsClausMult = state?.mrsClaus ? 0.7 : 1.0;
  return baseMult * mrsClausMult;
}

function applySantaFatigue(state, rawGain) {
  const raw = Number(rawGain) || 0;
  if (raw <= 0) return 0;
  const gain = Math.max(1, Math.round(raw * getSantaEnduranceMult(state)));
  const before = clamp(Math.round(Number(state.santaFatigue) || 0), 0, 100);
  state.santaFatigue = clamp(before + gain, 0, 100);
  if (state.santaFatigue >= 85) {
    state.santaSick = true;
  }
  return state.santaFatigue - before;
}

function syncEconomy(state) {
  if (!state.resources) {
    state.resources = { food: 0, materials: 0, gifts: 0 };
  }
  state.resources.food = Math.max(0, Math.round(Number(state.resources.food) || 0));
  state.resources.materials = Math.max(0, Math.round(Number(state.resources.materials) || 0));
  state.resources.gifts = Math.max(0, Math.round(Number(state.resources.gifts) || 0));
  if (!state.economy || typeof state.economy !== 'object') {
    state.economy = {
      food: state.resources.food,
      wood: state.resources.materials,
      metal: (state.era || 1) >= 3 ? 6 : 0,
      plastics: (state.era || 1) >= 4 ? 6 : 0,
    };
  }
  state.economy.food = state.resources.food;
  state.economy.wood = state.resources.materials;
  state.economy.metal = Math.max(0, Math.round(Number(state.economy.metal) || 0));
  state.economy.plastics = Math.max(0, Math.round(Number(state.economy.plastics) || 0));
  if (state.stock && typeof state.stock === 'object') {
    state.stock.wood = state.resources.materials;
  }
  state.food = state.resources.food;
  state.materials = state.resources.materials;
  return state;
}

function computeUnlocksForYear(year, era) {
  return {
    preflight: year >= 2,
    desk: year >= 3 || era >= 2,
    upgrades: year >= 3 || era >= 2,
    worldMap: year >= 6 || era >= 3,
    hireFire: year >= 6 || era >= 3,
    malls: year >= 9 || era >= 4,
  };
}

function getUpgradeEffects(upgradeIds) {
  const acc = {
    forecastTighten: 0,
    materialsPerYear: 0,
    upkeepFoodDelta: 0,
    upkeepMaterialsDelta: 0,
    magicMult: 1,
    capacityBonus: 0,
    windowBonus: 0,
    postRunMoraleDelta: 0,
    moralePerYear: 0,
    hungerPenaltyMult: 1,
    craftSpeedMult: 1,
    freeGiftsPerYear: 0,
    spoilPenaltyBonus: 0,
    mallCounterPerYear: 0,
    robotUnrestMoraleDelta: 0,
    endsRobotUnrest: false,
  };

  const ids = Array.isArray(upgradeIds) ? upgradeIds : [];
  for (const id of ids) {
    const upg = UPGRADES.find((u) => u.id === id);
    if (!upg) continue;
    const e = upg.effects;
    if (e.forecastTighten) acc.forecastTighten += e.forecastTighten;
    if (e.materialsPerYear) acc.materialsPerYear += e.materialsPerYear;
    if (e.upkeepFoodDelta) acc.upkeepFoodDelta += e.upkeepFoodDelta;
    if (e.upkeepMaterialsDelta) acc.upkeepMaterialsDelta += e.upkeepMaterialsDelta;
    if (e.magicMult) acc.magicMult *= e.magicMult;
    if (e.capacityBonus) acc.capacityBonus += e.capacityBonus;
    if (e.windowBonus) acc.windowBonus += e.windowBonus;
    if (e.postRunMoraleDelta) acc.postRunMoraleDelta += e.postRunMoraleDelta;
    if (e.moralePerYear) acc.moralePerYear += e.moralePerYear;
    if (e.hungerPenaltyMult) acc.hungerPenaltyMult *= e.hungerPenaltyMult;
    if (e.craftSpeedMult) acc.craftSpeedMult *= e.craftSpeedMult;
    if (e.freeGiftsPerYear) acc.freeGiftsPerYear += e.freeGiftsPerYear;
    if (e.spoilPenaltyBonus) acc.spoilPenaltyBonus += e.spoilPenaltyBonus;
    if (e.mallCounterPerYear) acc.mallCounterPerYear += e.mallCounterPerYear;
    if (e.robotUnrestMoraleDelta) acc.robotUnrestMoraleDelta += e.robotUnrestMoraleDelta;
    if (e.endsRobotUnrest) acc.endsRobotUnrest = true;
  }

  if (acc.endsRobotUnrest) {
    acc.robotUnrestMoraleDelta = 0;
  }

  return acc;
}

export function isGuildWalkout(state) {
  const upgrades = Array.isArray(state?.upgrades) ? state.upgrades : [];
  if (!upgrades.includes('toy_robots') || upgrades.includes('elf_charter')) {
    return false;
  }
  const helpers = Array.isArray(state?.helpers) ? state.helpers : [];
  const avgMorale =
    helpers.length > 0
      ? helpers.reduce((sum, h) => sum + (Number(h.morale) || 0), 0) / helpers.length
      : 100;
  const unrestYears = Number(state?.robotUnrestYears) || 0;
  return avgMorale < 40 || unrestYears >= 2;
}

function generateLettersForYear(state) {
  if (state.era < 2) return [];
  if (!Array.isArray(state.seenLetterIds)) {
    state.seenLetterIds = [];
  }
  const seenIds = new Set(state.seenLetterIds);
  const prevIds = new Set(Array.isArray(state.lastLetterIds) ? state.lastLetterIds : []);

  // Draw era-appropriate letters first (strictly matching current era when available)
  let eraPool = LETTER_POOL.filter((l) => l.era === state.era && l.minYear <= state.year);
  if (eraPool.length < 4) {
    eraPool = LETTER_POOL.filter((l) => l.era === state.era);
  }
  if (eraPool.length === 0) {
    eraPool = LETTER_POOL.filter((l) => l.minYear <= state.year);
  }

  // Era 2 (Y3-Y5): 4/yr; Era 3 (Y6-Y8): 4/yr; Era 4 (Y9-Y12): 3/yr -> drawn from 180 unique letters (60 per era), 0 repeats across 12-yr campaign!
  const targetCount = state.era === 4 ? 3 : 4;

  // Strictly prefer unseen letters so a 12-year campaign NEVER repeats a letter
  const unseen = eraPool.filter((l) => !seenIds.has(l.id));
  const fresh = eraPool.filter((l) => !prevIds.has(l.id));
  const stale = eraPool.filter((l) => prevIds.has(l.id));
  const picked = [];
  const pickedIds = new Set();

  const takeOne = (pool) => {
    const avail = pool.filter((l) => !pickedIds.has(l.id));
    if (avail.length === 0) return false;
    const idx = Math.floor(stepRng(state) * avail.length);
    const chosen = avail[idx];
    picked.push(chosen);
    pickedIds.add(chosen.id);
    return true;
  };

  // Prioritize 1 unseen Heirloom and 1 unseen Nuisance when available
  takeOne(unseen.filter((l) => l.tag === 'heirloom'));
  takeOne(unseen.filter((l) => l.tag === 'nuisance'));

  // Cycle 22: In Era 3+, prioritize at least 1 unseen letter from state.focusRegionId when available
  if (state.era >= 3 && state.focusRegionId) {
    const hasFocusLetter = picked.some((l) => l.regionId === state.focusRegionId);
    if (!hasFocusLetter && picked.length < targetCount) {
      takeOne(unseen.filter((l) => l.regionId === state.focusRegionId));
    }
  }

  // Wave 2 (Cycles 576–660): Family continuity draw bonus — at most 1 unseen follow-up for a remembered non-nuisance family
  if (picked.length < targetCount && state.letterMemory && typeof state.letterMemory === 'object') {
    const rememberedFamilies = new Set(
      Object.entries(state.letterMemory)
        .filter(([family, entry]) => {
          if (!family || !entry || (Number(entry.niceCount) || 0) + (Number(entry.coalCount) || 0) <= 0) {
            return false;
          }
          return LETTER_POOL.some((l) => l.family === family && l.tag !== 'nuisance');
        })
        .map(([family]) => family)
    );
    if (
      rememberedFamilies.size > 0 &&
      !picked.some((l) => l.tag !== 'nuisance' && l.family && rememberedFamilies.has(l.family))
    ) {
      takeOne(unseen.filter((l) => l.tag !== 'nuisance' && l.family && rememberedFamilies.has(l.family)));
    }
  }

  // Fill remaining slots from unseen era-appropriate letters first
  while (picked.length < targetCount && takeOne(unseen)) {
    // keep drawing distinct unseen letters
  }
  // Only after exhausting all 60 letters in an era (deep endless play), draw non-consecutive fresh letters
  while (picked.length < targetCount && takeOne(fresh)) {
    // endless fallback
  }
  while (picked.length < targetCount && takeOne(stale)) {
    // last-resort fallback
  }

  state.lastLetterIds = picked.map((l) => l.id);
  for (const l of picked) {
    if (!seenIds.has(l.id)) {
      seenIds.add(l.id);
      state.seenLetterIds.push(l.id);
    }
  }

  return picked.map((l, idx) => ({
    ...l,
    instanceId: `${l.id}_y${state.year}_${idx}`,
    verdict: null, // 'nice' | 'coal' | null
  }));
}

function sanitizeWinterEvent(rawEvent) {
  const id = typeof rawEvent === 'string' ? rawEvent : rawEvent?.id;
  if (!id) return null;
  const def = WINTER_EVENTS.find((ev) => ev.id === id);
  if (!def) return null;
  const cloned = { ...def, effects: { ...(def.effects || {}) } };
  if (Array.isArray(def.choices)) {
    cloned.choices = def.choices.map((c) => ({ ...c, effects: { ...(c.effects || {}) } }));
  }
  return cloned;
}

const EVENT_EFFECT_ADDITIVE_KEYS = [
  'foodDelta',
  'woodDelta',
  'beliefDelta',
  'moraleDelta',
  'mallDelta',
  'demandMod',
];
const EVENT_EFFECT_ALLOWED_KEYS = [...EVENT_EFFECT_ADDITIVE_KEYS, 'craftMult'];

function sanitizeEventEcho(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  const summary = typeof raw.summary === 'string' ? raw.summary.trim() : '';
  if (!title || !summary) return null;
  const rawEffects = raw.effects;
  if (!rawEffects || typeof rawEffects !== 'object' || Array.isArray(rawEffects)) return null;
  const cleanEffects = {};
  for (const key of EVENT_EFFECT_ALLOWED_KEYS) {
    const val = rawEffects[key];
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    if (key === 'craftMult' && val <= 0) continue;
    cleanEffects[key] = val;
  }
  if (Object.keys(cleanEffects).length === 0) return null;
  return {
    sourceEventId: typeof raw.sourceEventId === 'string' && raw.sourceEventId.trim() ? raw.sourceEventId.trim() : null,
    sourceChoiceId: typeof raw.sourceChoiceId === 'string' && raw.sourceChoiceId.trim() ? raw.sourceChoiceId.trim() : null,
    title,
    summary,
    effects: cleanEffects,
  };
}

export function combineEventEffects(baseFx, echoFx) {
  const b = baseFx && typeof baseFx === 'object' && !Array.isArray(baseFx) ? baseFx : null;
  const e = echoFx && typeof echoFx === 'object' && !Array.isArray(echoFx) ? echoFx : null;
  if (!b && !e) return null;
  const out = {};
  for (const key of EVENT_EFFECT_ADDITIVE_KEYS) {
    const bHas = b && typeof b[key] === 'number' && Number.isFinite(b[key]);
    const eHas = e && typeof e[key] === 'number' && Number.isFinite(e[key]);
    if (bHas || eHas) {
      const sum = (bHas ? b[key] : 0) + (eHas ? e[key] : 0);
      out[key] = key === 'demandMod' ? Math.round(sum * 10000) / 10000 : sum;
    }
  }
  const bMult = b && typeof b.craftMult === 'number' && Number.isFinite(b.craftMult) && b.craftMult > 0 ? b.craftMult : null;
  const eMult = e && typeof e.craftMult === 'number' && Number.isFinite(e.craftMult) && e.craftMult > 0 ? e.craftMult : null;
  if (bMult !== null || eMult !== null) {
    out.craftMult = Math.round(((bMult ?? 1) * (eMult ?? 1)) * 10000) / 10000;
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function getEffectiveEventEffects(state) {
  const ev = sanitizeWinterEvent(state?.annualEvent);
  if (!ev) return null;
  const choiceId = state?.annualEventChoiceId;
  if (choiceId && Array.isArray(ev.choices)) {
    const chosen = ev.choices.find((c) => c.id === choiceId);
    if (chosen && chosen.effects && typeof chosen.effects === 'object') {
      return { ...chosen.effects };
    }
  }
  if (
    state?.annualEvent &&
    typeof state.annualEvent === 'object' &&
    state.annualEvent.effects &&
    typeof state.annualEvent.effects === 'object'
  ) {
    return { ...state.annualEvent.effects };
  }
  return { ...(ev.effects || {}) };
}

export function applyWinterEventChoice(state, optionId) {
  const next = cloneState(state);
  const canonical = sanitizeWinterEvent(next.annualEvent);
  if (!canonical || !Array.isArray(canonical.choices) || canonical.choices.length === 0) {
    next.lastNotice = 'No interactive choice available for the active winter event.';
    return next;
  }
  if (next.annualEventChoiceId) {
    const decided = canonical.choices.find((c) => c.id === next.annualEventChoiceId);
    const decidedLabel = decided ? decided.label : next.annualEventChoiceId;
    next.lastNotice = `Already decided "${decidedLabel}" for ${canonical.name} this winter.`;
    return next;
  }
  const choice = canonical.choices.find((c) => c.id === optionId);
  if (!choice) {
    next.lastNotice = `Invalid winter event option: ${optionId}.`;
    return next;
  }
  next.annualEventChoiceId = choice.id;
  next.annualEvent = {
    ...canonical,
    defaultSummary: canonical.summary,
    effects: { ...(choice.effects || {}) },
  };
  next.pendingEventEcho = choice.echo
    ? sanitizeEventEcho({
        sourceEventId: canonical.id,
        sourceChoiceId: choice.id,
        title: choice.echo.title,
        summary: choice.echo.summary,
        effects: choice.echo.effects,
      })
    : null;
  next.lastNotice = `${canonical.name}: chose "${choice.label}" — ${choice.summary}`;
  return next;
}

function pickAnnualWinterEvent(state, prevEventId = null) {
  const era = clamp(Math.floor(Number(state.era) || 1), 1, 4);
  const eligible = WINTER_EVENTS.filter((ev) => ev.minEra <= era && era <= ev.maxEra);
  if (eligible.length === 0) return null;
  const pool =
    eligible.length > 1 && prevEventId
      ? eligible.filter((ev) => ev.id !== prevEventId)
      : eligible;
  const choices = pool.length > 0 ? pool : eligible;
  const chosen = choices[Math.floor(stepRng(state) * choices.length)];
  return chosen ? sanitizeWinterEvent(chosen) : null;
}

export function sanitizeStats(rawStats) {
  const src = rawStats && typeof rawStats === 'object' && !Array.isArray(rawStats) ? rawStats : {};
  const toCount = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0);
  return {
    totalGiftsDelivered: toCount(src.totalGiftsDelivered),
    totalLettersJudged: toCount(src.totalLettersJudged),
    peakStreak: toCount(src.peakStreak),
    totalRoomsBuilt: toCount(src.totalRoomsBuilt),
    walkoutsSurvived: toCount(src.walkoutsSurvived),
  };
}

function hydrateHelper(raw) {
  const def =
    INITIAL_HELPERS.find((h) => h.id === raw?.id) ||
    HIREABLE_ELVES.find((h) => h.id === raw?.id) ||
    INITIAL_HELPERS[0];
  const mergedStats = {
    craft: clamp(Number(raw?.stats?.craft ?? def.stats?.craft ?? 5), 1, 10),
    speed: clamp(Number(raw?.stats?.speed ?? def.stats?.speed ?? 5), 1, 10),
    cheer: clamp(Number(raw?.stats?.cheer ?? def.stats?.cheer ?? 5), 1, 10),
    stamina: clamp(Number(raw?.stats?.stamina ?? def.stats?.stamina ?? 5), 1, 10),
  };
  const fatigue = clamp(Math.round(Number(raw?.fatigue ?? 0)), 0, 100);
  const rank = clamp(Math.floor(Number(raw?.rank ?? 0)), 0, ELF_RANKS.length - 1);
  const trait = raw?.trait || def.trait || 'Steady Hands';
  const roomCoord =
    raw?.roomCoord &&
    Number.isInteger(raw.roomCoord.row) &&
    Number.isInteger(raw.roomCoord.col)
      ? { row: raw.roomCoord.row, col: raw.roomCoord.col }
      : { ...(def.roomCoord || { row: 1, col: 3 }) };
  const portrait = {
    hairColor: '#6B4423',
    skinTone: '#F2C9A5',
    hatStyle: 'pointy_knit',
    scarfColor: '#C84B31',
    glasses: false,
    freckles: false,
    ...(def.portrait || {}),
    ...(raw?.portrait || {}),
  };

  return {
    ...def,
    ...raw,
    country: raw?.country || def.country || 'Norway',
    trait,
    traitDesc: raw?.traitDesc || ELF_TRAITS[trait] || def.traitDesc || '',
    stats: mergedStats,
    portrait,
    age: Math.max(18, Math.floor(Number(raw?.age ?? def.age ?? 24))),
    xp: Math.max(0, Math.floor(Number(raw?.xp ?? 0))),
    rank,
    fatigue,
    exhausted: fatigue >= 75,
    roomCoord,
  };
}

function createInitialHq(era = 1, startFromScratch = false) {
  const grid = startFromScratch
    ? [
        // Row 0: Snowy Surface — Campfire/Cave Shaft at (0,2), open buildable plots at (0,1)&(0,3), snow-drifts at (0,0)&(0,4)
        [
          { row: 0, col: 0, status: 'excavatable', type: null, level: 0, size: null, unlockEra: 1 },
          { row: 0, col: 1, status: 'empty', type: null, level: 0, size: null, unlockEra: 1 },
          { row: 0, col: 2, status: 'built', type: 'lift', level: 1, size: 'small', unlockEra: 1 },
          { row: 0, col: 3, status: 'empty', type: null, level: 0, size: null, unlockEra: 1 },
          { row: 0, col: 4, status: 'excavatable', type: null, level: 0, size: null, unlockEra: 1 },
        ],
        // Row 1: Upper Permafrost — Cave Shaft at (1,2), 2 open cave alcoves at (1,1)&(1,3), 2 diggable cave walls at (1,0)&(1,4)
        [
          { row: 1, col: 0, status: 'excavatable', type: null, level: 0, size: null, unlockEra: 1 },
          { row: 1, col: 1, status: 'empty', type: null, level: 0, size: null, unlockEra: 1 },
          { row: 1, col: 2, status: 'built', type: 'lift', level: 1, size: 'small', unlockEra: 1 },
          { row: 1, col: 3, status: 'empty', type: null, level: 0, size: null, unlockEra: 1 },
          { row: 1, col: 4, status: 'excavatable', type: null, level: 0, size: null, unlockEra: 1 },
        ],
        // Row 2: Mid Permafrost (Unlocks in Age 2)
        [0, 1, 2, 3, 4].map((col) => ({
          row: 2,
          col,
          status: 'locked',
          type: null,
          level: 0,
          size: null,
          unlockEra: 2,
        })),
        // Row 3: Deep Permafrost (Unlocks in Age 3-4)
        [0, 1, 2, 3, 4].map((col) => ({
          row: 3,
          col,
          status: 'locked',
          type: null,
          level: 0,
          size: null,
          unlockEra: 3,
        })),
      ]
    : [
        // Row 0: Snowy Surface (Established Era 2+ Fast-Start HQ)
        [
          { row: 0, col: 0, status: 'excavatable', type: null, level: 0, size: null, unlockEra: 1 },
          { row: 0, col: 1, status: 'built', type: 'stables', level: 1, size: 'small', unlockEra: 1 },
          { row: 0, col: 2, status: 'built', type: 'lift', level: 1, size: 'small', unlockEra: 1 },
          { row: 0, col: 3, status: 'built', type: 'sleigh_bay', level: 1, size: 'small', unlockEra: 1 },
          { row: 0, col: 4, status: 'excavatable', type: null, level: 0, size: null, unlockEra: 1 },
        ],
        // Row 1: Upper Permafrost
        [
          { row: 1, col: 0, status: 'excavatable', type: null, level: 0, size: null, unlockEra: 1 },
          { row: 1, col: 1, status: 'built', type: 'quarters', level: 1, size: 'small', unlockEra: 1 },
          { row: 1, col: 2, status: 'built', type: 'lift', level: 1, size: 'small', unlockEra: 1 },
          { row: 1, col: 3, status: 'built', type: 'workshop', level: 1, size: 'small', unlockEra: 1 },
          { row: 1, col: 4, status: 'excavatable', type: null, level: 0, size: null, unlockEra: 1 },
        ],
        // Row 2: Mid Permafrost (Unlocks in Age 2)
        [0, 1, 2, 3, 4].map((col) => ({
          row: 2,
          col,
          status: 'locked',
          type: null,
          level: 0,
          size: null,
          unlockEra: 2,
        })),
        // Row 3: Deep Permafrost (Unlocks in Age 3-4)
        [0, 1, 2, 3, 4].map((col) => ({
          row: 3,
          col,
          status: 'locked',
          type: null,
          level: 0,
          size: null,
          unlockEra: 3,
        })),
      ];

  const hq = {
    rows: 4,
    cols: 5,
    excavateCost: HQ_EXCAVATE_COST,
    grid,
  };
  syncHqForEra(hq, era);
  // Fast-start Era 2+ comes with a starter Small Dormitory (+2 beds -> 4/4 beds for the 4 Era-2 elves)
  if (!startFromScratch && era >= 2 && hq.grid[2] && hq.grid[2][1]) {
    hq.grid[2][1] = {
      row: 2,
      col: 1,
      status: 'built',
      type: 'dormitory',
      level: 1,
      size: 'small',
      unlockEra: 2,
    };
  }
  return hq;
}

function syncHqForEra(hq, era) {
  if (!hq || !Array.isArray(hq.grid)) return;
  for (let r = 0; r < hq.grid.length; r++) {
    const rowArr = hq.grid[r];
    if (!Array.isArray(rowArr)) continue;
    for (let c = 0; c < rowArr.length; c++) {
      const cell = rowArr[c];
      if (cell && cell.status === 'locked' && era >= (cell.unlockEra || 1)) {
        if (c === 2) {
          cell.status = 'built';
          cell.type = 'lift';
          cell.level = 1;
          cell.size = 'small';
        } else {
          cell.status = 'excavatable';
          cell.type = null;
          cell.level = 0;
          cell.size = null;
        }
      }
    }
  }
}

function getHqCell(hq, row, col) {
  if (!hq || !Array.isArray(hq.grid)) return null;
  if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
  if (row < 0 || row >= hq.grid.length) return null;
  const rowArr = hq.grid[row];
  if (!Array.isArray(rowArr) || col < 0 || col >= rowArr.length) return null;
  return rowArr[col] || null;
}

function getPreferredRoomTypesForRole(role) {
  if (role === 'craft') return ['workshop', 'packaging', 'rd_lab'];
  if (role === 'gather') return ['stables', 'kitchen', 'sleigh_bay'];
  if (role === 'rest') return ['quarters', 'dormitory', 'mess_hall'];
  return ['workshop', 'stables', 'kitchen', 'quarters'];
}

function roomMatchesElfRole(roomType, role) {
  if (!roomType || roomType === 'lift') return false;
  return getPreferredRoomTypesForRole(role).includes(roomType);
}

function findBestBuiltRoomForElf(hq, role) {
  const grid = hq?.grid;
  if (Array.isArray(grid)) {
    const prefs = getPreferredRoomTypesForRole(role);
    for (const targetType of prefs) {
      for (let r = 0; r < grid.length; r++) {
        const rowArr = grid[r];
        if (!Array.isArray(rowArr)) continue;
        for (let c = 0; c < rowArr.length; c++) {
          const cell = rowArr[c];
          if (cell && cell.status === 'built' && cell.type === targetType) {
            return { row: r, col: c };
          }
        }
      }
    }
  }
  return { row: 1, col: 2 };
}

function computeSingleRoomEffects(roomType, level = 1, size = 'small') {
  const lvl = clamp(Math.floor(Number(level) || 1), 1, 3);
  const sz = HQ_ROOM_SIZES[size] ? size : 'small';
  const sizeDef = HQ_ROOM_SIZES[sz];
  const sizeTier = sz === 'large' ? 3 : sz === 'medium' ? 2 : 1;
  const sizeBonus = sizeDef.capacityBonus || 0;

  switch (roomType) {
    case 'workshop': {
      const bonusGifts = Math.max(0, lvl - 1);
      const craftPct = Math.round(100 * (1 + sizeBonus));
      return {
        bonusGifts,
        sizeBonus,
        summary: bonusGifts > 0 ? `${craftPct}% Craft, +${bonusGifts} Gifts` : `${craftPct}% Craft`,
      };
    }
    case 'packaging': {
      const bonusGifts = lvl;
      const craftPct = Math.round(sizeBonus * 50);
      return {
        bonusGifts,
        sizeBonus,
        summary: craftPct > 0 ? `+${bonusGifts} Gifts, +${craftPct}% Craft` : `+${bonusGifts} Gifts`,
      };
    }
    case 'sleigh_bay': {
      const capFlat = lvl * 3;
      const bonusGifts = Math.min(2, lvl);
      const deliveryEff = round2(0.02 + lvl * 0.06);
      const flightFatigueTrim = 1 + lvl * 2;
      const capPct = Math.round(sizeBonus * 40);
      const delivPct = Math.round(deliveryEff * 100);
      const capPart =
        capFlat > 0 && capPct > 0
          ? `+${capFlat} Cap (+${capPct}%)`
          : capPct > 0
            ? `+${capPct}% Cap`
            : `+${capFlat} Cap`;
      return {
        capFlat,
        bonusGifts,
        deliveryEff,
        flightFatigueTrim,
        sizeBonus,
        summary: `${capPart}, +${delivPct}% Deliv, +${bonusGifts} Gifts, -${flightFatigueTrim} Flight Fat`,
      };
    }
    case 'stables': {
      const bonusLevels = Math.max(0, lvl - 1);
      const capFlat = 1 + lvl * 2;
      const magicBonus = round2(0.04 + lvl * 0.04);
      const flightFatigueTrim = 1 + lvl * 2;
      const woodSalvage = 1 + lvl;
      const staminaRec = bonusLevels * 4 + Math.round(sizeBonus * 10);
      const capPct = Math.round(sizeBonus * 40);
      const speedPct = Math.round(sizeBonus * 15);
      const magicPct = Math.round(magicBonus * 100);
      const capPart = capPct > 0 ? `+${capFlat} Cap (+${capPct}%)` : `+${capFlat} Cap`;
      return {
        bonusLevels,
        capFlat,
        magicBonus,
        flightFatigueTrim,
        woodSalvage,
        sizeBonus,
        summary: `${capPart}, +${magicPct}% Magic, +${woodSalvage} Wood/yr, -${flightFatigueTrim} Flight Fat, +${staminaRec} Stam, +${speedPct}% Spd`,
      };
    }
    case 'quarters': {
      const santaRecover = Math.round((30 + lvl * 10) * (1 + sizeBonus * 0.5));
      const passiveFatigueTrim = (lvl - 1) * 2 + Math.round(sizeBonus * 4);
      return {
        lvl,
        sizeBonus,
        santaRecover,
        passiveFatigueTrim,
        summary: `-${santaRecover} Rest Fat, -${passiveFatigueTrim} Flight Fat`,
      };
    }
    case 'kitchen': {
      const baseFoodByLvl = lvl === 1 ? 5 : lvl === 2 ? 8 : 12;
      const foodPerYear = Math.round(baseFoodByLvl * (sizeDef.outputMult || 1.0));
      const moraleBonus = lvl === 1 ? 8 : lvl === 2 ? 12 : 16;
      const bonusGifts = 1;
      const magicBonus = round2((lvl === 1 ? 0.04 : lvl === 2 ? 0.07 : 0.10) * (sizeDef.outputMult || 1.0));
      const magicPct = Math.round(magicBonus * 100);
      const fatigueMult = 0.8;
      return {
        foodPerYear,
        moraleBonus,
        bonusGifts,
        magicBonus,
        fatigueMult,
        summary: `+${foodPerYear} Food/yr, +${bonusGifts} Gift, +${magicPct}% Magic, +${moraleBonus} Mor, -20% Fat`,
      };
    }
    case 'dormitory': {
      const beds = sz === 'large' ? 6 : sz === 'medium' ? 4 : 2;
      const moraleBonus = (lvl - 1) * 3;
      const fatigueRecovery = (lvl - 1) * 4;
      return {
        beds,
        moraleBonus,
        fatigueRecovery,
        summary: `+${beds} Beds, +${moraleBonus} Mor, -${fatigueRecovery} Fat`,
      };
    }
    case 'mess_hall': {
      const foodSave = Math.min(3, Math.ceil((sizeTier + lvl - 1) / 2));
      const moraleBonus = sizeTier + lvl * 2 - 1;
      const magicBonus = round2((lvl === 1 ? 0.04 : lvl === 2 ? 0.07 : 0.10) * (sizeDef.outputMult || 1.0));
      const magicPct = Math.round(magicBonus * 100);
      return {
        foodSave,
        moraleBonus,
        magicBonus,
        sizeBonus,
        summary: `-${foodSave} Food/yr, +${moraleBonus} Mor, +${magicPct}% Magic`,
      };
    }
    case 'mailroom': {
      const woodSalvage = Math.min(3, Math.ceil((sizeTier + lvl - 1) / 2));
      const letterBelief = round2(1 + (sizeTier - 1) * 0.5 + (lvl - 1) * 0.5);
      return {
        woodSalvage,
        letterBelief,
        sizeBonus,
        summary: `+${woodSalvage} Wood/yr, +${letterBelief} Ltr Bel`,
      };
    }
    case 'rd_lab': {
      const mallReduction = 2 + (sizeTier - 1) + (lvl - 1);
      const stockBonus = Math.min(3, Math.ceil((sizeTier + lvl - 1) / 2));
      return {
        mallReduction,
        stockBonus,
        sizeBonus,
        summary: `-${mallReduction}% Mall/yr, +${stockBonus} Gear/Mag`,
      };
    }
    case 'hearth_core': {
      const tolerance = round2(0.05 + (sizeTier - 1) * 0.025 + (lvl - 1) * 0.025);
      const belief = round2(1.5 + (sizeTier - 1) * 0.75 + (lvl - 1) * 0.75);
      return {
        tolerance,
        belief,
        sizeBonus,
        summary: `+${tolerance} SweetSpot, +${belief} Bel`,
      };
    }
    default:
      return { summary: '' };
  }
}

export function getRoomEffectSummary(roomType, level = 1, size = 'small') {
  return computeSingleRoomEffects(roomType, level, size).summary || '';
}

function getHqRoomSummary(state) {
  const summary = {
    quartersLevel: 0,
    quartersSizeBonus: 0,
    quartersPassiveFatigueTrim: 0,
    messHallCount: 0,
    messHallSizeBonus: 0,
    messHallFoodSave: 0,
    messHallMoraleBonus: 0,
    messHallMagicBonus: 0,
    mailroomCount: 0,
    mailroomSizeBonus: 0,
    mailroomWoodSalvage: 0,
    mailroomBeliefBonus: 0,
    rdLabCount: 0,
    rdLabSizeBonus: 0,
    rdLabMallReduction: 0,
    rdLabStockBonus: 0,
    hearthCoreCount: 0,
    hearthCoreSizeBonus: 0,
    hearthCoreTolerance: 0,
    hearthCoreBelief: 0,
    workshopCount: 0,
    workshopMaxLevel: 0,
    workshopBonusLevels: 0,
    workshopSizeBonus: 0,
    packagingCount: 0,
    packagingLevels: 0,
    packagingSizeBonus: 0,
    stablesBonusLevels: 0,
    stablesCapFlat: 0,
    stablesMagicBonus: 0,
    stablesFatigueTrim: 0,
    stablesWoodSalvage: 0,
    stablesSizeBonus: 0,
    sleighBaySizeBonus: 0,
    sleighBayCapFlat: 0,
    sleighBayBonusGifts: 0,
    sleighBayDeliveryEff: 0,
    sleighBayFatigueTrim: 0,
    sleighBayMaxLevel: 0,
    kitchenCount: 0,
    kitchenFoodPerYear: 0,
    kitchenMoraleBonus: 0,
    kitchenBonusGifts: 0,
    kitchenMagicBonus: 0,
    dormitoryBeds: 0,
    dormitoryMoraleBonus: 0,
    dormitoryFatigueRecovery: 0,
  };
  const grid = state?.hq?.grid;
  if (!Array.isArray(grid)) return summary;
  for (const rowArr of grid) {
    if (!Array.isArray(rowArr)) continue;
    for (const cell of rowArr) {
      if (!cell || cell.status !== 'built' || !cell.type) continue;
      const lvl = Math.max(1, Number(cell.level) || 1);
      const sz = HQ_ROOM_SIZES[cell.size] ? cell.size : 'small';
      const fx = computeSingleRoomEffects(cell.type, lvl, sz);
      if (cell.type === 'quarters') {
        summary.quartersLevel = Math.max(summary.quartersLevel, lvl);
        summary.quartersSizeBonus = round2(summary.quartersSizeBonus + fx.sizeBonus);
        summary.quartersPassiveFatigueTrim += fx.passiveFatigueTrim;
      } else if (cell.type === 'mess_hall') {
        summary.messHallCount += 1;
        summary.messHallSizeBonus = round2(summary.messHallSizeBonus + fx.sizeBonus);
        summary.messHallFoodSave += fx.foodSave;
        summary.messHallMoraleBonus += fx.moraleBonus;
        summary.messHallMagicBonus = round2(summary.messHallMagicBonus + fx.magicBonus);
      } else if (cell.type === 'kitchen') {
        summary.kitchenCount += 1;
        summary.kitchenFoodPerYear += fx.foodPerYear;
        summary.kitchenMoraleBonus += fx.moraleBonus;
        summary.kitchenBonusGifts += fx.bonusGifts;
        summary.kitchenMagicBonus = round2(summary.kitchenMagicBonus + fx.magicBonus);
      } else if (cell.type === 'dormitory') {
        summary.dormitoryBeds += fx.beds;
        summary.dormitoryMoraleBonus += fx.moraleBonus;
        summary.dormitoryFatigueRecovery += fx.fatigueRecovery;
      } else if (cell.type === 'mailroom') {
        summary.mailroomCount += 1;
        summary.mailroomSizeBonus = round2(summary.mailroomSizeBonus + fx.sizeBonus);
        summary.mailroomWoodSalvage += fx.woodSalvage;
        summary.mailroomBeliefBonus = round2(summary.mailroomBeliefBonus + fx.letterBelief);
      } else if (cell.type === 'rd_lab') {
        summary.rdLabCount += 1;
        summary.rdLabSizeBonus = round2(summary.rdLabSizeBonus + fx.sizeBonus);
        summary.rdLabMallReduction += fx.mallReduction;
        summary.rdLabStockBonus += fx.stockBonus;
      } else if (cell.type === 'hearth_core') {
        summary.hearthCoreCount += 1;
        summary.hearthCoreSizeBonus = round2(summary.hearthCoreSizeBonus + fx.sizeBonus);
        summary.hearthCoreTolerance = round2(summary.hearthCoreTolerance + fx.tolerance);
        summary.hearthCoreBelief = round2(summary.hearthCoreBelief + fx.belief);
      } else if (cell.type === 'workshop') {
        summary.workshopCount += 1;
        summary.workshopMaxLevel = Math.max(summary.workshopMaxLevel, lvl);
        summary.workshopBonusLevels += fx.bonusGifts;
        summary.workshopSizeBonus = round2(summary.workshopSizeBonus + fx.sizeBonus);
      } else if (cell.type === 'packaging') {
        summary.packagingCount += 1;
        summary.packagingLevels += fx.bonusGifts;
        summary.packagingSizeBonus = round2(summary.packagingSizeBonus + fx.sizeBonus);
      } else if (cell.type === 'stables') {
        summary.stablesBonusLevels += fx.bonusLevels;
        summary.stablesCapFlat += fx.capFlat;
        summary.stablesMagicBonus = round2(summary.stablesMagicBonus + fx.magicBonus);
        summary.stablesFatigueTrim += fx.flightFatigueTrim;
        summary.stablesWoodSalvage += fx.woodSalvage;
        summary.stablesSizeBonus = round2(summary.stablesSizeBonus + fx.sizeBonus);
      } else if (cell.type === 'sleigh_bay') {
        summary.sleighBaySizeBonus = round2(summary.sleighBaySizeBonus + fx.sizeBonus);
        summary.sleighBayCapFlat += fx.capFlat;
        summary.sleighBayBonusGifts += fx.bonusGifts;
        summary.sleighBayDeliveryEff = round2(summary.sleighBayDeliveryEff + fx.deliveryEff);
        summary.sleighBayFatigueTrim += fx.flightFatigueTrim;
        summary.sleighBayMaxLevel = Math.max(summary.sleighBayMaxLevel, lvl);
      }
    }
  }
  return summary;
}

export function getDormitoryCapacity(state) {
  const summary = getHqRoomSummary(state);
  return 2 + (summary.dormitoryBeds || 0);
}

export function getHqAdjacencyBonuses(state) {
  const result = {
    links: [],
    bonusGifts: 0,
    craftEfficiency: 0,
    fatigueRecovery: 0,
    moraleBonus: 0,
    reindeerStaminaBonus: 0,
    sleighSpeedBonus: 0,
    mallPressureReduction: 0,
    magicDustPerYear: 0,
  };
  const grid = state?.hq?.grid;
  if (!Array.isArray(grid)) return result;

  const matchesPair = (a, b, t1, t2) =>
    (a === t1 && b === t2) || (a === t2 && b === t1);

  const checkPair = (c1, c2) => {
    if (!c1 || !c2 || c1.status !== 'built' || c2.status !== 'built') return;
    const t1 = c1.type;
    const t2 = c2.type;
    if (!t1 || !t2 || t1 === 'lift' || t2 === 'lift') return;

    const from = { row: c1.row, col: c1.col, type: t1 };
    const to = { row: c2.row, col: c2.col, type: t2 };

    if ((t1 === 'workshop' && t2 === 'workshop') || matchesPair(t1, t2, 'workshop', 'packaging')) {
      result.bonusGifts += 2;
      result.craftEfficiency = round2(result.craftEfficiency + 0.1);
      result.links.push({
        from,
        to,
        key: 'workshop_craft',
        label: '+2 Bonus Gifts & +10% Craft Efficiency',
      });
    } else if (matchesPair(t1, t2, 'quarters', 'mess_hall')) {
      result.fatigueRecovery += 10;
      result.moraleBonus += 5;
      result.links.push({
        from,
        to,
        key: 'quarters_mess',
        label: '-10 Extra Elf Fatigue Recovery & +5 Morale',
      });
    } else if (matchesPair(t1, t2, 'stables', 'sleigh_bay')) {
      result.reindeerStaminaBonus = round2(result.reindeerStaminaBonus + 0.15);
      result.sleighSpeedBonus = round2(result.sleighSpeedBonus + 0.15);
      result.links.push({
        from,
        to,
        key: 'stables_sleigh',
        label: '+15% Reindeer Stamina & Sleigh Speed',
      });
    } else if (matchesPair(t1, t2, 'rd_lab', 'workshop') || matchesPair(t1, t2, 'mailroom', 'rd_lab')) {
      result.mallPressureReduction += 4;
      result.magicDustPerYear += 1;
      result.links.push({
        from,
        to,
        key: 'rd_synergy',
        label: '-4% Mall Pressure & +1 Magic Dust/yr',
      });
    }
  };

  for (let r = 0; r < grid.length; r++) {
    const rowArr = grid[r];
    if (!Array.isArray(rowArr)) continue;
    for (let c = 0; c < rowArr.length; c++) {
      if (c + 1 < rowArr.length) checkPair(rowArr[c], rowArr[c + 1]);
      if (r + 1 < grid.length && Array.isArray(grid[r + 1])) checkPair(rowArr[c], grid[r + 1][c]);
    }
  }

  return result;
}

function hasHqCraftRoom(state) {
  const grid = state?.hq?.grid;
  if (!Array.isArray(grid)) return false;
  for (const rowArr of grid) {
    if (!Array.isArray(rowArr)) continue;
    for (const cell of rowArr) {
      if (cell && cell.status === 'built' && (cell.type === 'workshop' || cell.type === 'packaging')) {
        return true;
      }
    }
  }
  return false;
}

function getTunedDifficulty(difficultyId) {
  return resolveDifficulty(difficultyId);
}

function getHqBuiltRoomCount(state) {
  let count = 0;
  const grid = state?.hq?.grid;
  if (!Array.isArray(grid)) return 0;
  for (const rowArr of grid) {
    if (!Array.isArray(rowArr)) continue;
    for (const cell of rowArr) {
      if (cell && cell.status === 'built' && cell.type && cell.type !== 'lift') {
        count += 1;
      }
    }
  }
  return count;
}

function computeWorkshopPreview(state) {
  const upg = getUpgradeEffects(state.upgrades);
  const hqAdj = getHqAdjacencyBonuses(state);
  const hqSummary = getHqRoomSummary(state);
  const hasCraftRoom = hasHqCraftRoom(state);
  const craftMult = hasCraftRoom ? 1.0 : 0.4;
  const santaSmarts = clamp(Number(state.santaStats?.smarts ?? 6), 1, 10);
  const smartsCraftMult = Math.max(0.6, 1 + (santaSmarts - 5) * 0.04);
  const workshopSizeMult = 1 + (hqSummary.workshopSizeBonus || 0) + (hqSummary.packagingSizeBonus || 0) * 0.5;
  let foodGain = (hqSummary.kitchenFoodPerYear || 0) + (state.mrsClaus ? 3 : 0);
  let materialsGain = upg.materialsPerYear + (hqSummary.mailroomWoodSalvage || 0) + (hqSummary.stablesWoodSalvage || 0);
  let rawCraftPotential = 0;
  let martaResting = false;
  let cheerBeliefBonus = 0;
  let traitBeliefBonus = 0;
  const helperYields = {};

  for (const h of state.helpers) {
    const moraleFactor = clamp(0.55 + (h.morale / 100) * 0.65, 0.45, 1.25);
    const masterMult = (Number(h.rank) || 0) >= 3 ? 1.25 : 1.0;
    const fatigueMult = (Number(h.fatigue) || 0) >= 75 ? 0.85 : 1.0;
    const effMult = masterMult * fatigueMult;

    const craftStat = clamp(Number(h.stats?.craft ?? 5), 1, 10);
    const speedStat = clamp(Number(h.stats?.speed ?? 5), 1, 10);
    const cheerStat = clamp(Number(h.stats?.cheer ?? 5), 1, 10);
    const craftStatMult = 1 + (craftStat - 5) * 0.08;
    const speedStatMult = 1 + (speedStat - 5) * 0.08;

    cheerBeliefBonus += (cheerStat - 5) * 0.25;
    if (h.trait === 'Perfectionist' && h.role === 'craft') {
      traitBeliefBonus += 1.5;
    }

    if (h.role === 'gather') {
      const oonaBonus = h.id === 'oona' ? 2 : 0;
      const noraBonus = h.id === 'nora' ? 2 : 0;
      const bramwellBonus = h.id === 'bramwell' ? 2 : 0;
      const steadyBonus = h.trait === 'Steady Hands' ? 1 : 0;
      const fGain =
        Math.round(h.gatherSkill * 1.45 * moraleFactor * effMult * speedStatMult) +
        oonaBonus +
        noraBonus;
      const mGain =
        Math.round(h.gatherSkill * 1.35 * moraleFactor * effMult * speedStatMult) +
        bramwellBonus +
        steadyBonus;
      foodGain += fGain;
      materialsGain += mGain;
      helperYields[h.id] = `+${fGain} Food, +${mGain} Wood`;
    } else if (h.role === 'craft') {
      const bramBonus = h.id === 'bram' && h.morale >= 60 ? 1 : 0;
      const tinselBonus = h.id === 'tinsel' && state.resources.materials >= 10 ? 1 : 0;
      const craftEff = upg.craftSpeedMult * (1 + hqAdj.craftEfficiency) * smartsCraftMult * workshopSizeMult;
      const baseGGain =
        Math.round(h.craftSkill * 1.35 * moraleFactor * craftEff * effMult * craftStatMult) +
        bramBonus +
        tinselBonus;
      const gGain = Math.round(baseGGain * craftMult);
      rawCraftPotential += gGain;
      helperYields[h.id] = hasCraftRoom ? `Up to +${gGain} Gifts` : `Up to +${gGain} Gifts (40% — no Workshop)`;
    } else if (h.role === 'rest') {
      const restMorale = 14 + Math.round((cheerStat - 5) * 1.5);
      if (h.id === 'marta') {
        martaResting = true;
        helperYields[h.id] = `+${restMorale} Morale (+5 Crew Tea)`;
      } else {
        helperYields[h.id] = `+${restMorale} Morale`;
      }
    }
  }

  rawCraftPotential += hqSummary.workshopBonusLevels + hqSummary.packagingLevels;

  // Apply active seasonal Winter Event effects combined with any active Last Winter Echo
  const echoFx = sanitizeEventEcho(state?.activeEventEcho)?.effects || null;
  const evFx = combineEventEffects(getEffectiveEventEffects(state), echoFx);
  if (evFx && Number.isFinite(evFx.craftMult)) {
    rawCraftPotential = Math.max(0, Math.round(rawCraftPotential * evFx.craftMult));
  }
  if (evFx && Number.isFinite(evFx.foodDelta)) {
    foodGain += evFx.foodDelta;
  }
  if (evFx && Number.isFinite(evFx.woodDelta)) {
    materialsGain += evFx.woodDelta;
  }

  // Expanded workshop Wood efficiency bonus (+1/+2 Wood for workshop+packaging or workshop Lv.2+)
  const hasExpandedWorkshop =
    hqSummary.workshopCount > 0 &&
    (hqSummary.packagingCount > 0 || hqSummary.workshopMaxLevel >= 2);
  if (hasExpandedWorkshop) {
    const workshopWoodEff =
      hqSummary.workshopMaxLevel >= 3 ||
      (hqSummary.packagingCount > 0 && hqSummary.workshopMaxLevel >= 2)
        ? 2
        : 1;
    materialsGain += workshopWoodEff;
  }

  // P2 floor: guarantee minimum pine-fall Wood salvage in Years 1–3 when Wood runs critically low
  if (state.year <= 3 && state.resources.materials < 4) {
    materialsGain = Math.max(4, materialsGain);
  }

  // Developed HQ logistics: expanded camps (3+/4+ built rooms) coordinate timber wagons efficiently
  const builtRoomCount = getHqBuiltRoomCount(state);
  if (state.era >= 2 && builtRoomCount >= 4) {
    materialsGain += state.era >= 3 ? 4 : 3;
  } else if (state.era >= 2 && builtRoomCount >= 3) {
    materialsGain += 2;
  }

  foodGain = Math.max(0, Math.round(foodGain));
  materialsGain = Math.max(0, Math.round(materialsGain));

  const availableMaterials = Math.max(0, state.resources.materials + materialsGain);
  const craftedGifts = Math.min(rawCraftPotential, availableMaterials);
  const materialsSpentOnCraft = craftedGifts;
  const guildWalkout = isGuildWalkout(state);
  const freeGifts = Math.max(
    0,
    upg.freeGiftsPerYear -
      (guildWalkout ? 6 : 0) +
      hqAdj.bonusGifts +
      (hqSummary.sleighBayBonusGifts || 0) +
      (hqSummary.kitchenBonusGifts || 0)
  );
  const totalGiftsAvailable = Math.max(0, state.resources.gifts + craftedGifts + freeGifts);

  const sleighTune = SLEIGH_TUNES[state.preFlight.sleighTune] || SLEIGH_TUNES.balanced;
  const baseCap = state.era === 1 ? 8 : state.era === 2 ? 13 : state.era === 3 ? 20 : 26;
  const stablesCapBonus = (hqSummary.stablesSizeBonus || 0) * 0.4 + (hqSummary.sleighBaySizeBonus || 0) * 0.4;
  const sleighCapacity =
    Math.max(
      4,
      Math.round(baseCap * sleighTune.capacityMod * (1 + upg.capacityBonus + stablesCapBonus))
    ) +
    (hqSummary.sleighBayCapFlat || 0) +
    (hqSummary.stablesCapFlat || 0);
  const projectedDelivered = Math.min(totalGiftsAvailable, sleighCapacity);

  return {
    foodGain,
    materialsGain,
    craftedGifts,
    materialsSpentOnCraft,
    freeGifts,
    totalGiftsAvailable,
    sleighCapacity,
    projectedDelivered,
    hasCraftRoom,
    craftMult,
    martaResting,
    cheerBeliefBonus: round2(clamp(cheerBeliefBonus, -3.0, 3.0)),
    traitBeliefBonus: round2(traitBeliefBonus),
    helperYields,
  };
}

export function getEffectiveSleighSack(state) {
  const preview = computeWorkshopPreview(state);
  const rawStored = Math.max(0, Math.round(Number(state?.resources?.gifts) || 0));
  const totalGifts = Math.max(0, Math.round(Number(preview.projectedDelivered) || 0));
  const storedGifts = Math.min(totalGifts, rawStored);
  const craftedGifts = Math.max(0, totalGifts - storedGifts);
  return {
    storedGifts,
    craftedGifts,
    totalGifts,
    hasCraftRoom: preview.hasCraftRoom,
    craftMult: preview.craftMult,
    sleighCapacity: preview.sleighCapacity,
    totalGiftsAvailable: preview.totalGiftsAvailable,
  };
}

export function getProjectedProduction(state) {
  return computeWorkshopPreview(state);
}

function computeDemand(state) {
  const eraDef = ERAS[state.era] || ERAS[1];
  const yearDemandMult = state.year === 3 ? 0.70 : state.year === 4 ? 0.85 : 1.0;
  const baseDemand = Math.round(eraDef.stopCount * eraDef.baseDemandPerStop * yearDemandMult);
  let letterDemand = 0;
  if (state.era >= 2 && Array.isArray(state.letters)) {
    for (const letter of state.letters) {
      if (letter.verdict === 'nice') {
        letterDemand += letter.giftDemand;
      } else if (letter.verdict === null) {
        // Unstamped letters still create half-expected demand from waiting kids
        letterDemand += Math.ceil(letter.giftDemand * 0.5);
      }
    }
  }
  const echoFx = sanitizeEventEcho(state?.activeEventEcho)?.effects || null;
  const evFx = combineEventEffects(getEffectiveEventEffects(state), echoFx);
  const evDemandMod =
    evFx && Number.isFinite(evFx.demandMod) ? evFx.demandMod : 0;
  return Math.max(1, Math.round((baseDemand + letterDemand) * (1 + evDemandMod)));
}

export function createInitialState(difficulty = 'classic', seed = 1225, options = {}) {
  const diff = resolveDifficulty(difficulty);
  const safeSeed = (Number(seed) >>> 0) || 1225;
  const startEra2 = Boolean(options && options.startEra2);
  const startYear = startEra2 ? 3 : 1;
  const startEra = startEra2 ? 2 : 1;
  const startFood = startEra2 ? diff.startingFood + 4 : Math.max(12, diff.startingFood);
  const startWood = startEra2 ? diff.startingMaterials + 4 : Math.max(14, diff.startingMaterials);
  const santaStats = sanitizeSantaStats(options?.santaStats);
  const rawSantaName = typeof options?.santaName === 'string' ? options.santaName.trim().slice(0, 22) : '';
  const initialSantaName = rawSantaName || SANTA_LINEAGE[1].name;

  const state = {
    version: 2,
    seed: safeSeed,
    rngState: safeSeed,
    difficulty: diff.id,
    year: startYear,
    era: startEra,
    uiStage: null,
    belief: diff.startingBelief,
    fadingHearth: false,
    zeroBeliefStreak: 0,
    campaignFailed: false,
    reindeerStamina: 100,
    santaFatigue: 0,
    santaSick: false,
    santaRestedThisYear: false,
    santaHunger: 100,
    santaName: initialSantaName,
    santaStats,
    santaStatPoints: Math.max(0, Math.floor(Number(options.santaStatPoints) || 0)),
    hasElevator: startEra >= 3,
    mrsClaus: Boolean(startEra2),
    unlocks: computeUnlocksForYear(startYear, startEra),
    santa: { ...SANTA_LINEAGE[1], name: initialSantaName },
    resources: {
      food: startFood,
      materials: startWood,
      gifts: startEra2 ? 4 : 2,
    },
    economy: {
      food: startFood,
      wood: startWood,
      metal: startEra >= 3 ? 6 : 0,
      plastics: startEra >= 4 ? 6 : 0,
    },
    food: startFood,
    materials: startWood,
    stock: startEra2
      ? { wood: startWood, cloth: 4, gears: 2, magic: 2 }
      : { wood: startWood, cloth: 2, gears: 1, magic: 1 },
    craftedRecipesThisYear: [],
    recipeWarmthBonus: 0,
    hearthTokensThisYear: 0,
    recipeBeliefThisYear: 0,
    hq: createInitialHq(startEra, !startEra2),
    helpers: startEra2
      ? INITIAL_HELPERS.filter((h) => h.eraIntroduced <= startEra).map((h) => hydrateHelper(h))
      : [hydrateHelper(INITIAL_HELPERS[0])],
    preFlight: {
      deliveryMode: 'solo',
      sleighTune: 'balanced',
    },
    upgrades: [],
    toyTier: 1,
    annualEvent: null,
    annualEventChoiceId: null,
    pendingEventEcho: null,
    activeEventEcho: null,
    stats: {
      totalGiftsDelivered: 0,
      totalLettersJudged: 0,
      peakStreak: 0,
      totalRoomsBuilt: 0,
      walkoutsSurvived: 0,
    },
    festivalUsedThisYear: false,
    emergencyDriveUsedThisYear: false,
    bartersUsedThisYear: 0,
    lastLetterIds: [],
    seenLetterIds: [],
    letterMemory: {},
    letters: [],
    regions: REGIONS.map((r) => ({ ...r })),
    focusRegionId: REGIONS[0].id,
    mallPressure: 0,
    robotUnrest: false,
    robotUnrestYears: 0,
    judgments: {
      niceCount: 0,
      coalCount: 0,
      harshness: 0,
      leniency: 0,
    },
    lineage: {
      millerTrust: startEra2 ? 2 : 1,
      nuisanceStage: 0,
      heirloomActive: true,
    },
    tutorial: {
      active: !startEra2,
      step: startEra2 ? 2 : 0,
      hint: startEra2
        ? ''
        : 'Year 1 Guide: Build your first Workshop or Stables from scratch, recruit from the Hiring Camp, then launch Christmas Eve.',
    },
    lastNotice: startEra2 ? 'Fast-Start: Jumped straight into Era 2 (Age of Letters)!' : null,
    lastReport: null,
    history: [],
  };

  if (startEra2) {
    state.letters = generateLettersForYear(state);
  }

  // Ensure no starting helper stands on an empty BUILD plot
  for (const h of state.helpers) {
    const cell = getHqCell(state.hq, h.roomCoord?.row, h.roomCoord?.col);
    if (!cell || cell.status !== 'built') {
      h.roomCoord = findBestBuiltRoomForElf(state.hq, h.role);
    }
  }

  return syncEconomy(state);
}

export function upgradeSantaStat(state, statKey) {
  const next = cloneState(state);
  if (!SANTA_STAT_KEYS.includes(statKey)) {
    next.lastNotice = 'Unknown Santa stat.';
    return next;
  }
  if (!next.santaStats) next.santaStats = sanitizeSantaStats();
  const points = Math.max(0, Math.floor(Number(next.santaStatPoints) || 0));
  if (points <= 0) {
    next.lastNotice = 'No Santa stat points available yet (+1 point earned every 2 years).';
    return next;
  }
  const current = clamp(Math.round(Number(next.santaStats[statKey] ?? 5)), 1, 10);
  if (current >= 10) {
    next.lastNotice = `Santa's ${SANTA_STAT_LABELS[statKey]} is already maxed at 10.`;
    return next;
  }
  next.santaStats[statKey] = current + 1;
  next.santaStatPoints = points - 1;
  next.lastNotice = `Upgraded Santa's ${SANTA_STAT_LABELS[statKey]} to ${current + 1}!`;
  return next;
}

export function feedSantaSnack(state) {
  const next = cloneState(state);
  const cost = 2;
  if ((Number(next.resources?.food) || 0) < cost) {
    next.lastNotice = `Need ${cost} Food to feed Santa a warm snack.`;
    return next;
  }
  next.resources.food -= cost;
  const curHunger = clamp(Math.round(Number(next.santaHunger ?? 100)), 0, 100);
  const curFatigue = clamp(Math.round(Number(next.santaFatigue ?? 0)), 0, 100);
  next.santaHunger = clamp(curHunger + 30, 0, 100);
  next.santaFatigue = clamp(curFatigue - 12, 0, 100);
  next.lastNotice = `Fed Santa a warm hearth snack (+30 Fed -> ${next.santaHunger}%, -12 Fatigue -> ${next.santaFatigue}%).`;
  return syncEconomy(next);
}

export function renameElf(state, elfId, newName) {
  const next = cloneState(state);
  const cleanName = String(newName ?? '').trim().replace(/\s+/g, ' ').slice(0, 18);
  if (!cleanName) {
    next.lastNotice = 'Elf name cannot be empty.';
    return next;
  }
  const elf = (next.helpers || []).find((h) => h.id === elfId);
  if (!elf) {
    next.lastNotice = 'Elf not found on roster.';
    return next;
  }
  const oldName = elf.name;
  elf.name = cleanName;
  next.lastNotice = `Renamed ${oldName} to ${cleanName}.`;
  return next;
}

export function setDifficulty(state, difficultyId) {
  const next = cloneState(state);
  const isKnown =
    difficultyId === 'grinch' || Object.prototype.hasOwnProperty.call(DIFFICULTIES, difficultyId);
  if (!isKnown) {
    return next;
  }
  const diff = resolveDifficulty(difficultyId);
  next.difficulty = diff.id;
  next.lastNotice = `Difficulty set to ${diff.label}.`;
  return next;
}

function findMatchingHqRoom(hq, role, currentCoord = null) {
  const roleRoomTypes = {
    craft: ['workshop', 'packaging', 'rd_lab'],
    gather: ['stables', 'sleigh_bay', 'kitchen'],
    rest: ['quarters', 'mess_hall', 'dormitory'],
  };
  const preferred = roleRoomTypes[role];
  if (!preferred || !hq || !Array.isArray(hq.grid)) return null;

  if (currentCoord) {
    const cur = getHqCell(hq, currentCoord.row, currentCoord.col);
    if (cur && cur.status === 'built' && preferred.includes(cur.type)) {
      return { row: cur.row, col: cur.col };
    }
  }

  for (const roomType of preferred) {
    for (let r = 0; r < hq.grid.length; r++) {
      const rowArr = hq.grid[r];
      if (!Array.isArray(rowArr)) continue;
      for (let c = 0; c < rowArr.length; c++) {
        const cell = rowArr[c];
        if (cell && cell.status === 'built' && cell.type === roomType) {
          return { row: cell.row, col: cell.col };
        }
      }
    }
  }
  return null;
}

export function assignHelper(state, helperId, role) {
  if (!ROLES[role]) return cloneState(state);
  const next = cloneState(state);
  if (!next.hq) next.hq = createInitialHq(next.era);
  const helper = next.helpers.find((h) => h.id === helperId);
  if (helper) {
    helper.role = role;
    const matchedCoord = findMatchingHqRoom(next.hq, role, helper.roomCoord);
    if (matchedCoord) {
      helper.roomCoord = matchedCoord;
    }
    next.lastNotice = `${helper.name} assigned to ${ROLES[role].label}.`;
  }
  return next;
}

export function setPreFlight(state, { deliveryMode, sleighTune } = {}) {
  const next = cloneState(state);
  if (!next.unlocks?.preflight) {
    next.lastNotice = 'Sleigh & Delivery Strategy unlocks in Year 2.';
    return next;
  }
  if (deliveryMode && DELIVERY_MODES[deliveryMode]) {
    next.preFlight.deliveryMode = deliveryMode;
  }
  if (sleighTune && SLEIGH_TUNES[sleighTune]) {
    next.preFlight.sleighTune = sleighTune;
  }
  return next;
}

export function stampLetter(state, letterId, verdict) {
  if (verdict !== 'nice' && verdict !== 'coal') return cloneState(state);
  const next = cloneState(state);
  if (next.era < 2 || !next.unlocks?.desk) return next;

  const letter = next.letters.find(
    (l) => l.instanceId === letterId || l.id === letterId
  );
  if (!letter) return next;

  const prevVerdict = letter.verdict;
  if (prevVerdict === verdict) return next;

  // Undo previous tally if re-stamping before launch
  if (prevVerdict === 'nice') next.judgments.niceCount = Math.max(0, next.judgments.niceCount - 1);
  if (prevVerdict === 'coal') next.judgments.coalCount = Math.max(0, next.judgments.coalCount - 1);

  letter.verdict = verdict;
  if (verdict === 'nice') {
    next.judgments.niceCount += 1;
    if (letter.trueAlignment === 'naughty') next.judgments.leniency += 1;
  } else {
    next.judgments.coalCount += 1;
    if (letter.trueAlignment === 'nice') next.judgments.harshness += 1;
  }

  next.lastNotice = `Stamped ${letter.sender} as ${verdict.toUpperCase()}.`;
  return next;
}

export function getAvailableElfCandidates(state) {
  const activeIds = new Set((state?.helpers || []).map((h) => h.id));
  const era = Math.max(1, Math.floor(Number(state?.era) || 1));
  const pool = [...HIREABLE_ELVES, ...INITIAL_HELPERS];
  return pool.filter(
    (c) => !activeIds.has(c.id) && (c.eraIntroduced || 1) <= era
  );
}

export function hireElf(state, candidateId = null) {
  const next = cloneState(state);
  const bedCap = getDormitoryCapacity(next);
  if (next.helpers.length >= bedCap) {
    next.lastNotice = `Dormitory bed cap reached (${next.helpers.length}/${bedCap} elves). Build or expand an Elf Dormitory first!`;
    return next;
  }
  const available = getAvailableElfCandidates(next);
  if (available.length === 0) {
    next.lastNotice = 'All Hiring Camp elf candidates are already on your roster.';
    return next;
  }
  const candidate = candidateId
    ? available.find((c) => c.id === candidateId)
    : available[0];
  if (!candidate) {
    next.lastNotice = 'Elf candidate is unavailable.';
    return next;
  }
  const hireCost = candidate.hireCostMaterials || 3;
  if (next.resources.materials < hireCost) {
    next.lastNotice = `Need ${hireCost} Wood to outfit ${candidate.name}.`;
    return next;
  }
  next.resources.materials -= hireCost;
  const hired = hydrateHelper(candidate);
  hired.roomCoord = findBestBuiltRoomForElf(next.hq, hired.role);
  next.helpers.push(hired);
  next.lastNotice = `Hired ${candidate.name} (${candidate.title}, ${candidate.country}) — +${candidate.upkeep} Food upkeep/yr.`;
  return syncEconomy(next);
}

export function fireElf(state, helperId) {
  const next = cloneState(state);
  if (next.era < 3 && !next.unlocks?.hireFire) {
    next.lastNotice = 'Elf Guild roster changes unlock in Era 3: World & Guilds.';
    return next;
  }
  if (next.helpers.length <= 2) {
    next.lastNotice = 'Cannot release below 2 active elves — the hearth needs hands.';
    return next;
  }
  const idx = next.helpers.findIndex((h) => h.id === helperId);
  if (idx === -1) {
    next.lastNotice = 'Elf not found on roster.';
    return next;
  }
  const [removed] = next.helpers.splice(idx, 1);
  for (const h of next.helpers) {
    h.morale = clamp(Math.round(h.morale - 4), 10, 100);
  }
  next.lastNotice = `Released ${removed.name} from the workshop (-${removed.upkeep} Food upkeep/yr, -4 crew morale).`;
  return next;
}

export function selectFocusRegion(state, regionId) {
  const next = cloneState(state);
  if (next.era < 3 && !next.unlocks?.worldMap) {
    next.lastNotice = 'World Map routes unlock in Era 3: World & Guilds.';
    return next;
  }
  const region = (next.regions || []).find((r) => r.id === regionId);
  if (!region) {
    next.lastNotice = 'Unknown region.';
    return next;
  }
  next.focusRegionId = region.id;
  next.lastNotice = `Priority route set to ${region.name} (${region.tradition}).`;
  return next;
}

export function fundWinterFestival(state) {
  const next = cloneState(state);
  if (next.era < 3 && !next.unlocks?.worldMap) {
    next.lastNotice = 'Winter Festivals unlock in Era 3: World & Guilds.';
    return next;
  }
  if (next.festivalUsedThisYear) {
    next.lastNotice = 'A cultural Winter Festival was already held this winter.';
    return next;
  }
  const cost = 10;
  if (next.resources.materials < cost) {
    next.lastNotice = `Need ${cost} Materials to fund a Winter Festival.`;
    return next;
  }
  if (!Array.isArray(next.regions) || next.regions.length === 0) {
    next.regions = REGIONS.map((r) => ({ ...r }));
  }
  const focusReg =
    next.regions.find((r) => r.id === next.focusRegionId) || next.regions[0];
  if (!focusReg) return next;

  next.resources.materials -= cost;
  next.festivalUsedThisYear = true;
  focusReg.belief = round2(clamp(focusReg.belief + 6, 0, 100));
  focusReg.mallPressure = round2(clamp(focusReg.mallPressure - 8, 0, 100));

  const mallSum = next.regions.reduce((sum, r) => sum + (Number(r.mallPressure) || 0), 0);
  next.mallPressure = round2(mallSum / next.regions.length);

  for (const h of next.helpers) {
    h.morale = clamp(Math.round(h.morale + 4), 10, 100);
  }

  next.lastNotice = `Hosted ${focusReg.name} Winter Festival (${focusReg.tradition}): +6 regional Belief, -8% Mall Pressure, +4 Elf Morale!`;
  return syncEconomy(next);
}

export function runEmergencyDrive(state) {
  const next = cloneState(state);
  syncEconomy(next);
  const inCrisis = Boolean(next.fadingHearth) || (Number(next.belief) || 0) <= 35;
  if (!inCrisis) {
    next.lastNotice = 'Community Drive is only available during a Fading Hearth crisis (Belief <= 35%).';
    return next;
  }
  if (next.emergencyDriveUsedThisYear) {
    next.lastNotice = 'Community Drive was already held this winter (1/year — resets Dec 26).';
    return next;
  }
  const foodCost = next.resources.food >= 2 ? 2 : 0;
  const clampedBelief = clamp(Number(next.belief) || 0, 0, 35);
  const rawBeliefGain = Math.round(6 + (35 - clampedBelief) * 0.25);
  const beliefGain =
    getTunedDifficulty(next.difficulty).id === 'nightmare'
      ? Math.max(4, rawBeliefGain - 2)
      : rawBeliefGain;
  next.resources.food -= foodCost;
  next.resources.materials += 5;
  next.belief = round2(clamp(next.belief + beliefGain, 0, 100));
  if (next.belief > 0) {
    next.zeroBeliefStreak = 0;
  }
  if (Array.isArray(next.helpers)) {
    for (const h of next.helpers) {
      h.morale = clamp(Math.round((Number(h.morale) || 0) + 6), 10, 100);
    }
  }
  next.emergencyDriveUsedThisYear = true;
  let reigniteNote = '';
  if (next.belief >= 30) {
    next.fadingHearth = false;
    reigniteNote = ' The North Pole hearth reignited!';
  }
  next.lastNotice = `Held Community Drive (0 Wood, ${foodCost} Food): +${beliefGain} Belief (-> ${Math.round(next.belief)}%), +5 Wood & +6 Elf Morale!${reigniteNote}`;
  return syncEconomy(next);
}

export function evolveToyLine(state) {
  const next = cloneState(state);
  const currentTier = clamp(Math.floor(Number(next.toyTier) || 1), 1, 3);
  if (currentTier >= 3) {
    next.lastNotice = `Toy Line is already at Tier 3 (${TOY_TIERS[3].name}).`;
    return next;
  }
  const nextTier = currentTier + 1;
  const tierDef = TOY_TIERS[nextTier];
  const cost = tierDef.upgradeCostMaterials || 12;
  if (next.resources.materials < cost) {
    next.lastNotice = `Need ${cost} Materials to evolve Toy Line to ${tierDef.name}.`;
    return next;
  }
  next.resources.materials -= cost;
  next.toyTier = nextTier;

  let bonusNote = '';
  if (nextTier === 3 && next.era >= 4 && next.economy) {
    let spentBonusResource = null;
    if ((Number(next.economy.plastics) || 0) >= 4) {
      next.economy.plastics -= 4;
      spentBonusResource = '4 Plastics';
    } else if ((Number(next.economy.metal) || 0) >= 4) {
      next.economy.metal -= 4;
      spentBonusResource = '4 Metal';
    }
    if (spentBonusResource) {
      next.belief = round2(clamp(next.belief + 4, 0, 100));
      if (Array.isArray(next.regions) && next.regions.length > 0) {
        let mallSum = 0;
        for (const reg of next.regions) {
          reg.mallPressure = round2(clamp(reg.mallPressure - 5, 0, 100));
          mallSum += reg.mallPressure;
        }
        next.mallPressure = round2(mallSum / next.regions.length);
      }
      bonusNote = ` (+${spentBonusResource} precision boost: +4 Belief, -5% Mall Pressure!)`;
    }
  }

  next.lastNotice = `Toy Line evolved to Tier ${nextTier}: ${tierDef.name}! ${tierDef.desc}${bonusNote}`;
  return syncEconomy(next);
}

export function buyUpgrade(state, upgradeId) {
  const next = cloneState(state);
  if (next.era < 2 || !next.unlocks?.upgrades) {
    next.lastNotice = 'Upgrades unlock in Era 2: Age of Letters.';
    return next;
  }
  const upg = UPGRADES.find((u) => u.id === upgradeId);
  if (!upg) {
    next.lastNotice = 'Unknown upgrade.';
    return next;
  }
  const reqEra = upg.minEra || 2;
  if (next.era < reqEra) {
    next.lastNotice = `${upg.name} unlocks in Era ${reqEra}.`;
    return next;
  }
  if (next.upgrades.includes(upgradeId)) {
    next.lastNotice = `${upg.name} is already built.`;
    return next;
  }
  if (next.resources.materials < upg.costMaterials) {
    next.lastNotice = `Need ${upg.costMaterials} materials for ${upg.name}.`;
    return next;
  }

  next.resources.materials -= upg.costMaterials;
  next.upgrades.push(upgradeId);

  if (upg.effects?.immediateMoraleBoost) {
    for (const h of next.helpers) {
      h.morale = clamp(Math.round(h.morale + upg.effects.immediateMoraleBoost), 10, 100);
    }
  }
  next.robotUnrest =
    next.upgrades.includes('toy_robots') && !next.upgrades.includes('elf_charter');
  next.robotUnrestYears = next.robotUnrest
    ? Math.max(1, Number(next.robotUnrestYears) || 0)
    : 0;

  next.lastNotice = `Built ${upg.name}. Boost and trade-off are now active.`;
  return syncEconomy(next);
}

export function excavateHqSlot(state, row, col) {
  const next = cloneState(state);
  if (!next.hq) next.hq = createInitialHq(next.era);
  syncHqForEra(next.hq, next.era);
  const cell = getHqCell(next.hq, row, col);
  if (!cell) {
    next.lastNotice = 'Invalid HQ grid coordinate.';
    return next;
  }
  if (cell.status === 'locked') {
    next.lastNotice = `Permafrost floor ${row} unlocks in Era ${cell.unlockEra}.`;
    return next;
  }
  if (cell.status !== 'excavatable') {
    next.lastNotice = 'That HQ cavern cannot be excavated.';
    return next;
  }
  const cost = next.hq.excavateCost || HQ_EXCAVATE_COST;
  if (next.resources.materials < cost) {
    next.lastNotice = `Need ${cost} Wood to excavate cavern (${row}, ${col}).`;
    return next;
  }
  next.resources.materials -= cost;
  cell.status = 'empty';
  cell.type = null;
  cell.level = 0;
  cell.size = null;
  const fatGain = applySantaFatigue(next, 10);
  const sickNote = next.santaSick ? ' Santa caught a winter cold — rest in Quarters!' : '';
  next.lastNotice = `Excavated permafrost cavern (${row}, ${col}) for ${cost} Wood (+${fatGain} Santa fatigue).${sickNote}`;
  return syncEconomy(next);
}

export function buildHqRoom(state, row, col, roomType, size = 'small') {
  const next = cloneState(state);
  if (!next.hq) next.hq = createInitialHq(next.era);
  syncHqForEra(next.hq, next.era);
  const cell = getHqCell(next.hq, row, col);
  if (!cell) {
    next.lastNotice = 'Invalid HQ grid coordinate.';
    return next;
  }
  if (cell.status !== 'empty') {
    next.lastNotice = 'Excavate an empty cavern first before building a room.';
    return next;
  }
  const roomDef = HQ_ROOM_TYPES[roomType];
  if (!roomDef || !roomDef.buildable) {
    next.lastNotice = 'Unknown or non-buildable HQ facility.';
    return next;
  }
  if (next.era < (roomDef.minEra || 1)) {
    next.lastNotice = `${roomDef.name} unlocks in Era ${roomDef.minEra}.`;
    return next;
  }
  const sizeDef = HQ_ROOM_SIZES[size] || HQ_ROOM_SIZES.small;
  const baseCost = roomDef.costMaterials || 5;
  const cost = Math.max(1, Math.round(baseCost * sizeDef.costMult));
  const metalCost =
    next.era >= 3 && (roomDef.metalCostAge3 || 0) > 0 && typeof next.economy?.metal === 'number'
      ? roomDef.metalCostAge3
      : 0;
  if (next.resources.materials < cost || (metalCost > 0 && next.economy.metal < metalCost)) {
    next.lastNotice =
      metalCost > 0
        ? `Need ${cost} Wood + ${metalCost} Metal to build ${sizeDef.label} ${roomDef.name}.`
        : `Need ${cost} Wood to build ${sizeDef.label} ${roomDef.name}.`;
    return next;
  }
  next.resources.materials -= cost;
  if (metalCost > 0) {
    next.economy.metal -= metalCost;
  }
  cell.status = 'built';
  cell.type = roomType;
  cell.level = 1;
  cell.size = sizeDef.id;
  if (!next.stats) next.stats = sanitizeStats(null);
  next.stats.totalRoomsBuilt += 1;

  // Automatically relocate elves on empty plots, central hearth lift, or mismatched roles into matching newly built rooms
  const relocateRoomTypes = new Set([
    'workshop',
    'kitchen',
    'stables',
    'packaging',
    'quarters',
    'dormitory',
    'mess_hall',
    'rd_lab',
    'sleigh_bay',
  ]);
  if (relocateRoomTypes.has(roomType) && Array.isArray(next.helpers)) {
    for (const h of next.helpers) {
      const curCell = getHqCell(next.hq, h.roomCoord?.row, h.roomCoord?.col);
      const isEmptyOrUnbuilt = !curCell || curCell.status !== 'built';
      const isLift = curCell && curCell.type === 'lift';
      const isMismatched = curCell && curCell.status === 'built' && !roomMatchesElfRole(curCell.type, h.role);
      if (roomMatchesElfRole(roomType, h.role) && (isEmptyOrUnbuilt || isLift || isMismatched)) {
        h.roomCoord = { row, col };
      } else if (isEmptyOrUnbuilt) {
        h.roomCoord = findBestBuiltRoomForElf(next.hq, h.role);
      }
    }
  }

  const fatGain = applySantaFatigue(next, 12);
  const sickNote = next.santaSick ? ' Santa caught a winter cold — rest in Quarters!' : '';
  const costLabel = metalCost > 0 ? `${cost} Wood + ${metalCost} Metal` : `${cost} Wood`;
  next.lastNotice = `Built ${sizeDef.label} ${roomDef.name} at (${row}, ${col}) for ${costLabel} (+${fatGain} Santa fatigue).${sickNote}`;
  return syncEconomy(next);
}

export function upgradeShaftToElevator(state) {
  const next = cloneState(state);
  if (next.era < 3) {
    next.lastNotice = 'Permafrost Elevators unlock in Age 3: World & Guilds.';
    return next;
  }
  if (next.hasElevator) {
    next.lastNotice = 'Central shaft is already upgraded to a Permafrost Elevator.';
    return next;
  }
  const woodCost = 6;
  const hasMetalEcon = typeof next.economy?.metal === 'number';
  const metalCost = hasMetalEcon ? 3 : 0;
  if (next.resources.materials < woodCost || (metalCost > 0 && next.economy.metal < metalCost)) {
    next.lastNotice =
      metalCost > 0
        ? `Need ${woodCost} Wood + ${metalCost} Metal to upgrade central stairs to an Elevator.`
        : `Need ${woodCost} Wood to upgrade central stairs to an Elevator.`;
    return next;
  }
  next.resources.materials -= woodCost;
  if (metalCost > 0) {
    next.economy.metal -= metalCost;
  }
  next.hasElevator = true;
  next.lastNotice =
    metalCost > 0
      ? `Upgraded central stairs to a Permafrost Elevator for ${woodCost} Wood + ${metalCost} Metal (0 stair fatigue)!`
      : `Upgraded central stairs to a Permafrost Elevator for ${woodCost} Wood (0 stair fatigue)!`;
  return syncEconomy(next);
}

export function recordSantaStairStep(state, floorsMoved = 1) {
  const next = cloneState(state);
  const floors = Math.abs(Math.round(Number(floorsMoved) || 0));
  if (floors <= 0 || next.hasElevator) {
    return next;
  }
  const fatGain = applySantaFatigue(next, 3 * floors);
  if (next.santaSick) {
    next.lastNotice = `Climbing ${floors} floor${floors === 1 ? '' : 's'} of stairs (+${fatGain} fatigue) gave Santa a winter cold! Rest in Quarters.`;
  }
  return next;
}

export function resizeHqRoom(state, row, col, newSize) {
  const next = cloneState(state);
  if (!next.hq) next.hq = createInitialHq(next.era);
  const cell = getHqCell(next.hq, row, col);
  if (!cell || cell.status !== 'built' || !cell.type || cell.type === 'lift') {
    next.lastNotice = 'No resizable built room at that coordinate.';
    return next;
  }
  const targetSizeDef = HQ_ROOM_SIZES[newSize];
  if (!targetSizeDef) {
    next.lastNotice = 'Invalid room size (choose small, medium, or large).';
    return next;
  }
  const oldSize = HQ_ROOM_SIZES[cell.size] ? cell.size : 'small';
  if (oldSize === newSize) {
    next.lastNotice = `Room is already ${targetSizeDef.label}.`;
    return next;
  }
  const roomDef = HQ_ROOM_TYPES[cell.type];
  const baseCost = roomDef?.costMaterials || 5;
  const oldCost = Math.max(1, Math.round(baseCost * HQ_ROOM_SIZES[oldSize].costMult));
  const newCost = Math.max(1, Math.round(baseCost * targetSizeDef.costMult));
  const diff = newCost - oldCost;

  if (diff > 0) {
    if (next.resources.materials < diff) {
      next.lastNotice = `Need ${diff} Wood to expand ${roomDef?.name || cell.type} to ${targetSizeDef.label}.`;
      return next;
    }
    next.resources.materials -= diff;
    cell.size = newSize;
    next.lastNotice = `Expanded ${roomDef?.name || cell.type} at (${row}, ${col}) to ${targetSizeDef.label} for ${diff} Wood.`;
  } else {
    const refund = Math.round(Math.abs(diff) * 0.5);
    next.resources.materials += refund;
    cell.size = newSize;
    next.lastNotice = `Shrank ${roomDef?.name || cell.type} at (${row}, ${col}) to ${targetSizeDef.label} (+${refund} Wood refunded).`;
  }
  return syncEconomy(next);
}

export function convertHqRoom(state, row, col, newRoomType) {
  const next = cloneState(state);
  if (!next.hq) next.hq = createInitialHq(next.era);
  syncHqForEra(next.hq, next.era);
  const cell = getHqCell(next.hq, row, col);
  if (!cell || cell.status !== 'built' || !cell.type || cell.type === 'lift') {
    next.lastNotice = 'No convertible built room at that coordinate.';
    return next;
  }
  const roomDef = HQ_ROOM_TYPES[newRoomType];
  if (!roomDef || !roomDef.buildable) {
    next.lastNotice = 'Unknown or non-buildable room type.';
    return next;
  }
  if (cell.type === newRoomType) {
    next.lastNotice = `Room is already a ${roomDef.name}.`;
    return next;
  }
  if (next.era < (roomDef.minEra || 1)) {
    next.lastNotice = `${roomDef.name} unlocks in Era ${roomDef.minEra}.`;
    return next;
  }
  const cost = 3;
  if (next.resources.materials < cost) {
    next.lastNotice = `Need ${cost} Wood to convert room into ${roomDef.name}.`;
    return next;
  }
  const oldName = HQ_ROOM_TYPES[cell.type]?.name || cell.type;
  next.resources.materials -= cost;
  cell.type = newRoomType;
  cell.level = 1;
  if (!cell.size) cell.size = 'small';
  next.lastNotice = `Converted ${oldName} at (${row}, ${col}) into ${roomDef.name} for ${cost} Wood.`;
  return syncEconomy(next);
}

export function upgradeHqRoom(state, row, col) {
  const next = cloneState(state);
  if (!next.hq) next.hq = createInitialHq(next.era);
  const cell = getHqCell(next.hq, row, col);
  if (!cell || cell.status !== 'built' || !cell.type) {
    next.lastNotice = 'No built facility at that coordinate.';
    return next;
  }
  const roomDef = HQ_ROOM_TYPES[cell.type];
  if (!roomDef || cell.level >= (roomDef.maxLevel || 1)) {
    next.lastNotice = `${roomDef ? roomDef.name : 'Facility'} is already at max level.`;
    return next;
  }
  const cost = (roomDef.upgradeCost || 6) + (cell.level - 1) * 2;
  if (next.resources.materials < cost) {
    next.lastNotice = `Need ${cost} Wood to upgrade ${roomDef.name} to Lv.${cell.level + 1}.`;
    return next;
  }
  next.resources.materials -= cost;
  cell.level += 1;
  next.lastNotice = `Upgraded ${roomDef.name} at (${row}, ${col}) to Level ${cell.level}.`;
  return syncEconomy(next);
}

export function assignElfToRoom(state, elfId, row, col) {
  const next = cloneState(state);
  if (!next.hq) next.hq = createInitialHq(next.era);
  const elf = next.helpers.find((h) => h.id === elfId);
  if (!elf) {
    next.lastNotice = 'Elf not found on roster.';
    return next;
  }
  const cell = getHqCell(next.hq, row, col);
  if (!cell || cell.status !== 'built' || !cell.type || cell.type === 'lift') {
    next.lastNotice = 'Cannot assign an elf to an unbuilt slot or lift shaft.';
    return next;
  }
  elf.roomCoord = { row, col };
  if (cell.type === 'quarters' || cell.type === 'mess_hall' || cell.type === 'dormitory') {
    elf.role = 'rest';
  } else if (cell.type === 'workshop' || cell.type === 'packaging' || cell.type === 'rd_lab') {
    elf.role = 'craft';
  } else if (cell.type === 'stables' || cell.type === 'sleigh_bay' || cell.type === 'kitchen') {
    elf.role = 'gather';
  }
  const roomDef = HQ_ROOM_TYPES[cell.type];
  next.lastNotice = `Assigned ${elf.name} to ${roomDef ? roomDef.name : cell.type} (${row}, ${col}).`;
  return next;
}

export function restSantaInQuarters(state) {
  const next = cloneState(state);
  if (!next.hq) next.hq = createInitialHq(next.era);
  const summary = getHqRoomSummary(next);
  if (summary.quartersLevel <= 0) {
    next.lastNotice = 'Build Santa & Elf Quarters before Santa can rest.';
    return next;
  }
  if (next.santaRestedThisYear) {
    next.lastNotice = 'Santa already rested in Quarters this winter (1 rest/year — resets Dec 26).';
    return next;
  }
  const currentFatigue = clamp(Math.round(Number(next.santaFatigue) || 0), 0, 100);
  const wasSick = Boolean(next.santaSick);
  if (currentFatigue <= 0 && !wasSick) {
    next.santaFatigue = 0;
    next.lastNotice = 'Santa is already fully rested by the hearth.';
    return next;
  }
  const recover = Math.round(
    (30 + summary.quartersLevel * 10) * (1 + (summary.quartersSizeBonus || 0) * 0.5)
  );
  next.santaFatigue = clamp(currentFatigue - recover, 0, 100);
  next.santaRestedThisYear = true;

  let cureNote = '';
  if (wasSick) {
    if (next.mrsClaus) {
      next.santaSick = false;
      cureNote = " Mrs. Claus's warm soup cured Santa's winter cold instantly!";
    } else if (next.santaFatigue < 45) {
      next.santaSick = false;
      cureNote = " Santa's winter cold is cured!";
    } else {
      cureNote = ' Still fighting a winter cold — rest next winter until fatigue drops below 45%.';
    }
  }
  next.lastNotice = `Santa rested in Quarters (-${currentFatigue - next.santaFatigue} fatigue, now ${next.santaFatigue}%).${cureNote}`;
  return next;
}

export function craftPresentRecipe(state, recipeId) {
  const next = cloneState(state);
  const recipe = PRESENT_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) {
    next.lastNotice = 'Unknown Present Recipe.';
    return next;
  }
  if (!next.stock) {
    next.stock = { wood: 0, cloth: 0, gears: 0, magic: 0 };
  }
  const hqSummary = getHqRoomSummary(next);
  const maxUnlockedEra = next.era + (hqSummary.rdLabCount > 0 ? 1 : 0);
  if (recipe.era > maxUnlockedEra) {
    next.lastNotice = `${recipe.name} unlocks in Era ${recipe.era} (or build a Toy R&D Lab).`;
    return next;
  }
  const tokensUsed = Math.max(0, Math.floor(Number(next.hearthTokensThisYear) || 0));
  if (recipe.id === 'carved_totem' && tokensUsed >= 4) {
    next.lastNotice = 'Carved Hearth Token limit reached (4 / 4 this year).';
    return next;
  }
  for (const [ingredient, qty] of Object.entries(recipe.cost)) {
    const avail =
      ingredient === 'wood'
        ? Number(next.resources?.materials) || 0
        : Number(next.stock[ingredient]) || 0;
    if (avail < qty) {
      next.lastNotice = `Need ${qty} ${ingredient} to craft ${recipe.name}.`;
      return next;
    }
  }

  // Age 3 Metal & Age 4 Plastics spending sinks for high-tier recipes
  const metalCost =
    next.era >= 3 && (recipe.economyCost?.metal || 0) > 0 && typeof next.economy?.metal === 'number'
      ? recipe.economyCost.metal
      : 0;
  const plasticsCost =
    next.era >= 4 && (recipe.economyCost?.plastics || 0) > 0 && typeof next.economy?.plastics === 'number'
      ? recipe.economyCost.plastics
      : 0;

  if (metalCost > 0 && next.economy.metal < metalCost) {
    next.lastNotice = `Need ${metalCost} Metal to craft ${recipe.name}.`;
    return next;
  }
  if (plasticsCost > 0 && next.economy.plastics < plasticsCost) {
    next.lastNotice = `Need ${plasticsCost} Plastics to craft ${recipe.name}.`;
    return next;
  }

  for (const [ingredient, qty] of Object.entries(recipe.cost)) {
    if (ingredient === 'wood') {
      next.resources.materials = Math.max(0, (Number(next.resources?.materials) || 0) - qty);
    } else {
      next.stock[ingredient] = Math.max(0, (Number(next.stock[ingredient]) || 0) - qty);
    }
  }
  if (metalCost > 0) {
    next.economy.metal = Math.max(0, next.economy.metal - metalCost);
  }
  if (plasticsCost > 0) {
    next.economy.plastics = Math.max(0, next.economy.plastics - plasticsCost);
  }
  next.resources.gifts = Math.max(0, (Number(next.resources.gifts) || 0) + recipe.gifts);

  let appliedBelief = 0;
  if (recipe.beliefBonus > 0) {
    const usedBelief = Math.max(0, Number(next.recipeBeliefThisYear) || 0);
    const remainingCap = Math.max(0, 3 - usedBelief);
    appliedBelief = Math.min(recipe.beliefBonus, remainingCap);
    if (appliedBelief > 0) {
      next.recipeBeliefThisYear = round2(usedBelief + appliedBelief);
      next.belief = round2(clamp(next.belief + appliedBelief, 0, 100));
    }
  }
  if (recipe.beliefWarmth > 0) {
    next.recipeWarmthBonus = round2(
      clamp((Number(next.recipeWarmthBonus) || 0) + recipe.beliefWarmth, 0, 0.24)
    );
  }
  if (recipe.cheerBonus > 0) {
    for (const h of next.helpers) {
      h.morale = clamp(Math.round(h.morale + recipe.cheerBonus), 10, 100);
    }
  }
  if (recipe.mallReduction > 0 && Array.isArray(next.regions) && next.regions.length > 0) {
    let mallSum = 0;
    for (const reg of next.regions) {
      reg.mallPressure = round2(clamp(reg.mallPressure - recipe.mallReduction, 0, 100));
      mallSum += reg.mallPressure;
    }
    next.mallPressure = round2(mallSum / next.regions.length);
  }

  if (!Array.isArray(next.craftedRecipesThisYear)) {
    next.craftedRecipesThisYear = [];
  }
  next.craftedRecipesThisYear.push(recipe.id);
  if (recipe.id === 'carved_totem') {
    next.hearthTokensThisYear = tokensUsed + 1;
  }
  const beliefNote =
    recipe.beliefBonus > 0
      ? appliedBelief > 0
        ? `, +${appliedBelief} Belief (${next.recipeBeliefThisYear}/+3 cap)`
        : ' (recipe Belief cap +3/+3 reached)'
      : '';
  next.lastNotice = `Crafted ${recipe.name} (+${recipe.gifts} Gift${recipe.gifts === 1 ? '' : 's'}${beliefNote})!`;
  return syncEconomy(next);
}

export function tradeResource(state, tradeId) {
  const next = cloneState(state);
  syncEconomy(next);
  const usedBarters = Math.max(0, Math.floor(Number(next.bartersUsedThisYear) || 0));
  if (usedBarters >= 3) {
    next.lastNotice = 'Supply Barter limit reached (3/3 trades this winter — resets Dec 26).';
    return next;
  }
  const trade = SUPPLY_TRADES.find((t) => t.id === tradeId);
  if (!trade) {
    next.lastNotice = 'Unknown supply barter trade.';
    return next;
  }
  if (next.era < (trade.minEra || 1)) {
    next.lastNotice = `${trade.label} unlocks in Era ${trade.minEra}.`;
    return next;
  }

  const getAmt = (res) => {
    if (res === 'food') return Number(next.resources.food) || 0;
    if (res === 'wood') return Number(next.resources.materials) || 0;
    if (res === 'metal') return Number(next.economy.metal) || 0;
    if (res === 'plastics') return Number(next.economy.plastics) || 0;
    return 0;
  };
  const addAmt = (res, delta) => {
    if (res === 'food') next.resources.food = Math.max(0, (Number(next.resources.food) || 0) + delta);
    else if (res === 'wood') next.resources.materials = Math.max(0, (Number(next.resources.materials) || 0) + delta);
    else if (res === 'metal') next.economy.metal = Math.max(0, (Number(next.economy.metal) || 0) + delta);
    else if (res === 'plastics') next.economy.plastics = Math.max(0, (Number(next.economy.plastics) || 0) + delta);
  };

  if (getAmt(trade.give.resource) < trade.give.amount) {
    next.lastNotice = `Need ${trade.give.amount} ${trade.give.resource} for barter (${trade.label}).`;
    return next;
  }
  addAmt(trade.give.resource, -trade.give.amount);
  addAmt(trade.receive.resource, trade.receive.amount);
  next.bartersUsedThisYear = usedBarters + 1;
  next.lastNotice = `Bartered ${trade.label} (${next.bartersUsedThisYear}/3 trades used this winter)!`;
  return syncEconomy(next);
}

const AUTO_DELIVER_BASE_EFF = 0.74;
const AUTO_DELIVER_MIN_EFF = 0.68;
const TWIN_RUNNER_SLEIGH_AUTO_BONUS = 0.03;

function computeAutoDeliverBonus(upgradeIds, hqSummary) {
  const hasTwinRunner = Array.isArray(upgradeIds) && upgradeIds.includes('twin_runner_sleigh');
  return round2((hqSummary?.sleighBayDeliveryEff || 0) + (hasTwinRunner ? TWIN_RUNNER_SLEIGH_AUTO_BONUS : 0));
}

export function computeAutoDeliverWindow(
  state,
  hqSummary = getHqRoomSummary(state),
  santaAthletics = state?.santaStats?.athletics ?? 6
) {
  const upgradeIds = state?.upgrades;
  const hasTwinRunner = Array.isArray(upgradeIds) && upgradeIds.includes('twin_runner_sleigh');
  const twinRunnerAutoBonus = hasTwinRunner ? TWIN_RUNNER_SLEIGH_AUTO_BONUS : 0;
  const autoBonus = computeAutoDeliverBonus(upgradeIds, hqSummary);
  const clampedAthletics = clamp(Number(santaAthletics ?? 6), 1, 10);
  const athleticsMod = (clampedAthletics - 5) * 0.04;
  const simFloor = round2(AUTO_DELIVER_MIN_EFF + twinRunnerAutoBonus);
  const simCap = round2(((hqSummary?.sleighBayDeliveryEff || 0) > 0 ? 0.94 : 0.80) + twinRunnerAutoBonus);
  const minEff = round2(clamp(AUTO_DELIVER_MIN_EFF + athleticsMod * 0.1 + autoBonus, simFloor, simCap));
  const baseEff = round2(clamp(AUTO_DELIVER_BASE_EFF + athleticsMod * 0.1 + autoBonus, simFloor, simCap));
  const maxEff = round2(clamp(AUTO_DELIVER_MIN_EFF + 0.12 + athleticsMod * 0.1 + autoBonus, simFloor, simCap));
  return { minEff, baseEff, maxEff };
}

export function forecastHearthRange(state) {
  const diff = resolveDifficulty(state.difficulty);
  const upg = getUpgradeEffects(state.upgrades);
  const hqSummary = getHqRoomSummary(state);
  const sack = getEffectiveSleighSack(state);
  const estimatedDemand = computeDemand(state);
  const santaAthletics = clamp(Number(state.santaStats?.athletics ?? 6), 1, 10);

  const { minEff, baseEff: autoEff, maxEff } = computeAutoDeliverWindow(state, hqSummary, santaAthletics);
  const expectedLanded = round2(sack.totalGifts * autoEff);
  const trueRatio = clamp(expectedLanded / estimatedDemand, 0, 2.5);
  const conservativeRatio = clamp(Math.round(sack.totalGifts * minEff) / estimatedDemand, 0, 2.5);

  // Deterministic per-year jitter so Ghost Needle cannot be exploited for exact sweet-spot camping
  const localRng = mulberry32((state.seed ^ (state.year * 2654435761)) >>> 0);
  const mailroomTighten = hqSummary.mailroomCount * 0.15;
  const rawSpread = diff.forecastSpread * (1 - clamp(upg.forecastTighten + mailroomTighten, 0, 0.75));
  const bias = (localRng() - 0.5) * rawSpread * 0.35;

  const minRatio = round2(clamp(trueRatio + bias - rawSpread, 0, 2.5));
  const maxRatio = round2(clamp(trueRatio + bias + rawSpread, minRatio + 0.05, 2.5));
  const center = (minRatio + maxRatio) / 2;

  let zone = 'balanced';
  if (conservativeRatio < 0.78 || center < 0.78) zone = 'starving';
  else if (center > 1.22) zone = 'spoiling';

  return {
    minRatio,
    maxRatio,
    zone,
    estimatedDemand,
    projectedGifts: sack.totalGifts,
    expectedLanded: Math.round(expectedLanded),
    autoEff,
    minAutoEff: minEff,
    maxAutoEff: maxEff,
    sleighCapacity: sack.sleighCapacity,
    hasCraftRoom: sack.hasCraftRoom,
    craftMult: sack.craftMult,
  };
}

export function buildClimaxRun(state) {
  const diff = resolveDifficulty(state.difficulty);
  const eraDef = ERAS[state.era] || ERAS[1];
  const templates = STOP_TEMPLATES[state.era] || STOP_TEMPLATES[1];
  const deliveryMode = DELIVERY_MODES[state.preFlight.deliveryMode] || DELIVERY_MODES.solo;
  const tune = SLEIGH_TUNES[state.preFlight.sleighTune] || SLEIGH_TUNES.balanced;
  const upg = getUpgradeEffects(state.upgrades);
  const hqAdj = getHqAdjacencyBonuses(state);
  const hqSummary = getHqRoomSummary(state);
  const stamina = Number.isFinite(state.reindeerStamina) ? state.reindeerStamina : 100;
  const staminaFactor = clamp(0.8 + (stamina / 100) * 0.2, 0.84, 1.0);
  const santaFatigue = clamp(Math.round(Number(state.santaFatigue) || 0), 0, 100);
  const santaExhausted = santaFatigue >= 65;
  const santaSick = Boolean(state.santaSick);
  const santaAthletics = clamp(Number(state.santaStats?.athletics ?? 6), 1, 10);
  const athleticsMod = (santaAthletics - 5) * 0.04;

  const durationSec = 20;
  const stopCount = templates.length;
  const runRng = mulberry32((state.seed ^ (state.year * 1597334677) ^ 0x9e3779b9) >>> 0);
  const totalDemand = computeDemand(state);
  const isRioFocus = state.era >= 3 && state.focusRegionId === 'rio';
  const sleighBayLvl = clamp(Math.floor(Number(hqSummary.sleighBayMaxLevel) || 0), 0, 3);
  const sleighBayWindDamp =
    sleighBayLvl >= 3 ? 0.5 : sleighBayLvl === 2 ? 0.35 : sleighBayLvl === 1 ? 0.2 : 0;
  const effectiveSleighSpeedMult = round2(
    (diff.sleighSpeedMult || 1.0) *
      (deliveryMode.speedMult || 1.0) *
      (isRioFocus ? 1.15 : 1.0) *
      (1 + hqAdj.sleighSpeedBonus + (hqSummary.stablesSizeBonus || 0) * 0.15) *
      Math.max(0.6, 1 + athleticsMod)
  );
  const effectiveWindGustMult = round2(
    (diff.windGustMult || 1.0) *
      (isRioFocus ? 0.7 : 1.0) *
      (santaExhausted ? 1.15 : 1.0) *
      Math.max(0.5, 1 - athleticsMod) *
      (1 - sleighBayWindDamp)
  );

  const eraLetters =
    state.era >= 2 && Array.isArray(state.letters) && state.letters.length > 0
      ? state.letters
      : [];

  const stops = templates.map((tpl, index) => {
    const slotSize = (durationSec - 3.0) / stopCount;
    const jitter = (runRng() - 0.5) * 0.55;
    const arriveSec = round2(clamp(1.6 + index * slotSize + jitter, 1.0, durationSec - 1.5));
    const baseWindow = state.era === 1 ? 1.8 : 1.5;
    const windowSec = round2(
      clamp(
        baseWindow *
          tune.windowMod *
          (1 + upg.windowBonus) *
          staminaFactor *
          Math.max(0.75, 1 + athleticsMod * 0.5),
        0.75,
        3.0
      )
    );
    const share = Math.max(1, Math.round(totalDemand / stopCount));
    const weatherGust = round2((runRng() - 0.5) * 0.4 * effectiveWindGustMult);

    const linkedLetter = index < eraLetters.length ? eraLetters[index] : null;
    if (linkedLetter) {
      const verdict =
        linkedLetter.verdict === 'nice' || linkedLetter.verdict === 'coal'
          ? linkedLetter.verdict
          : 'unread';
      const consequenceLine =
        verdict === 'nice'
          ? linkedLetter.niceNote
          : verdict === 'coal'
            ? linkedLetter.coalNote
            : 'Unanswered letter — rode past in silence.';
      const payloadType =
        verdict === 'coal' ? 'coal' : verdict === 'unread' ? 'skip' : 'gift';

      return {
        index,
        id: `letter_${linkedLetter.id}`,
        name: linkedLetter.sender,
        family: linkedLetter.family,
        arriveSec,
        windowSec,
        demand: verdict === 'coal' ? 0 : Math.max(1, Number(linkedLetter.giftDemand) || share),
        isHeirloom: linkedLetter.tag === 'heirloom',
        isNuisance: linkedLetter.tag === 'nuisance',
        weatherGust,
        letterId: linkedLetter.id,
        instanceId: linkedLetter.instanceId || linkedLetter.id,
        sender: linkedLetter.sender,
        verdict,
        wish: linkedLetter.text,
        consequenceLine,
        payloadType,
      };
    }

    return {
      index,
      id: tpl.id,
      name: tpl.name,
      family: tpl.family,
      arriveSec,
      windowSec,
      demand: share,
      isHeirloom: tpl.isHeirloom,
      isNuisance: tpl.isNuisance,
      weatherGust,
      letterId: null,
      instanceId: null,
      sender: null,
      verdict: null,
      wish: null,
      consequenceLine: null,
      payloadType: 'gift',
    };
  });

  return {
    durationSec,
    year: state.year,
    era: state.era,
    giftName: eraDef.giftName,
    deliveryMode: state.preFlight.deliveryMode,
    sleighTune: state.preFlight.sleighTune,
    sleighSpeedMult: effectiveSleighSpeedMult,
    windGustMult: effectiveWindGustMult,
    sleighBayWindDamp,
    focusRegionId: state.era >= 3 ? state.focusRegionId || null : null,
    reindeerStamina: stamina,
    santaFatigue,
    santaExhausted,
    santaSick,
    sickWobble: santaSick ? 1.0 : 0,
    stops,
  };
}

export function applyWeddingChoice(state, choiceId) {
  const next = cloneState(state);
  if (choiceId === 'vows') {
    const curFatigue = clamp(Math.round(Number(next.santaFatigue) || 0), 0, 100);
    next.santaFatigue = Math.max(0, curFatigue - 25);
    next.santaSick = false;
    if (Array.isArray(next.helpers)) {
      for (const h of next.helpers) {
        h.morale = clamp(Math.round((Number(h.morale) || 0) + 10), 10, 100);
      }
    }
    next.mrsClaus = true;
    next.lastNotice = 'Warm vows by the hearth! Santa rested and the crew rejoiced.';
  } else if (choiceId === 'feast') {
    if (!next.resources) next.resources = { food: 0, materials: 0, gifts: 0 };
    const spend = Math.min(4, Math.max(0, Math.round(Number(next.resources.food) || 0)));
    next.resources.food = Math.max(0, (Number(next.resources.food) || 0) - spend);
    const beliefGain = Math.max(2, Math.round(8 * (spend / 4)));
    next.belief = round2(clamp((Number(next.belief) || 0) + beliefGain, 0, 100));
    next.mrsClaus = true;
    next.lastNotice =
      spend >= 4
        ? `The whole valley toasted Mrs. Claus (+${beliefGain} Belief)!`
        : `A humble soup toast warmed Mrs. Claus and the valley (-${spend} Food, +${beliefGain} Belief)!`;
  }
  return syncEconomy(next);
}

export function applyHandoffChoice(state, choiceId, customLabel = null) {
  const next = cloneState(state);
  if (!next.santaStats) next.santaStats = sanitizeSantaStats();
  const heirloom =
    typeof customLabel === 'string' && customLabel.trim().length > 0
      ? customLabel.trim()
      : null;
  if (choiceId === 'tools') {
    const curSmarts = clamp(Math.round(Number(next.santaStats.smarts ?? 6)), 1, 10);
    next.santaStats.smarts = Math.min(10, curSmarts + 1);
    if (!next.resources) next.resources = { food: 0, materials: 0, gifts: 0 };
    next.resources.materials = Math.max(0, (Number(next.resources.materials) || 0) + 5);
    next.lastNotice = heirloom
      ? `Passed down ${heirloom} (+1 Smarts, +5 Wood)!`
      : 'Passed down Master Tools (+1 Smarts, +5 Wood)!';
  } else if (choiceId === 'hearth') {
    const curCharm = clamp(Math.round(Number(next.santaStats.charm ?? 6)), 1, 10);
    next.santaStats.charm = Math.min(10, curCharm + 1);
    next.belief = round2(clamp((Number(next.belief) || 0) + 6, 0, 100));
    next.lastNotice = heirloom
      ? `Passed down ${heirloom} (+1 Charm, +6 Belief)!`
      : 'Passed down Hearth Lore (+1 Charm, +6 Belief)!';
  }
  return syncEconomy(next);
}

export function computeTotalFoodUpkeep(state) {
  const diff = getTunedDifficulty(state?.difficulty);
  const upg = getUpgradeEffects(state?.upgrades);
  const hqSummary = getHqRoomSummary(state);
  const helpers = Array.isArray(state?.helpers) ? state.helpers : [];
  const santa = 2;
  const crewRaw = helpers.reduce((sum, h) => sum + (Number(h?.upkeep) || 0), 0);
  const crew = Math.round(crewRaw * diff.elfUpkeepMod);
  const upgrades = Number(upg.upkeepFoodDelta) || 0;
  const messHallSave = Number(hqSummary.messHallFoodSave) || 0;
  const total = Math.max(
    santa,
    Math.round(crewRaw * diff.elfUpkeepMod + upgrades - messHallSave) + santa
  );
  return { total, santa, crew, upgrades, messHallSave };
}

export function computeComplacencyDecay(difficultyId, belief) {
  const numBelief = Number(belief) || 0;
  if (numBelief <= 80) return 0;
  const over80 = numBelief - 80;
  const diff = resolveDifficulty(difficultyId);
  if (diff.id === 'nightmare') {
    return round2(over80 * 0.44 + Math.pow(over80, 1.52) * 0.24);
  }
  return round2(over80 * 0.40);
}

export function resolveChristmasEve(state, liveActions = {}) {
  const next = cloneState(state);
  if (!next.hq) next.hq = createInitialHq(next.era);
  if (!next.stock) next.stock = { wood: 2, cloth: 1, gears: 0, magic: 0 };
  if (!next.santaStats) next.santaStats = sanitizeSantaStats();
  if (!next.letterMemory || typeof next.letterMemory !== 'object' || Array.isArray(next.letterMemory)) {
    next.letterMemory = sanitizeLetterMemory(next.letterMemory);
  }
  next.stats = sanitizeStats(next.stats);
  if (!Number.isFinite(Number(next.santaHunger))) next.santaHunger = 100;
  if (!Number.isFinite(Number(next.santaStatPoints))) next.santaStatPoints = 0;
  if (!next.economy) {
    next.economy = {
      food: next.resources.food,
      wood: next.resources.materials,
      metal: next.era >= 3 ? 6 : 0,
      plastics: next.era >= 4 ? 6 : 0,
    };
  }
  const santaSmarts = clamp(Number(next.santaStats.smarts ?? 6), 1, 10);
  const santaAthletics = clamp(Number(next.santaStats.athletics ?? 6), 1, 10);
  const santaCharm = clamp(Number(next.santaStats.charm ?? 6), 1, 10);
  const santaEndurance = clamp(Number(next.santaStats.endurance ?? 6), 1, 10);
  const athleticsMod = (santaAthletics - 5) * 0.04;
  const smartsRdMult = Math.max(0.5, 1 + (santaSmarts - 5) * 0.04);
  const charmBeliefBonus = round2((santaCharm - 5) * 0.45);
  const enduranceMult = clamp(1 - (santaEndurance - 5) * 0.06, 0.5, 1.4);

  const diff = getTunedDifficulty(next.difficulty);
  const upg = getUpgradeEffects(next.upgrades);
  const hqAdj = getHqAdjacencyBonuses(next);
  const hqSummary = getHqRoomSummary(next);
  const events = [];
  const activeEvent = sanitizeWinterEvent(next.annualEvent);
  const activeEventChoice =
    activeEvent && next.annualEventChoiceId && Array.isArray(activeEvent.choices)
      ? activeEvent.choices.find((c) => c.id === next.annualEventChoiceId) || null
      : null;
  const activeEcho = sanitizeEventEcho(next.activeEventEcho);
  const eventFx = getEffectiveEventEffects(next);
  const echoFx = activeEcho ? activeEcho.effects : null;
  const combinedEventFx = combineEventEffects(eventFx, echoFx);
  if (activeEvent) {
    events.push(
      activeEventChoice
        ? `Seasonal Event — ${activeEvent.name} (${activeEventChoice.label}): ${activeEventChoice.summary}`
        : `Seasonal Event — ${activeEvent.name}: ${activeEvent.summary}`
    );
  }
  if (activeEcho) {
    events.push(`Last Winter Echo — ${activeEcho.title}: ${activeEcho.summary}`);
  }
  let effectiveDeliveryModeId = next.preFlight.deliveryMode;
  if (next.santaSick && effectiveDeliveryModeId === 'solo') {
    effectiveDeliveryModeId = 'split';
    events.push('Sick Santa stayed by the hearth — Split Elf Squad took the reins!');
  }
  const deliveryMode = DELIVERY_MODES[effectiveDeliveryModeId] || DELIVERY_MODES.solo;
  const guildWalkout = isGuildWalkout(next);
  const preview = computeWorkshopPreview(next);
  const sack = getEffectiveSleighSack(next);

  // 1. Apply workshop production & replenish crafting stock + evolving economy (Metal in Age 3, Plastics in Age 4)
  next.resources.food = Math.max(0, next.resources.food + preview.foodGain);
  next.resources.materials = Math.max(
    0,
    next.resources.materials + preview.materialsGain - preview.materialsSpentOnCraft - upg.upkeepMaterialsDelta
  );
  next.resources.gifts = preview.totalGiftsAvailable;

  let clothGain = next.era >= 2 ? 1 : 0;
  let gearsGain = (next.era >= 3 ? 1 : 0) + (hqSummary.rdLabStockBonus || 0);
  let magicGain =
    hqAdj.magicDustPerYear +
    (hqSummary.hearthCoreCount > 0 ? 1 : 0) +
    (hqSummary.rdLabStockBonus || 0);
  let gathererCount = 0;
  let tinkererCount = 0;
  for (const h of next.helpers) {
    if (h.role === 'gather') {
      gathererCount += 1;
      clothGain += 1;
      if (next.era >= 2) gearsGain += 1;
      if (next.era >= 3 || h.trait === 'Tinkerer') magicGain += 1;
      if (h.trait === 'Steady Hands') {
        gearsGain += 1;
      }
      if (h.trait === 'Tinkerer') {
        gearsGain += 1;
        tinkererCount += 1;
      }
    } else if (h.role === 'craft' && h.trait === 'Tinkerer') {
      gearsGain += 1;
      tinkererCount += 1;
    }
  }
  next.stock.wood = next.resources.materials;
  next.stock.cloth = Math.min(99, Math.max(0, (Number(next.stock.cloth) || 0) + clothGain));
  next.stock.gears = Math.min(99, Math.max(0, (Number(next.stock.gears) || 0) + gearsGain));
  next.stock.magic = Math.min(99, Math.max(0, (Number(next.stock.magic) || 0) + magicGain));

  if (next.era >= 3) {
    next.economy.metal = Math.min(
      999,
      Math.max(0, (Number(next.economy.metal) || 0) + 2 + gathererCount * 2 + tinkererCount)
    );
  }
  if (next.era >= 4) {
    next.economy.plastics = Math.min(
      999,
      Math.max(
        0,
        (Number(next.economy.plastics) || 0) +
          2 +
          gathererCount * 2 +
          (next.upgrades.includes('toy_robots') ? 1 : 0)
      )
    );
  }

  // 2. Determine gifts delivered, wasted gifts, & Fulfillment Ratio G
  const demand = computeDemand(next);
  const runSchedule = buildClimaxRun(next);
  const totalStops = runSchedule.stops.length;

  const mode = liveActions.mode || 'legacy';
  const sackGifts = sack.totalGifts;
  let deliveredGifts = sackGifts;
  let actualWasted = 0;
  let manualSkillMult = 1.0;
  let simEfficiency = null;
  let manualHits = null;
  let manualAttempts = null;
  let manualMaxStreak = null;
  let skippedMidFlight = false;
  let playerHits = null;
  let playerAttempts = null;
  let crewHits = null;
  let crewAttempts = null;

  if (mode === 'manual') {
    manualHits = Math.max(0, Math.round(Number(liveActions.hits) || 0));
    manualAttempts = Math.max(manualHits, Math.round(Number(liveActions.attempts) || totalStops));
    manualMaxStreak = Math.max(0, Math.round(Number(liveActions.maxStreak) || 0));
    skippedMidFlight = Boolean(liveActions.skippedMidFlight);
    if (skippedMidFlight) {
      playerHits = Math.max(0, Math.round(Number(liveActions.playerHits) || 0));
      playerAttempts = Math.max(playerHits, Math.round(Number(liveActions.playerAttempts) || 0));
      crewHits = Math.max(0, Math.round(Number(liveActions.crewHits) || 0));
      crewAttempts = Math.max(crewHits, Math.round(Number(liveActions.crewAttempts) || 0));
    }
    const requestedWasted =
      typeof liveActions.wastedGifts === 'number' && Number.isFinite(liveActions.wastedGifts)
        ? Math.max(0, Math.round(liveActions.wastedGifts))
        : Math.max(0, manualAttempts - manualHits);
    const accuracy = manualAttempts > 0 ? clamp(manualHits / manualAttempts, 0, 1) : 0;
    // Skill & streak bonuses count ONLY the player's own drops (Fix 5)
    const skillAccuracy = skippedMidFlight
      ? playerAttempts > 0
        ? clamp(playerHits / playerAttempts, 0, 1)
        : 0
      : accuracy;

    if (typeof liveActions.giftsDelivered === 'number' && Number.isFinite(liveActions.giftsDelivered)) {
      deliveredGifts = clamp(Math.round(liveActions.giftsDelivered), 0, next.resources.gifts);
    } else {
      deliveredGifts =
        manualHits > 0
          ? clamp(Math.round(sackGifts * clamp(0.18 + accuracy * 0.86, 0, 1.0)), 0, next.resources.gifts)
          : 0;
    }
    actualWasted = Math.min(
      Math.floor(requestedWasted * 0.5),
      Math.max(0, next.resources.gifts - deliveredGifts)
    );

    const accBonus =
      skillAccuracy >= 0.55
        ? ((skillAccuracy - 0.55) / 0.45) * 0.16
        : -((0.55 - skillAccuracy) / 0.55) * 0.10;
    const streakBonus = clamp(manualMaxStreak * 0.01, 0, 0.05);
    manualSkillMult = round2(
      clamp(1 + accBonus + streakBonus + (hqSummary.sleighBayDeliveryEff || 0), 0.9, 1.28)
    );

    if (actualWasted > 0) {
      events.push(`${actualWasted} gift${actualWasted === 1 ? '' : 's'} tumbled into snowdrifts from missed chimneys.`);
    } else if (accuracy >= 0.95 && manualHits > 0 && !skippedMidFlight) {
      events.push('Pinpoint chimney drops! Kids woke to spotless footprints on the hearth.');
    }
  } else if (mode === 'simulate') {
    // Auto-Deliver ballpark: single-source window shared with forecastHearthRange
    const win = computeAutoDeliverWindow(next, hqSummary, santaAthletics);
    simEfficiency = round2(
      clamp(win.minEff + stepRng(next) * (win.maxEff - win.minEff), win.minEff, win.maxEff)
    );
    deliveredGifts = clamp(Math.round(sackGifts * simEfficiency), 0, next.resources.gifts);
    actualWasted = 0;
    manualSkillMult = 1.0;
  } else {
    if (typeof liveActions.giftsDelivered === 'number' && Number.isFinite(liveActions.giftsDelivered)) {
      deliveredGifts = clamp(Math.round(liveActions.giftsDelivered), 0, next.resources.gifts);
    } else if (typeof liveActions.stopsHit === 'number' && Number.isFinite(liveActions.stopsHit)) {
      const hitFraction = clamp(liveActions.stopsHit / Math.max(1, totalStops), 0, 1);
      deliveredGifts = Math.round(sackGifts * hitFraction);
    }
  }

  const leftoverGifts = Math.max(0, next.resources.gifts - deliveredGifts - actualWasted);
  // Keep at most 4 wrapped leftovers for next winter; excess perishes/stales
  next.resources.gifts = Math.min(4, leftoverGifts);

  let G = clamp(deliveredGifts / demand, 0, 2.5);
  if (typeof liveActions.forceRatio === 'number' && Number.isFinite(liveActions.forceRatio)) {
    G = clamp(liveActions.forceRatio, 0, 2.5);
  }

  // 3. Inverted-U Belief Economy: JoyDelta = BaseMagic * (1 - Curvature * (G - 1.0)^2) - Decay
  const santaFatigueBeforeRun = clamp(Math.round(Number(next.santaFatigue) || 0), 0, 100);
  const santaExhausted = santaFatigueBeforeRun >= 65;
  const santaFatigueMult = santaExhausted ? 0.88 : 1.0;
  if (santaExhausted) {
    events.push(
      `Santa flew exhausted (${santaFatigueBeforeRun}% fatigue): -12% Joy warmth & +15% sleigh wind sway. Rest in Santa's Quarters!`
    );
  }
  const santaSickBeforeRun = Boolean(next.santaSick);
  const santaSickMult = santaSickBeforeRun ? 0.82 : 1.0;
  if (santaSickBeforeRun) {
    events.push(
      'Santa flew with a winter cold: -18% Joy warmth & gentle sleigh wobble! Rest in Quarters to recover.'
    );
  }
  const santaHungerBeforeRun = clamp(Math.round(Number(next.santaHunger ?? 100)), 0, 100);
  const santaHungry = santaHungerBeforeRun < 40;
  const santaHungryMult = santaHungry ? 0.9 : 1.0;
  if (santaHungry) {
    events.push(
      `Santa flew hungry (${santaHungerBeforeRun}% Fed): -10% Belief warmth! Feed Santa a snack before launch.`
    );
  }
  const santaWarmthMult = next.santa.generation === 1 ? 1.06 : 1.0;
  const perfectDrops = clamp(Number(liveActions.perfectDrops) || 0, 0, totalStops);
  const perfectBonusMult = mode === 'manual' ? manualSkillMult : 1 + perfectDrops * 0.025;
  const manualCraftPolish = round2(clamp(Number(liveActions.craftPolishBonus) || 0, 0, 0.12));
  const tokyoFocusPolish = next.era >= 3 && next.focusRegionId === 'tokyo' ? 0.06 : 0;
  const craftPolishBonus = round2(manualCraftPolish + tokyoFocusPolish);
  if (manualCraftPolish > 0) {
    events.push(
      `Hand-finished toys at the bench gleamed under the tree (+${Math.round(manualCraftPolish * 100)}% Magic warmth).`
    );
  }
  if (tokyoFocusPolish > 0) {
    events.push(
      'Tokyo Lights focus: paper-crane artisans added +6% automatic heirloom toy polish.'
    );
  }
  const toyTierDef = TOY_TIERS[clamp(Math.floor(Number(next.toyTier) || 1), 1, 3)] || TOY_TIERS[1];
  const recipeWarmth = clamp(Number(next.recipeWarmthBonus) || 0, 0, 0.24);
  const baseMagic =
    diff.baseMagic *
    deliveryMode.beliefMult *
    upg.magicMult *
    toyTierDef.magicMult *
    santaWarmthMult *
    santaFatigueMult *
    santaSickMult *
    santaHungryMult *
    perfectBonusMult *
    (1 +
      craftPolishBonus +
      recipeWarmth +
      (hqSummary.stablesMagicBonus || 0) +
      (hqSummary.kitchenMagicBonus || 0) +
      (hqSummary.messHallMagicBonus || 0));

  const baseCurvature = Math.max(0.8, diff.curvatureMod || 1.6);
  const curvature = baseCurvature + (G > 1.0 ? upg.spoilPenaltyBonus : 0);
  const effectiveDist = Math.max(0, Math.abs(G - 1.0) - (hqSummary.hearthCoreTolerance || 0));
  const invertedU = 1 - curvature * Math.pow(effectiveDist, 2);

  // Real Delivery Ratio & Cold Hearth Disappointment Penalty (delivering <78% of demand bleeds Belief sharply!)
  const deliveryRatio =
    typeof liveActions.forceRatio === 'number' && Number.isFinite(liveActions.forceRatio)
      ? clamp(liveActions.forceRatio, 0, 2.5)
      : demand > 0
        ? deliveredGifts / demand
        : 0;
  const coldHearthPenalty =
    deliveryRatio < 0.78 ? round2((0.78 - deliveryRatio) * 40) : 0;
  if (coldHearthPenalty > 0) {
    events.push(
      `Cold hearths across the route (${Math.round(deliveryRatio * 100)}% of kids reached): -${coldHearthPenalty} Belief disappointment.`
    );
  }

  // Sick or severely exhausted Santa Belief drag (-5)
  const santaConditionDrag = santaSickBeforeRun || santaFatigueBeforeRun >= 75 ? 5 : 0;
  if (santaConditionDrag > 0) {
    events.push(
      'A sick or overworked Santa dimmed the sleigh’s magic (-5 extra Belief drag).'
    );
  }

  // Overcrowded beds penalty (-4 Elf Morale & -3 Belief drag)
  const bedCapacity = getDormitoryCapacity(next);
  const isOvercrowded = next.helpers.length > bedCapacity;
  const overcrowdedDrag = isOvercrowded ? 3 : 0;
  const overcrowdedMoraleHit = isOvercrowded ? 4 : 0;
  if (isOvercrowded) {
    events.push(
      `Overcrowded bunks (${next.helpers.length}/${bedCapacity} beds): -4 Elf Morale & -3 Belief drag. Build or expand a Dormitory!`
    );
  }

  // High-Belief complacency decay (>80% Belief requires active craft & care to hold)
  const complacencyDecay = computeComplacencyDecay(diff.id, next.belief);
  if (complacencyDecay >= 0.5) {
    events.push(
      diff.id === 'nightmare'
        ? `High-Belief complacency pulled -${complacencyDecay} Belief (steepening Nightmare drag above 80% — takes active craft & judging).`
        : `High-Belief complacency pulled -${complacencyDecay} Belief (holding above 80% takes active craft & judging).`
    );
  }

  const guildWalkoutDrag = guildWalkout ? 3 : 0;
  if (guildWalkout) {
    events.push(
      'Elf Guild Walkout! Striking elves slowed assembly bots (-6 gifts, -3 Belief). Enact Fair Elf Charter!'
    );
  }

  const rawDelivery = invertedU >= 0 ? baseMagic * invertedU : diff.baseMagic * invertedU;
  const deliveryContrib = round2(rawDelivery - coldHearthPenalty);
  const santaElvesContrib = round2(
    (hqSummary.hearthCoreBelief || 0) +
      charmBeliefBonus +
      (preview.cheerBeliefBonus || 0) +
      (preview.traitBeliefBonus || 0) -
      santaConditionDrag -
      overcrowdedDrag -
      guildWalkoutDrag
  );
  const decayContrib = round2(-diff.decayRate - complacencyDecay);

  // 4. Era 2 Letter Judgment Fallout & Heirloom / Nuisance Reactions (flat positive bonus capped at +5.0)
  let letterDelta = 0;
  let unstampedCount = 0;
  if (next.era >= 2 && Array.isArray(next.letters) && next.letters.length > 0) {
    let positiveLetterBonus = 0;
    let negativeLetterPenalty = 0;
    const santaJrBonus = next.santa.generation >= 2 ? 1.08 : 1.0;
    for (const letter of next.letters) {
      const targetReg =
        next.era >= 3 && letter.regionId && Array.isArray(next.regions)
          ? next.regions.find((r) => r.id === letter.regionId)
          : null;

      if (!letter.verdict) {
        // Ignored / unstamped letter: Santa rode past in silence (-5 Belief each!)
        unstampedCount += 1;
        negativeLetterPenalty += 5;
        if (targetReg) {
          targetReg.belief = round2(clamp(targetReg.belief - 3, 0, 100));
        }
        events.push(`Unanswered letter from ${letter.sender} — rode past in silence (-5 Belief).`);
        continue;
      }
      const verdict = letter.verdict;
      if (targetReg) {
        const isAligned =
          (verdict === 'nice' && letter.trueAlignment === 'nice') ||
          (verdict === 'coal' && letter.trueAlignment === 'naughty');
        const isMisaligned =
          (verdict === 'nice' && letter.trueAlignment === 'naughty') ||
          (verdict === 'coal' && letter.trueAlignment === 'nice');
        if (isAligned) {
          targetReg.belief = round2(clamp(targetReg.belief + 3, 0, 100));
        } else if (isMisaligned) {
          targetReg.belief = round2(clamp(targetReg.belief - 3, 0, 100));
        }
      }

      if (letter.family) {
        const prevMem = next.letterMemory[letter.family];
        const prevNice = prevMem ? Math.max(0, Math.floor(Number(prevMem.niceCount) || 0)) : 0;
        const prevCoal = prevMem ? Math.max(0, Math.floor(Number(prevMem.coalCount) || 0)) : 0;
        const prevLastYear = prevMem ? Math.max(0, Math.floor(Number(prevMem.lastYear) || 0)) : 0;
        const hadPriorWinter = prevNice + prevCoal >= 1 && prevLastYear < next.year;
        next.letterMemory[letter.family] = {
          niceCount: prevNice + (verdict === 'nice' ? 1 : 0),
          coalCount: prevCoal + (verdict === 'coal' ? 1 : 0),
          lastYear: next.year,
        };
        if (hadPriorWinter) {
          if (prevCoal > 0 && prevCoal >= prevNice) {
            events.push(
              `The ${letter.family} line still talks about last year's coal (${prevNice} Nice, ${prevCoal} Coal)!`
            );
          } else {
            events.push(
              `The ${letter.family} family remembers your past kindness (${prevNice} Nice, ${prevCoal} Coal).`
            );
          }
        }
      }

      if (letter.tag === 'heirloom') {
        if (verdict === 'nice') {
          next.lineage.millerTrust = clamp(next.lineage.millerTrust + 1, 0, 10);
          positiveLetterBonus += 1.2 * santaJrBonus;
          events.push(letter.niceNote);
        } else {
          next.lineage.millerTrust = clamp(next.lineage.millerTrust - 2, 0, 10);
          negativeLetterPenalty += 3.5;
          events.push(letter.coalNote);
        }
      } else if (letter.tag === 'nuisance') {
        next.lineage.nuisanceStage += 1;
        if (verdict === 'coal' && letter.trueAlignment === 'naughty') {
          positiveLetterBonus += 1.2 * santaJrBonus;
          events.push(letter.coalNote);
        } else if (verdict === 'nice' && letter.trueAlignment === 'naughty') {
          negativeLetterPenalty += 2.5;
          events.push(letter.niceNote);
        } else {
          positiveLetterBonus += 0.6;
          events.push(verdict === 'nice' ? letter.niceNote : letter.coalNote);
        }
      } else {
        if (
          (verdict === 'nice' && letter.trueAlignment === 'nice') ||
          (verdict === 'coal' && letter.trueAlignment === 'naughty')
        ) {
          positiveLetterBonus += 1.2 * santaJrBonus;
        } else if (letter.trueAlignment !== 'ambiguous') {
          negativeLetterPenalty += 1.6;
        }
        events.push(verdict === 'nice' ? letter.niceNote : letter.coalNote);
      }
    }
    const cappedPositive = Math.min(5.0, positiveLetterBonus);
    letterDelta = round2(cappedPositive - negativeLetterPenalty + (hqSummary.mailroomBeliefBonus || 0));
  } else {
    // Era 1 Hearth flavor
    if (G >= 0.78 && G <= 1.22) {
      events.push('The Miller Hearth-Camp kept the flint spark alive till sunrise.');
    } else if (G < 0.78) {
      events.push('Ash-Ridge Cave went hungry tonight. Grug mocked the empty snow tracks.');
    } else {
      events.push('Too much meat piled by the doors—villagers grew careless with the fire.');
    }
  }

  // 4B. Era 3+ World Regions, Priority Focus Bonus & Era 4 Commercial Mall Rivalry
  let regionDelta = 0;
  let mallDrag = 0;
  let focusBonusApplied = null;
  if (next.era >= 3 && Array.isArray(next.regions) && next.regions.length > 0) {
    const nicholasMult = next.santa.generation >= 3 ? 1.1 : 1.0;
    const focusReg =
      next.regions.find((r) => r.id === next.focusRegionId) || next.regions[0];
    if (focusReg) {
      focusBonusApplied = focusReg.focusBonusLabel || null;
      regionDelta += 1.8 * nicholasMult;
      focusReg.belief = round2(clamp(focusReg.belief + 3.5, 0, 100));
      const mallTrim = next.era >= 4 ? 10 : 6;
      focusReg.mallPressure = round2(clamp(focusReg.mallPressure - mallTrim, 0, 100));
      events.push(
        `Priority visit to ${focusReg.name} (${focusReg.tradition}) warmed local hearths (+3.5 Belief).`
      );

      // Distinct regional focus modifiers
      if (focusReg.id === 'nordic') {
        regionDelta += 2.5;
        events.push('Nordic Hearth focus: Tomte hearth-magic added +2.5 extra Global Belief.');
      } else if (focusReg.id === 'alpine') {
        next.resources.materials += 3;
        events.push('Alpine Valley focus: timber wagons delivered +3 bonus Materials for next year.');
      } else if (focusReg.id === 'rio') {
        events.push('Rio Summer Beach focus: clear solstice skies gave +15% sleigh speed & calmer wind.');
      }
    }

    const nightmareMallMult = diff.id === 'nightmare' ? 1.25 : 1.0;
    const eventMallDelta =
      combinedEventFx && Number.isFinite(combinedEventFx.mallDelta) ? combinedEventFx.mallDelta : 0;
    let mallSum = 0;
    for (const reg of next.regions) {
      if (next.era >= 4) {
        const mallClimb = Math.round((4 + stepRng(next) * 4) * diff.elfUpkeepMod * nightmareMallMult);
        const hqMallCounter = round2(
          (hqAdj.mallPressureReduction + (hqSummary.rdLabMallReduction || 0)) * smartsRdMult +
            Math.max(0, (santaSmarts - 5) * 0.35)
        );
        const netMall =
          mallClimb +
          eventMallDelta -
          upg.mallCounterPerYear -
          (toyTierDef.mallCounterPerYear || 0) -
          hqMallCounter;
        reg.mallPressure = round2(clamp(reg.mallPressure + netMall, 0, 100));
        if (reg.mallPressure >= 45) {
          reg.belief = round2(clamp(reg.belief - 2.2, 0, 100));
        }
      } else {
        // Gentle baseline drift toward global belief in Era 3
        reg.belief = round2(clamp(reg.belief + (G >= 0.78 && G <= 1.22 ? 1.0 : -1.0), 0, 100));
        if (eventMallDelta !== 0) {
          reg.mallPressure = round2(clamp(reg.mallPressure + eventMallDelta, 0, 100));
        }
      }
      if (focusReg && focusReg.id === 'newyork') {
        reg.mallPressure = round2(clamp(reg.mallPressure - 10, 0, 100));
      }
      if (next.era >= 3 && effectiveDeliveryModeId === 'split') {
        reg.mallPressure = round2(clamp(reg.mallPressure - 3, 0, 100));
      }
      mallSum += reg.mallPressure;
    }

    if (next.era >= 3 && effectiveDeliveryModeId === 'split') {
      events.push(
        'Split Elf Squad covered every boulevard — trimmed global Mall Pressure by -3%!'
      );
    }

    if (focusReg && focusReg.id === 'newyork') {
      events.push('New York Skyline focus: storefront wonder trimmed -10% Mall Pressure across all regions.');
    }

    next.mallPressure = round2(mallSum / next.regions.length);

    if (next.era >= 4) {
      const claraMult = next.santa.generation >= 4 ? 0.75 : 1.0;
      const cozyMallMult = diff.id === 'cozy' ? 0.5 : 1.0;
      const nightmareDragMult = diff.id === 'nightmare' ? 1.55 : 1.0;
      mallDrag = round2((next.mallPressure / 100) * 7.5 * claraMult * cozyMallMult * nightmareDragMult);
      if (next.mallPressure >= 45) {
        events.push(
          `Commercial malls climbed to ${Math.round(next.mallPressure)}% pressure (-${mallDrag} Belief drag).`
        );
      }
    }
  }

  // P1: Era 3–4 HQ Scale Pressure (coasting on a tiny camp struggles against global demand & malls)
  const builtRoomCount = getHqBuiltRoomCount(next);
  let hqScaleDrag = 0;
  if (next.year === 5 && builtRoomCount < 3) {
    events.push('Warning: Era 3 world demand needs 3+ HQ rooms next year!');
  }
  if (next.era >= 3 && builtRoomCount < 3) {
    hqScaleDrag = 6;
    events.push(
      'Small camp struggled to keep pace with Era 3 world demand (-6 Belief). Expand HQ to 3+ rooms!'
    );
  }
  if (next.year === 8 && builtRoomCount < 4) {
    events.push('Warning: Era 4 commercial malls demand 4+ HQ rooms next year!');
  }
  if (next.era >= 4 && builtRoomCount < 4) {
    hqScaleDrag = 6;
    events.push(
      'Outdated HQ buckled under Era 4 Mall competition (-6 Belief). Expand HQ to 4+ rooms!'
    );
  }

  const lettersContrib = round2(letterDelta);
  const worldMallsContrib = round2(regionDelta - mallDrag - hqScaleDrag);
  const eventBeliefContrib = round2(
    eventFx && Number.isFinite(eventFx.beliefDelta) ? eventFx.beliefDelta : 0
  );
  const echoBeliefContrib = round2(
    echoFx && Number.isFinite(echoFx.beliefDelta) ? echoFx.beliefDelta : 0
  );
  const rawJoyDelta = round2(
    deliveryContrib +
      lettersContrib +
      santaElvesContrib +
      worldMallsContrib +
      eventBeliefContrib +
      echoBeliefContrib +
      decayContrib
  );
  // Fix 2: High-Belief gain damping (>60%) & Low-Belief loss cushion (<30%)
  let scalingContrib = 0;
  let scalingLabel = null;
  if (rawJoyDelta > 0 && next.belief > 60) {
    const gainScale = Math.max(0.15, 1 - (next.belief - 60) / 45);
    scalingContrib = round2(round2(rawJoyDelta * gainScale) - rawJoyDelta);
    scalingLabel = 'High-Belief Scaling';
  } else if (rawJoyDelta < 0 && next.belief < 30) {
    scalingContrib = round2(round2(rawJoyDelta * 0.5) - rawJoyDelta);
    scalingLabel = 'Low-Belief Cushion';
  }
  const scaledJoyDelta = round2(rawJoyDelta + scalingContrib);

  // P1-8: Soften Year-1 Manual Flight penalty so a rough maiden flight (0 hits) is recoverable in Year 2 (max -20 Belief loss)
  let year1GraceContrib = 0;
  if (next.year === 1 && mode === 'manual' && scaledJoyDelta < -20) {
    year1GraceContrib = round2(-20 - scaledJoyDelta);
    events.push(
      'First-winter grace: the village forgave the rough maiden flight (max -20 Belief loss in Year 1).'
    );
  }
  const joyDelta = round2(scaledJoyDelta + year1GraceContrib);
  const beliefBefore = next.belief;
  next.belief = round2(clamp(next.belief + joyDelta, 0, 100));
  const beliefDelta = round2(next.belief - beliefBefore);
  const clampingContrib = round2(beliefDelta - joyDelta);

  const beliefBreakdown = [
    { label: 'Delivery', value: deliveryContrib },
    { label: 'Letters', value: lettersContrib },
    { label: 'Santa & Elves', value: santaElvesContrib },
    { label: 'World & Malls', value: worldMallsContrib },
    { label: 'Seasonal Event', value: eventBeliefContrib },
    { label: 'Last Winter Echo', value: echoBeliefContrib },
    { label: 'Decay & Complacency', value: decayContrib },
  ].filter(
    (item) =>
      item.value !== 0 ||
      item.label === 'Delivery' ||
      item.label === 'Decay & Complacency'
  );
  if (scalingContrib !== 0 && scalingLabel) {
    beliefBreakdown.push({ label: scalingLabel, value: scalingContrib });
  }
  if (year1GraceContrib !== 0) {
    beliefBreakdown.push({ label: 'Year 1 Hearth Grace', value: year1GraceContrib });
  }
  if (clampingContrib !== 0) {
    beliefBreakdown.push({ label: 'Clamping', value: clampingContrib });
  }

  // 5. Elf Morale, Hunger, Fatigue, Aging, XP/Rank-Up, Santa Fatigue, Robot Unrest & Reindeer Push Fatigue
  const pushCount = clamp(Math.round(Number(liveActions.pushCount) || 0), 0, 20);
  const moralePenaltyMult = diff.moralePenaltyMult || 1.0;
  const staminaBefore = Number.isFinite(next.reindeerStamina) ? next.reindeerStamina : 100;
  const staminaDrain = pushCount * 10;
  const staminaRecovery = Math.round(
    (pushCount === 0 ? 18 : 6) * (1 + hqAdj.reindeerStaminaBonus) +
      hqSummary.stablesBonusLevels * 4 +
      (hqSummary.stablesSizeBonus || 0) * 10
  );
  next.reindeerStamina = clamp(Math.round(staminaBefore - staminaDrain + staminaRecovery), 30, 100);
  const pushMoraleHit = pushCount > 0 ? Math.round(pushCount * 2.2 * moralePenaltyMult) : 0;

  // Santa fatigue rises after Christmas Eve (scaled by Endurance & Mrs. Claus, trimmed by Quarters, Sleigh Bay & Stables); resting in Quarters restores it cleanly
  const effectiveFlightFatigue = Math.max(
    1,
    deliveryMode.fatigueCost +
      pushCount * 4 -
      (hqSummary.quartersPassiveFatigueTrim || 0) -
      (hqSummary.sleighBayFatigueTrim || 0) -
      (hqSummary.stablesFatigueTrim || 0)
  );
  applySantaFatigue(next, effectiveFlightFatigue);

  if (pushCount >= 2) {
    events.push(
      `Pushed the reindeer ${pushCount} times—hooves sore (stamina ${next.reindeerStamina}%) and crew felt the strain.`
    );
  }

  next.robotUnrest =
    next.upgrades.includes('toy_robots') && !next.upgrades.includes('elf_charter');
  if (next.robotUnrest) {
    next.robotUnrestYears = (Number(next.robotUnrestYears) || 0) + 1;
    if (!guildWalkout) {
      events.push(
        'Elf Rights Unrest: Assembly Robots sparked guild walkouts (-12 Morale). Enact Fair Elf Charter to heal the crew.'
      );
    }
  } else {
    next.robotUnrestYears = 0;
  }

  // Santa eats 2 Food/yr + elf upkeep (single source: computeTotalFoodUpkeep)
  const foodUpkeep = computeTotalFoodUpkeep(next);
  const totalFoodNeed = foodUpkeep.total;
  const foodShortfall = Math.max(0, totalFoodNeed - next.resources.food);
  next.resources.food = Math.max(0, next.resources.food - totalFoodNeed);

  if (foodShortfall > 0) {
    const hungerDrop = Math.max(
      1,
      Math.round((16 + Math.min(20, foodShortfall * 3)) * enduranceMult)
    );
    next.santaHunger = clamp(santaHungerBeforeRun - hungerDrop, 0, 100);
    events.push(`Food ran short: Santa's Fed dropped to ${next.santaHunger}%.`);
  } else {
    next.santaHunger = clamp(santaHungerBeforeRun + 10, 0, 100);
  }

  // Cycle 28 hook: spare gifts delivered for extra chimney cheer (never counted as wasted)
  const bonusDrops = Math.max(0, Math.floor(Number(liveActions.bonusDrops) || 0));
  const bonusDropsMorale = bonusDrops > 0 ? Math.min(6, bonusDrops * 2) : 0;
  if (bonusDrops > 0) {
    events.push(`${bonusDrops} spare gift(s) brought extra chimney cheer!`);
  }

  const eventMoraleDelta =
    combinedEventFx && Number.isFinite(combinedEventFx.moraleDelta) ? Math.round(combinedEventFx.moraleDelta) : 0;
  const heartyResilience = next.upgrades.includes('hearty_mess_hall') ? 1 : 0;
  for (const h of next.helpers) {
    const cheerStat = clamp(Number(h.stats?.cheer ?? 5), 1, 10);
    const staminaStat = clamp(Number(h.stats?.stamina ?? 5), 1, 10);

    let moraleDelta =
      upg.moralePerYear +
      heartyResilience +
      upg.postRunMoraleDelta +
      upg.robotUnrestMoraleDelta +
      hqAdj.moraleBonus +
      (hqSummary.messHallMoraleBonus || 0) +
      (hqSummary.kitchenMoraleBonus || 0) +
      (hqSummary.dormitoryMoraleBonus || 0) +
      eventMoraleDelta +
      bonusDropsMorale -
      pushMoraleHit -
      overcrowdedMoraleHit;
    if (h.id === 'nora' && h.role === 'gather') {
      moraleDelta += 2;
    }
    if (h.trait === 'Sweet Tooth') {
      moraleDelta += next.resources.food >= 10 ? 4 : -3;
    }
    const roomCheerleaders = next.helpers.filter(
      (other) =>
        other.id !== h.id &&
        other.trait === 'Cheerleader' &&
        (Number(other.fatigue) || 0) <= 50 &&
        other.roomCoord &&
        h.roomCoord &&
        other.roomCoord.row === h.roomCoord.row &&
        other.roomCoord.col === h.roomCoord.col
    ).length;
    if (roomCheerleaders > 0) {
      moraleDelta += roomCheerleaders * 3;
    }
    if (h.role === 'rest') {
      moraleDelta += 14 + Math.round((cheerStat - 5) * 1.5);
    } else {
      moraleDelta -= Math.round(deliveryMode.helperStress * 0.7 * moralePenaltyMult);
    }
    if (preview.martaResting) {
      moraleDelta += 5;
    }
    if (foodShortfall > 0) {
      const pipMult = h.id === 'pip' ? 2.0 : 1.0;
      const hungerHit = Math.round(
        (6 + foodShortfall * 1.5) * pipMult * upg.hungerPenaltyMult * moralePenaltyMult
      );
      moraleDelta -= hungerHit;
      h.hunger = clamp(h.hunger + 1, 0, 5);
    } else {
      h.hunger = Math.max(0, h.hunger - 1);
    }
    h.morale = clamp(Math.round(h.morale + moraleDelta), 10, 100);

    // XCOM Elf Squad: Aging, XP/Rank-Up & Fatigue rotation
    h.age = (Math.floor(Number(h.age)) || 24) + 1;
    const assignedCell = h.roomCoord ? getHqCell(next.hq, h.roomCoord.row, h.roomCoord.col) : null;
    const inRestRoom =
      assignedCell &&
      assignedCell.status === 'built' &&
      (assignedCell.type === 'quarters' ||
        assignedCell.type === 'mess_hall' ||
        assignedCell.type === 'dormitory');

    const prevFatigue = clamp(Math.round(Number(h.fatigue) || 0), 0, 100);
    if (h.role === 'rest' || inRestRoom) {
      const sweetBonus = h.trait === 'Sweet Tooth' ? 6 : 0;
      const recovery = 35 + hqAdj.fatigueRecovery + (hqSummary.dormitoryFatigueRecovery || 0) + sweetBonus;
      h.fatigue = clamp(prevFatigue - recovery, 0, 100);
    } else {
      const adjTrim = Math.floor((hqAdj.fatigueRecovery + (hqSummary.dormitoryFatigueRecovery || 0)) * 0.5);
      const baseGain = Math.max(
        4,
        14 + Math.round(deliveryMode.helperStress * 0.6) + pushCount * 3 - adjTrim
      );
      const staminaMult = Math.max(0.5, 1 - (staminaStat - 5) * 0.07);
      const nightOwlMult = h.trait === 'Night Owl' && h.role === 'craft' ? 0.75 : 1.0;
      const perfectionistMult = h.trait === 'Perfectionist' ? 1.15 : 1.0;
      const kitchenFatigueMult = hqSummary.kitchenCount > 0 ? 0.8 : 1.0;
      const gain = Math.max(
        2,
        Math.round(baseGain * staminaMult * nightOwlMult * perfectionistMult * kitchenFatigueMult)
      );
      h.fatigue = clamp(prevFatigue + gain, 0, 100);
    }
    h.exhausted = h.fatigue >= 75;

    const xpGain = h.role === 'rest' ? 6 : h.trait === 'Night Owl' ? 22 : 18;
    h.xp = (Math.floor(Number(h.xp)) || 0) + xpGain;
    let curRank = clamp(Math.floor(Number(h.rank) || 0), 0, ELF_RANKS.length - 1);
    while (curRank < ELF_RANKS.length - 1 && h.xp >= ELF_RANK_XP[curRank + 1]) {
      curRank += 1;
      if (!h.stats) h.stats = { craft: 5, speed: 5, cheer: 5, stamina: 5 };
      h.stats.craft = clamp(h.stats.craft + 1, 1, 10);
      h.stats.speed = clamp(h.stats.speed + 1, 1, 10);
      h.stats.cheer = clamp(h.stats.cheer + 1, 1, 10);
      h.stats.stamina = clamp(h.stats.stamina + 1, 1, 10);
      events.push(
        `${h.name} promoted to ${ELF_RANKS[curRank]}!${curRank === 3 ? ' (+25% automated room output)' : ''}`
      );
    }
    h.rank = curRank;

    if (h.fatigue >= 90 && h.role !== 'rest') {
      h.role = 'rest';
      const restRoom = findMatchingHqRoom(next.hq, 'rest', h.roomCoord);
      if (restRoom) {
        h.roomCoord = restRoom;
      }
      events.push(
        `${h.name} collapsed from exhaustion (${h.fatigue}% fatigue) and switched to Rest for next winter.`
      );
    }
  }

  if (foodShortfall > 0) {
    events.push(`Winter larder ran short by ${foodShortfall} rations. Crew spirits dipped.`);
  }

  // 6. Never Hard-Game-Over except 2 consecutive winters at 0% Belief ("Last Ember" Crisis)
  if (next.belief === 0) {
    next.zeroBeliefStreak = (Math.floor(Number(next.zeroBeliefStreak)) || 0) + 1;
    if (next.zeroBeliefStreak === 1) {
      events.push(
        'LAST EMBER CRISIS (Year 1/2): Hold a Community Drive and reach >0% Belief next winter or the North Pole goes dark!'
      );
    } else if (next.zeroBeliefStreak >= 2) {
      next.campaignFailed = true;
      events.push(
        'THE HEARTH WENT DARK — Two winters at 0% Belief ended this dynasty.'
      );
    }
  } else {
    next.zeroBeliefStreak = 0;
  }

  if (next.belief <= 18) {
    const newlyFading = !next.fadingHearth;
    next.fadingHearth = true;
    const foodAid = newlyFading ? 3 : 1;
    const matAid = newlyFading ? 3 : 1;
    next.resources.food += foodAid;
    next.resources.materials += matAid;
    events.push(
      newlyFading
        ? 'Fading Hearth: embers nearly died, but one child left a warm crust by the fire (+3 Food, +3 Materials).'
        : 'Fading Hearth endures: loyal elves scraped together meager embers (+1 Food, +1 Materials).'
    );
  } else if (next.belief >= 30) {
    next.fadingHearth = false;
  }

  // 7. Advance Year, 4-Age Transitions (Y3, Y6, Y9) & Generational Santa Dynasty (Y5, Y8, Y11)
  const resolvedYear = next.year;
  const resolvedEra = next.era;
  const resolvedSantaName = next.santa.name;
  next.year += 1;
  next.uiStage = null;

  let eraTransition = false;
  let newEra = null;
  let santaHandoff = false;

  if (resolvedYear % 2 === 0) {
    next.santaStatPoints = (Math.floor(Number(next.santaStatPoints)) || 0) + 1;
    events.push(
      `SANTA LEVEL UP — Earned +1 Santa Stat Point (${next.santaStatPoints} unspent). Boost Smarts, Athletics, Charm, or Endurance!`
    );
  }

  if (next.year === 2) {
    events.push(
      'SLEIGH STRATEGY UNLOCKED — Choose Solo vs. Split Squad and Sleigh Runners before Christmas Eve.'
    );
  }

  if (resolvedEra === 1 && resolvedYear >= 2) {
    next.era = 2;
    eraTransition = true;
    newEra = 2;
    next.tutorial.active = false;
    next.tutorial.hint = '';
    const era2BedCap = getDormitoryCapacity(next);
    const newHelpers = INITIAL_HELPERS.filter((h) => h.eraIntroduced === 2).map((h) => hydrateHelper(h));
    const joinedNames = [];
    const waitingNames = [];
    for (const nh of newHelpers) {
      if (next.helpers.some((existing) => existing.id === nh.id)) continue;
      if (next.helpers.length < era2BedCap) {
        nh.roomCoord = findBestBuiltRoomForElf(next.hq, nh.role);
        next.helpers.push(nh);
        joinedNames.push(nh.name);
      } else {
        waitingNames.push(nh.name);
      }
    }
    const joinSummary =
      joinedNames.length > 0 ? `${joinedNames.join(', ')} joined the hearth` : 'Camp beds full';
    const waitSummary =
      waitingNames.length > 0
        ? ` (${waitingNames.join(', ')} waiting at Hiring Camp — build a Dormitory for more beds!)`
        : '';
    events.push(
      `ERA 2 UNLOCKED — Age of Letters: Adults stopped looking up. Santa’s Desk, Wooden Toys, and Trade-Off Upgrades are now open. ${joinSummary}${waitSummary}.`
    );
  } else if (resolvedEra === 2 && next.year >= 6) {
    next.era = 3;
    next.hasElevator = true;
    eraTransition = true;
    newEra = 3;
    next.economy.metal = Math.max(0, (Number(next.economy.metal) || 0) + 6);
    if (!Array.isArray(next.regions) || next.regions.length === 0) {
      next.regions = REGIONS.map((r) => ({ ...r }));
    }
    if (!next.focusRegionId) {
      next.focusRegionId = next.regions[0].id;
    }
    events.push(
      'ERA 3 UNLOCKED — World & Guilds: Permafrost Elevator installed (0 stair fatigue!), Metal economy unlocked (+6 Metal) for clockwork toys & Victorian rooms, Five global traditions open, and Soren joins the Guild!'
    );
  } else if (resolvedEra === 3 && next.year >= 9) {
    next.era = 4;
    eraTransition = true;
    newEra = 4;
    next.economy.plastics = Math.max(0, (Number(next.economy.plastics) || 0) + 6);
    events.push(
      'ERA 4 UNLOCKED — Malls, Robots & Crossroads: Plastics economy unlocked (+6 Plastics) for modern toys & robots! Weigh Assembly Robots vs. the Fair Elf Rights Charter.'
    );
  }

  if (next.year >= 3 && !next.mrsClaus) {
    next.mrsClaus = true;
    events.push(
      'MRS. CLAUS JOINS THE HEARTH — Santa marries Mrs. Claus! (+3 Food/yr hearth cooking, -30% Santa fatigue gain, and instant warm-soup sickness cure in Quarters!)'
    );
  }

  if (next.year === 5 && next.santa.generation < 2) {
    next.santa = { ...SANTA_LINEAGE[2] };
    next.santaName = next.santa.name;
    santaHandoff = true;
    events.push(
      'GENERATIONAL HANDOFF — Original Santa hangs up the heavy coat. Santa Jr. inherits the Red Stamp and the Miller Heirloom Ledger.'
    );
  } else if (next.year === 8 && next.santa.generation < 3) {
    next.santa = { ...SANTA_LINEAGE[3] };
    next.santaName = next.santa.name;
    santaHandoff = true;
    events.push(
      'GENERATIONAL HANDOFF — Santa Jr. passes the compass to Nephew Nicholas, Guildmaster of the Five Routes.'
    );
  } else if (next.year === 11 && next.santa.generation < 4) {
    next.santa = { ...SANTA_LINEAGE[4] };
    next.santaName = next.santa.name;
    santaHandoff = true;
    events.push(
      'GENERATIONAL HANDOFF — Nephew Nicholas hands the starlight sleigh to Clara Claus, Guardian of the Modern Hearth.'
    );
  }

  next.unlocks = computeUnlocksForYear(next.year, next.era);
  syncHqForEra(next.hq, next.era);
  for (const h of next.helpers) {
    const cell = getHqCell(next.hq, h.roomCoord?.row, h.roomCoord?.col);
    if (!cell || cell.status !== 'built') {
      h.roomCoord = findBestBuiltRoomForElf(next.hq, h.role);
    }
  }

  if (next.year === 2 && next.tutorial.active) {
    next.tutorial.step = 1;
    next.tutorial.hint =
      'Year 2 Guide: Sleigh Strategy unlocked! Pick Solo vs. Split and Sleigh Runners, then balance the Hearth Arch.';
  }

  // Lifetime campaign stats accumulation (before next year's letters are generated)
  const lettersJudgedThisYear =
    resolvedEra >= 2 && Array.isArray(next.letters)
      ? next.letters.filter((l) => l.verdict === 'nice' || l.verdict === 'coal').length
      : 0;
  next.stats.totalGiftsDelivered += deliveredGifts;
  next.stats.totalLettersJudged += lettersJudgedThisYear;
  if (manualMaxStreak !== null) {
    next.stats.peakStreak = Math.max(next.stats.peakStreak, manualMaxStreak);
  }
  if (guildWalkout && !next.campaignFailed) {
    next.stats.walkoutsSurvived += 1;
  }

  // Reset annual festival cooldown, emergency drive, barter cap, Santa Quarters rest cap, recipe trackers & generate next year's era-appropriate letters
  next.festivalUsedThisYear = false;
  next.emergencyDriveUsedThisYear = false;
  next.bartersUsedThisYear = 0;
  next.santaRestedThisYear = false;
  next.craftedRecipesThisYear = [];
  next.recipeWarmthBonus = 0;
  next.hearthTokensThisYear = 0;
  next.recipeBeliefThisYear = 0;
  next.letters = next.era >= 2 ? generateLettersForYear(next) : [];
  next.annualEvent = next.year >= 2 ? pickAnnualWinterEvent(next, activeEvent?.id || null) : null;
  next.annualEventChoiceId = null;
  const nextEcho =
    activeEvent && activeEventChoice && activeEventChoice.echo
      ? sanitizeEventEcho({
          sourceEventId: activeEvent.id,
          sourceChoiceId: activeEventChoice.id,
          title: activeEventChoice.echo.title,
          summary: activeEventChoice.echo.summary,
          effects: activeEventChoice.echo.effects,
        })
      : null;
  const queuedEcho = sanitizeEventEcho(next.pendingEventEcho);
  next.activeEventEcho = queuedEcho || nextEcho || null;
  next.pendingEventEcho = null;

  const report = {
    year: resolvedYear,
    era: resolvedEra,
    mode,
    eventEcho: activeEcho
      ? {
          title: activeEcho.title,
          summary: activeEcho.summary,
          sourceEventId: activeEcho.sourceEventId,
          sourceChoiceId: activeEcho.sourceChoiceId,
          effects: { ...activeEcho.effects },
        }
      : null,
    annualEvent: activeEvent
      ? {
          id: activeEvent.id,
          name: activeEvent.name,
          summary: activeEventChoice ? activeEventChoice.summary : activeEvent.summary,
          icon: activeEvent.icon,
          choiceId: state.annualEventChoiceId || null,
          choiceLabel: activeEventChoice ? activeEventChoice.label : null,
        }
      : null,
    nextAnnualEvent: next.annualEvent
      ? {
          id: next.annualEvent.id,
          name: next.annualEvent.name,
          summary: next.annualEvent.summary,
          icon: next.annualEvent.icon,
          hasChoices: Boolean(
            Array.isArray(next.annualEvent.choices) && next.annualEvent.choices.length >= 2
          ),
        }
      : null,
    G: round2(G),
    deliveryRatio: round2(deliveryRatio),
    coldHearthPenalty,
    unstampedCount,
    santaConditionDrag,
    overcrowdedDrag,
    complacencyDecay,
    joyDelta,
    beliefDelta,
    beliefBreakdown,
    beliefBefore,
    beliefAfter: next.belief,
    sackGifts,
    giftsCrafted: preview.craftedGifts,
    giftsDelivered: deliveredGifts,
    wastedGifts: actualWasted,
    demand,
    foodShortfall,
    pushCount,
    reindeerStamina: next.reindeerStamina,
    santaExhausted,
    santaSick: santaSickBeforeRun,
    santaHungry,
    santaHunger: next.santaHunger,
    santaStatPoints: next.santaStatPoints,
    mrsClaus: Boolean(next.mrsClaus),
    hasElevator: Boolean(next.hasElevator),
    mallPressure: resolvedEra >= 4 ? next.mallPressure : 0,
    mallDrag,
    robotUnrest: next.robotUnrest,
    guildWalkout: Boolean(guildWalkout),
    simEfficiency,
    manualSkillMult: mode === 'manual' ? manualSkillMult : null,
    craftPolishBonus,
    focusBonusApplied,
    hits: manualHits,
    attempts: manualAttempts,
    maxStreak: manualMaxStreak,
    skippedMidFlight,
    playerHits,
    playerAttempts,
    crewHits,
    crewAttempts,
    fadingHearth: next.fadingHearth,
    zeroBeliefStreak: next.zeroBeliefStreak,
    campaignFailed: Boolean(next.campaignFailed),
    effectiveDeliveryMode: effectiveDeliveryModeId,
    eraTransition,
    newEra,
    santaHandoff,
    events,
  };

  next.lastReport = report;
  next.history.push({
    year: report.year,
    era: report.era,
    santa: resolvedSantaName,
    belief: report.beliefAfter,
    beliefAfter: report.beliefAfter,
    giftsDelivered: report.giftsDelivered,
    mallPressure: resolvedEra >= 4 ? next.mallPressure : 0,
    G: report.G,
    deliveryRatio: report.deliveryRatio,
    joyDelta: report.joyDelta,
  });

  return syncEconomy(next);
}

export function evaluateDynastyLegacy(state) {
  const safeState = state || {};
  const upgrades = Array.isArray(safeState.upgrades) ? safeState.upgrades : [];
  const history = Array.isArray(safeState.history) ? safeState.history : [];
  const belief = Number.isFinite(Number(safeState.belief)) ? Number(safeState.belief) : 50;
  const year = Number.isFinite(Number(safeState.year)) ? Number(safeState.year) : 1;
  const era = Number.isFinite(Number(safeState.era)) ? Number(safeState.era) : 1;
  const unlocked = year >= 12;

  const hasOutsourced = upgrades.includes('outsourced_toy_crates');
  const hasUncharteredRobots =
    upgrades.includes('toy_robots') && !upgrades.includes('elf_charter');
  const toyTier = clamp(Math.floor(Number(safeState.toyTier) || 1), 1, 3);
  const hasRedemption = toyTier >= 3 && upgrades.includes('elf_charter');
  const fadingYearsCount =
    history.filter((h) => Number(h.belief ?? h.beliefAfter ?? 100) <= 18).length +
    (safeState.fadingHearth &&
    !(
      history.length &&
      Number(history[history.length - 1].belief ?? history[history.length - 1].beliefAfter ?? 100) <= 18
    )
      ? 1
      : 0);
  const sustainedFadingCrisis = fadingYearsCount >= 2 || Boolean(safeState.fadingHearth);
  const peakMallPressure = Math.max(
    Number(safeState.mallPressure) || 0,
    ...history.map((h) => Number(h.mallPressure) || 0)
  );

  // 0. The Hollow Chimney — Aligned 100% with Belief: triggers ONLY when Belief < 45%
  if (belief < 45) {
    return {
      id: 'hollow_chimney',
      title: 'The Hollow Chimney',
      epitaph:
        'Too many quiet hearths went cold while the sleigh flew half-empty.',
      requirement: 'Reach 45%+ Belief by Year 12 to keep the North Pole hearth lit.',
      unlocked,
      redeemed: false,
    };
  }

  // 1. The Bargain Claus — Commercial Outsourcing or Unchartered Robots
  // Era 4 Redemption Path: Tier 3 Heirloom Starlight + Fair Elf Rights Charter redeems prior outsourcing!
  if ((hasOutsourced && !hasRedemption) || hasUncharteredRobots) {
    return {
      id: 'bargain_claus',
      title: 'The Bargain Claus',
      epitaph:
        'Factory crates and tireless gears kept every sleigh packed, though the elves still miss the scent of fresh pine shavings.',
      requirement: 'Moral path: enact Fair Elf Charter + Tier 3 Toys to redeem, or keep automated output.',
      unlocked,
      redeemed: false,
    };
  }

  const redeemed = Boolean(hasOutsourced && hasRedemption);

  // 2. The Guild Architect — Paired Toy Robots with Fair Elf Rights Charter at 65%+ Belief
  if (upgrades.includes('toy_robots') && upgrades.includes('elf_charter') && belief >= 65) {
    return {
      id: 'guild_architect',
      title: 'The Guild Architect',
      epitaph:
        'Clockwork lathes ran under elf-signed bylaws, and every apprentice still got December 26th off.',
      requirement: 'Pair Toy Robots with the Fair Elf Rights Charter and hold 65%+ Belief through Year 12.',
      unlocked,
      redeemed,
    };
  }

  // 3. The Mall-Buster — Defeated Age-4 Mall Pressure with strong global Belief
  if (era >= 4 && peakMallPressure >= 30 && belief >= 60) {
    return {
      id: 'mall_buster',
      title: 'The Mall-Buster',
      epitaph:
        'Neon shopping plazas rose on every continent, yet your cedar sleigh still left every porch lit at dawn.',
      requirement: 'Hold 60%+ Belief against 30%+ Age-4 Mall Pressure through Year 12.',
      unlocked,
      redeemed,
    };
  }

  // 4. The Hearthkeeper — High Belief (72%+), no sustained Fading Hearth crisis, hand-crafted, fair elves
  if (belief >= 72 && !sustainedFadingCrisis) {
    return {
      id: 'hearthkeeper',
      title: 'The Hearthkeeper',
      epitaph:
        'Hand-crafted toys, fair-treated elves, and a golden hearth that warmed four generations of children.',
      requirement: 'Hold 72%+ Belief with handmade toys & fair elves (no unredeemed outsourcing/robots).',
      unlocked,
      redeemed,
    };
  }

  // 5. The Stubborn Miracle — Recovered into 45–71% after 2+ Fading Hearth winters, or finished in crisis
  if (sustainedFadingCrisis) {
    return {
      id: 'stubborn_miracle',
      title: 'The Stubborn Miracle',
      epitaph:
        'Through empty timber bins and frozen inkwells, you kept every workbench burning past midnight.',
      requirement: 'Survived 2+ Fading Hearth winters (or finished in crisis) and held 45%+ Belief through Year 12.',
      unlocked,
      redeemed,
    };
  }

  // 6. The Steady Lantern — 45–71% Belief with handmade toys & fair elves
  return {
    id: 'steady_lantern',
    title: 'The Steady Lantern',
    epitaph:
      'No golden blaze, no empty hearth—you carried every quiet winter through on grit and honest promises.',
    requirement: 'Hold 45–71% Belief with handmade toys & fair elves (reach 72%+ for The Hearthkeeper).',
    unlocked,
    redeemed,
  };
}

export function serializeState(state) {
  return JSON.stringify(state);
}

function sanitizeLetterMemory(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [family, entry] of Object.entries(raw)) {
    if (!family || typeof family !== 'string' || !entry || typeof entry !== 'object') continue;
    out[family] = {
      niceCount: Math.max(0, Math.floor(Number(entry.niceCount) || 0)),
      coalCount: Math.max(0, Math.floor(Number(entry.coalCount) || 0)),
      lastYear: Math.max(0, Math.floor(Number(entry.lastYear) || 0)),
    };
  }
  return out;
}

export function deserializeState(json) {
  const parsed = typeof json === 'string' ? JSON.parse(json) : json;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid saved state payload');
  }
  const resolvedDiff = resolveDifficulty(parsed.difficulty || 'classic');
  const base = createInitialState(resolvedDiff.id, parsed.seed || 1225);
  const year = Math.max(1, Math.floor(Number(parsed.year) || 1));
  const era = clamp(Math.floor(Number(parsed.era) || 1), 1, 4);
  const merged = {
    ...base,
    ...parsed,
    difficulty: resolvedDiff.id,
    belief: clamp(Number(parsed.belief), 0, 100),
    zeroBeliefStreak: Math.max(0, Math.floor(Number(parsed.zeroBeliefStreak) || 0)),
    campaignFailed: Boolean(parsed.campaignFailed),
    year,
    era,
    uiStage: typeof parsed.uiStage === 'string' ? parsed.uiStage : null,
    reindeerStamina: clamp(
      Number.isFinite(Number(parsed.reindeerStamina)) ? Number(parsed.reindeerStamina) : 100,
      30,
      100
    ),
    santaFatigue: clamp(
      Number.isFinite(Number(parsed.santaFatigue)) ? Number(parsed.santaFatigue) : 0,
      0,
      100
    ),
    santaSick: Boolean(parsed.santaSick),
    santaRestedThisYear: Boolean(parsed.santaRestedThisYear),
    santaHunger: clamp(
      Number.isFinite(Number(parsed.santaHunger)) ? Number(parsed.santaHunger) : 100,
      0,
      100
    ),
    santaStats: sanitizeSantaStats(parsed.santaStats || base.santaStats),
    santaStatPoints: Math.max(0, Math.floor(Number(parsed.santaStatPoints) || 0)),
    hasElevator: Boolean(parsed.hasElevator ?? era >= 3),
    mrsClaus: Boolean(parsed.mrsClaus),
    unlocks: computeUnlocksForYear(year, era),
    rngState: (Number(parsed.rngState) >>> 0) || base.rngState,
    resources: {
      food: Math.max(0, Number(parsed.resources?.food ?? parsed.economy?.food ?? parsed.food) || 0),
      materials: Math.max(0, Number(parsed.resources?.materials ?? parsed.economy?.wood ?? parsed.materials) || 0),
      gifts: Math.max(0, Number(parsed.resources?.gifts) || 0),
    },
    economy: {
      food: Math.max(0, Number(parsed.resources?.food ?? parsed.economy?.food ?? parsed.food) || 0),
      wood: Math.max(0, Number(parsed.resources?.materials ?? parsed.economy?.wood ?? parsed.materials) || 0),
      metal: Math.max(0, Number(parsed.economy?.metal ?? (era >= 3 ? 6 : 0)) || 0),
      plastics: Math.max(0, Number(parsed.economy?.plastics ?? (era >= 4 ? 6 : 0)) || 0),
    },
    stock: {
      wood: Math.max(0, Number(parsed.stock?.wood ?? base.stock.wood) || 0),
      cloth: Math.max(0, Number(parsed.stock?.cloth ?? base.stock.cloth) || 0),
      gears: Math.max(0, Number(parsed.stock?.gears ?? base.stock.gears) || 0),
      magic: Math.max(0, Number(parsed.stock?.magic ?? base.stock.magic) || 0),
    },
    craftedRecipesThisYear: Array.isArray(parsed.craftedRecipesThisYear)
      ? [...parsed.craftedRecipesThisYear]
      : [],
    recipeWarmthBonus: clamp(Number(parsed.recipeWarmthBonus) || 0, 0, 0.24),
    hearthTokensThisYear: Math.max(0, Math.floor(Number(parsed.hearthTokensThisYear) || 0)),
    recipeBeliefThisYear: clamp(Number(parsed.recipeBeliefThisYear) || 0, 0, 3),
    hq:
      parsed.hq && Array.isArray(parsed.hq.grid) && parsed.hq.grid.length === 4
        ? parsed.hq
        : createInitialHq(era),
    preFlight: {
      deliveryMode: DELIVERY_MODES[parsed.preFlight?.deliveryMode]
        ? parsed.preFlight.deliveryMode
        : 'solo',
      sleighTune: SLEIGH_TUNES[parsed.preFlight?.sleighTune]
        ? parsed.preFlight.sleighTune
        : 'balanced',
    },
    upgrades: Array.isArray(parsed.upgrades) ? [...parsed.upgrades] : [],
    toyTier: clamp(Math.floor(Number(parsed.toyTier) || 1), 1, 3),
    annualEvent: (() => {
      const ev = sanitizeWinterEvent(parsed.annualEvent);
      if (ev && parsed.annualEventChoiceId && Array.isArray(ev.choices)) {
        const chosen = ev.choices.find((c) => c.id === parsed.annualEventChoiceId);
        if (chosen) {
          ev.defaultSummary =
            typeof parsed.annualEvent?.defaultSummary === 'string' &&
            parsed.annualEvent.defaultSummary.trim()
              ? parsed.annualEvent.defaultSummary
              : ev.summary;
          ev.effects = { ...(chosen.effects || {}) };
        }
      }
      return ev;
    })(),
    annualEventChoiceId: (() => {
      const ev = sanitizeWinterEvent(parsed.annualEvent);
      const cid = typeof parsed.annualEventChoiceId === 'string' ? parsed.annualEventChoiceId : null;
      if (ev && cid && Array.isArray(ev.choices) && ev.choices.some((c) => c.id === cid)) {
        return cid;
      }
      return null;
    })(),
    pendingEventEcho: sanitizeEventEcho(parsed.pendingEventEcho),
    activeEventEcho: sanitizeEventEcho(parsed.activeEventEcho),
    stats: sanitizeStats(parsed.stats),
    festivalUsedThisYear: Boolean(parsed.festivalUsedThisYear),
    emergencyDriveUsedThisYear: Boolean(parsed.emergencyDriveUsedThisYear),
    bartersUsedThisYear: Math.max(0, Math.floor(Number(parsed.bartersUsedThisYear) || 0)),
    lastLetterIds: Array.isArray(parsed.lastLetterIds) ? [...parsed.lastLetterIds] : [],
    seenLetterIds: Array.isArray(parsed.seenLetterIds) ? [...parsed.seenLetterIds] : [],
    letterMemory: sanitizeLetterMemory(parsed.letterMemory),
    helpers: Array.isArray(parsed.helpers) ? parsed.helpers.map((h) => hydrateHelper(h)) : base.helpers,
    letters: Array.isArray(parsed.letters) ? parsed.letters.map((l) => ({ ...l })) : [],
    regions:
      Array.isArray(parsed.regions) && parsed.regions.length > 0
        ? parsed.regions.map((r) => {
            const def = REGIONS.find((d) => d.id === r.id);
            return { ...(def || {}), ...r };
          })
        : base.regions,
    focusRegionId:
      parsed.focusRegionId &&
      (Array.isArray(parsed.regions) ? parsed.regions : base.regions).some(
        (r) => r.id === parsed.focusRegionId
      )
        ? parsed.focusRegionId
        : base.focusRegionId,
    mallPressure: clamp(Number(parsed.mallPressure) || 0, 0, 100),
    robotUnrest: Boolean(parsed.robotUnrest),
    robotUnrestYears: Boolean(parsed.robotUnrest)
      ? Math.max(0, Math.floor(Number(parsed.robotUnrestYears) || 0))
      : 0,
    history: Array.isArray(parsed.history) ? parsed.history.map((r) => ({ ...r })) : [],
  };
  syncHqForEra(merged.hq, merged.era);
  if (merged.hq && Array.isArray(merged.hq.grid)) {
    for (const rowArr of merged.hq.grid) {
      if (!Array.isArray(rowArr)) continue;
      for (const cell of rowArr) {
        if (cell && cell.status === 'built' && !cell.size) {
          cell.size = 'small';
        }
      }
    }
  }
  if (Array.isArray(merged.helpers)) {
    for (const h of merged.helpers) {
      const cell = getHqCell(merged.hq, h.roomCoord?.row, h.roomCoord?.col);
      if (!cell || cell.status !== 'built') {
        h.roomCoord = findBestBuiltRoomForElf(merged.hq, h.role);
      }
    }
  }
  return syncEconomy(merged);
}
