// North Pole Manager v2 — Dec 26 Winter Chronicle Debrief & Dynasty Postcard PNG Exporter
// Extracted from game.js (Sprint 13B).

import { evaluateDynastyLegacy, sanitizeStats } from '../sim/sim.js';
import { ERAS, HQ_ROOM_TYPES, LETTER_POOL, SANTA_LINEAGE } from '../sim/data.js';
import {
  drawChronicleVignette,
  drawDynastyPostcard,
} from '../art/sprites.js';
import {
  playClick,
  playHearthPop,
  playLegacyReveal,
  playEchoRipple,
} from '../audio/sfx.js';
import { formatPrompt, onInputDeviceChange } from './input.js';

const HALL_OF_FAME_KEY = 'npm_v2_hall_of_fame';
const SEEN_SIGS_CAP = 50;
const VALID_DIFF_KEYS = ['cozy', 'classic', 'nightmare'];
const VALID_DIFF_KEY_SET = new Set(VALID_DIFF_KEYS);

export const LEGACY_CATALOG = [
  {
    id: 'hollow_chimney',
    label: 'Hollow Chimney',
    criteria: 'Finish Year 12 below 45% Belief.',
  },
  {
    id: 'bargain_claus',
    label: 'Bargain Claus',
    criteria: 'Finish Year 12 with unredeemed outsourcing or uncharted robots.',
  },
  {
    id: 'stubborn_miracle',
    label: 'Stubborn Miracle',
    criteria: 'Survive 2+ Fading Hearth winters and finish Year 12 at 45%+ Belief.',
  },
  {
    id: 'mall_buster',
    label: 'Mall-Buster',
    criteria: 'Hold 60%+ Belief against 30%+ Age-4 Mall Pressure by Year 12.',
  },
  {
    id: 'guild_architect',
    label: 'Guild Architect',
    criteria: 'Pair Toy Robots with the Fair Elf Rights Charter at 65%+ Belief.',
  },
  {
    id: 'steady_lantern',
    label: 'Steady Lantern',
    criteria: 'Hold 45–71% Belief with handmade toys and fair elves.',
  },
  {
    id: 'hearthkeeper',
    label: 'Hearthkeeper',
    criteria: 'Hold 72%+ Belief with handmade toys, fair elves, and no sustained crisis.',
  },
];

const VALID_LEGACY_IDS = new Set(LEGACY_CATALOG.map((item) => item.id));
const DIFF_SHORT_LABELS = {
  cozy: 'Cozy',
  classic: 'Challenging',
  nightmare: 'Nightmare',
};

function defaultHallOfFame() {
  return {
    discoveredLegacies: [],
    bestBeliefByDiff: {},
    bestStreak: 0,
    bestGiftsDelivered: 0,
    finishes: 0,
  };
}

function normalizeDiffKey(rawDiff) {
  const lowered = String(rawDiff || 'classic').toLowerCase();
  if (lowered === 'grinch') return 'nightmare';
  return VALID_DIFF_KEY_SET.has(lowered) ? lowered : 'classic';
}

function readRawHallOfFame() {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) {
      return { data: defaultHallOfFame(), seenSigs: [] };
    }
    const raw = localStorage.getItem(HALL_OF_FAME_KEY);
    if (!raw) return { data: defaultHallOfFame(), seenSigs: [] };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { data: defaultHallOfFame(), seenSigs: [] };
    }
    const discoveredLegacies = Array.isArray(parsed.discoveredLegacies)
      ? Array.from(new Set(parsed.discoveredLegacies.filter((id) => VALID_LEGACY_IDS.has(id))))
      : [];
    const bestBeliefByDiff = {};
    if (parsed.bestBeliefByDiff && typeof parsed.bestBeliefByDiff === 'object' && !Array.isArray(parsed.bestBeliefByDiff)) {
      for (const k of VALID_DIFF_KEYS) {
        if (!Object.prototype.hasOwnProperty.call(parsed.bestBeliefByDiff, k)) continue;
        const num = Math.round(Number(parsed.bestBeliefByDiff[k]));
        if (Number.isFinite(num) && num >= 0) {
          bestBeliefByDiff[k] = Math.max(0, Math.min(100, num));
        }
      }
    }
    const bestStreak = Math.max(0, Math.floor(Number(parsed.bestStreak) || 0));
    const bestGiftsDelivered = Math.max(0, Math.floor(Number(parsed.bestGiftsDelivered) || 0));
    const finishes = Math.max(0, Math.floor(Number(parsed.finishes) || 0));
    const seenList = Array.isArray(parsed._seenSigs)
      ? parsed._seenSigs.filter((s) => typeof s === 'string' && s.length > 0)
      : [];
    if (typeof parsed._lastSig === 'string' && parsed._lastSig.length > 0 && !seenList.includes(parsed._lastSig)) {
      seenList.push(parsed._lastSig);
    }
    const seenSigs = Array.from(new Set(seenList)).slice(-SEEN_SIGS_CAP);
    return {
      data: {
        discoveredLegacies,
        bestBeliefByDiff,
        bestStreak,
        bestGiftsDelivered,
        finishes,
      },
      seenSigs,
    };
  } catch {
    return { data: defaultHallOfFame(), seenSigs: [] };
  }
}

export function loadHallOfFame() {
  return readRawHallOfFame().data;
}

export function recordDynastyFinish(state, legacy) {
  const { data: hof, seenSigs } = readRawHallOfFame();
  const safeState = state || {};
  if (safeState.campaignFailed || safeState.lastReport?.campaignFailed) {
    return hof;
  }
  const leg = legacy?.id ? legacy : evaluateDynastyLegacy(safeState);
  const diffId = normalizeDiffKey(safeState.difficulty);
  const beliefVal = Math.max(
    0,
    Math.min(100, Math.round(Number(safeState.lastReport?.beliefAfter ?? safeState.belief) || 0))
  );
  const stats = sanitizeStats(safeState.stats);
  const streakVal = Math.max(
    0,
    Math.floor(Number(stats.peakStreak) || 0),
    Math.floor(Number(safeState.lastReport?.maxStreak) || 0)
  );
  const giftsVal = Math.max(
    0,
    Math.floor(Number(stats.totalGiftsDelivered) || 0),
    Math.floor(Number(safeState.lastReport?.giftsDelivered) || 0)
  );
  const finishSig = `${safeState.seed ?? 0}|${diffId}|${leg.id || 'steady_lantern'}|${beliefVal}|${giftsVal}|${streakVal}`;

  if (seenSigs.includes(finishSig)) {
    return hof;
  }

  if (VALID_LEGACY_IDS.has(leg.id) && !hof.discoveredLegacies.includes(leg.id)) {
    hof.discoveredLegacies.push(leg.id);
  }
  const prevBestBelief = Number(hof.bestBeliefByDiff[diffId]);
  hof.bestBeliefByDiff[diffId] = Number.isFinite(prevBestBelief)
    ? Math.max(prevBestBelief, beliefVal)
    : beliefVal;
  hof.bestStreak = Math.max(hof.bestStreak, streakVal);
  hof.bestGiftsDelivered = Math.max(hof.bestGiftsDelivered, giftsVal);
  hof.finishes += 1;

  const nextSeenSigs = [...seenSigs, finishSig].slice(-SEEN_SIGS_CAP);

  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      localStorage.setItem(
        HALL_OF_FAME_KEY,
        JSON.stringify({
          ...hof,
          _seenSigs: nextSeenSigs,
        })
      );
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }

  return hof;
}

export function renderHallOfFameStripHtml(hof, options = {}) {
  const safeHof = hof && typeof hof === 'object' ? hof : defaultHallOfFame();
  const isCompact = Boolean(options && options.compact);
  const discoveredSet = new Set(
    Array.isArray(safeHof.discoveredLegacies)
      ? safeHof.discoveredLegacies.filter((id) => VALID_LEGACY_IDS.has(id))
      : []
  );
  const unlockedCount = discoveredSet.size;
  const bestBeliefParts = [];
  if (safeHof.bestBeliefByDiff && typeof safeHof.bestBeliefByDiff === 'object') {
    for (const diffId of VALID_DIFF_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(safeHof.bestBeliefByDiff, diffId)) continue;
      const num = Math.round(Number(safeHof.bestBeliefByDiff[diffId]));
      if (!Number.isFinite(num)) continue;
      const lbl = DIFF_SHORT_LABELS[diffId] || diffId;
      bestBeliefParts.push(`${esc(lbl)} ${num}%`);
    }
  }
  const finishes = Math.max(0, Math.floor(Number(safeHof.finishes) || 0));
  const bestGiftsDelivered = Math.max(0, Math.floor(Number(safeHof.bestGiftsDelivered) || 0));
  const bestStreak = Math.max(0, Math.floor(Number(safeHof.bestStreak) || 0));
  const metaParts = [];
  if (finishes > 0) metaParts.push(`Runs: ${finishes}`);
  if (bestBeliefParts.length > 0) metaParts.push(`Best Belief: ${bestBeliefParts.join(' · ')}`);
  if (bestGiftsDelivered > 0) metaParts.push(`Best Gifts: ${bestGiftsDelivered}`);
  if (bestStreak > 0) metaParts.push(`Best Streak: x${bestStreak}`);

  const pipsHtml = LEGACY_CATALOG.map((item) => {
    const isUnlocked = discoveredSet.has(item.id);
    const statusLabel = isUnlocked ? 'Sealed' : 'Unsealed';
    const titleText = `${item.label} (${statusLabel}) — ${item.criteria}`;
    return `<span class="legacy-seal-pip ${isUnlocked ? 'unlocked' : 'locked'}" title="${esc(titleText)}">${isUnlocked ? '★' : '○'} ${esc(item.label)}</span>`;
  }).join('');

  return `
    <div class="hall-of-fame-strip${isCompact ? ' hall-of-fame-strip--compact' : ''}" role="region" aria-label="Hall of Santas">
      <div class="hall-of-fame-head">
        <strong>HALL OF SANTAS · ${unlockedCount} / ${LEGACY_CATALOG.length} Legacies Sealed</strong>
        ${metaParts.length > 0 ? `<span class="hall-of-fame-meta">${metaParts.join(' · ')}</span>` : ''}
      </div>
      <div class="hall-of-fame-pips">${pipsHtml}</div>
    </div>
  `;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getChronicleFlavorContext(r, st) {
  const eraId = Math.max(1, Math.min(4, Math.floor(Number(r?.era ?? st?.era) || 1)));
  const eraFlavorMap = {
    1: 'across the snowbound huts',
    2: 'down the lantern-lit lanes',
    3: 'across five distant winter traditions',
    4: 'above the neon glow of commercial malls',
  };
  const eraPhrase = eraFlavorMap[eraId] || eraFlavorMap[1];
  const elfName = st?.helpers?.[0]?.name || null;

  let builtRoomName = null;
  const grid = st?.hq?.grid;
  if (Array.isArray(grid)) {
    for (const row of grid) {
      if (!Array.isArray(row)) continue;
      for (const cell of row) {
        if (cell && cell.status === 'built' && cell.type && cell.type !== 'lift') {
          builtRoomName = HQ_ROOM_TYPES[cell.type]?.name || null;
          break;
        }
      }
      if (builtRoomName) break;
    }
  }

  return { eraId, eraPhrase, elfName, builtRoomName };
}

/**
 * Pure, deterministic Chronicle headline selector driven by actual Belief change
 * and the largest-magnitude entry in `r.beliefBreakdown` (Section 7 D2 & Section 8 P8).
 * Invariant: roundedDelta >= 5 NEVER produces a negative headline;
 *            roundedDelta <= -5 NEVER produces a positive headline.
 */
export function selectChronicleHeadline(r, st = null) {
  const beliefBeforeRounded = Math.round(Number(r?.beliefBefore) || 0);
  const beliefAfterRounded = Math.round(Number(r?.beliefAfter) || 0);
  const roundedDelta = beliefAfterRounded - beliefBeforeRounded;
  const deliveryRatio = Number(
    r?.deliveryRatio ?? (r?.demand > 0 ? r.giftsDelivered / r.demand : 1)
  );
  const gRatio = Number(r?.G ?? deliveryRatio);
  const unstampedCount = Math.max(0, Math.round(Number(r?.unstampedCount) || 0));
  const yearIdx = Math.max(0, Math.floor(Number(r?.year ?? st?.year) || 1));
  const { eraPhrase, elfName, builtRoomName } = getChronicleFlavorContext(r, st);
  const elfTag = elfName ? ` with ${elfName} tending the hearth` : '';
  const roomTag = builtRoomName ? ` back in the ${builtRoomName}` : '';
  const signDelta = `${roundedDelta >= 0 ? '+' : ''}${roundedDelta}%`;

  // Fix 4 + P8: Exact first-match priority order so headline never contradicts numbers
  if (r?.campaignFailed || st?.campaignFailed) {
    return {
      polarity: 'negative',
      headline: 'The Hearth Went Dark',
      storyBody: `Two consecutive winters at 0% Belief extinguished the North Pole fire${eraPhrase ? ` ${eraPhrase}` : ''}. A new dynasty must kindle fresh embers.`,
    };
  }
  if (r?.fadingHearth || beliefAfterRounded < 30) {
    if (roundedDelta >= 5) {
      return {
        polarity: 'neutral',
        headline: 'A Flicker Rekindled Through the Frost',
        storyBody: `Embers remain fragile at ${beliefAfterRounded}% Belief ${eraPhrase}, yet stubborn hope${elfTag} lifted spirits by ${signDelta}.`,
      };
    }
    const fadingVariants = [
      `Embers shrank low ${eraPhrase} (${beliefAfterRounded}% Belief). Only stubborn lanterns kept the winter spark alive.`,
      `Frost crept close to the doorstep ${eraPhrase} (${beliefAfterRounded}% Belief)${elfTag}, waiting for a spark before next winter.`,
    ];
    return {
      polarity: 'negative',
      headline: 'Fading Hearth in the Deep Frost',
      storyBody: fadingVariants[yearIdx % fadingVariants.length],
    };
  }
  if (deliveryRatio < 0.78) {
    if (roundedDelta >= 5) {
      const mixedNote = elfName
        ? `${elfName} and the crew kept wonder alive${roomTag}`
        : `stubborn hearths${roomTag} held fast`;
      return {
        polarity: 'neutral',
        headline: 'Mixed Dawn: Thin Stockings, Rising Hope',
        storyBody: `Only ${Math.round(deliveryRatio * 100)}% of households woke to gifts ${eraPhrase}, yet ${mixedNote} and lifted Belief by ${signDelta}.`,
      };
    }
    const thinVariants = [
      `Only ${Math.round(deliveryRatio * 100)}% of households woke to gifts ${eraPhrase}. Empty stockings cooled the hearths along the route.`,
      `Quiet chimneys stretched ${eraPhrase} with just ${Math.round(deliveryRatio * 100)}% fulfilled${elfName ? `—even ${elfName} sighed at the empty sacks` : ''}.`,
    ];
    return {
      polarity: 'negative',
      headline: 'Thin Stockings Across the Valley',
      storyBody: thinVariants[yearIdx % thinVariants.length],
    };
  }
  if (unstampedCount >= 2) {
    if (roundedDelta >= 5) {
      return {
        polarity: 'neutral',
        headline: 'Unanswered Mail Amid a Hopeful Winter',
        storyBody: `${unstampedCount} letters stayed unopened on the desk ${eraPhrase}, yet warm deliveries${roomTag} still lifted Belief by ${signDelta}.`,
      };
    }
    return {
      polarity: 'negative',
      headline: 'Letters Left Unopened',
      storyBody: `${unstampedCount} senders never heard back from Santa's desk this winter ${eraPhrase}. Silence chilled the neighborhood (${signDelta} Belief).`,
    };
  }
  if (gRatio > 1.22) {
    const overVariants = [
      `Stockings overflowed on every stoop ${eraPhrase}—too much abundance dulled the sparkle of Christmas morning (${signDelta}).`,
      `Excess packages piled high ${eraPhrase}${elfName ? ` while ${elfName} swept extra ribbons${roomTag}` : ''}, muting the thrill of the season (${signDelta}).`,
    ];
    return {
      polarity: roundedDelta < 0 ? 'negative' : 'neutral',
      headline: 'Overheated Porches, Restless Wonder',
      storyBody: overVariants[yearIdx % overVariants.length],
    };
  }
  const warmVariants = [
    `Every stocking held just enough wonder ${eraPhrase} to keep fires bright through the frost (${signDelta} Belief).`,
    `Lanterns glowed steadily ${eraPhrase}${elfTag}; ${roomTag ? `the lights stayed warm${roomTag}` : 'the sleigh glided home warm'} (${signDelta} Belief).`,
    `Households woke smiling ${eraPhrase}, and the North Pole hearth crackled till dawn (${signDelta} Belief).`,
  ];
  return {
    polarity: roundedDelta <= -5 ? 'neutral' : 'positive',
    headline: 'The Hearth Burned Warm Gold Till Dawn',
    storyBody: warmVariants[yearIdx % warmVariants.length],
  };
}

function formatSignedDelta(val) {
  const num = Math.round((Number(val) || 0) * 100) / 100;
  const fixed = Number.isInteger(num) ? String(num) : num.toFixed(1).replace(/\.0$/, '');
  return num >= 0 ? `+${fixed}` : fixed;
}

/**
 * Renders the 640x360 16-bit Dynasty Keepsake Postcard to an offscreen canvas
 * and triggers an instant PNG download.
 */
export function exportDynastyPostcardPNG(state, palKey) {
  if (!state || typeof document === 'undefined') return false;
  const legacy = evaluateDynastyLegacy(state);
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  drawDynastyPostcard(ctx, 640, 360, palKey, state, legacy);

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  const yearNum = state.lastReport?.year ?? state.year ?? 12;
  const seedTag = state.seed ?? 1225;
  link.download = `north-pole-dynasty-y${yearNum}-seed-${seedTag}.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
}

export function createAlmanacController({
  containerEl,
  getState,
  getPaletteKey,
  getElapsedSec,
  onOpenXray,
  onNextChristmas,
  onStartNewCampaign,
}) {
  let liveChronicleCanvas = null;
  let showAllEvents = false;
  let lastRenderedYear = null;
  let lastAudioReportKey = null;

  function refreshPrompts() {
    if (!containerEl) return;
    const st = getState();
    const r = st?.lastReport;
    if (!st || !r) return;
    const xrayPrompt = formatPrompt('xray');
    const confirmPrompt = formatPrompt('confirm');
    const xrayBtn = containerEl.querySelector('#btn-debrief-xray');
    if (xrayBtn) {
      xrayBtn.textContent = xrayPrompt ? `OPEN X-RAY LEDGER ${xrayPrompt}` : 'OPEN X-RAY LEDGER';
    }
    const nextBtnSubEl = containerEl.querySelector('#btn-next-christmas .btn-sub');
    if (nextBtnSubEl) {
      nextBtnSubEl.textContent =
        r.year === 12
          ? confirmPrompt
            ? `Dynasty legacy sealed · Press ${confirmPrompt}`
            : 'Dynasty legacy sealed'
          : confirmPrompt
            ? `Open next Almanac chapter · ${confirmPrompt}`
            : 'Open next Almanac chapter';
    }
  }

  let unsubscribeDeviceChange = onInputDeviceChange(() => {
    if (!containerEl || !containerEl.isConnected) return;
    if (containerEl.closest?.('.hidden')) return;
    refreshPrompts();
  });

  function draw(time) {
    const st = getState();
    if (!liveChronicleCanvas || !liveChronicleCanvas.isConnected) {
      liveChronicleCanvas = containerEl?.querySelector('#canvas-chronicle-vignette') || null;
    }
    if (!liveChronicleCanvas || !st?.lastReport) return;
    if (liveChronicleCanvas.width !== 520 || liveChronicleCanvas.height !== 160) {
      liveChronicleCanvas.width = 520;
      liveChronicleCanvas.height = 160;
    }
    const ctx = liveChronicleCanvas.getContext('2d');
    if (!ctx) return;
    drawChronicleVignette(
      ctx,
      { x: 0, y: 0, w: liveChronicleCanvas.width, h: liveChronicleCanvas.height },
      getPaletteKey(),
      st.lastReport,
      st,
      time
    );
  }

  function advanceToNextChristmas() {
    const st = getState();
    if (!st) return;
    playHearthPop();
    liveChronicleCanvas = null;
    showAllEvents = false;
    lastRenderedYear = null;
    if (typeof onNextChristmas === 'function') {
      onNextChristmas();
    }
  }

  function render() {
    const st = getState();
    const r = st?.lastReport;
    if (!containerEl || !st || !r) return;

    if (lastRenderedYear !== r.year) {
      showAllEvents = false;
      lastRenderedYear = r.year;
    }
    const reportKey = `${st.seed ?? 0}:${r.year}:${st.year}`;
    const isFreshReveal = lastAudioReportKey !== reportKey;
    lastAudioReportKey = reportKey;

    const beliefBeforeRounded = Math.round(Number(r.beliefBefore) || 0);
    const beliefAfterRounded = Math.round(Number(r.beliefAfter) || 0);
    const roundedDelta = beliefAfterRounded - beliefBeforeRounded;
    const deltaSign = roundedDelta >= 0 ? '+' : '';
    const eraName = ERAS[r.era]?.name || `Era ${r.era}`;

    // Breakdown-driven storybook headline (Section 7 D2 & Section 8 P8)
    const { headline, storyBody } = selectChronicleHeadline(r, st);

    let runNote = '';
    if (r.mode === 'manual') {
      const multPct = Math.round(((r.manualSkillMult || 1) - 1) * 100);
      const multStr = multPct >= 0 ? `+${multPct}% Belief Skill Bonus` : `${multPct}% Accuracy Dip`;
      if (r.skippedMidFlight) {
        runNote = `You landed ${r.playerHits || 0} of ${r.playerAttempts || 0}. The crew finished ${r.crewHits || 0} of ${r.crewAttempts || 0}. — ${multStr}.`;
      } else {
        runNote = `You flew the sleigh yourself: ${r.hits} clean chimney hits (best streak x${r.maxStreak || 0}) — ${multStr}.`;
      }
    } else {
      runNote = 'The crew flew the scheduled route across the rooftops.';
    }
    if (r.craftPolishBonus > 0) {
      runNote += ` Hand-finished toys added +${Math.round(r.craftPolishBonus * 100)}% Magic warmth.`;
    }

    const banners = [];
    if (r.year === 12) {
      const legacy = evaluateDynastyLegacy(st);
      const isFailed = Boolean(st.campaignFailed || r.campaignFailed);
      const hof = isFailed ? loadHallOfFame() : recordDynastyFinish(st, legacy);
      if (isFreshReveal && !isFailed) {
        playLegacyReveal(legacy.id);
      }
      const customGen1Name =
        Number(st.santa?.generation || 1) === 1
          ? (st.santa?.name || st.santaName || SANTA_LINEAGE[1]?.name || 'Original Santa')
          : (st.santaName && st.santaName !== st.santa?.name ? st.santaName : SANTA_LINEAGE[1]?.name || 'Original Santa');
      const santaLines = [1, 2, 3, 4]
        .map((g) => {
          const def = SANTA_LINEAGE[g];
          const displayName =
            g === Number(st.santa?.generation || 1)
              ? (st.santa?.name || def?.name || `Gen ${g}`)
              : g === 1
                ? customGen1Name
                : (def?.name || `Gen ${g}`);
          return `<div class="dynasty-santa-line"><strong>G${g}:</strong> ${esc(displayName)}</div>`;
        })
        .join('');

      const millerTrust = Math.round(Number(st.lineage?.millerTrust ?? 0));
      const heirloomActive = st.lineage?.heirloomActive !== false;
      const crewList = Array.isArray(st.helpers) ? st.helpers : [];
      const crewLines =
        crewList.length > 0
          ? crewList
              .map(
                (h) =>
                  `<div class="dynasty-crew-line"><strong>${esc(h.name)}</strong> (${esc(h.role)}) · ${Math.round(Number(h.morale) || 0)}%</div>`
              )
              .join('')
          : '<div class="dynasty-crew-line">Solo Hearth Crew</div>';

      const dynastyStats = sanitizeStats(st.stats);
      banners.push(`
        <div class="dynasty-summary-grid" role="region" aria-label="Year 12 Dynasty Seal Summary">
          <div class="dynasty-card">
            <div class="dynasty-card-head">The Four Santas</div>
            <div class="dynasty-card-body">
              ${santaLines}
            </div>
          </div>
          <div class="dynasty-card">
            <div class="dynasty-card-head">Miller Family Lineage</div>
            <div class="dynasty-card-body">
              <div><strong>Trust:</strong> ${millerTrust} / 10</div>
              <div><strong>Heirloom:</strong> ${heirloomActive ? 'Kept Alive' : 'Lost to Frost'}</div>
              <div>Clara &amp; Ben → Hannah → Sam</div>
              <div>${st.mrsClaus ? '♥ Mrs. Claus at the Hearth' : 'Hearth Burned Solo'}</div>
            </div>
          </div>
          <div class="dynasty-card">
            <div class="dynasty-card-head">Named Elf Crew (${crewList.length})</div>
            <div class="dynasty-card-body">
              ${crewLines}
            </div>
          </div>
          <div class="dynasty-card dynasty-card-verdict">
            <div class="dynasty-card-head">Final Legacy Verdict</div>
            <div class="dynasty-card-body">
              <div class="dynasty-verdict-title">${esc(legacy.title)}</div>
              ${legacy.redeemed ? '<span class="dynasty-redeemed-badge">REDEEMED</span>' : ''}
              <div>${esc(legacy.epitaph)}</div>
              <div><strong>Final Belief:</strong> ${beliefAfterRounded}%</div>
            </div>
          </div>
        </div>
        <div class="dynasty-card dynasty-stats-card" role="region" aria-label="Year 12 Dynasty Stats" style="max-height:none; padding:6px 10px; flex-shrink:0;">
          <div class="dynasty-card-head">Dynasty Stats · Lifetime Ledger</div>
          <div class="dynasty-card-body" style="flex-direction:row; flex-wrap:wrap; gap:4px 16px; overflow:visible;">
            <span><strong>Gifts Delivered:</strong> ${dynastyStats.totalGiftsDelivered}</span>
            <span><strong>Letters Judged:</strong> ${dynastyStats.totalLettersJudged}</span>
            <span><strong>Peak Streak:</strong> x${dynastyStats.peakStreak}</span>
            <span><strong>Rooms Built:</strong> ${dynastyStats.totalRoomsBuilt}</span>
            <span><strong>Walkouts Survived:</strong> ${dynastyStats.walkoutsSurvived}</span>
          </div>
        </div>
        ${renderHallOfFameStripHtml(hof, { compact: true })}
      `);
    } else if (r.year >= 13) {
      const legacy = evaluateDynastyLegacy(st);
      banners.push(`
        <div class="debrief-banner debrief-banner-endless" role="region" aria-label="Endless Winter Banner" style="background:linear-gradient(90deg, var(--npm-woodDark), var(--npm-woodDark)); color:var(--npm-gold); border:2px solid var(--npm-gold); box-shadow:inset 2px 2px 0 rgba(255,217,102,0.35), 2px 2px 0 var(--npm-outline); display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <span style="display:inline-block; padding:2px 8px; background:var(--npm-gold); color:var(--npm-woodDark); font-weight:700; letter-spacing:0.06em; border:1px solid var(--npm-outline);">ENDLESS WINTER · YEAR ${r.year}</span>
            <span style="color:var(--npm-parchment); font-weight:700;">Keepsake Chronicle · Legacy: ${esc(legacy.title)}</span>
          </div>
          <span style="color:var(--npm-gold); font-size:14px;">Year 12 Dynasty Seal preserved · The hearth keeps burning</span>
        </div>
      `);
    }
    if (r.eraTransition) {
      const nextEraId = r.newEra || st.era;
      const nextEraDef = ERAS[nextEraId] || ERAS[2];
      const eraBannerCopy =
        nextEraId === 2
          ? "New Age Dawns — Era 2: Age of Letters! Santa's Desk, Wooden Toys, Pip & Marta, and Workshop Upgrades are now open."
          : nextEraId === 3
            ? 'New Age Dawns — Era 3: World & Guilds! The World Map (5 traditions) and Elf Guild Hiring Hall are now open.'
            : `New Age Dawns — ${nextEraDef.name}! Commercial Malls climb each winter — weigh Assembly Robots vs. Fair Elf Rights Charter.`;
      banners.push(`
        <div class="debrief-banner debrief-banner-era">
          ${esc(eraBannerCopy)}
        </div>
      `);
    }
    if (r.santaHandoff) {
      banners.push(`
        <div class="debrief-banner debrief-banner-handoff">
          Generational Handoff (Year ${st.year}): ${esc(st.santa.name)} (${esc(st.santa.title)}) takes the reins!
        </div>
      `);
    }
    if (st.campaignFailed || r.campaignFailed) {
      banners.push(`
        <div class="debrief-banner debrief-banner-fading" role="alert" style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
          <div><strong>Last Ember Ended:</strong> Two winters at 0% Belief ended this dynasty.</div>
          <button id="btn-start-new-campaign" class="snes-btn snes-btn-primary" type="button">START NEW CAMPAIGN</button>
        </div>
      `);
    }
    if (r.fadingHearth) {
      banners.push(`
        <div class="debrief-banner debrief-banner-fading">
          <strong>Fading Hearth Recovery:</strong> One child left warm crusts by the fire (+3 Food, +3 Materials). The spark endures!
        </div>
      `);
    }

    const allEvents = Array.isArray(r.events) ? r.events : [];

    // Extract standout stamped letter outcome for the Featured Letter Story Box
    let featuredLetter = null;
    for (const ev of allEvents) {
      const match = LETTER_POOL.find((l) => l.niceNote === ev || l.coalNote === ev);
      if (match) {
        const isPriority = match.tag === 'heirloom' || match.tag === 'nuisance';
        const candidate = {
          eventText: ev,
          sender: match.sender,
          stampLabel: match.niceNote === ev ? 'NICE STAMP' : 'COAL STAMP',
          isPriority,
        };
        if (!featuredLetter || (isPriority && !featuredLetter.isPriority)) {
          featuredLetter = candidate;
        }
      }
    }
    if (!featuredLetter) {
      const unansweredEv = allEvents.find((ev) => ev.startsWith('Unanswered letter from '));
      if (unansweredEv) {
        featuredLetter = {
          eventText: unansweredEv,
          sender: 'SANTA’S DESK',
          stampLabel: 'UNANSWERED',
          isPriority: false,
        };
      }
    }

    const remainingEvents = featuredLetter
      ? allEvents.filter((ev) => ev !== featuredLetter.eventText)
      : allEvents;

    const featuredLetterHtml = featuredLetter
      ? `
        <div id="chronicle-featured-letter" class="chronicle-featured-letter">
          <div class="chronicle-featured-head">
            <span>FEATURED LETTER · ${esc(featuredLetter.sender)}</span>
            <span class="chronicle-featured-stamp">${esc(featuredLetter.stampLabel)}</span>
          </div>
          <div class="chronicle-featured-quote">“${esc(featuredLetter.eventText)}”</div>
        </div>
      `
      : '';

    const defaultEventLimit = featuredLetter ? 4 : 6;
    const hasMoreEvents = remainingEvents.length > defaultEventLimit;
    const visibleEvents = showAllEvents
      ? remainingEvents
      : remainingEvents.slice(0, defaultEventLimit);

    const eventsHtml = visibleEvents
      .map((ev) => `<div class="debrief-event-item">${esc(ev)}</div>`)
      .join('');

    const toggleEventsHtml = hasMoreEvents
      ? `<button id="btn-chronicle-toggle-events" type="button" class="snes-btn snes-btn-sm" style="margin-top:6px; align-self:flex-start;">
          ${showAllEvents ? `SHOW FEWER (${defaultEventLimit})` : `SHOW ALL (${remainingEvents.length})`}
        </button>`
      : '';

    const breakdownItems = Array.isArray(r.beliefBreakdown) ? r.beliefBreakdown : [];
    const breakdownLineHtml =
      breakdownItems.length > 0
        ? `<div class="chronicle-belief-breakdown"><strong>Breakdown:</strong> ${breakdownItems
            .map((item) => `${esc(item.label)} ${esc(formatSignedDelta(item.value))}`)
            .join(' · ')} = <strong>${esc(formatSignedDelta(r.beliefDelta))}</strong></div>`
        : '';

    const showPostcardBtn = r.year >= 12;
    const nextEv = r.nextAnnualEvent?.name ? r.nextAnnualEvent : null;
    const nextEvHasChoices = Boolean(
      nextEv && (nextEv.hasChoices || (Array.isArray(nextEv.choices) && nextEv.choices.length >= 2))
    );
    const nextEvTagHtml = nextEvHasChoices
      ? ` <span style="display:inline-block; padding:0 5px; margin-left:4px; font-size:14px; font-weight:700; color:var(--npm-woodDark); background:var(--npm-gold); border-radius:2px; letter-spacing:0.03em; vertical-align:middle;">2 OPTIONS</span>`
      : '';
    const recapParts = [];
    if (r.annualEvent?.name) {
      const evChoice = r.annualEvent.choiceLabel ? ` · ${esc(r.annualEvent.choiceLabel)}` : '';
      const evSummary = r.annualEvent.summary ? ` — ${esc(r.annualEvent.summary)}` : '';
      recapParts.push(
        `<div class="almanac-event-recap-row"><strong>${esc(r.annualEvent.name)}${evChoice}</strong>${evSummary}</div>`
      );
    }
    if (r.eventEcho?.title) {
      if (isFreshReveal && r.year !== 12) {
        playEchoRipple();
      }
      const echoSummary = r.eventEcho.summary ? ` — ${esc(r.eventEcho.summary)}` : '';
      recapParts.push(
        `<div class="almanac-event-recap-row"><strong>Last Winter Echo · ${esc(r.eventEcho.title)}</strong>${echoSummary}</div>`
      );
    }
    const eventRecapHtml =
      recapParts.length > 0
        ? `<div class="almanac-event-recap" role="region" aria-label="Winter Event and Echo Recap">${recapParts.join('')}</div>`
        : '';
    const xrayPrompt = formatPrompt('xray');
    const confirmPrompt = formatPrompt('confirm');
    const xrayBtnLabel = xrayPrompt ? `OPEN X-RAY LEDGER ${esc(xrayPrompt)}` : 'OPEN X-RAY LEDGER';
    const nextBtnSub =
      r.year === 12
        ? confirmPrompt
          ? `Dynasty legacy sealed · Press ${esc(confirmPrompt)}`
          : 'Dynasty legacy sealed'
        : confirmPrompt
          ? `Open next Almanac chapter · ${esc(confirmPrompt)}`
          : 'Open next Almanac chapter';
    const nextWinterForecastHtml = nextEv
      ? `
        <div class="chronicle-next-forecast" role="status" style="margin-top:8px; padding:6px 10px; background:var(--npm-woodDark); color:var(--npm-parchment); border:2px solid var(--npm-gold); border-radius:4px; font-size:14px; line-height:1.3;">
          <strong style="color:var(--npm-gold); letter-spacing:0.04em;">NEXT WINTER FORECAST:</strong>
          <span><strong>${esc(nextEv.name)}</strong>${nextEvTagHtml}${nextEv.summary ? ` — ${esc(nextEv.summary)}` : ''}</span>
        </div>
      `
      : '';

    containerEl.innerHTML = `
      <header class="wood-header" style="padding:10px 14px; display:flex; justify-content:space-between; align-items:center;">
        <div class="menu-brand">WINTER CHRONICLE — DECEMBER 26, YEAR ${r.year}</div>
        <div>${esc(eraName)} · AUTO-SAVED</div>
      </header>

      ${banners.join('')}

      <div class="parchment-panel chronicle-book">
        <div class="chronicle-page-left">
          <div class="chronicle-vignette-frame">
            <canvas id="canvas-chronicle-vignette" width="520" height="160" aria-label="Winter Chronicle Illustration"></canvas>
          </div>
          <div class="chronicle-chapter-kicker">CHAPTER ${r.year} · ${esc(eraName.toUpperCase())}</div>
          <h2 class="chronicle-headline">${esc(headline)}</h2>
          <p class="chronicle-story-text">${esc(storyBody)}</p>
          <p class="chronicle-story-text">${esc(runNote)}</p>
          <div class="chronicle-ledger-lines">
            <div><strong>Belief:</strong> ${beliefBeforeRounded}% → ${beliefAfterRounded}% (${deltaSign}${roundedDelta}%)</div>
            ${breakdownLineHtml}
            <div><strong>Presents Delivered:</strong> ${r.giftsDelivered} of ~${r.demand} wished${r.wastedGifts > 0 ? ` (${r.wastedGifts} lost in snowdrifts)` : ''}</div>
            <div><strong>Larder &amp; Reindeer:</strong> ${r.foodShortfall > 0 ? `Short ${r.foodShortfall} rations` : 'Crew well fed'} · Stamina ${r.reindeerStamina ?? 100}%</div>
          </div>
          ${eventRecapHtml}
          ${nextWinterForecastHtml}
        </div>

        <div class="chronicle-page-right">
          <div class="panel-heading">VILLAGE, HEIRLOOM &amp; CREW NOTES</div>
          ${featuredLetterHtml}
          <div class="chronicle-events-list">
            ${eventsHtml || '<div class="debrief-event-item">Snow settled quietly across the valley.</div>'}
          </div>
          ${toggleEventsHtml}
        </div>
      </div>

      <div class="debrief-actions">
        <div class="debrief-actions-left">
          <button id="btn-debrief-xray" class="snes-btn" type="button">${xrayBtnLabel}</button>
          ${
            showPostcardBtn
              ? `<button id="btn-debrief-postcard" class="snes-btn snes-btn-primary" type="button">SAVE DYNASTY POSTCARD (PNG)</button>`
              : ''
          }
        </div>
        <button id="btn-next-christmas" class="wax-btn wax-btn-crimson" type="button">
          ${r.year === 12 ? `CONTINUE THE WINTER LEDGER (YEAR ${st.year}) →` : `NEXT CHRISTMAS (YEAR ${st.year}) →`}
          <span class="btn-sub">${nextBtnSub}</span>
        </button>
      </div>
    `;

    const toggleEventsBtn = containerEl.querySelector('#btn-chronicle-toggle-events');
    if (toggleEventsBtn) {
      toggleEventsBtn.addEventListener('click', () => {
        playClick();
        showAllEvents = !showAllEvents;
        render();
      });
    }

    const xrayBtn = containerEl.querySelector('#btn-debrief-xray');
    if (xrayBtn) {
      xrayBtn.addEventListener('click', () => {
        playClick();
        if (typeof onOpenXray === 'function') onOpenXray();
      });
    }

    const postcardBtn = containerEl.querySelector('#btn-debrief-postcard');
    if (postcardBtn) {
      postcardBtn.addEventListener('click', () => {
        playClick();
        exportDynastyPostcardPNG(getState(), getPaletteKey());
        postcardBtn.textContent = 'POSTCARD SAVED! ✓';
        setTimeout(() => {
          if (postcardBtn.isConnected) {
            postcardBtn.textContent = 'SAVE DYNASTY POSTCARD (PNG)';
          }
        }, 2000);
      });
    }

    const newCampaignBtn = containerEl.querySelector('#btn-start-new-campaign');
    if (newCampaignBtn) {
      newCampaignBtn.addEventListener('click', () => {
        playClick();
        if (typeof onStartNewCampaign === 'function') {
          onStartNewCampaign();
          return;
        }
        const menuBtn = typeof document !== 'undefined' ? document.querySelector('#btn-menu-open') : null;
        if (menuBtn && typeof menuBtn.click === 'function') {
          menuBtn.click();
          return;
        }
        advanceToNextChristmas();
      });
    }

    const nextBtn = containerEl.querySelector('#btn-next-christmas');
    if (nextBtn) {
      nextBtn.addEventListener('click', advanceToNextChristmas);
    }

    liveChronicleCanvas = containerEl.querySelector('#canvas-chronicle-vignette');
    if (liveChronicleCanvas) {
      liveChronicleCanvas.width = 520;
      liveChronicleCanvas.height = 160;
    }
    draw(typeof getElapsedSec === 'function' ? getElapsedSec() : 0);
  }

  return {
    render,
    draw,
    advanceToNextChristmas,
    refreshPrompts,
    destroy() {
      if (unsubscribeDeviceChange) {
        unsubscribeDeviceChange();
        unsubscribeDeviceChange = null;
      }
    },
  };
}
