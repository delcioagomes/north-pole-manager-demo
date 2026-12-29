// North Pole Manager v2 — Playable SNES Game UI Controller (Sprint 5)
// Fixed 1280x720 HD Cartridge Frame, Advent Almanac Stepper, Auto Era Palettes.
// Strictly decoupled from headless simulation (src/sim/sim.js).

import {
  SANTA_STAT_KEYS,
  SANTA_STAT_LABELS,
  HQ_ROOM_SIZES,
  SUPPLY_TRADES,
  assignHelper,
  hireElf,
  fireElf,
  getAvailableElfCandidates,
  selectFocusRegion,
  fundWinterFestival,
  runEmergencyDrive,
  evolveToyLine,
  setPreFlight,
  stampLetter,
  buyUpgrade,
  getProjectedProduction,
  getEffectiveSleighSack,
  forecastHearthRange,
  getHqAdjacencyBonuses,
  getDormitoryCapacity,
  getRoomEffectSummary,
  excavateHqSlot,
  buildHqRoom,
  upgradeHqRoom,
  resizeHqRoom,
  convertHqRoom,
  upgradeShaftToElevator,
  recordSantaStairStep,
  upgradeSantaStat,
  feedSantaSnack,
  renameElf,
  assignElfToRoom,
  restSantaInQuarters,
  craftPresentRecipe,
  tradeResource,
  applyWeddingChoice,
  applyHandoffChoice,
  applyWinterEventChoice,
  isGuildWalkout,
  mulberry32,
} from '../sim/sim.js';

import {
  resolveDifficulty,
  ERAS,
  ROLES,
  DELIVERY_MODES,
  SLEIGH_TUNES,
  UPGRADES,
  TOY_TIERS,
  HQ_ROOM_TYPES,
  HQ_EXCAVATE_COST,
  ELF_RANKS,
  PRESENT_RECIPES,
} from '../sim/data.js';

import {
  getEraPaletteKey,
  applyPaletteToCSS,
} from '../art/palette.js';

import {
  drawTitleScene,
  drawDeskLetter,
  drawWorldMap,
  hitTestXcomHq,
  drawXcomHqCutaway,
  drawCompactHearthStrip,
  drawCharacterPortrait,
} from '../art/sprites.js';

import {
  unlockAudio,
  setMuted,
  setVolume,
  startMusic,
  setMusicEnabled,
  isMusicEnabled,
  setMusicEra,
  playClick,
  playStamp,
  playSleighBell,
  playEraFanfare,
  playRoomBuild,
  playRoomUpgrade,
  playElevatorDing,
  playPageTurn,
  playCoinClink,
  playBarterClink,
  playGrumble,
  playWeddingBells,
  playEventChime,
  playParchmentFlip,
  playWalkoutHorn,
} from '../audio/sfx.js';

import { createToybenchController } from './toybench.js';
import { renderXrayLedger } from './xray.js';
import { createClimaxController } from './climax.js';
import { createAlmanacController } from './almanac.js';
import {
  loadSettings,
  markDawnCleared,
  writeSaveSlot,
  createMenuController,
} from './menu.js';
import { createSnesInput, formatPrompt, isTouchDevice, onInputDeviceChange } from './input.js';

/* ============================================================================
 * FIXED 1280x720 HD CARTRIDGE SCALER
 * ========================================================================== */

const gameFrameEl = document.getElementById('game-frame');

function resizeStage() {
  if (!gameFrameEl) return;
  const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
  const vh = window.innerHeight || document.documentElement.clientHeight || 720;
  const isPortraitFluid =
    Boolean(document.body?.classList?.contains('portrait-fluid')) && vw <= 640 && vh > vw;
  if (isPortraitFluid) {
    gameFrameEl.style.transform = '';
    return;
  }
  const scale = Math.max(0.1, Math.min(vw / 1280, vh / 720));
  gameFrameEl.style.transform = `translate(-50%, -50%) scale(${scale})`;
}

window.addEventListener('resize', resizeStage);
window.addEventListener('orientationchange', resizeStage);
window.addEventListener('DOMContentLoaded', resizeStage);
resizeStage();

/* ============================================================================
 * CYCLE 16: REDUCED-MOTION ACCESSIBILITY PREFERENCE
 * ========================================================================== */

function syncReducedMotion() {
  let pref = false;
  try {
    pref = localStorage.getItem('npm_v2_reduced_motion') === '1';
  } catch {
    pref = false;
  }
  document.body?.classList.toggle('reduced-motion', pref);
  return pref;
}

function isReducedMotion() {
  if (document.body?.classList.contains('reduced-motion')) return true;
  try {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

syncReducedMotion();

/* ============================================================================
 * APP STATE & AUTOMATIC 4-AGE COLOR SCRIPT
 * ========================================================================== */

const settings = loadSettings();
setVolume(settings.volume);
setMuted(settings.muted);
setMusicEnabled(settings.musicEnabled);

const app = {
  screen: 'title', // 'title' | 'menu' | 'hub' | 'climax' | 'debrief'
  activeStepId: 'workshop_helpers',
  activeSaveSlot: 0,
  mountedHubLayout: null, // 'workshop_stage' | 'desk_stage' | 'upgrades_stage'
  state: null,
  activePaletteKey: 'pineHearth',
  activeMusicEra: null,
  bark: 'Santa: "Stoke the hearth and assign your crew!"',
  selectedLetterId: null,
  stampAnim: null, // { letterId, decision, startTime, progress, hitStopUntil }
  stampAdvanceTimer: null,
  craftPolishBonus: 0,
  craftCompletedYear: null,
  confirmReleaseElfId: null,
  confirmReleaseTimer: null,
  xrayOpen: false,
  helpOpen: false,
  milestoneOpen: false,
  milestoneOpenedAt: 0,
  milestoneChoiceApplied: false,
  milestoneData: null,
  wasGuildWalkout: false,
  hqDrawerTab: 'room', // 'room' | 'elves' | 'toys'
  y1ElfTouched: false,
  selectedBuildSize: 'small', // 'small' | 'medium' | 'large'
  editingElfId: null,
  hqFocusMode: 'grid', // 'grid' | 'drawer'
  drawerFocusIndex: 0,
  worldFocusIndex: 0,
  upgradeFocusIndex: 0,
  sleighFocusIndex: 0,
  deliverFocus: 'launch', // 'launch' | 'return_event'
  hqCursor: { row: 1, col: 1 },
  hqHovered: null,
  hqCamera: { zoom: 1.0, panX: 0, panY: 0 },
  hqShake: { timer: 0, duration: 0.18, amp: 5 },
  hqParticles: [],
  santaActor: { row: 1, col: 1, targetRow: 1, targetCol: 1, walking: false },
  lastFrameMs: performance.now(),
  elapsedSec: 0,
  titleTime: 0,
};

function syncPaletteForScreen() {
  const isTitleOrMenu = app.screen === 'title' || app.screen === 'menu' || !app.state;
  const nextKey = isTitleOrMenu ? 'pineHearth' : getEraPaletteKey(app.state.era);
  if (app.activePaletteKey !== nextKey) {
    app.activePaletteKey = nextKey;
    applyPaletteToCSS(nextKey);
  }
  const nextMusicEra = isTitleOrMenu ? 0 : app.state.era;
  if (app.activeMusicEra !== nextMusicEra) {
    app.activeMusicEra = nextMusicEra;
    setMusicEra(nextMusicEra);
  }
}

applyPaletteToCSS('pineHearth');
syncPaletteForScreen();

/* ============================================================================
 * DOM REFERENCES
 * ========================================================================== */

const screens = {
  title: document.getElementById('screen-title'),
  menu: document.getElementById('screen-menu'),
  hub: document.getElementById('screen-hub'),
  climax: document.getElementById('screen-climax'),
  debrief: document.getElementById('screen-debrief'),
};

const canvasTitle = document.getElementById('canvas-title');
const btnPressStart = document.getElementById('btn-press-start');

const menuBtnCampaign = document.getElementById('menu-btn-campaign');
const menuBtnContinue = document.getElementById('menu-btn-continue');
const menuBtnSaves = document.getElementById('menu-btn-saves');
const menuBtnOptions = document.getElementById('menu-btn-options');
const menuBtnHelp = document.getElementById('menu-btn-help');
const menuBtnTitle = document.getElementById('menu-btn-title');
const menuContent = document.getElementById('menu-content');

const hubTopbar = document.getElementById('hub-topbar');
const hubAlmanac = document.getElementById('hub-almanac');
const hubAlmanacSteps = document.getElementById('hub-almanac-steps');
const liveHearthStripCanvas = document.getElementById('canvas-hearth-strip');
const hubMain = document.getElementById('hub-main');
const hubFooter = document.getElementById('hub-footer');

const climaxTopbar = document.getElementById('climax-topbar');
const climaxStage = document.getElementById('climax-stage');
const climaxSidebar = document.getElementById('climax-sidebar');
const canvasClimax = document.getElementById('canvas-climax');
const climaxTicker = document.getElementById('climax-ticker');
const climaxSimControls = document.getElementById('climax-sim-controls');
const climaxTimerLabel = document.getElementById('climax-timer-label');
const climaxStopsLabel = document.getElementById('climax-stops-label');
const climaxProgressFill = document.getElementById('climax-progress-fill');

const climaxManualControls = document.getElementById('climax-manual-controls');
const manualGiftsLeftEl = document.getElementById('manual-gifts-left');
const manualHitsLabelEl = document.getElementById('manual-hits-label');
const manualStreakLabelEl = document.getElementById('manual-streak-label');
const btnManualDrop = document.getElementById('btn-manual-drop');
const btnManualPush = document.getElementById('btn-manual-push');
const btnManualSkip = document.getElementById('btn-manual-skip');

const debriefContent = document.getElementById('debrief-content');

const modalXray = document.getElementById('modal-xray');
const xrayBody = document.getElementById('xray-body');
const btnCloseXray = document.getElementById('btn-close-xray');

const modalHelp = document.getElementById('modal-help');
const btnCloseHelp = document.getElementById('btn-close-help');
const helpControlsSummary = document.getElementById('help-controls-summary');

const modalSave = document.getElementById('modal-save');
const saveModalBody = document.getElementById('save-modal-body');
const btnCloseSave = document.getElementById('btn-close-save');

const modalOptions = document.getElementById('modal-options');
const optionsModalBody = document.getElementById('options-modal-body');
const btnCloseOptions = document.getElementById('btn-close-options');

const modalToybench = document.getElementById('modal-toybench');
const canvasToybench = document.getElementById('canvas-toybench');
const btnCloseToybench = document.getElementById('btn-close-toybench');
const btnToybenchStamp = document.getElementById('btn-toybench-stamp');
const toybenchCountLabel = document.getElementById('toybench-count-label');
const toybenchStarsLabel = document.getElementById('toybench-stars-label');
const toybenchBonusLabel = document.getElementById('toybench-bonus-label');

const modalMilestone = document.getElementById('modal-milestone');
const milestoneTitleEl = document.getElementById('milestone-title');
const milestoneYearBadgeEl = document.getElementById('milestone-year-badge');
const canvasMilestoneLeft = document.getElementById('canvas-milestone-left');
const canvasMilestoneRight = document.getElementById('canvas-milestone-right');
const milestoneLeftNameEl = document.getElementById('milestone-left-name');
const milestoneRightNameEl = document.getElementById('milestone-right-name');
const milestoneEmblemEl = document.getElementById('milestone-emblem');
const milestoneStoryEl = document.getElementById('milestone-story');
const milestoneBlessingEl = document.getElementById('milestone-blessing');
const milestoneWeddingChoicesEl = document.getElementById('milestone-wedding-choices');
const btnWeddingCozy = document.getElementById('btn-wedding-cozy');
const btnWeddingCozyLabel = document.getElementById('btn-wedding-cozy-label');
const btnWeddingCozySub = document.getElementById('btn-wedding-cozy-sub');
const btnWeddingFeast = document.getElementById('btn-wedding-feast');
const btnWeddingFeastLabel = document.getElementById('btn-wedding-feast-label');
const btnWeddingFeastSub = document.getElementById('btn-wedding-feast-sub');
const btnCloseMilestone = document.getElementById('btn-close-milestone');

const toybenchCtrl = createToybenchController({
  modalEl: modalToybench,
  canvasEl: canvasToybench,
  btnCloseEl: btnCloseToybench,
  btnStampEl: btnToybenchStamp,
  countLabelEl: toybenchCountLabel,
  starsLabelEl: toybenchStarsLabel,
  bonusLabelEl: toybenchBonusLabel,
  getState: () => app.state,
  getPaletteKey: () => app.activePaletteKey,
  getElapsedSec: () => app.elapsedSec,
  onCommit: ({ bonus, tier, stars, total, year }) => {
    app.craftPolishBonus = bonus;
    app.craftCompletedYear = year;
    const pct = Math.round(bonus * 100);
    setBark(
      pct > 0
        ? `Bram: "Clean strike! That one’ll hold up past New Year’s (+${pct}% warmth)."`
        : 'Bram: "Bit wide on that swing, no harm done—still sturdy enough for the sack."'
    );
    if (app.screen === 'hub') renderHub();
  },
});

// Persistent live canvas refs (never destroyed on same-layout updates)
let liveHqCanvas = null;
let liveSantaCardCanvas = null;
let liveDeskCanvas = null;
let liveWorldMapCanvas = null;

function getActiveCraftBonus() {
  if (!app.state) return 0;
  return app.craftCompletedYear === app.state.year ? app.craftPolishBonus : 0;
}

function autosaveActiveSlot() {
  if (!app.state) return;
  const slotIdx =
    Number.isInteger(app.activeSaveSlot) && app.activeSaveSlot >= 0 && app.activeSaveSlot < 3
      ? app.activeSaveSlot
      : 0;
  app.activeSaveSlot = slotIdx;
  app.state.uiStage = app.activeStepId;
  writeSaveSlot(slotIdx, app.state);
}

function commitState(nextState) {
  app.state = nextState;
  autosaveActiveSlot();
}

function finalizeRunToDebrief(nextState) {
  app.state = nextState;
  if (nextState.era >= 2) markDawnCleared();
  const nextYearFirstStep = getInteractiveSteps(app.state)[0]?.id || 'workshop_helpers';
  app.activeStepId = nextYearFirstStep;
  autosaveActiveSlot();

  if (nextState.lastReport?.year === 12) {
    // Year 12 Legacy Reveal fanfare fires once in almanac.js
  } else if (nextState.lastReport?.eraTransition) {
    playEraFanfare(nextState.lastReport.newEra || nextState.era);
  } else if (nextState.lastReport?.santaHandoff) {
    playEraFanfare(nextState.era);
  } else if (nextState.lastReport?.robotUnrest) {
    playGrumble();
  } else {
    playSleighBell();
  }

  app.craftPolishBonus = 0;
  app.craftCompletedYear = null;
  app.selectedLetterId = app.state.letters?.[0]?.instanceId || null;
  app.mountedHubLayout = null;
  showScreen('debrief');
}

const climaxCtrl = createClimaxController({
  topbarEl: climaxTopbar,
  stageEl: climaxStage,
  sidebarEl: climaxSidebar,
  canvasEl: canvasClimax,
  tickerEl: climaxTicker,
  simControlsEl: climaxSimControls,
  timerLabelEl: climaxTimerLabel,
  stopsLabelEl: climaxStopsLabel,
  progressFillEl: climaxProgressFill,
  manualControlsEl: climaxManualControls,
  manualGiftsLeftEl,
  manualHitsLabelEl,
  manualStreakLabelEl,
  btnManualDropEl: btnManualDrop,
  btnManualPushEl: btnManualPush,
  btnManualSkipEl: btnManualSkip,
  getState: () => app.state,
  getPaletteKey: () => app.activePaletteKey,
  isClimaxScreen: () => app.screen === 'climax',
  getCraftBonus: getActiveCraftBonus,
  renderTopBar,
  onShowClimax: () => showScreen('climax'),
  onFinishRun: finalizeRunToDebrief,
});

const almanacCtrl = createAlmanacController({
  containerEl: debriefContent,
  getState: () => app.state,
  getPaletteKey: () => app.activePaletteKey,
  getElapsedSec: () => app.elapsedSec,
  onOpenXray: () => openXrayModal(),
  onNextChristmas: () => {
    app.activeStepId = getInteractiveSteps(app.state)[0].id;
    app.mountedHubLayout = null;
    app.hqFocusMode = 'grid';
    app.drawerFocusIndex = 0;
    app.upgradeFocusIndex = 0;
    app.sleighFocusIndex = 0;
    app.bark = `Santa: "Year ${app.state.year} begins! Check the Almanac."`;
    autosaveActiveSlot();
    showScreen('hub');
  },
});

const menuCtrl = createMenuController({
  settings,
  menuContentEl: menuContent,
  menuBtnCampaignEl: menuBtnCampaign,
  menuBtnContinueEl: menuBtnContinue,
  menuBtnSavesEl: menuBtnSaves,
  menuBtnOptionsEl: menuBtnOptions,
  menuBtnHelpEl: menuBtnHelp,
  menuBtnTitleEl: menuBtnTitle,
  modalSaveEl: modalSave,
  saveModalBodyEl: saveModalBody,
  btnCloseSaveEl: btnCloseSave,
  modalOptionsEl: modalOptions,
  optionsModalBodyEl: optionsModalBody,
  btnCloseOptionsEl: btnCloseOptions,
  getState: () => app.state,
  setState: (next) => {
    commitState(next);
  },
  getActiveSaveSlot: () => app.activeSaveSlot,
  setActiveSaveSlot: (idx) => {
    if (Number.isInteger(idx) && idx >= 0 && idx < 3) {
      app.activeSaveSlot = idx;
    }
  },
  isHubScreen: () => app.screen === 'hub',
  isHelpOpen: () => !modalHelp?.classList.contains('hidden'),
  onStartState: (nextState, bark, slotIndex) => {
    if (Number.isInteger(slotIndex) && slotIndex >= 0 && slotIndex < 3) {
      app.activeSaveSlot = slotIndex;
    }
    app.state = nextState;
    const validSteps = getInteractiveSteps(nextState);
    const restoredStep =
      typeof nextState.uiStage === 'string' && validSteps.some((s) => s.id === nextState.uiStage)
        ? nextState.uiStage
        : validSteps[0].id;
    app.activeStepId = restoredStep;
    nextState.uiStage = restoredStep;
    app.mountedHubLayout = null;
    app.selectedLetterId = nextState.letters?.[0]?.instanceId || null;
    app.craftPolishBonus = 0;
    app.craftCompletedYear = null;
    app.y1ElfTouched = false;
    app.hqDrawerTab = 'room';
    app.selectedBuildSize = 'small';
    app.editingElfId = null;
    app.hqFocusMode = 'grid';
    app.drawerFocusIndex = 0;
    app.worldFocusIndex = 0;
    app.upgradeFocusIndex = 0;
    app.sleighFocusIndex = 0;
    app.deliverFocus = 'launch';
    app.hqCursor = { row: 1, col: 1 };
    app.hqHovered = null;
    app.hqCamera = { zoom: 1.0, panX: 0, panY: 0 };
    app.santaActor = { row: 1, col: 1, targetRow: 1, targetCol: 1, walking: false };
    app.wasGuildWalkout = isGuildWalkout(nextState);
    app.bark = bark;
    showScreen('hub');
  },
  onShowTitle: () => showScreen('title'),
  onOpenHelp: () => toggleHelpModal(),
  onSetBark: setBark,
  onRenderHub: () => renderHub(),
});

/* ============================================================================
 * ADVENT ALMANAC STEPPER & HELPERS
 * ========================================================================== */

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function humanizePlainEnglish(str) {
  return String(str ?? '')
    .replace(/\bRest Fat\b/g, 'Rest Fatigue')
    .replace(/\bFlight Fat\b/g, 'Flight Fatigue')
    .replace(/\bFAT\b/g, 'Fatigue')
    .replace(/\bFat\b/g, 'Fatigue')
    .replace(/\bLtr Bel\b/g, 'Letter Belief')
    .replace(/\bMor\b/g, 'Morale')
    .replace(/\bBel\b/g, 'Belief')
    .replace(/\bDeliv\b/g, 'Delivery')
    .replace(/\bStam\b/g, 'Stamina')
    .replace(/\bSpd\b/g, 'Speed');
}

function canQuickBarterFoodToWood(st) {
  const food = Number(st?.resources?.food) || 0;
  const used = Math.floor(Number(st?.bartersUsedThisYear) || 0);
  return food >= 6 && used < 3;
}

function quickBarterBtnHtml(st) {
  if (!canQuickBarterFoodToWood(st)) return '';
  return `<button type="button" class="snes-btn snes-btn-sm quick-barter-btn" data-quick-barter="food_to_wood" title="Trade 6 Food for 4 Wood without switching tabs">Trade 6F → 4W</button>`;
}

function bindQuickBarterButtons(container) {
  if (!container) return;
  container.querySelectorAll('[data-quick-barter="food_to_wood"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playBarterClink();
      commitState(tradeResource(app.state, 'food_to_wood'));
      setBark(`Supply Barter: "${app.state.lastNotice || 'Traded 6 Food for 4 Wood!'}"`);
      renderHub();
    });
  });
}

function getGuildWalkoutBannerHtml(st) {
  if (!isGuildWalkout(st)) return '';
  return `<div class="guild-walkout-banner" role="alert"><strong>ELF WALKOUT ACTIVE (-6 gifts, -3 Belief)</strong> — Enact Fair Elf Charter!</div>`;
}

function checkWalkoutTransition(st) {
  const active = isGuildWalkout(st);
  if (active && !app.wasGuildWalkout) {
    unlockAudio();
    playWalkoutHorn();
  }
  app.wasGuildWalkout = active;
  return active;
}

function formatEventEffectShort(effects) {
  if (!effects || typeof effects !== 'object') return '';
  const parts = [];
  if (typeof effects.woodDelta === 'number' && effects.woodDelta !== 0) {
    parts.push(`${effects.woodDelta > 0 ? '+' : ''}${effects.woodDelta} Wood`);
  }
  if (typeof effects.foodDelta === 'number' && effects.foodDelta !== 0) {
    parts.push(`${effects.foodDelta > 0 ? '+' : ''}${effects.foodDelta} Food`);
  }
  if (typeof effects.beliefDelta === 'number' && effects.beliefDelta !== 0) {
    parts.push(`${effects.beliefDelta > 0 ? '+' : ''}${effects.beliefDelta} Belief`);
  }
  if (typeof effects.moraleDelta === 'number' && effects.moraleDelta !== 0) {
    parts.push(`${effects.moraleDelta > 0 ? '+' : ''}${effects.moraleDelta} Morale`);
  }
  if (typeof effects.mallDelta === 'number' && effects.mallDelta !== 0) {
    parts.push(`${effects.mallDelta > 0 ? '+' : ''}${effects.mallDelta}% Mall`);
  }
  if (typeof effects.craftMult === 'number' && effects.craftMult !== 1) {
    const pct = Math.round((effects.craftMult - 1) * 100);
    if (pct !== 0) parts.push(`${pct > 0 ? '+' : ''}${pct}% Craft`);
  }
  if (typeof effects.demandMod === 'number' && effects.demandMod !== 0) {
    const pct = Math.round(effects.demandMod * 100);
    if (pct !== 0) parts.push(`${pct > 0 ? '+' : ''}${pct}% Demand`);
  }
  return parts.join(', ');
}

const WORLD_REGION_PERK_PILLS = {
  nordic: '+2.5 Belief',
  alpine: '+3 Materials',
  newyork: '-10% Mall',
  rio: '+15% Speed',
  tokyo: '+6% Toy Quality',
};

export function getActiveYearSteps(state) {
  if (!state || state.year <= 1) {
    return [
      { id: 'workshop_helpers', label: '1. HQ & Crew', interactive: true },
      { id: 'deliver', label: '2. Deliver', interactive: true },
      { id: 'chronicle', label: '3. Chronicle', interactive: false },
    ];
  }
  if (state.year === 2 && state.era < 2) {
    return [
      { id: 'workshop_helpers', label: '1. HQ & Crew', interactive: true },
      { id: 'sleigh_route', label: '2. Sleigh', interactive: true },
      { id: 'deliver', label: '3. Deliver', interactive: true },
      { id: 'chronicle', label: '4. Chronicle', interactive: false },
    ];
  }
  if (state.era >= 3 || state.unlocks?.worldMap) {
    return [
      { id: 'upgrades', label: '1. Upgrades', interactive: true },
      { id: 'helpers', label: '2. HQ', interactive: true },
      { id: 'world_map', label: '3. Map', interactive: true },
      { id: 'letters', label: '4. Letters', interactive: true },
      { id: 'deliver', label: '5. Deliver', interactive: true },
      { id: 'chronicle', label: '6. Chronicle', interactive: false },
    ];
  }
  return [
    { id: 'upgrades', label: '1. Upgrades', interactive: true },
    { id: 'helpers', label: '2. HQ & Crew', interactive: true },
    { id: 'letters', label: '3. Letters', interactive: true },
    { id: 'deliver', label: '4. Deliver', interactive: true },
    { id: 'chronicle', label: '5. Chronicle', interactive: false },
  ];
}

function getInteractiveSteps(state) {
  return getActiveYearSteps(state).filter((s) => s.interactive);
}

function ensureValidActiveStep(state) {
  const steps = getInteractiveSteps(state);
  if (!steps.some((s) => s.id === app.activeStepId)) {
    app.activeStepId = steps[0].id;
  }
  return steps;
}

function setActiveHubStep(targetId) {
  if (!app.state || !targetId) return;
  app.activeStepId = targetId;
  app.hqFocusMode = 'grid';
  app.drawerFocusIndex = 0;
  app.upgradeFocusIndex = 0;
  app.sleighFocusIndex = 0;
  if (targetId === 'letters' && !app.selectedLetterId && app.state.letters.length > 0) {
    const firstUnread = app.state.letters.find((l) => !l.verdict) || app.state.letters[0];
    app.selectedLetterId = firstUnread.instanceId;
  }
  if (targetId === 'world_map' && Array.isArray(app.state.regions)) {
    const idx = app.state.regions.findIndex((r) => r.id === app.state.focusRegionId);
    app.worldFocusIndex = idx >= 0 ? idx : 0;
  }
  autosaveActiveSlot();
  renderHub();
}

function setBark(line) {
  app.bark = line;
  const el = document.getElementById('footer-bark-ribbon');
  if (el) el.textContent = line;
}

function getDiegeticZoneInfo(zone) {
  if (zone === 'starving') {
    return {
      pill: 'COLD HEARTH',
      cls: 'zone-cold',
      note: 'Too few gifts projected. Assign a helper to Craft so the fire stays bright.',
    };
  }
  if (zone === 'spoiling') {
    return {
      pill: 'OVERHEATED',
      cls: 'zone-hot',
      note: 'Too many gifts can spoil the magic. Shift a helper to Gather or Rest.',
    };
  }
  return {
    pill: 'WARM GOLD · SWEET SPOT',
    cls: 'zone-sweet',
    note: 'Hearth forecast sits right in the golden sweet spot for Christmas magic.',
  };
}

function getUnreadLetterCount(state) {
  if (!state || !state.unlocks?.desk || !Array.isArray(state.letters)) return 0;
  return state.letters.filter((l) => !l.verdict).length;
}

function anyModalOpen() {
  return (
    app.milestoneOpen ||
    app.xrayOpen ||
    app.helpOpen ||
    menuCtrl.isSaveModalOpen() ||
    menuCtrl.isOptionsModalOpen() ||
    toybenchCtrl.isOpen()
  );
}

function renderHelpControls() {
  if (!helpControlsSummary) return;
  if (isTouchDevice()) {
    helpControlsSummary.innerHTML = `
      <div class="help-controls-head">TOUCH CONTROLS</div>
      <div class="help-controls-grid">
        <span><strong>Tap</strong> Select rooms, cards &amp; stamps</span>
        <span><strong>Drag</strong> Pan the workshop cutaway</span>
        <span><strong>− / +</strong> Zoom workshop view</span>
        <span><strong>Buttons</strong> Drop gifts &amp; navigate stages</span>
      </div>
    `;
    return;
  }
  const nav = formatPrompt('nav');
  const confirm = formatPrompt('confirm');
  const drop = formatPrompt('drop');
  const push = formatPrompt('push');
  const nice = formatPrompt('nice');
  const coal = formatPrompt('coal');
  const cancel = formatPrompt('cancel');
  const select = formatPrompt('select');
  const l = formatPrompt('l');
  const r = formatPrompt('r');
  const help = formatPrompt('help');
  helpControlsSummary.innerHTML = `
    <div class="help-controls-head">CONTROLS</div>
    <div class="help-controls-grid">
      <span><strong>${esc(nav)}</strong> Move / Walk</span>
      <span><strong>${esc(confirm)}</strong> Select</span>
      <span><strong>${esc(drop)}</strong> Drop</span>
      <span><strong>${esc(push)}</strong> Push</span>
      <span><strong>${esc(nice)}/${esc(coal)}</strong> Stamp Nice/Coal</span>
      <span><strong>${esc(cancel)}</strong> Back / Close</span>
      <span><strong>${esc(l)} / ${esc(r)}</strong> Stage</span>
      <span><strong>${esc(select)}</strong> X-Ray Ledger</span>
      <span><strong>${esc(help)}</strong> How to Play</span>
    </div>
    <div class="help-controls-grid" style="margin-top:4px;">
      <span><strong>Touch:</strong> Tap rooms, drag to pan, use − / + to zoom.</span>
    </div>
  `;
}

function openHelpModal() {
  if (!modalHelp) return;
  app.helpOpen = true;
  renderHelpControls();
  modalHelp.classList.remove('hidden');
}

function closeHelpModal() {
  app.helpOpen = false;
  if (modalHelp) modalHelp.classList.add('hidden');
}

function toggleHelpModal() {
  if (app.helpOpen) {
    playClick();
    closeHelpModal();
  } else if (!anyModalOpen()) {
    playClick();
    openHelpModal();
  }
}

if (btnCloseHelp) {
  btnCloseHelp.addEventListener('click', () => {
    playClick();
    closeHelpModal();
  });
}

if (modalHelp) {
  modalHelp.addEventListener('click', (e) => {
    if (e.target === modalHelp) {
      playClick();
      closeHelpModal();
    }
  });
}

function openMilestoneModal(data) {
  if (!modalMilestone || !data) return;
  app.milestoneData = data;
  app.milestoneOpen = true;
  app.milestoneOpenedAt = performance.now();
  app.milestoneChoiceApplied = false;
  if (milestoneTitleEl) milestoneTitleEl.textContent = data.title;
  if (milestoneYearBadgeEl) milestoneYearBadgeEl.textContent = data.yearBadge;
  if (milestoneLeftNameEl) milestoneLeftNameEl.textContent = data.leftName;
  if (milestoneRightNameEl) milestoneRightNameEl.textContent = data.rightName;
  if (milestoneEmblemEl) milestoneEmblemEl.textContent = data.emblem;
  if (milestoneStoryEl) milestoneStoryEl.textContent = data.story;
  if (milestoneBlessingEl) milestoneBlessingEl.textContent = data.blessing;

  const hasChoices = Array.isArray(data.choices) && data.choices.length >= 2;
  if (milestoneWeddingChoicesEl) {
    milestoneWeddingChoicesEl.classList.toggle('hidden', !hasChoices);
  }
  if (btnCloseMilestone) {
    btnCloseMilestone.classList.toggle('hidden', hasChoices);
  }
  if (hasChoices) {
    const [optA, optB] = data.choices;
    if (btnWeddingCozyLabel && optA?.label) btnWeddingCozyLabel.textContent = optA.label;
    if (btnWeddingCozySub && optA?.sub) btnWeddingCozySub.textContent = optA.sub;
    if (btnWeddingFeastLabel && optB?.label) btnWeddingFeastLabel.textContent = optB.label;
    if (btnWeddingFeastSub && optB?.sub) btnWeddingFeastSub.textContent = optB.sub;
    btnWeddingCozy?.classList.add('snes-focused');
    btnWeddingFeast?.classList.remove('snes-focused');
  }

  modalMilestone.classList.remove('hidden');
  playEraFanfare(app.state?.era);
  drawLiveCanvases(app.elapsedSec);
}

function chooseMilestoneOption(choiceId, { force = false } = {}) {
  if (!app.milestoneOpen || !app.milestoneData) return;
  if (app.milestoneChoiceApplied) return;
  if (!force && performance.now() - app.milestoneOpenedAt < 350) return;
  const choices = app.milestoneData.choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    closeMilestoneModal({ force });
    return;
  }
  const picked = choices.find((c) => c.id === choiceId) || choices[0];
  app.milestoneChoiceApplied = true;
  if (picked && typeof picked.onPick === 'function') {
    picked.onPick();
  }
  app.milestoneOpen = false;
  app.milestoneData = null;
  if (modalMilestone) modalMilestone.classList.add('hidden');
  if (app.screen === 'hub' && app.state) {
    renderHub();
    checkMilestoneModal(app.state);
  }
}

function closeMilestoneModal({ force = false } = {}) {
  if (!app.milestoneOpen) return;
  if (!force && performance.now() - app.milestoneOpenedAt < 350) return;
  if (Array.isArray(app.milestoneData?.choices) && app.milestoneData.choices.length > 0) {
    const defaultId = btnWeddingFeast?.classList.contains('snes-focused')
      ? app.milestoneData.choices[1]?.id
      : app.milestoneData.choices[0]?.id;
    chooseMilestoneOption(defaultId, { force });
    return;
  }
  app.milestoneOpen = false;
  app.milestoneData = null;
  if (modalMilestone) modalMilestone.classList.add('hidden');
  playSleighBell();
  if (app.screen === 'hub' && app.state) {
    checkMilestoneModal(app.state);
  }
}

if (btnCloseMilestone) {
  btnCloseMilestone.addEventListener('click', () => {
    closeMilestoneModal({ force: true });
  });
}

if (btnWeddingCozy) {
  btnWeddingCozy.addEventListener('click', () => {
    const firstId = app.milestoneData?.choices?.[0]?.id || 'vows';
    chooseMilestoneOption(firstId);
  });
}

if (btnWeddingFeast) {
  btnWeddingFeast.addEventListener('click', () => {
    const secondId = app.milestoneData?.choices?.[1]?.id || 'feast';
    chooseMilestoneOption(secondId);
  });
}

function choiceLabel(text, keyNum) {
  return isTouchDevice() ? text : `${text} [${keyNum}]`;
}

function makeHandoffChoices(labels = {}) {
  const toolsLabel = labels.tools || choiceLabel('Pass Down Master Tools', 1);
  const hearthLabel = labels.hearth || choiceLabel('Pass Down Hearth Lore', 2);
  const toolsHeirloom = labels.toolsHeirloom || 'Master Tools';
  const hearthHeirloom = labels.hearthHeirloom || 'Hearth Lore';
  return [
    {
      id: 'tools',
      label: toolsLabel,
      sub: '+1 Smarts · +5 Wood',
      onPick: () => {
        if (!app.state) return;
        commitState(applyHandoffChoice(app.state, 'tools', toolsHeirloom));
        playWeddingBells();
        setBark(app.state.lastNotice || `Passed down ${toolsHeirloom} (+1 Smarts, +5 Wood)!`);
      },
    },
    {
      id: 'hearth',
      label: hearthLabel,
      sub: '+1 Charm · +6 Belief',
      onPick: () => {
        if (!app.state) return;
        commitState(applyHandoffChoice(app.state, 'hearth', hearthHeirloom));
        playWeddingBells();
        setBark(app.state.lastNotice || `Passed down ${hearthHeirloom} (+1 Charm, +6 Belief)!`);
      },
    },
  ];
}

function checkMilestoneModal(st) {
  if (!st || app.milestoneOpen) return;

  // Year 3: Santa marries Mrs. Claus! (Cycle 26: pure applyWeddingChoice + wedding bells)
  if (st.mrsClaus && !st.milestoneShownY3) {
    st.milestoneShownY3 = true;
    autosaveActiveSlot();
    const activeSanta =
      (st.santa?.generation > 1 ? st.santa.name : null) ||
      st.santaName ||
      st.santa?.name ||
      'Original Santa';
    const activeGen = Number(st.santa?.generation || 1);
    const curFood = Math.max(0, Math.floor(Number(st.resources?.food) || 0));
    const feastFoodCost = curFood >= 4 ? 4 : 0;

    openMilestoneModal({
      title: 'SANTA MARRIES MRS. CLAUS!',
      yearBadge: `YEAR ${st.year} · WEDDING`,
      leftName: activeSanta,
      rightName: 'MRS. CLAUS',
      emblem: '♥',
      leftPortrait: { isSanta: true, profile: { era: st.era, generation: activeGen, santaSick: false } },
      rightPortrait: { isSanta: false, profile: { isMrsClaus: true, id: 'mrs_claus' } },
      story:
        'Beneath the northern lights, Santa and Mrs. Claus exchange vows beside the hearth as the whole workshop raises warm mugs of cider. How will the North Pole celebrate their wedding night?',
      blessing: '+3 Food/yr Hearth Cooking · -30% Fatigue · Instant Soup Cure',
      choices: [
        {
          id: 'vows',
          label: choiceLabel('Cozy Hearth Vows', 1),
          sub: '-25 Fatigue · Cure Cold · +10 Elf Morale',
          onPick: () => {
            if (!app.state) return;
            commitState(applyWeddingChoice(app.state, 'vows'));
            playWeddingBells();
            setBark(app.state.lastNotice || 'Warm vows by the hearth! Santa rested and the crew rejoiced.');
          },
        },
        {
          id: 'feast',
          label: choiceLabel('Grand Village Feast', 2),
          sub: feastFoodCost > 0 ? 'Spend 4 Food · +8 Belief' : '0 Food (<4 in Pantry) · +8 Belief',
          onPick: () => {
            if (!app.state) return;
            commitState(applyWeddingChoice(app.state, 'feast'));
            playWeddingBells();
            setBark(app.state.lastNotice || 'The whole valley toasted Mrs. Claus (+8 Belief)!');
          },
        },
      ],
    });
    return;
  }

  // Year 5 / 8 / 11 Generational Santa Handoffs (Cycle 26: 2-choice Heirloom Legacy decisions)
  const gen = Number(st.santa?.generation || 1);
  if (gen === 2 && !st.milestoneShownGen2) {
    st.milestoneShownGen2 = true;
    autosaveActiveSlot();
    openMilestoneModal({
      title: 'KNEES AGAINST SLATE',
      yearBadge: `YEAR ${st.year} · GEN 2`,
      leftName: 'ORIGINAL SANTA',
      rightName: st.santa.name || 'SANTA JR.',
      emblem: '❄→',
      leftPortrait: { isSanta: true, profile: { era: 1, generation: 1, santaSick: false } },
      rightPortrait: { isSanta: true, profile: { era: st.era, generation: 2, santaSick: false } },
      story:
        'Original Santa rubs his stiff knees, grumbling that frosty roof slate is a young person’s problem now. He drapes the heavy coat—still smelling faintly of pine smoke and cinnamon—over Santa Jr.’s shoulders and leaves the old workbench chisel beside it.',
      blessing: `${st.santa.name} (${st.santa.title}) · ${st.santa.bonusDesc}`,
      choices: makeHandoffChoices({
        tools: choiceLabel('Take the Bench Chisel', 1),
        hearth: choiceLabel('Wear the Pine-Smoke Coat', 2),
        toolsHeirloom: 'Bench Chisel',
        hearthHeirloom: 'Pine-Smoke Coat',
      }),
    });
  } else if (gen === 3 && !st.milestoneShownGen3) {
    st.milestoneShownGen3 = true;
    autosaveActiveSlot();
    openMilestoneModal({
      title: 'THE COMPASS & THE LEDGER',
      yearBadge: `YEAR ${st.year} · GEN 3`,
      leftName: 'SANTA JR.',
      rightName: st.santa.name || 'NEPHEW NICHOLAS',
      emblem: '❄→',
      leftPortrait: { isSanta: true, profile: { era: 2, generation: 2, santaSick: false } },
      rightPortrait: { isSanta: true, profile: { era: st.era, generation: 3, santaSick: false } },
      story:
        'Santa Jr. slides a grease-stained brass compass and an ink-spotted postage ledger across the table to sharp-eyed Nicholas. “Watch the corners where the ink smudges,” he mutters, “that’s where the steepest chimneys hide.”',
      blessing: `${st.santa.name} (${st.santa.title}) · ${st.santa.bonusDesc}`,
      choices: makeHandoffChoices({
        tools: choiceLabel('Pocket the Brass Compass', 1),
        hearth: choiceLabel('Carry the Postage Ledger', 2),
        toolsHeirloom: 'Brass Compass',
        hearthHeirloom: 'Postage Ledger',
      }),
    });
  } else if (gen === 4 && !st.milestoneShownGen4) {
    st.milestoneShownGen4 = true;
    autosaveActiveSlot();
    openMilestoneModal({
      title: 'CLARA TAKES THE REINS',
      yearBadge: `YEAR ${st.year} · GEN 4`,
      leftName: 'NEPHEW NICHOLAS',
      rightName: st.santa.name || 'CLARA CLAUS',
      emblem: '❄→',
      leftPortrait: { isSanta: true, profile: { era: 3, generation: 3, santaSick: false } },
      rightPortrait: { isSanta: true, profile: { era: st.era, generation: 4, santaSick: false } },
      story:
        'As Clara fastens the holly pin at her collar, Nephew Nicholas leans on the sleigh rail with a crooked grin. “Don’t let the mall robots keep the ginger snaps,” he teases, tucking a tin of warm cookies under the seat.',
      blessing: `${st.santa.name} (${st.santa.title}) · ${st.santa.bonusDesc}`,
      choices: makeHandoffChoices({
        tools: choiceLabel('Grab the Old Gauge Kit', 1),
        hearth: choiceLabel('Pin the Holly & Snaps', 2),
        toolsHeirloom: 'Old Gauge Kit',
        hearthHeirloom: 'Holly & Snaps',
      }),
    });
  }
}

function showScreen(name) {
  app.screen = name;
  if (name === 'title') {
    app.titleTime = 0;
    screens.title?.classList.remove('title-revealed');
  }
  for (const [key, el] of Object.entries(screens)) {
    el.classList.toggle('hidden', key !== name);
  }
  syncPaletteForScreen();
  if (name === 'menu') menuCtrl.renderMenu();
  if (name === 'hub') {
    renderHub();
    checkMilestoneModal(app.state);
  }
  if (name === 'debrief') almanacCtrl.render();
}

/* ============================================================================
 * 1. TITLE SCREEN ENTRY
 * ========================================================================== */

function handlePressStart() {
  if (app.screen !== 'title') return;
  if (app.titleTime < 1.95) {
    app.titleTime = 1.96;
    screens.title?.classList.add('title-revealed');
    unlockAudio();
    playClick();
    return;
  }
  unlockAudio();
  playSleighBell();
  if (isMusicEnabled()) {
    startMusic();
  }
  menuCtrl.setTab('campaign');
  showScreen('menu');
}

btnPressStart.addEventListener('click', handlePressStart);
if (canvasTitle) {
  canvasTitle.addEventListener('click', () => {
    if (app.screen === 'title' && app.titleTime < 1.95) {
      handlePressStart();
    }
  });
}

/* ============================================================================
 * 2. GAMEPLAY HUB — ADVENT ALMANAC STEPPER & ZERO-THRASH CANVAS HOSTING
 * ========================================================================== */

function renderHub() {
  const st = app.state;
  if (!st) return;

  if (st.era >= 2) markDawnCleared();
  checkWalkoutTransition(st);
  syncPaletteForScreen();
  ensureValidActiveStep(st);

  renderTopBar(hubTopbar, st, true);
  renderAlmanacBar(st);
  renderHubFooter(st);

  const stepId = app.activeStepId;
  if (stepId === 'workshop_helpers' || stepId === 'helpers' || stepId === 'sleigh_route' || stepId === 'deliver') {
    mountOrPatchWorkshopStage(st, stepId);
  } else if (stepId === 'world_map') {
    mountOrPatchWorldMapStage(st);
  } else if (stepId === 'letters') {
    mountOrPatchDeskStage(st);
  } else if (stepId === 'upgrades') {
    mountOrPatchUpgradesStage(st);
  }

  drawLiveCanvases(app.elapsedSec);
}

function renderTopBar(container, st, showHubButtons) {
  const eraDef = ERAS[st.era] || ERAS[1];
  const eraShort =
    st.era >= 4
      ? 'Modern Era'
      : eraDef.name.replace(/^Era \d+:\s*/, '');
  const activeSantaName =
    (st.santa?.generation > 1 ? st.santa.name : null) ||
    st.santaName ||
    st.santa?.name ||
    'Original Santa';
  const diffLabel = resolveDifficulty(st.difficulty).label;
  const beliefCls = st.belief < 35 ? 'stat-belief-cold' : '';
  const woodVal = st.economy?.wood ?? st.resources.materials;
  const metalPill =
    st.era >= 3
      ? `<span class="stat-pill">METAL <strong>${st.economy?.metal ?? 0}</strong></span>`
      : '';
  const plasticPill =
    st.era >= 4
      ? `<span class="stat-pill">PLASTIC <strong>${st.economy?.plastics ?? 0}</strong></span>`
      : '';
  const mallPill =
    st.era >= 4
      ? `<span class="stat-pill ${st.mallPressure >= 45 ? 'stat-mall-hot' : ''}">MALL <strong>${Math.round(st.mallPressure || 0)}%</strong></span>`
      : '';

  container.innerHTML = `
    <div class="topbar-group">
      <span class="stat-pill">YR <strong>${st.year}</strong> · <strong>${esc(eraShort)}</strong></span>
      <span id="${showHubButtons ? 'top-santa' : 'climax-top-santa'}" class="stat-pill top-santa-pill"><strong>${esc(activeSantaName)}</strong></span>
      ${st.era < 3 ? `<span class="stat-pill">${esc(diffLabel)}</span>` : ''}
    </div>
    <div class="topbar-group">
      <span class="stat-pill">FOOD <strong>${st.resources.food}</strong></span>
      <span class="stat-pill">WOOD <strong>${woodVal}</strong></span>
      ${metalPill}
      ${plasticPill}
      <span class="stat-pill">GIFTS <strong>${st.resources.gifts}</strong></span>
      <span id="stat-belief" class="stat-pill ${beliefCls}">BELIEF <strong>${Math.round(st.belief)}%</strong></span>
      ${mallPill}
    </div>
    ${
      showHubButtons
        ? `<div class="topbar-group">
            <button id="btn-help-open" class="snes-btn snes-btn-sm topbar-help-btn" type="button" title="How to Play" aria-label="How to Play">?</button>
            <button id="btn-open-options" class="snes-btn snes-btn-sm" type="button">OPT</button>
            <button id="btn-open-xray" class="snes-btn snes-btn-sm" type="button">X-RAY</button>
            <button id="btn-open-save" class="snes-btn snes-btn-sm" type="button">SAVE</button>
            <button id="btn-open-menu" class="snes-btn snes-btn-muted snes-btn-sm" type="button">MENU</button>
          </div>`
        : ''
    }
  `;

  if (showHubButtons) {
    document.getElementById('btn-help-open').addEventListener('click', () => {
      toggleHelpModal();
    });
    document.getElementById('btn-open-options').addEventListener('click', () => {
      playClick();
      menuCtrl.openOptionsModal();
    });
    document.getElementById('btn-open-xray').addEventListener('click', () => {
      playClick();
      openXrayModal();
    });
    document.getElementById('btn-open-save').addEventListener('click', () => {
      playClick();
      menuCtrl.openSaveModal();
    });
    document.getElementById('btn-open-menu').addEventListener('click', () => {
      playClick();
      menuCtrl.setTab('campaign');
      showScreen('menu');
    });
  }
}

function renderAlmanacBar(st) {
  const allSteps = getActiveYearSteps(st);
  const currentIdx = allSteps.findIndex((s) => s.id === app.activeStepId);
  const unread = getUnreadLetterCount(st);

  const parts = [];
  allSteps.forEach((step, idx) => {
    const isCurrent = step.id === app.activeStepId;
    const isDone = idx < currentIdx;
    const badge =
      step.id === 'letters' && unread > 0 ? `<span class="tab-badge">${unread}</span>` : '';
    const cls = isCurrent ? 'is-current' : isDone ? 'is-done' : '';
    parts.push(`
      <button type="button"
        class="almanac-step ${cls}"
        data-step-id="${esc(step.id)}"
        ${step.interactive ? '' : 'disabled'}>
        ${esc(step.label)} ${badge}
      </button>
    `);
    if (idx < allSteps.length - 1) {
      parts.push('<span class="almanac-arrow">→</span>');
    }
  });

  hubAlmanacSteps.innerHTML = parts.join('');

  hubAlmanacSteps.querySelectorAll('[data-step-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-step-id');
      if (!targetId || targetId === app.activeStepId) return;
      playPageTurn();
      setActiveHubStep(targetId);
    });
  });
}

function getHqFooterHintText() {
  if (isTouchDevice()) return '';
  const nav = formatPrompt('nav');
  const walk = nav === '[↑/↓]' ? '[ARROWS]' : nav;
  const select = formatPrompt('confirm');
  const l = formatPrompt('l');
  const r = formatPrompt('r');
  const stage = `[${l.slice(1, -1)}/${r.slice(1, -1)}]`;
  return `${walk} Walk · ${select} Select · ${stage} Stage`;
}

function renderHubFooter(st) {
  const steps = getInteractiveSteps(st);
  const idx = steps.findIndex((s) => s.id === app.activeStepId);
  const hasPrev = idx > 0;
  const hasNext = idx < steps.length - 1;
  const isDeliver = app.activeStepId === 'deliver';
  const nextStep = hasNext ? steps[idx + 1] : null;

  hubFooter.innerHTML = `
    <div class="footer-nav-group">
      <button id="btn-step-back" class="snes-btn snes-btn-sm" type="button" ${hasPrev ? '' : 'disabled'}>
        ← BACK
      </button>
    </div>
    <div class="footer-center-wrap">
      <div id="footer-bark-ribbon" class="footer-bark-ribbon">${esc(app.bark)}</div>
      <div class="footer-snes-legend">${esc(getHqFooterHintText())}</div>
    </div>
    <div class="footer-nav-group">
      ${
        !isDeliver
          ? `<button id="btn-skip-deliver" class="snes-btn snes-btn-pine snes-btn-sm" type="button">SKIP TO DELIVER</button>`
          : ''
      }
      <button id="btn-step-next" class="snes-btn snes-btn-primary snes-btn-sm" type="button">
        ${isDeliver ? 'FLY & DROP →' : `NEXT →`}
      </button>
    </div>
  `;

  if (hasPrev) {
    document.getElementById('btn-step-back').addEventListener('click', () => {
      playPageTurn();
      setActiveHubStep(steps[idx - 1].id);
    });
  }

  const skipBtn = document.getElementById('btn-skip-deliver');
  if (skipBtn) {
    skipBtn.addEventListener('click', () => {
      playPageTurn();
      setBark('Santa: "Sleigh waxed! Ready for takeoff."');
      setActiveHubStep('deliver');
    });
  }

  document.getElementById('btn-step-next').addEventListener('click', () => {
    if (isDeliver) {
      unlockAudio();
      playSleighBell();
      climaxCtrl.startManual();
    } else {
      playPageTurn();
      setActiveHubStep(steps[idx + 1].id);
    }
  });
}

/* --- XCOM UNDERGROUND HQ CUTAWAY + CONTEXT DRAWER (ZERO CANVAS THRASHING) --- */

function clampHqCamera(cam) {
  const zoom = Math.max(0.85, Math.min(1.85, Number(cam?.zoom) || 1.0));
  const maxPanX = Math.max(60, Math.round((zoom - 0.85) * 440));
  const maxPanY = Math.max(40, Math.round((zoom - 0.85) * 280));
  return {
    zoom: Math.round(zoom * 100) / 100,
    panX: Math.max(-maxPanX, Math.min(maxPanX, Math.round(Number(cam?.panX) || 0))),
    panY: Math.max(-maxPanY, Math.min(maxPanY, Math.round(Number(cam?.panY) || 0))),
  };
}

function updateZoomPillLabel() {
  const el = document.getElementById('hq-zoom-pct');
  if (el) el.textContent = `${Math.round(app.hqCamera.zoom * 100)}%`;
}

function setHqZoom(nextZoom) {
  app.hqCamera = clampHqCamera({ ...app.hqCamera, zoom: nextZoom });
  updateZoomPillLabel();
}

function resetHqCamera() {
  app.hqCamera = { zoom: 1.0, panX: 0, panY: 0 };
  updateZoomPillLabel();
}

function triggerHqShake(amp = 5, duration = 0.18) {
  if (isReducedMotion()) {
    app.hqShake = { timer: 0, duration: 0, amp: 0 };
    return;
  }
  app.hqShake = { timer: duration, duration, amp };
}

function spawnHqBurst(row, col, kind = 'excavate', count = 14) {
  if (isReducedMotion()) return;
  const paletteKeys =
    kind === 'excavate'
      ? ['hearthBrick', 'woodMid', 'parchmentShade', 'coldGlow', 'gold']
      : ['woodLight', 'woodMid', 'parchment', 'gold', 'pineLight'];
  for (let k = 0; k < count; k++) {
    const angle = (Math.PI * 2 * k) / count + (k % 2) * 0.25;
    const speed = 55 + (k % 4) * 34;
    const isStar = (kind === 'build' && k % 3 === 0) || (kind === 'excavate' && k % 5 === 0);
    app.hqParticles.push({
      row,
      col,
      ox: ((k % 3) - 1) * 4,
      oy: (((k >> 1) % 3) - 1) * 3,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 48,
      size: isStar ? 5 : (k % 2 === 0 ? 4 : 3),
      colorKey: isStar ? 'gold' : paletteKeys[k % paletteKeys.length],
      star: isStar,
      life: 0.52 + (k % 3) * 0.12,
    });
  }
}

function stepHqJuice(dt) {
  if (app.hqShake && app.hqShake.timer > 0) {
    app.hqShake.timer = Math.max(0, app.hqShake.timer - dt);
  }
  if (app.hqParticles.length > 0) {
    app.hqParticles = app.hqParticles.filter((p) => {
      p.life -= dt;
      p.ox += p.vx * dt;
      p.oy += p.vy * dt;
      p.vy += 240 * dt;
      return p.life > 0;
    });
  }
}

function stepSantaActor(dt) {
  const s = app.santaActor;
  if (!s) return;
  const hSpeed = 3.4 * dt;
  const vSpeed = 2.6 * dt;

  const moveToward = (cur, target, step) => {
    const diff = target - cur;
    if (Math.abs(diff) <= step) return target;
    return cur + Math.sign(diff) * step;
  };

  if (Math.abs(s.row - s.targetRow) > 0.02) {
    // Walk horizontally to central Access Lift (col 2) first, then ride lift vertically
    if (Math.abs(s.col - 2) > 0.03) {
      s.col = moveToward(s.col, 2, hSpeed);
    } else {
      s.col = 2;
      s.row = moveToward(s.row, s.targetRow, vSpeed);
    }
  } else {
    s.row = s.targetRow;
    if (Math.abs(s.col - s.targetCol) > 0.02) {
      s.col = moveToward(s.col, s.targetCol, hSpeed);
    } else {
      s.col = s.targetCol;
    }
  }

  s.walking =
    Math.abs(s.row - s.targetRow) > 0.015 || Math.abs(s.col - s.targetCol) > 0.015;
}

function isHqSlotWalkable(cell) {
  return Boolean(cell && (cell.status === 'built' || cell.status === 'empty'));
}

function walkSantaTo(row, col) {
  const prevRow = Math.round(app.santaActor.targetRow);
  const grid = app.state?.hq?.grid;
  let nextRow = 1;
  let nextCol = 2;

  if (Array.isArray(grid)) {
    const r = Math.max(0, Math.min(3, Math.floor(row)));
    const c = Math.max(0, Math.min(4, Math.floor(col)));
    const rowArr = grid[r] || [];
    const targetCell = rowArr[c];
    const rowLift = rowArr[2];
    const rowHasBuiltLift = Boolean(rowLift && rowLift.status === 'built' && rowLift.type === 'lift');

    if (isHqSlotWalkable(targetCell) && (rowHasBuiltLift || Math.round(app.santaActor.row) === r)) {
      nextRow = r;
      nextCol = c;
    } else if (rowHasBuiltLift) {
      let bestCol = null;
      let bestDist = Infinity;
      for (let cc = 0; cc < rowArr.length; cc++) {
        if (isHqSlotWalkable(rowArr[cc])) {
          const dist = Math.abs(cc - c);
          if (dist < bestDist) {
            bestDist = dist;
            bestCol = cc;
          }
        }
      }
      nextRow = r;
      nextCol = bestCol !== null ? bestCol : 2;
    } else {
      nextRow = 1;
      nextCol = 2;
    }
  }

  app.santaActor.targetRow = nextRow;
  app.santaActor.targetCol = nextCol;

  const floorsMoved = Math.abs(nextRow - prevRow);
  if (floorsMoved > 0 && app.state) {
    const wasSick = Boolean(app.state.santaSick);
    const prevFatigue = Math.round(Number(app.state.santaFatigue) || 0);
    commitState(recordSantaStairStep(app.state, floorsMoved));
    const newFatigue = Math.round(Number(app.state.santaFatigue) || 0);
    if (!app.state.hasElevator) {
      if (app.state.santaSick && !wasSick) {
        playGrumble();
        setBark('Santa: "Caught a cold! Rest in Quarters or feed."');
      } else if (app.state.santaSick) {
        setBark(`Santa: "Feeling sick (${newFatigue}% tired) — rest in Quarters!"`);
      } else if (newFatigue >= 65 && newFatigue > prevFatigue) {
        setBark(`Santa: "Steep stairs! ${newFatigue}% fatigue (Elevator Age 3)."`);
      }
    }
    patchSantaCard(app.state);
  }
}

function selectHqCell(row, col, { focusDrawer = false } = {}) {
  const r = Math.max(0, Math.min(3, Math.floor(row)));
  const c = Math.max(0, Math.min(4, Math.floor(col)));
  app.hqCursor = { row: r, col: c };
  walkSantaTo(r, c);
  if (focusDrawer) {
    app.hqDrawerTab = 'room';
  }
  app.hqFocusMode = 'grid';
  app.drawerFocusIndex = 0;
  const drawerTop = document.getElementById('hq-drawer-top');
  if (
    app.state &&
    drawerTop &&
    (app.activeStepId === 'workshop_helpers' || app.activeStepId === 'helpers')
  ) {
    patchHqContextDrawer(drawerTop, app.state);
  }
}

function previewBuildAdjacency(st, row, col, candidateType) {
  const grid = st?.hq?.grid;
  if (!Array.isArray(grid)) return [];
  const matchesPair = (a, b, t1, t2) => (a === t1 && b === t2) || (a === t2 && b === t1);
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  const notes = [];
  for (const [dr, dc] of dirs) {
    const nr = row + dr;
    const nc = col + dc;
    const nb = grid[nr]?.[nc];
    if (!nb || nb.status !== 'built' || !nb.type || nb.type === 'lift') continue;
    const t2 = nb.type;
    if (
      (candidateType === 'workshop' && t2 === 'workshop') ||
      matchesPair(candidateType, t2, 'workshop', 'packaging')
    ) {
      notes.push('+2 Gifts & +10% Craft');
    } else if (matchesPair(candidateType, t2, 'quarters', 'mess_hall')) {
      notes.push('-10 Fatigue & +5 Morale');
    } else if (matchesPair(candidateType, t2, 'stables', 'sleigh_bay')) {
      notes.push('+15% Speed & Stamina');
    } else if (
      matchesPair(candidateType, t2, 'rd_lab', 'workshop') ||
      matchesPair(candidateType, t2, 'mailroom', 'rd_lab')
    ) {
      notes.push('-4% Mall & +1 Magic/yr');
    }
  }
  return notes;
}

function bindHqCanvasInteractions(canvas) {
  let dragging = false;
  let movedDist = 0;
  let dragStartX = 0;
  let dragStartY = 0;
  let panStartX = 0;
  let panStartY = 0;

  const toCanvasLocal = (e) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.14 : -0.14;
      setHqZoom(app.hqCamera.zoom + delta);
    },
    { passive: false }
  );

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    movedDist = 0;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    panStartX = app.hqCamera.panX;
    panStartY = app.hqCamera.panY;
    if (canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (dragging) {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / Math.max(1, rect.width);
      const scaleY = canvas.height / Math.max(1, rect.height);
      const dx = (e.clientX - dragStartX) * scaleX;
      const dy = (e.clientY - dragStartY) * scaleY;
      movedDist = Math.max(movedDist, Math.hypot(dx, dy));
      if (movedDist > 5) {
        app.hqCamera = clampHqCamera({
          zoom: app.hqCamera.zoom,
          panX: panStartX + dx,
          panY: panStartY + dy,
        });
      }
      return;
    }

    const pt = toCanvasLocal(e);
    app.hqHovered = hitTestXcomHq(
      pt.x,
      pt.y,
      { x: 0, y: 0, w: canvas.width, h: canvas.height },
      app.hqCamera
    );
  });

  const endPointer = (e) => {
    if (!dragging) return;
    dragging = false;
    if (movedDist <= 6) {
      const pt = toCanvasLocal(e);
      const hit = hitTestXcomHq(
        pt.x,
        pt.y,
        { x: 0, y: 0, w: canvas.width, h: canvas.height },
        app.hqCamera
      );
      if (hit) {
        playClick();
        selectHqCell(hit.row, hit.col, { focusDrawer: true });
      }
    }
  };

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', () => {
    dragging = false;
  });
  canvas.addEventListener('pointerleave', () => {
    app.hqHovered = null;
  });
}

function mountOrPatchWorkshopStage(st, stepId) {
  if (
    app.mountedHubLayout !== 'workshop_stage' ||
    !liveHqCanvas ||
    !document.getElementById('hq-drawer-top') ||
    !document.getElementById('hq-santa-card')
  ) {
    hubMain.innerHTML = `
      <div class="hq-stage-grid">
        <div class="wood-frame hq-canvas-stage">
          <canvas id="canvas-hq" width="898" height="546"></canvas>
          <div class="hq-zoom-controls" aria-label="HQ Camera Zoom Controls">
            <button id="btn-hq-zoom-out" class="snes-btn snes-btn-sm hq-zoom-btn" type="button" title="Zoom Out [-]">-</button>
            <span id="hq-zoom-pct" class="hq-zoom-pill">${Math.round(app.hqCamera.zoom * 100)}%</span>
            <button id="btn-hq-zoom-in" class="snes-btn snes-btn-sm hq-zoom-btn" type="button" title="Zoom In [+]">+</button>
            <button id="btn-hq-zoom-fit" class="snes-btn snes-btn-sm hq-zoom-btn" type="button" title="Reset Zoom & Pan">FIT</button>
          </div>
        </div>
        <aside id="workshop-right-slot" class="hq-drawer">
          <div id="hq-drawer-top" class="hq-drawer-top"></div>
          <section id="hq-santa-card" class="wood-panel hq-santa-card" aria-label="Santa Status Card"></section>
        </aside>
      </div>
    `;
    liveHqCanvas = document.getElementById('canvas-hq');
    liveDeskCanvas = null;
    liveWorldMapCanvas = null;
    app.mountedHubLayout = 'workshop_stage';

    bindHqCanvasInteractions(liveHqCanvas);
    document.getElementById('btn-hq-zoom-out').addEventListener('click', () => {
      playClick();
      setHqZoom(app.hqCamera.zoom - 0.18);
    });
    document.getElementById('btn-hq-zoom-in').addEventListener('click', () => {
      playClick();
      setHqZoom(app.hqCamera.zoom + 0.18);
    });
    document.getElementById('btn-hq-zoom-fit').addEventListener('click', () => {
      playClick();
      resetHqCamera();
    });
  }

  updateZoomPillLabel();
  const forecast = forecastHearthRange(st);
  const drawerTop = document.getElementById('hq-drawer-top');
  if (stepId === 'workshop_helpers' || stepId === 'helpers') {
    patchHqContextDrawer(drawerTop, st);
  } else if (stepId === 'sleigh_route') {
    patchSleighRoutePanel(drawerTop, st);
  } else if (stepId === 'deliver') {
    patchDeliverPanel(drawerTop, st, forecast);
  }

  patchSantaCard(st);
}

const SANTA_STAT_ABBR = {
  smarts: 'SMT',
  athletics: 'ATH',
  charm: 'CHM',
  endurance: 'END',
};

function patchSantaCard(st) {
  const card = document.getElementById('hq-santa-card');
  if (!card || !st) return;

  const fed = Math.max(0, Math.min(100, Math.round(Number(st.santaHunger ?? 100))));
  const fatigue = Math.max(0, Math.min(100, Math.round(Number(st.santaFatigue ?? 0))));
  const isSick = Boolean(st.santaSick);
  const statPts = Math.max(0, Math.floor(Number(st.santaStatPoints) || 0));
  const stats = st.santaStats || { smarts: 6, athletics: 6, charm: 6, endurance: 6 };
  const canFeed = (st.resources?.food || 0) >= 2 && (fed < 100 || fatigue > 0);
  const santaName =
    (st.santa?.generation > 1 ? st.santa.name : null) ||
    st.santaName ||
    st.santa?.name ||
    'Original Santa';

  const statsHtml = SANTA_STAT_KEYS.map((key) => {
    const val = Math.max(1, Math.min(10, Math.round(Number(stats[key] ?? 6))));
    const showPlus = statPts > 0 && val < 10;
    return `
      <div class="santa-stat-cell">
        <span>${SANTA_STAT_ABBR[key]} <strong>${val}</strong></span>
        ${
          showPlus
            ? `<button type="button" class="snes-btn btn-stat-plus" data-upgrade-santa-stat="${esc(key)}" title="Upgrade ${esc(SANTA_STAT_LABELS[key])}">+</button>`
            : ''
        }
      </div>
    `;
  }).join('');

  card.innerHTML = `
    <div class="santa-card-portrait-col">
      <canvas id="canvas-santa-card" class="santa-card-canvas" width="68" height="68"></canvas>
    </div>
    <div class="santa-card-info">
      <div class="santa-card-head">
        <span class="santa-card-name">${esc(santaName)}</span>
        ${isSick ? '<span class="santa-sick-badge">SICK!</span>' : ''}
        ${statPts > 0 ? `<span class="santa-pts-badge">+${statPts} PT</span>` : ''}
      </div>
      ${st.mrsClaus ? '<div class="mrs-claus-pill">♥ MRS. CLAUS</div>' : ''}
      <div class="santa-bar-row">
        <span class="santa-bar-lbl">FED</span>
        <div class="fatigue-track santa-bar-track">
          <div class="fatigue-fill ${fed < 35 ? 'is-hot' : ''}" style="width:${fed}%;"></div>
        </div>
        <button id="btn-feed-santa" type="button" class="snes-btn btn-feed-snack" ${canFeed ? '' : 'disabled'}>Snack (2 Food)</button>
      </div>
      <div class="santa-bar-row">
        <span class="santa-bar-lbl">Fatigue</span>
        <div class="fatigue-track santa-bar-track">
          <div class="fatigue-fill ${fatigue >= 70 ? 'is-hot' : ''}" style="width:${fatigue}%;"></div>
        </div>
        <span class="santa-bar-val">${fatigue}%</span>
      </div>
      <div class="santa-stats-grid">${statsHtml}</div>
    </div>
  `;

  liveSantaCardCanvas = card.querySelector('#canvas-santa-card');
  if (liveSantaCardCanvas) {
    const ctx = liveSantaCardCanvas.getContext('2d');
    drawCharacterPortrait(
      ctx,
      68,
      app.activePaletteKey,
      { era: st.era, generation: Number(st.santa?.generation || 1), santaSick: Boolean(st.santaSick) },
      true,
      app.elapsedSec
    );
  }

  const feedBtn = card.querySelector('#btn-feed-santa');
  if (feedBtn && canFeed) {
    feedBtn.addEventListener('click', () => {
      playClick();
      commitState(feedSantaSnack(app.state));
      setBark(`Santa: "${app.state.lastNotice || 'Warm cocoa and gingerbread hit the spot!'}"`);
      renderHub();
    });
  }

  card.querySelectorAll('[data-upgrade-santa-stat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-upgrade-santa-stat');
      playCoinClink();
      commitState(upgradeSantaStat(app.state, key));
      setBark(`Santa: "${app.state.lastNotice || 'Santa feels stronger!'}"`);
      renderHub();
    });
  });
}

function renderY1StepStripHtml(st) {
  if (!st || st.year !== 1) return '';
  const hasWorkshop =
    Array.isArray(st.hq?.grid) &&
    st.hq.grid.some(
      (row) =>
        Array.isArray(row) &&
        row.some((c) => c && c.type === 'workshop' && c.status === 'built')
    );
  const hasElfAssigned =
    Boolean(app.y1ElfTouched) ||
    (Array.isArray(st.helpers) &&
      (st.helpers.length > 1 || st.helpers.some((h) => h && h.role === 'gather')));
  return `
    <div class="y1-step-strip" role="status" aria-label="Year 1 Progress">
      <span class="y1-step-pip ${hasWorkshop ? 'done' : ''}">1. Workshop</span>
      <span class="y1-step-pip ${hasElfAssigned ? 'done' : ''}">2. Elves</span>
      <span class="y1-step-pip">3. Launch</span>
    </div>
  `;
}

function patchHqContextDrawer(rightSlot, st) {
  const tab = app.hqDrawerTab || 'room';
  const y1StripHtml = renderY1StepStripHtml(st);
  const showFadingBanner = Boolean(st?.fadingHearth) || (Number(st?.belief) || 0) <= 22;
  const driveUsed = Boolean(st?.emergencyDriveUsedThisYear);
  const foodCost = (Number(st?.resources?.food) || 0) >= 2 ? 2 : 0;
  const canDrive = !driveUsed;
  const fadingBannerHtml = showFadingBanner
    ? `
      <div class="fading-hearth-banner">
        <div class="fading-hearth-title">FADING HEARTH RECOVERY OBJECTIVE</div>
        <div class="fading-hearth-desc">Reach 30% Belief to reignite the North Pole! (${Math.round(st.belief)}% / 30%)</div>
        <button id="btn-emergency-drive" type="button" class="wax-btn wax-btn-crimson drawer-full-btn" ${canDrive ? '' : 'disabled'}>
          ${driveUsed ? 'COMMUNITY DRIVE HELD THIS WINTER ✓' : `HOLD COMMUNITY DRIVE (0 WOOD, ${foodCost} FOOD)`}
        </button>
      </div>
    `
    : '';

  const annualEv = st?.year >= 2 && st?.annualEvent?.name ? st.annualEvent : null;
  let seasonalBannerHtml = '';
  if (annualEv) {
    const choices = Array.isArray(annualEv.choices) ? annualEv.choices : [];
    const chosenId = st?.annualEventChoiceId || null;
    const chosenObj = chosenId ? choices.find((c) => c.id === chosenId) : null;
    let choiceUiHtml = '';
    if (chosenObj) {
      choiceUiHtml = `<div class="seasonal-event-chosen-pill" role="status">Chosen: ${esc(chosenObj.label)}</div>`;
    } else if (choices.length >= 2) {
      choiceUiHtml = `<div class="seasonal-event-choices">
        ${choices
          .slice(0, 2)
          .map((c) => {
            const eff = formatEventEffectShort(c.effects);
            return `<button type="button" class="snes-btn snes-btn-sm seasonal-event-choice-btn" data-event-choice="${esc(c.id)}" title="${esc(c.summary || '')}">
              <span class="event-choice-label">${esc(c.label)}</span>
              ${eff ? `<span class="event-choice-eff">${esc(eff)}</span>` : ''}
            </button>`;
          })
          .join('')}
      </div>`;
    }
    const eventDisplaySummary = chosenObj
      ? chosenObj.summary || annualEv.summary || ''
      : annualEv.summary || '';
    seasonalBannerHtml = `<div class="seasonal-event-banner" role="status" title="${esc(eventDisplaySummary)}">
      <div class="seasonal-event-text"><strong>${esc(annualEv.name)}:</strong> ${esc(eventDisplaySummary)}</div>
      ${choiceUiHtml}
    </div>`;
  }

  const activeEcho = st?.activeEventEcho?.title ? st.activeEventEcho : null;
  const eventEchoHtml = activeEcho
    ? `<div class="event-echo-pill" role="status" title="${esc(activeEcho.summary || '')}">
        <strong class="event-echo-label">Last Winter Echo — ${esc(activeEcho.title)}:</strong>
        <span class="event-echo-summary">${esc(activeEcho.summary || '')}</span>
      </div>`
    : '';

  const walkoutBannerHtml = getGuildWalkoutBannerHtml(st);

  rightSlot.innerHTML = `
    ${y1StripHtml}
    ${seasonalBannerHtml}
    ${eventEchoHtml}
    ${walkoutBannerHtml}
    ${fadingBannerHtml}
    <div class="hq-drawer-tabs" role="tablist" aria-label="HQ Context Tabs">
      <button type="button" class="snes-btn snes-btn-sm ${tab === 'room' ? 'is-active' : ''}" data-hq-tab="room">ROOM</button>
      <button type="button" class="snes-btn snes-btn-sm ${tab === 'elves' ? 'is-active' : ''}" data-hq-tab="elves">ELVES</button>
      <button type="button" class="snes-btn snes-btn-sm ${tab === 'toys' ? 'is-active' : ''}" data-hq-tab="toys">TOYS</button>
    </div>
    <div id="hq-drawer-body" class="hq-drawer-body"></div>
  `;

  rightSlot.querySelectorAll('[data-event-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-event-choice');
      const prevChoice = app.state.annualEventChoiceId;
      const updated = applyWinterEventChoice(app.state, id);
      unlockAudio();
      commitState(updated);
      if (updated.annualEventChoiceId !== prevChoice && updated.annualEventChoiceId === id) {
        playEventChime();
      }
      setBark(`Winter Event: "${app.state.lastNotice || 'Choice locked!'}"`);
      renderHub();
    });
  });

  const driveBtn = rightSlot.querySelector('#btn-emergency-drive');
  if (driveBtn && canDrive) {
    driveBtn.addEventListener('click', () => {
      unlockAudio();
      playSleighBell();
      commitState(runEmergencyDrive(app.state));
      setBark(`Santa: "${app.state.lastNotice || 'The village rallied around the hearth!'}"`);
      renderHub();
    });
  }

  rightSlot.querySelectorAll('[data-hq-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      app.hqDrawerTab = btn.getAttribute('data-hq-tab');
      patchHqContextDrawer(rightSlot, app.state);
    });
  });

  const body = document.getElementById('hq-drawer-body');
  if (tab === 'room') {
    patchRoomTab(body, st);
  } else if (tab === 'elves') {
    patchElvesTab(body, st);
  } else {
    patchToysTab(body, st);
  }

  if (app.hqFocusMode === 'drawer') {
    applyHqDrawerFocus({ scroll: false });
  }
}

function patchRoomTab(body, st) {
  const { row, col } = app.hqCursor;
  const cell = st.hq?.grid?.[row]?.[col] || { row, col, status: 'locked', type: null, level: 0, unlockEra: 2 };
  const floorLabel = row === 0 ? 'SURFACE' : `FLOOR B${row}`;
  const adj = getHqAdjacencyBonuses(st);

  if (cell.status === 'surface') {
    body.innerHTML = `
      <div class="parchment-panel drawer-card">
        <div class="panel-heading">SNOWY PINE GROVE · ${floorLabel}</div>
        <div class="drawer-card-body">
          <p class="drawer-note">North Pole surface pines flanking your Stables and Sleigh Bay. Walk Santa down the Lift to expand underground!</p>
        </div>
      </div>
    `;
    return;
  }

  if (cell.status === 'locked') {
    const reqEra = cell.unlockEra || (row >= 3 ? 3 : 2);
    body.innerHTML = `
      <div class="parchment-panel drawer-card">
        <div class="panel-heading">DEEP PERMAFROST · ${floorLabel}</div>
        <div class="drawer-card-body">
          <p class="drawer-note"><strong>Frozen solid — unlocks in Age ${reqEra}.</strong></p>
          <p class="drawer-note">Advance through Christmas chronicles to thaw deeper caverns for new facilities.</p>
        </div>
      </div>
    `;
    return;
  }

  if (cell.status === 'excavatable') {
    const cost = st.hq?.excavateCost || HQ_EXCAVATE_COST;
    const canAfford = st.resources.materials >= cost;
    body.innerHTML = `
      <div class="parchment-panel drawer-card">
        <div class="panel-heading">PERMAFROST ROCK · ${floorLabel}</div>
        <div class="drawer-card-body">
          <p class="drawer-note">Solid ice-bound rock ready for excavation. Clear this cavern to build a new HQ facility.</p>
          <button id="btn-excavate-slot" type="button" class="wax-btn wax-btn-gold drawer-full-btn" ${canAfford ? '' : 'disabled'}>
            ${canAfford ? `EXCAVATE ROCK (${cost} WOOD)` : `NEED WOOD (${cost}W)`}
          </button>
          ${!canAfford ? `<div class="drawer-warn">Need ${cost} Wood (Have ${st.resources.materials}). ${quickBarterBtnHtml(st)}</div>` : ''}
        </div>
      </div>
    `;
    bindQuickBarterButtons(body);
    const btn = body.querySelector('#btn-excavate-slot');
    if (btn && canAfford) {
      btn.addEventListener('click', () => {
        playCoinClink();
        commitState(excavateHqSlot(app.state, row, col));
        triggerHqShake(5, 0.18);
        spawnHqBurst(row, col, 'excavate', 14);
        walkSantaTo(row, col);
        setBark(`Bram: "${app.state.lastNotice || 'Cavern excavated!'}"`);
        renderHub();
      });
    }
    return;
  }

  if (cell.status === 'empty') {
    const selectedSize = HQ_ROOM_SIZES[app.selectedBuildSize] ? app.selectedBuildSize : 'small';
    const sizeDef = HQ_ROOM_SIZES[selectedSize];
    const sizeBtnsHtml = Object.values(HQ_ROOM_SIZES)
      .map(
        (sz) => `
          <button type="button"
            class="snes-btn snes-btn-sm ${selectedSize === sz.id ? 'is-active' : ''}"
            data-build-size="${esc(sz.id)}">
            ${esc(sz.label.toUpperCase())}
          </button>`
      )
      .join('');

    const builtRoomTypes = new Set();
    (st.hq?.grid || []).forEach((gRow) => {
      (gRow || []).forEach((gCell) => {
        if (gCell && gCell.status === 'built' && gCell.type) {
          builtRoomTypes.add(gCell.type);
        }
      });
    });

    const ERA1_STARTER_ORDER = ['workshop', 'dormitory', 'quarters', 'kitchen', 'stables', 'sleigh_bay'];
    const sackNow = getEffectiveSleighSack(st);
    const rawBuildable = Object.values(HQ_ROOM_TYPES).filter((r) => r.buildable);
    const buildable =
      st.era === 1
        ? [...rawBuildable].sort((a, b) => {
            const ia = ERA1_STARTER_ORDER.indexOf(a.id);
            const ib = ERA1_STARTER_ORDER.indexOf(b.id);
            const pa = ia === -1 ? ERA1_STARTER_ORDER.length : ia;
            const pb = ib === -1 ? ERA1_STARTER_ORDER.length : ib;
            return pa - pb;
          })
        : rawBuildable;

    const rowsHtml = buildable
      .map((r) => {
        const eraLocked = st.era < (r.minEra || 1);
        const scaledCost = Math.max(1, Math.round((r.costMaterials || 5) * sizeDef.costMult));
        const metalCost = st.era >= 3 && (r.metalCostAge3 || 0) > 0 ? r.metalCostAge3 : 0;
        const needWood = !eraLocked && st.resources.materials < scaledCost;
        const canAfford =
          !eraLocked &&
          !needWood &&
          (metalCost === 0 || (st.economy?.metal || 0) >= metalCost);
        const adjPreview = previewBuildAdjacency(st, row, col, r.id);
        const adjBadge =
          adjPreview.length > 0
            ? `<div class="adj-preview-pill">+ ${esc(adjPreview[0])}</div>`
            : '';
        const isFirstCraftRoom = !sackNow.hasCraftRoom && (r.id === 'workshop' || r.id === 'packaging');
        const beforeFx = isFirstCraftRoom ? 'Slow Craft (40%)' : 'None';
        const afterFx = humanizePlainEnglish(getRoomEffectSummary(r.id, 1, selectedSize));
        const fxPreview = afterFx
          ? `<div class="drawer-note">${esc(beforeFx)} → <strong>${esc(afterFx)}</strong></div>`
          : '';
        const costTag = metalCost > 0 ? `${scaledCost}W+${metalCost}M` : `${scaledCost}W`;
        const isRecommended =
          st.era === 1 &&
          (r.id === 'workshop' || r.id === 'dormitory') &&
          !builtRoomTypes.has(r.id);
        const recTag = isRecommended ? '<span class="recommended-tag">RECOMMENDED</span>' : '';
        const inlineBarter = needWood ? quickBarterBtnHtml(st) : '';
        return `
          <div class="build-room-row">
            <div class="build-room-info">
              <div class="build-room-name">${esc(r.shortName)} ${recTag} ${eraLocked ? `<span class="drawer-lock-tag">AGE ${r.minEra}</span>` : ''}</div>
              ${fxPreview}
              ${adjBadge}
            </div>
            <div class="btn-with-barter">
              <button type="button" class="snes-btn snes-btn-sm ${canAfford ? 'snes-btn-pine' : ''}" data-build-room="${esc(r.id)}" ${canAfford ? '' : 'disabled'}>
                ${eraLocked ? 'LOCKED' : needWood ? `NEED WOOD (${costTag})` : `BUILD (${costTag})`}
              </button>
              ${inlineBarter}
            </div>
          </div>
        `;
      })
      .join('');

    body.innerHTML = `
      <div class="parchment-panel drawer-card drawer-card-fill">
        <div class="panel-heading">BUILD FACILITY · ${floorLabel}</div>
        <div class="size-selector-row" role="group" aria-label="Room Size Selector">
          ${sizeBtnsHtml}
        </div>
        <div class="build-room-list">${rowsHtml}</div>
      </div>
    `;

    bindQuickBarterButtons(body);

    body.querySelectorAll('[data-build-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        playClick();
        app.selectedBuildSize = btn.getAttribute('data-build-size') || 'small';
        patchRoomTab(body, app.state);
      });
    });

    body.querySelectorAll('[data-build-room]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const roomType = btn.getAttribute('data-build-room');
        const prevBuiltCount = app.state.stats?.totalRoomsBuilt || 0;
        const nextSt = buildHqRoom(app.state, row, col, roomType, selectedSize);
        const builtOk =
          nextSt.hq?.grid?.[row]?.[col]?.status === 'built' &&
          (nextSt.stats?.totalRoomsBuilt || 0) > prevBuiltCount;
        unlockAudio();
        if (builtOk) playRoomBuild();
        else playGrumble();
        commitState(nextSt);
        if (builtOk) {
          triggerHqShake(4, 0.16);
          spawnHqBurst(row, col, 'build', 14);
        }
        if (app.state.year <= 2) {
          setBark('Check Elves or choose Next to fly the sleigh!');
        } else {
          setBark(`Workshop: "${app.state.lastNotice || 'Facility constructed!'}"`);
        }
        renderHub();
      });
    });
    return;
  }

  // Built room (including lift)
  const roomDef = HQ_ROOM_TYPES[cell.type] || { name: cell.type, shortName: cell.type, maxLevel: 1, upgradeCost: 6, desc: '' };
  const isLift = cell.type === 'lift';
  const lvl = Math.max(1, Number(cell.level) || 1);
  const maxLvl = roomDef.maxLevel || 1;
  const curSize = HQ_ROOM_SIZES[cell.size] ? cell.size : 'small';
  const curSizeShort = curSize === 'large' ? 'L' : curSize === 'medium' ? 'M' : 'S';
  const canUpgrade = !isLift && lvl < maxLvl;
  const upgCost = (roomDef.upgradeCost || 6) + (lvl - 1) * 2;
  const affordUpg = canUpgrade && st.resources.materials >= upgCost;

  const roomAdjLinks = (adj.links || []).filter(
    (l) =>
      (l.from.row === row && l.from.col === col) ||
      (l.to.row === row && l.to.col === col)
  );
  const adjHtml =
    roomAdjLinks.length > 0
      ? roomAdjLinks
          .map((l) => `<div class="adj-active-pill">+ ${esc(l.label)}</div>`)
          .join('')
      : '';

  const isQuarters = cell.type === 'quarters';
  const santaFatigue = Math.max(0, Math.min(100, Math.round(Number(st.santaFatigue) || 0)));
  const santaRestHtml = isQuarters
    ? `
      <div class="santa-rest-box">
        <button id="btn-rest-santa" type="button" class="snes-btn snes-btn-pine snes-btn-sm drawer-full-btn" ${santaFatigue <= 0 && !st.santaSick ? 'disabled' : ''}>
          ${santaFatigue <= 0 && !st.santaSick ? 'SANTA RESTED ✓' : 'REST SANTA IN QUARTERS'}
        </button>
      </div>
    `
    : '';

  let liftUpgradeHtml = '';
  if (isLift) {
    if (st.hasElevator) {
      liftUpgradeHtml = `<div class="adj-active-pill">Permafrost Elevator active ✓ (0 stair fatigue)</div>`;
    } else if (st.era >= 3) {
      const woodCost = 6;
      const metalCost = typeof st.economy?.metal === 'number' ? 3 : 0;
      const canElev =
        st.resources.materials >= woodCost && (metalCost === 0 || st.economy.metal >= metalCost);
      const elevCostLabel = metalCost > 0 ? `${woodCost} WOOD + ${metalCost} METAL` : `${woodCost} WOOD`;
      liftUpgradeHtml = `
        <button id="btn-upgrade-elevator" type="button" class="wax-btn wax-btn-gold drawer-full-btn" ${canElev ? '' : 'disabled'}>
          UPGRADE TO ELEVATOR (${elevCostLabel})
        </button>
        <div class="drawer-note">Removes stair fatigue permanently when walking between floors.</div>
      `;
    } else {
      liftUpgradeHtml = `<div class="drawer-note">Climbing stairs adds +3 Fatigue/floor. Permafrost Elevator unlocks in Age 3!</div>`;
    }
  }

  const nowFx = !isLift ? humanizePlainEnglish(getRoomEffectSummary(cell.type, lvl, curSize)) : '';
  const nextLvlFx = canUpgrade ? humanizePlainEnglish(getRoomEffectSummary(cell.type, lvl + 1, curSize)) : '';

  let resizeConvertHtml = '';
  if (!isLift) {
    const baseCost = roomDef.costMaterials || 5;
    const oldCost = Math.max(1, Math.round(baseCost * HQ_ROOM_SIZES[curSize].costMult));
    const sizePreviewParts = [];
    const sizeRowBtns = ['small', 'medium', 'large']
      .map((sz) => {
        const lbl = sz === 'large' ? 'L' : sz === 'medium' ? 'M' : 'S';
        const isCur = sz === curSize;
        const newCost = Math.max(1, Math.round(baseCost * HQ_ROOM_SIZES[sz].costMult));
        const diff = newCost - oldCost;
        const canAffordSz = diff <= 0 || st.resources.materials >= diff;
        const targetFx = humanizePlainEnglish(getRoomEffectSummary(cell.type, lvl, sz));
        if (!isCur && targetFx) {
          sizePreviewParts.push(`${lbl}: ${nowFx} → ${targetFx}`);
        }
        const costTag = isCur
          ? ''
          : diff > 0
            ? ` (cost ${diff}W)`
            : ` (+${Math.round(Math.abs(diff) * 0.5)}W refund)`;
        return `
          <button type="button"
            class="snes-btn snes-btn-sm ${isCur ? 'is-active' : ''}"
            data-resize-room="${esc(sz)}"
            title="${esc(isCur ? nowFx : `${nowFx} → ${targetFx}`)}"
            ${isCur || !canAffordSz ? 'disabled' : ''}>
            ${lbl}${costTag}
          </button>`;
      })
      .join('');
    const sizeDeltaHtml =
      sizePreviewParts.length > 0
        ? `<div class="drawer-note">${sizePreviewParts.map((p) => esc(p)).join('<br>')}</div>`
        : '';

    const convertOpts = Object.values(HQ_ROOM_TYPES)
      .filter((r) => r.buildable && r.id !== cell.type && st.era >= (r.minEra || 1))
      .map((r) => `<option value="${esc(r.id)}">${esc(r.shortName)}</option>`)
      .join('');
    const canConvert = st.resources.materials >= 3 && convertOpts.length > 0;

    resizeConvertHtml = `
      <div class="room-manage-row">
        <span class="room-manage-lbl">SIZE:</span>
        <div class="room-size-btns">${sizeRowBtns}</div>
      </div>
      ${sizeDeltaHtml}
      <div class="room-convert-row">
        <select id="select-convert-room" class="snes-select" aria-label="Convert room type">
          ${convertOpts}
        </select>
        <button id="btn-convert-room" type="button" class="snes-btn snes-btn-sm" ${canConvert ? '' : 'disabled'}>
          CONVERT (3W)
        </button>
      </div>
    `;
  }

  let assignHtml = '';
  if (!isLift) {
    const elfBtns = st.helpers
      .map((h) => {
        const here = h.roomCoord && h.roomCoord.row === row && h.roomCoord.col === col;
        return `
          <button type="button" class="snes-btn snes-btn-sm ${here ? 'is-active' : ''}" data-assign-elf="${esc(h.id)}">
            ${esc(h.name)}${here ? ' ✓' : ''}
          </button>
        `;
      })
      .join('');
    assignHtml = `
      <div class="drawer-assign-section">
        <div class="drawer-subhead">ASSIGN ELVES TO ROOM</div>
        <div class="drawer-elf-chips">${elfBtns}</div>
      </div>
    `;
  }

  const upgBarterHtml = canUpgrade && !affordUpg ? quickBarterBtnHtml(st) : '';
  body.innerHTML = `
    <div class="parchment-panel drawer-card drawer-card-fill">
      <div class="panel-heading">${esc(roomDef.shortName.toUpperCase())} · ${isLift ? (st.hasElevator ? 'ELEVATOR' : 'STAIRS') : `LV.${lvl}/${maxLvl} · ${curSizeShort}`}</div>
      <div class="drawer-card-body drawer-card-scroll room-manage-list">
        <div class="drawer-note">${esc(roomDef.desc)}</div>
        ${nowFx ? `<div class="adj-active-pill">NOW: ${esc(nowFx)}</div>` : ''}
        ${adjHtml}
        ${liftUpgradeHtml}
        ${
          canUpgrade
            ? `<div class="btn-with-barter" style="justify-content:space-between;">
                <button id="btn-upgrade-room" type="button" class="snes-btn snes-btn-primary snes-btn-sm ${upgBarterHtml ? '' : 'drawer-full-btn'}" ${affordUpg ? '' : 'disabled'}>
                  ${affordUpg ? `UPGRADE TO LV.${lvl + 1} (${upgCost}W)` : `NEED WOOD (${upgCost}W)`}
                </button>
                ${upgBarterHtml}
              </div>
              <div class="drawer-note"><strong>LV.${lvl} → LV.${lvl + 1}:</strong> ${esc(nowFx)} → <strong>${esc(nextLvlFx)}</strong></div>`
            : !isLift
              ? `<div class="adj-active-pill">MAX LEVEL REACHED ✓</div>`
              : ''
        }
        ${resizeConvertHtml}
        ${santaRestHtml}
        ${assignHtml}
      </div>
    </div>
  `;

  bindQuickBarterButtons(body);

  const elevBtn = body.querySelector('#btn-upgrade-elevator');
  if (elevBtn && !elevBtn.disabled) {
    elevBtn.addEventListener('click', () => {
      const wasElev = Boolean(app.state.hasElevator);
      const nextSt = upgradeShaftToElevator(app.state);
      unlockAudio();
      if (!wasElev && nextSt.hasElevator) playElevatorDing();
      else playClick();
      commitState(nextSt);
      setBark(`Engineering: "${app.state.lastNotice || 'Permafrost Elevator installed!'}"`);
      renderHub();
    });
  }

  const upgBtn = body.querySelector('#btn-upgrade-room');
  if (upgBtn && affordUpg) {
    upgBtn.addEventListener('click', () => {
      const prevLvl = app.state.hq?.grid?.[row]?.[col]?.level || 1;
      const nextSt = upgradeHqRoom(app.state, row, col);
      const upgradedOk = (nextSt.hq?.grid?.[row]?.[col]?.level || 1) > prevLvl;
      unlockAudio();
      if (upgradedOk) playRoomUpgrade();
      else playClick();
      commitState(nextSt);
      setBark(`Workshop: "${app.state.lastNotice || 'Facility upgraded!'}"`);
      renderHub();
    });
  }

  body.querySelectorAll('[data-resize-room]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextSize = btn.getAttribute('data-resize-room');
      const prevSize = app.state.hq?.grid?.[row]?.[col]?.size || 'small';
      const nextSt = resizeHqRoom(app.state, row, col, nextSize);
      const resizedOk = (nextSt.hq?.grid?.[row]?.[col]?.size || 'small') !== prevSize;
      unlockAudio();
      if (resizedOk) playCoinClink();
      else playGrumble();
      commitState(nextSt);
      setBark(`Workshop: "${app.state.lastNotice || 'Room resized!'}"`);
      renderHub();
    });
  });

  const convBtn = body.querySelector('#btn-convert-room');
  const convSel = body.querySelector('#select-convert-room');
  if (convBtn && convSel && !convBtn.disabled) {
    convBtn.addEventListener('click', () => {
      const nextType = convSel.value;
      const prevType = app.state.hq?.grid?.[row]?.[col]?.type;
      const nextSt = convertHqRoom(app.state, row, col, nextType);
      const convertedOk = nextSt.hq?.grid?.[row]?.[col]?.type !== prevType;
      unlockAudio();
      if (convertedOk) playCoinClink();
      else playGrumble();
      commitState(nextSt);
      setBark(`Workshop: "${app.state.lastNotice || 'Room converted!'}"`);
      renderHub();
    });
  }

  const restBtn = body.querySelector('#btn-rest-santa');
  if (restBtn && !restBtn.disabled) {
    restBtn.addEventListener('click', () => {
      playClick();
      commitState(restSantaInQuarters(app.state));
      setBark(`Santa: "${app.state.lastNotice || 'Warm cocoa by the hearth!'}"`);
      renderHub();
    });
  }

  body.querySelectorAll('[data-assign-elf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      const eid = btn.getAttribute('data-assign-elf');
      app.y1ElfTouched = true;
      commitState(assignElfToRoom(app.state, eid, row, col));
      setBark(`Roster: "${app.state.lastNotice || 'Elf reassigned!'}"`);
      renderHub();
    });
  });
}

function patchElvesTab(body, st) {
  const canHireFire = st.era >= 3 || Boolean(st.unlocks?.hireFire);
  const bedCap = getDormitoryCapacity(st);
  const atCap = st.helpers.length >= bedCap;
  const candidates = getAvailableElfCandidates(st);

  const elfCards = st.helpers
    .map((h) => {
      const rankLabel = ELF_RANKS[Math.min(ELF_RANKS.length - 1, Number(h.rank) || 0)] || 'Apprentice';
      const stats = h.stats || { craft: 5, speed: 5, cheer: 5, stamina: 5 };
      const fatigue = Math.max(0, Math.min(100, Math.round(Number(h.fatigue) || 0)));
      const exhausted = fatigue >= 75;
      const isConfirming = app.confirmReleaseElfId === h.id;
      const isEditing = app.editingElfId === h.id;
      const releaseBtn = canHireFire
        ? `<button type="button" class="snes-btn btn-release-elf ${isConfirming ? 'is-confirm' : ''}" data-fire-elf="${esc(h.id)}" ${st.helpers.length <= 2 ? 'disabled' : ''}>${isConfirming ? 'SURE?' : 'X'}</button>`
        : '';

      const roleBtns = Object.values(ROLES)
        .map(
          (r) => `
          <button type="button"
            class="snes-btn snes-btn-sm ${h.role === r.id ? 'is-active' : ''}"
            data-helper-id="${esc(h.id)}"
            data-role-id="${esc(r.id)}">
            ${esc(r.label.toUpperCase())}
          </button>`
        )
        .join('');

      const nameRowHtml = isEditing
        ? `
          <div class="elf-rename-row">
            <input id="input-rename-elf" class="snes-input elf-rename-input" type="text" maxlength="18" value="${esc(h.name)}" autocomplete="off" spellcheck="false" />
            <button type="button" class="snes-btn snes-btn-pine elf-rename-btn" data-save-rename="${esc(h.id)}">✓</button>
            <button type="button" class="snes-btn snes-btn-muted elf-rename-btn" data-cancel-rename="1">✕</button>
          </div>
        `
        : `
          <div class="xcom-elf-head">
            <span class="xcom-elf-name">${esc(h.name)}</span>
            <span class="xcom-elf-actions">
              <button type="button" class="snes-btn btn-edit-elf" data-edit-elf="${esc(h.id)}">EDIT</button>
              ${releaseBtn}
            </span>
          </div>
        `;

      return `
        <div class="parchment-panel xcom-elf-card">
          <div class="elf-card-row">
            <canvas class="elf-portrait-canvas" width="46" height="46" data-elf-portrait="${esc(h.id)}"></canvas>
            <div class="elf-card-details">
              ${nameRowHtml}
              <div class="xcom-elf-meta">${esc(h.country || 'North')} · ${esc(h.trait || 'Steady')}</div>
              <div class="xcom-elf-rank-row">
                <span class="elf-rank-pill">${esc(rankLabel)}</span>
                <span class="xcom-elf-stats">C:${stats.craft} S:${stats.speed} Ch:${stats.cheer} St:${stats.stamina}</span>
              </div>
            </div>
          </div>
          <div class="xcom-elf-fatigue">
            <span>${exhausted ? '<strong class="exhausted-tag">EXHAUSTED</strong>' : `Fatigue ${fatigue}%`}</span>
            <div class="fatigue-track fatigue-track-inline">
              <div class="fatigue-fill ${exhausted ? 'is-hot' : ''}" style="width:${fatigue}%;"></div>
            </div>
          </div>
          <div class="helper-roles">${roleBtns}</div>
        </div>
      `;
    })
    .join('');

  const candRowsHtml =
    candidates.length > 0
      ? candidates
          .map((cand) => {
            const cost = cand.hireCostMaterials || 3;
            const canAfford = !atCap && st.resources.materials >= cost;
            const cs = cand.stats || { craft: 5, speed: 5, cheer: 5, stamina: 5 };
            return `
              <div class="parchment-panel hire-cand-row">
                <canvas class="hire-portrait-canvas" width="36" height="36" data-cand-portrait="${esc(cand.id)}"></canvas>
                <div class="hire-cand-info">
                  <div class="hire-cand-name">${esc(cand.name)} · ${esc(cand.country || 'Guild')}</div>
                  <div class="hire-cand-stats">C:${cs.craft} S:${cs.speed} Ch:${cs.cheer} St:${cs.stamina}</div>
                </div>
                <button type="button" class="snes-btn snes-btn-pine snes-btn-sm" data-hire-id="${esc(cand.id)}" ${canAfford ? '' : 'disabled'}>
                  ${atCap ? 'FULL' : `HIRE ${cost}W`}
                </button>
              </div>
            `;
          })
          .join('')
      : `<div class="wood-panel hire-empty-note">All hiring camp elves recruited ✓</div>`;

  body.innerHTML = `
    <div class="wood-panel dorm-cap-bar">
      <span>ELVES <strong>${st.helpers.length} / ${bedCap} BEDS</strong></span>
      ${atCap ? '<span class="dorm-cap-warn">BUILD DORMITORY</span>' : '<span class="dorm-cap-ok">BEDS OPEN</span>'}
    </div>
    <div class="xcom-elves-list">
      ${elfCards}
      <div class="hire-camp-section">
        <div class="hire-camp-head">HIRING CAMP (${candidates.length} READY)</div>
        ${candRowsHtml}
      </div>
    </div>
  `;

  // Paint elf & candidate portraits immediately
  drawElfDrawerPortraits(app.elapsedSec, app.activePaletteKey);

  // Bind rename controls
  body.querySelectorAll('[data-edit-elf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      app.editingElfId = btn.getAttribute('data-edit-elf');
      patchElvesTab(body, app.state);
      const inp = body.querySelector('#input-rename-elf');
      if (inp) {
        inp.focus();
        inp.select();
      }
    });
  });

  const commitRename = (eid) => {
    const inp = body.querySelector('#input-rename-elf');
    const nextName = inp ? inp.value.trim() : '';
    app.editingElfId = null;
    if (nextName) {
      playClick();
      commitState(renameElf(app.state, eid, nextName));
      setBark(`Roster: "${app.state.lastNotice || 'Elf renamed!'}"`);
    }
    renderHub();
  };

  const saveRenameBtn = body.querySelector('[data-save-rename]');
  if (saveRenameBtn) {
    const eid = saveRenameBtn.getAttribute('data-save-rename');
    saveRenameBtn.addEventListener('click', () => commitRename(eid));
    const inp = body.querySelector('#input-rename-elf');
    if (inp) {
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitRename(eid);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          app.editingElfId = null;
          patchElvesTab(body, app.state);
        }
      });
    }
  }

  const cancelRenameBtn = body.querySelector('[data-cancel-rename]');
  if (cancelRenameBtn) {
    cancelRenameBtn.addEventListener('click', () => {
      playClick();
      app.editingElfId = null;
      patchElvesTab(body, app.state);
    });
  }

  body.querySelectorAll('[data-helper-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      const hid = btn.getAttribute('data-helper-id');
      const rid = btn.getAttribute('data-role-id');
      app.y1ElfTouched = true;
      commitState(assignHelper(app.state, hid, rid));
      const helper = app.state.helpers.find((h) => h.id === hid);
      setBark(`${helper?.name || 'Elf'}: "On ${ROLES[rid]?.label || rid} duty, Santa!"`);
      renderHub();
    });
  });

  body.querySelectorAll('[data-fire-elf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const hid = btn.getAttribute('data-fire-elf');
      if (app.confirmReleaseElfId !== hid) {
        playClick();
        app.confirmReleaseElfId = hid;
        if (app.confirmReleaseTimer) clearTimeout(app.confirmReleaseTimer);
        const targetElf = app.state.helpers.find((h) => h.id === hid);
        setBark(`Santa: "Choose SURE? within 3s to release ${targetElf?.name || 'this elf'} (-4 morale)."`);
        app.confirmReleaseTimer = setTimeout(() => {
          app.confirmReleaseElfId = null;
          app.confirmReleaseTimer = null;
          if (app.screen === 'hub' && app.hqDrawerTab === 'elves') renderHub();
        }, 3000);
        renderHub();
        return;
      }
      if (app.confirmReleaseTimer) {
        clearTimeout(app.confirmReleaseTimer);
        app.confirmReleaseTimer = null;
      }
      app.confirmReleaseElfId = null;
      playGrumble();
      commitState(fireElf(app.state, hid));
      setBark(`Santa: "${app.state.lastNotice || 'Roster updated.'}"`);
      renderHub();
    });
  });

  body.querySelectorAll('[data-hire-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playCoinClink();
      const cid = btn.getAttribute('data-hire-id');
      app.y1ElfTouched = true;
      commitState(hireElf(app.state, cid));
      setBark(`Hiring Camp: "${app.state.lastNotice || 'New elf joined!'}"`);
      renderHub();
    });
  });
}

function drawElfDrawerPortraits(time, pal) {
  if (!app.state || app.mountedHubLayout !== 'workshop_stage' || app.hqDrawerTab !== 'elves') return;
  const body = document.getElementById('hq-drawer-body');
  if (!body) return;

  body.querySelectorAll('[data-elf-portrait]').forEach((canvas) => {
    const eid = canvas.getAttribute('data-elf-portrait');
    const elf = (app.state.helpers || []).find((h) => h.id === eid);
    if (!elf) return;
    const ctx = canvas.getContext('2d');
    drawCharacterPortrait(ctx, canvas.width, pal, elf, false, time);
  });

  const candidates = getAvailableElfCandidates(app.state);
  body.querySelectorAll('[data-cand-portrait]').forEach((canvas) => {
    const cid = canvas.getAttribute('data-cand-portrait');
    const cand = candidates.find((c) => c.id === cid);
    if (!cand) return;
    const ctx = canvas.getContext('2d');
    drawCharacterPortrait(ctx, canvas.width, pal, cand, false, time);
  });
}

function patchToysTab(body, st) {
  const stock = st.stock || { wood: 0, cloth: 0, gears: 0, magic: 0 };
  const unifiedWood = Number(st.resources?.materials) || 0;
  const tokensUsed = Math.max(0, Math.floor(Number(st.hearthTokensThisYear) || 0));
  const recipeBeliefUsed = Math.max(0, Number(st.recipeBeliefThisYear) || 0);
  const hasRdLab = (st.hq?.grid || []).some((row) =>
    row.some((c) => c && c.status === 'built' && c.type === 'rd_lab')
  );
  const maxEra = st.era + (hasRdLab ? 1 : 0);

  const recipeCards = PRESENT_RECIPES.map((rec) => {
    const locked = rec.era > maxEra;
    const isToken = rec.id === 'carved_totem';
    const tokenCapped = isToken && tokensUsed >= 4;
    const costEntries = Object.entries(rec.cost);
    const hasStock = costEntries.every(([k, qty]) =>
      k === 'wood' ? unifiedWood >= qty : (Number(stock[k]) || 0) >= qty
    );
    const rawMetalCost = rec.economyCost?.metal || 0;
    const rawPlasticCost = rec.economyCost?.plastics || 0;
    const metalNeed = st.era >= 3 && rawMetalCost > 0 ? rawMetalCost : 0;
    const plasticNeed = st.era >= 4 && rawPlasticCost > 0 ? rawPlasticCost : 0;
    const hasEcon =
      (metalNeed === 0 || (Number(st.economy?.metal) || 0) >= metalNeed) &&
      (plasticNeed === 0 || (Number(st.economy?.plastics) || 0) >= plasticNeed);
    const canCraft = !locked && !tokenCapped && hasStock && hasEcon;
    const STOCK_LABELS = { wood: 'Wood', cloth: 'Cloth', gears: 'Gears', magic: 'Magic' };
    const costHtmlParts = costEntries.map(([k, qty]) =>
      esc(`${qty} ${STOCK_LABELS[k] || (k.slice(0, 1).toUpperCase() + k.slice(1))}`)
    );
    if (metalNeed > 0) {
      costHtmlParts.push(`<strong>${metalNeed} Metal</strong>`);
    }
    if (plasticNeed > 0) {
      costHtmlParts.push(`<strong>${plasticNeed} Plastics</strong>`);
    }
    const futureNotes = [];
    if (st.era < 3 && rawMetalCost > 0) {
      futureNotes.push(`(Era 3: +${rawMetalCost} Metal)`);
    }
    if (st.era < 4 && rawPlasticCost > 0) {
      futureNotes.push(`(Era 4: +${rawPlasticCost} Plastics)`);
    }
    const futureCostHtml =
      futureNotes.length > 0
        ? ` <span class="recipe-future-cost">${esc(futureNotes.join(' '))}</span>`
        : '';
    const costHtml = costHtmlParts.join(' + ') + futureCostHtml;

    const bonusParts = [`+${rec.gifts} Gift`];
    if (rec.beliefBonus > 0) {
      bonusParts.push(`+${rec.beliefBonus} Belief${recipeBeliefUsed >= 3 ? ' (cap)' : ''}`);
    }
    if (rec.beliefWarmth > 0) bonusParts.push(`+${Math.round(rec.beliefWarmth * 100)}% Warmth`);
    if (rec.cheerBonus > 0) bonusParts.push(`+${rec.cheerBonus}% Cheer`);
    if (rec.mallReduction > 0) bonusParts.push(`-${rec.mallReduction}% Mall`);
    const displayRecName = isToken ? 'Hearth Token' : rec.name;
    const tokenCounter = isToken ? ` (${tokensUsed}/4)` : '';
    const tokenMetaHtml = isToken
      ? ` <span class="recipe-future-cost">· ${tokensUsed} / 4 crafted this year</span>`
      : '';

    return `
      <div class="parchment-panel recipe-card">
        <div class="recipe-head">
          <span class="recipe-name">${esc(displayRecName)}${esc(tokenCounter)}</span>
          <button type="button" class="snes-btn snes-btn-sm ${canCraft ? 'snes-btn-pine' : ''}" data-craft-recipe="${esc(rec.id)}" ${canCraft ? '' : 'disabled'}>
            ${locked ? `AGE ${rec.era}` : tokenCapped ? '4/4' : 'CRAFT'}
          </button>
        </div>
        <div class="recipe-cost">${costHtml} → <strong>${esc(bonusParts.join(' · '))}</strong>${tokenMetaHtml}</div>
      </div>
    `;
  }).join('');

  const barterBtns = SUPPLY_TRADES.filter((t) => st.era >= (t.minEra || 1))
    .map((t) => {
      const avail =
        t.give.resource === 'food'
          ? Number(st.resources?.food) || 0
          : t.give.resource === 'wood'
            ? unifiedWood
            : t.give.resource === 'metal'
              ? Number(st.economy?.metal) || 0
              : Number(st.economy?.plastics) || 0;
      const canTrade = avail >= t.give.amount;
      return `
        <button type="button" class="snes-btn snes-btn-sm ${canTrade ? 'snes-btn-pine' : ''}" data-trade-id="${esc(t.id)}" ${canTrade ? '' : 'disabled'}>
          ${esc(t.label)}
        </button>
      `;
    })
    .join('');

  let toybenchHtml = '';
  if (st.year >= 2) {
    const doneThisYear = app.craftCompletedYear === st.year;
    const bonusPct = Math.round((doneThisYear ? app.craftPolishBonus : 0) * 100);
    toybenchHtml = `
      <button id="btn-open-toybench" type="button" class="snes-btn snes-btn-sm drawer-full-btn ${doneThisYear ? 'snes-btn-pine' : 'snes-btn-primary'}" ${doneThisYear ? 'disabled' : ''}>
        ${doneThisYear ? `HAND-FINISHED (+${bonusPct}%) ✓` : 'HAND-FINISH TOYS (SKILL)'}
      </button>
    `;
  }

  body.innerHTML = `
    <div class="craft-stock-panel wood-panel">
      <div class="craft-stock-title">CRAFT STOCK · RECIPE BELIEF: ${recipeBeliefUsed} / +3 THIS YEAR</div>
      <div class="stock-pill-bar">
        <span>WOOD <strong>${unifiedWood}</strong></span>
        <span>CLOTH <strong>${stock.cloth || 0}</strong></span>
        <span>GEARS <strong>${stock.gears || 0}</strong></span>
        <span>MAGIC <strong>${stock.magic || 0}</strong></span>
      </div>
    </div>
    <div class="parchment-panel recipe-card">
      <div class="drawer-subhead">SUPPLY BARTER</div>
      <div class="drawer-elf-chips">${barterBtns}</div>
    </div>
    <div class="recipe-list">${recipeCards}</div>
    ${toybenchHtml}
  `;

  body.querySelectorAll('[data-trade-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tid = btn.getAttribute('data-trade-id');
      playBarterClink();
      commitState(tradeResource(app.state, tid));
      setBark(`Supply Barter: "${app.state.lastNotice || 'Trade completed!'}"`);
      renderHub();
    });
  });

  body.querySelectorAll('[data-craft-recipe]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rid = btn.getAttribute('data-craft-recipe');
      playCoinClink();
      commitState(craftPresentRecipe(app.state, rid));
      setBark(`Toybench: "${app.state.lastNotice || 'Present crafted!'}"`);
      renderHub();
    });
  });

  const toybenchBtn = body.querySelector('#btn-open-toybench');
  if (toybenchBtn) {
    toybenchBtn.addEventListener('click', () => {
      unlockAudio();
      playClick();
      if (app.craftCompletedYear !== app.state.year) {
        toybenchCtrl.open();
      }
    });
  }
}

const DELIVERY_MODE_SUBLABELS = {
  solo: 'Max Magic · Slower',
  split: 'Faster · -Belief',
};

const SLEIGH_TUNE_SUBLABELS = {
  balanced: 'Normal Timing',
  swift: 'Hard Timing · +Speed',
  heavy: 'Easy Timing · +25% Cap',
};

function patchSleighRoutePanel(rightSlot, st) {
  const modeBtns = Object.values(DELIVERY_MODES)
    .map(
      (m) => `
      <button type="button"
        class="snes-btn strategy-btn ${st.preFlight.deliveryMode === m.id ? 'is-active' : ''}"
        data-delivery-mode="${esc(m.id)}">
        <span class="strategy-btn-title">${esc(m.id === 'solo' ? 'SOLO' : 'SPLIT')}</span>
        <span class="strategy-btn-sub">${esc(DELIVERY_MODE_SUBLABELS[m.id] || '')}</span>
      </button>`
    )
    .join('');

  const tuneBtns = Object.values(SLEIGH_TUNES)
    .map(
      (t) => `
      <button type="button"
        class="snes-btn strategy-btn ${st.preFlight.sleighTune === t.id ? 'is-active' : ''}"
        data-sleigh-tune="${esc(t.id)}">
        <span class="strategy-btn-title">${esc(t.id.toUpperCase())}</span>
        <span class="strategy-btn-sub">${esc(SLEIGH_TUNE_SUBLABELS[t.id] || '')}</span>
      </button>`
    )
    .join('');

  const activeMode = DELIVERY_MODES[st.preFlight.deliveryMode] || DELIVERY_MODES.solo;
  const activeTune = SLEIGH_TUNES[st.preFlight.sleighTune] || SLEIGH_TUNES.balanced;

  rightSlot.innerHTML = `
    <div class="parchment-panel preflight-panel" style="flex:1; justify-content:space-between;">
      <div class="panel-heading">SLEIGH &amp; ROUTE STRATEGY</div>
      ${
        st.year === 2
          ? '<div class="preflight-callout">YEAR 2 UNLOCK: Choose Solo vs. Split Squad &amp; Sleigh Runners!</div>'
          : ''
      }
      <div class="preflight-row">
        <span class="preflight-label">DELIVERY ROUTE:</span>
        <div class="preflight-btn-stack">${modeBtns}</div>
        <div>${esc(activeMode.desc)}</div>
      </div>
      <div class="preflight-row">
        <span class="preflight-label">SLEIGH RUNNERS:</span>
        <div class="preflight-btn-stack">${tuneBtns}</div>
        <div>${esc(activeTune.desc)}</div>
      </div>
      <div style="padding-top:8px; border-top:2px solid var(--npm-outline);">
        <strong>Reindeer Stamina:</strong> ${Math.round(st.reindeerStamina ?? 100)}%
      </div>
    </div>
  `;

  rightSlot.querySelectorAll('[data-delivery-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      const mode = btn.getAttribute('data-delivery-mode');
      commitState(setPreFlight(app.state, { deliveryMode: mode }));
      setBark(
        mode === 'solo'
          ? 'Santa: "Flying solo tonight — pure wonder!"'
          : 'Bram: "Split squad ready for extra rooftops!"'
      );
      renderHub();
    });
  });

  rightSlot.querySelectorAll('[data-sleigh-tune]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      const tune = btn.getAttribute('data-sleigh-tune');
      commitState(setPreFlight(app.state, { sleighTune: tune }));
      setBark(`Santa: "Runners set to ${tune.toUpperCase()}!"`);
      renderHub();
    });
  });

  applySleighFocus({ scroll: false });
}

const DELIVER_MODE_SUBS = {
  solo: 'Max Magic',
  split: 'Fast · -Belief',
};

const DELIVER_TUNE_SUBS = {
  balanced: 'Steady',
  swift: '+Speed · Wider',
  heavy: '+25% Cap',
};

function patchDeliverPanel(rightSlot, st) {
  const preflightUnlocked = Boolean(st.unlocks?.preflight);
  const unread = getUnreadLetterCount(st);
  const sack = getEffectiveSleighSack(st);
  const total = sack.totalGifts;
  const stored = sack.storedGifts;
  const crafted = sack.craftedGifts;

  let inlineSleighHtml = '';
  if (preflightUnlocked) {
    const modeBtns = Object.values(DELIVERY_MODES)
      .map(
        (m) => `
        <button type="button"
          class="snes-btn snes-btn-sm deliver-compact-btn ${st.preFlight.deliveryMode === m.id ? 'is-active' : ''}"
          data-delivery-mode="${esc(m.id)}">
          <span class="strategy-btn-title">${esc(m.id === 'solo' ? 'SOLO' : 'SPLIT')}</span>
          <span class="strategy-btn-sub">${esc(DELIVER_MODE_SUBS[m.id] || '')}</span>
        </button>`
      )
      .join('');
    const tuneBtns = Object.values(SLEIGH_TUNES)
      .map(
        (t) => `
        <button type="button"
          class="snes-btn snes-btn-sm deliver-compact-btn ${st.preFlight.sleighTune === t.id ? 'is-active' : ''}"
          data-sleigh-tune="${esc(t.id)}">
          <span class="strategy-btn-title">${esc(t.id.toUpperCase())}</span>
          <span class="strategy-btn-sub">${esc(DELIVER_TUNE_SUBS[t.id] || '')}</span>
        </button>`
      )
      .join('');
    inlineSleighHtml = `
      <div class="parchment-panel preflight-panel deliver-preflight-compact">
        <div class="deliver-mode-grid">${modeBtns}</div>
        <div class="deliver-tune-grid">${tuneBtns}</div>
      </div>
    `;
  }

  const warnText =
    st.unlocks?.desk && unread > 0
      ? `<span style="color:var(--npm-gold);">${unread} UNSTAMPED LETTER${unread > 1 ? 'S' : ''}</span>`
      : `<span>STAMINA: <strong>${Math.round(st.reindeerStamina ?? 100)}%</strong></span>`;

  const hasPendingWinterEvent =
    Array.isArray(st.annualEvent?.choices) &&
    st.annualEvent.choices.length >= 2 &&
    !st.annualEventChoiceId;
  const eventReminderHtml = hasPendingWinterEvent
    ? `<div class="deliver-event-reminder" role="status">
        <span><strong>${esc(st.annualEvent.name)}:</strong> Winter choice awaiting your decision.</span>
        <button id="btn-deliver-return-event" type="button" class="snes-btn snes-btn-sm">DECIDE AT HQ →</button>
      </div>`
    : '';

  rightSlot.innerHTML = `
    <div class="wood-panel deliver-stage-panel">
      <div>
        <div class="panel-heading deliver-panel-heading">CHRISTMAS EVE DEPARTURE</div>
        <div class="launch-summary">
          <span>SACK: <strong>${total} GIFTS</strong> (${stored} Stored + ${crafted} Crafted)</span>
          ${warnText}
        </div>
      </div>
      ${eventReminderHtml}
      ${inlineSleighHtml}
      <div class="launch-btn-stack">
        <button id="btn-launch-manual" class="wax-btn wax-btn-crimson" type="button">
          FLY &amp; DROP YOURSELF
          <span class="btn-sub">Skill bonus up to +20% · Misses cost Belief</span>
        </button>
        <button id="btn-launch-sim" class="wax-btn wax-btn-pine" type="button">
          AUTO-DELIVER (3s CREW RUN)
          <span class="btn-sub">Crew runs ~74%+ · Matches ticker</span>
        </button>
      </div>
    </div>
  `;

  const returnEventBtn = rightSlot.querySelector('#btn-deliver-return-event');
  if (returnEventBtn) {
    returnEventBtn.addEventListener('click', () => {
      playPageTurn();
      app.deliverFocus = 'launch';
      app.hqDrawerTab = 'room';
      const hqStep = getInteractiveSteps(app.state).some((s) => s.id === 'helpers')
        ? 'helpers'
        : 'workshop_helpers';
      setActiveHubStep(hqStep);
    });
    if (app.deliverFocus === 'return_event') {
      applyDeliverFocus();
    }
  } else {
    app.deliverFocus = 'launch';
  }

  if (preflightUnlocked) {
    rightSlot.querySelectorAll('[data-delivery-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        playClick();
        commitState(setPreFlight(app.state, { deliveryMode: btn.getAttribute('data-delivery-mode') }));
        renderHub();
      });
    });
    rightSlot.querySelectorAll('[data-sleigh-tune]').forEach((btn) => {
      btn.addEventListener('click', () => {
        playClick();
        commitState(setPreFlight(app.state, { sleighTune: btn.getAttribute('data-sleigh-tune') }));
        renderHub();
      });
    });
  }

  const unreadPenalty = unread * 5;
  const manualBtn = document.getElementById('btn-launch-manual');
  const simBtn = document.getElementById('btn-launch-sim');
  let pendingLaunchMode = null;

  function requestLaunch(mode) {
    if (st.unlocks?.desk && unread > 0 && pendingLaunchMode !== mode) {
      pendingLaunchMode = mode;
      playClick();
      const warnEl = rightSlot.querySelector('.launch-summary span:last-child');
      if (warnEl) {
        warnEl.innerHTML = `<strong style="color:var(--npm-crimson-bright);">${unread} ${unread === 1 ? 'sender is' : 'senders are'} still waiting. Launch anyway? (-${unreadPenalty} Belief)</strong>`;
      }
      if (mode === 'manual' && manualBtn) {
        manualBtn.innerHTML = `LAUNCH ANYWAY (-${unreadPenalty} BELIEF)<span class="btn-sub">Select again to fly with ${unread} unread</span>`;
      }
      if (mode === 'sim' && simBtn) {
        simBtn.innerHTML = `LAUNCH ANYWAY (-${unreadPenalty} BELIEF)<span class="btn-sub">Select again for auto-deliver</span>`;
      }
      setBark(`${unread} ${unread === 1 ? 'household is' : 'households are'} still waiting. Select again to launch anyway (-${unreadPenalty} Belief).`);
      return;
    }
    pendingLaunchMode = null;
    unlockAudio();
    playSleighBell();
    if (mode === 'manual') climaxCtrl.startManual();
    else climaxCtrl.startSimulate();
  }

  if (manualBtn) {
    manualBtn.classList.add('snes-focused');
    manualBtn.addEventListener('click', () => requestLaunch('manual'));
  }

  if (simBtn) {
    simBtn.addEventListener('click', () => requestLaunch('sim'));
  }
}

/* --- VIEW: LETTERS & JUDGE (CONTROL YOURSELF vs. SIMULATE / DELEGATE) --- */

function mountOrPatchDeskStage(st) {
  const letters = st.letters || [];
  if (letters.length === 0) {
    app.mountedHubLayout = null;
    liveDeskCanvas = null;
    hubMain.innerHTML = `
      <div class="parchment-panel" style="padding:18px;">
        <strong>No letters on Santa's Desk this winter.</strong> Select Next to prepare the sleigh.
      </div>
    `;
    return;
  }

  let active = letters.find((l) => l.instanceId === app.selectedLetterId);
  if (!active) {
    active = letters.find((l) => !l.verdict) || letters[0];
    app.selectedLetterId = active.instanceId;
  }

  if (
    app.mountedHubLayout !== 'desk_stage' ||
    !liveDeskCanvas ||
    !document.getElementById('desk-queue-slot')
  ) {
    hubMain.innerHTML = `
      <div class="desk-grid">
        <aside id="desk-queue-slot" class="wood-panel desk-queue"></aside>
        <div class="desk-stage">
          <div class="wood-frame desk-canvas-wrap">
            <canvas id="canvas-desk" width="920" height="460"></canvas>
          </div>
          <div id="desk-stamp-slot" class="wood-panel desk-stamp-bar"></div>
        </div>
      </div>
    `;
    liveDeskCanvas = document.getElementById('canvas-desk');
    liveHqCanvas = null;
    liveWorldMapCanvas = null;
    app.mountedHubLayout = 'desk_stage';
  }

  const unreadCount = getUnreadLetterCount(st);
  const queueHtml = letters
    .map((l) => {
      const isSelected = l.instanceId === active.instanceId;
      const badgeCls =
        l.verdict === 'nice' ? 'verdict-nice' : l.verdict === 'coal' ? 'verdict-coal' : 'verdict-pending';
      const badgeText = l.verdict ? l.verdict.toUpperCase() : 'UNREAD';
      return `
        <button type="button" class="snes-btn letter-tab ${isSelected ? 'is-active' : ''}" data-letter-id="${esc(l.instanceId)}">
          <span>${esc(l.sender.split('(')[0].trim())}</span>
          <span class="verdict-tag ${badgeCls}">${badgeText}</span>
        </button>
      `;
    })
    .join('');

  const queueSlot = document.getElementById('desk-queue-slot');
  const hasMailroom = (st.hq?.grid || []).some((row) =>
    row.some((c) => c && c.status === 'built' && (c.roomId === 'mailroom' || c.type === 'mailroom'))
  );
  const clerkAcc = hasMailroom ? 0.90 : 0.75;

  queueSlot.innerHTML = `
    <div class="panel-heading">WINTER MAILBAG (${letters.length})</div>
    ${queueHtml}
    <div class="desk-delegate-box">
      <div style="font-weight:700; color:var(--npm-gold);">Clerks (${Math.round(clerkAcc * 100)}% accuracy)</div>
      <button id="btn-delegate-letters" class="snes-btn snes-btn-pine snes-btn-sm" type="button" ${unreadCount === 0 ? 'disabled' : ''}>
        ${unreadCount > 0 ? `DELEGATE (${Math.round(clerkAcc * 100)}% ACC · ${unreadCount})` : 'ALL LETTERS STAMPED'}
      </button>
    </div>
  `;

  queueSlot.querySelectorAll('[data-letter-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextId = btn.getAttribute('data-letter-id');
      if (nextId !== app.selectedLetterId) {
        playParchmentFlip();
      } else {
        playClick();
      }
      if (app.stampAdvanceTimer) {
        clearTimeout(app.stampAdvanceTimer);
        app.stampAdvanceTimer = null;
      }
      app.selectedLetterId = nextId;
      app.stampAnim = null;
      renderHub();
    });
  });

  const delegateBtn = document.getElementById('btn-delegate-letters');
  if (delegateBtn && unreadCount > 0) {
    delegateBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (app.stampAdvanceTimer) {
        clearTimeout(app.stampAdvanceTimer);
        app.stampAdvanceTimer = null;
      }
      unlockAudio();
      playStamp(true);
      let nextSt = app.state;
      const unreadLetters = (nextSt?.letters || []).filter((l) => !l.verdict);
      let count = 0;
      let idx = 0;
      for (const l of unreadLetters) {
        // Fallible clerks: 75% accurate without Mailroom, 90% accurate with Mailroom (Fix 3)
        const honest = l.trueAlignment === 'naughty' ? 'coal' : 'nice';
        const clerkRng = mulberry32(((nextSt.seed || 1225) ^ ((nextSt.year || 1) * 1337) ^ (idx * 97 + 19)) >>> 0);
        const isCorrect = clerkRng() < clerkAcc;
        const clerkVerdict = isCorrect ? honest : (honest === 'nice' ? 'coal' : 'nice');
        nextSt = stampLetter(nextSt, l.instanceId || l.id, clerkVerdict);
        count += 1;
        idx += 1;
      }
      app.stampAnim = null;
      commitState(nextSt);
      setBark(`Marta: "Clerks sealed ${count} remaining letter${count === 1 ? '' : 's'} (~${Math.round(clerkAcc * 100)}% accuracy${hasMailroom ? ' · Mailroom boost' : ''})."`);
      renderHub();
    });
  }

  // Note: Duplicate `Clue:` line removed (ELF NOTE is already drawn diegetically on the parchment canvas!)
  const stampSlot = document.getElementById('desk-stamp-slot');
  stampSlot.innerHTML = `
    <div>
      <strong>${esc(active.sender)}</strong> · Demand: <strong>${active.giftDemand} Gift${active.giftDemand > 1 ? 's' : ''}</strong><br/>
      <span>CONTROL YOURSELF: Slam Wax Seal on Parchment</span>
    </div>
    <div class="desk-stamp-actions">
      <button id="btn-stamp-nice" class="wax-btn wax-btn-pine" type="button">
        <span class="wax-btn-title">STAMP NICE${formatStampKeycapHtml('nice')}</span>
        <span class="btn-sub">APPROVE GIFT</span>
      </button>
      <button id="btn-stamp-coal" class="wax-btn wax-btn-crimson" type="button">
        <span class="wax-btn-title">STAMP COAL${formatStampKeycapHtml('coal')}</span>
        <span class="btn-sub">DENY &amp; WARN</span>
      </button>
    </div>
  `;

  document.getElementById('btn-stamp-nice').addEventListener('click', () => stampActiveLetter('nice'));
  document.getElementById('btn-stamp-coal').addEventListener('click', () => stampActiveLetter('coal'));
}

function formatStampKeycapHtml(action) {
  const prompt = formatPrompt(action);
  return prompt ? ` <span class="keycap-hint">${esc(prompt)}</span>` : '';
}

function refreshDeskStampPrompts() {
  const niceTitle = document.querySelector('#btn-stamp-nice .wax-btn-title');
  if (niceTitle) {
    niceTitle.innerHTML = `STAMP NICE${formatStampKeycapHtml('nice')}`;
  }
  const coalTitle = document.querySelector('#btn-stamp-coal .wax-btn-title');
  if (coalTitle) {
    coalTitle.innerHTML = `STAMP COAL${formatStampKeycapHtml('coal')}`;
  }
}

function stampActiveLetter(verdict) {
  const st = app.state;
  if (!st || app.screen !== 'hub' || app.activeStepId !== 'letters') return;
  const letters = st.letters || [];
  if (letters.length === 0) return;

  const active =
    letters.find((l) => l.instanceId === app.selectedLetterId) ||
    letters.find((l) => !l.verdict) ||
    letters[0];
  if (!active) return;

  const isNice = verdict === 'nice';
  unlockAudio();
  playStamp(isNice);
  commitState(stampLetter(app.state, active.instanceId, verdict));
  const senderShort = active.sender.split('(')[0].trim().slice(0, 16);
  setBark(
    isNice
      ? `Santa: "NICE seal for ${senderShort}!"`
      : `Santa: "COAL seal for ${senderShort} — noted."`
  );

  const now = performance.now();
  app.stampAnim = {
    letterId: active.instanceId,
    decision: verdict,
    slamAt: now,
    hitStopUntil: now + 60,
    startTime: now + 60,
    progress: 0.05,
  };

  renderTopBar(hubTopbar, app.state, true);
  renderAlmanacBar(app.state);

  const stampedId = active.instanceId;
  if (app.stampAdvanceTimer) {
    clearTimeout(app.stampAdvanceTimer);
    app.stampAdvanceTimer = null;
  }
  app.stampAdvanceTimer = setTimeout(() => {
    app.stampAdvanceTimer = null;
    if (app.screen === 'hub' && app.activeStepId === 'letters' && app.selectedLetterId === stampedId) {
      const nextUnread = app.state.letters.find((l) => !l.verdict);
      if (nextUnread) {
        app.selectedLetterId = nextUnread.instanceId;
        app.stampAnim = null;
      }
      renderHub();
    }
  }, 440);
}

/* --- VIEW: WORLD MAP (AGE 3+ CARMEN SANDIEGO ROUTE & COUNTRY VIGNETTES) --- */

function mountOrPatchWorldMapStage(st) {
  const regions = st.regions || [];
  if (
    app.mountedHubLayout !== 'world_stage' ||
    !liveWorldMapCanvas ||
    !document.getElementById('world-regions-slot')
  ) {
    hubMain.innerHTML = `
      <div class="world-grid">
        <div class="world-left">
          <div class="wood-frame world-canvas-wrap">
            <canvas id="canvas-world-map" width="700" height="460"></canvas>
          </div>
          <div id="world-summary-slot" class="wood-panel world-summary-bar"></div>
        </div>
        <div id="world-regions-slot" class="world-regions-list"></div>
      </div>
    `;
    liveWorldMapCanvas = document.getElementById('canvas-world-map');
    liveHqCanvas = null;
    liveDeskCanvas = null;
    app.mountedHubLayout = 'world_stage';

    liveWorldMapCanvas.addEventListener('click', (e) => {
      if (!app.state || !Array.isArray(app.state.regions)) return;
      const rect = liveWorldMapCanvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
      const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
      let closest = null;
      let bestDist = 0.09;
      for (const reg of app.state.regions) {
        const d = Math.hypot(reg.x - nx, reg.y - ny);
        if (d < bestDist) {
          bestDist = d;
          closest = reg;
        }
      }
      if (closest) {
        playClick();
        commitState(selectFocusRegion(app.state, closest.id));
        setBark(`Navigator: "Priority sleigh lane locked on ${closest.name} (${closest.tradition})!"`);
        renderHub();
      }
    });
  }

  const focusReg = regions.find((r) => r.id === st.focusRegionId) || regions[0];
  const festivalUsed = Boolean(st.festivalUsedThisYear);
  const canFundFestival = !festivalUsed && st.resources.materials >= 10;
  const summarySlot = document.getElementById('world-summary-slot');
  summarySlot.innerHTML = `
    <span>PRIORITY: <strong style="color:var(--npm-gold);">${esc(focusReg?.name || 'None')}</strong>${
      st.era >= 4
        ? ` · MALL <strong style="color:${st.mallPressure >= 45 ? 'var(--npm-crimsonBright)' : 'var(--npm-gold)'};">${Math.round(st.mallPressure || 0)}%</strong>`
        : ''
    }</span>
    <button id="btn-fund-festival" type="button"
      class="snes-btn snes-btn-sm ${festivalUsed ? 'snes-btn-pine' : canFundFestival ? 'snes-btn-primary' : ''}"
      ${!canFundFestival ? 'disabled' : ''}>
      ${festivalUsed ? 'FESTIVAL FUNDED! ✓' : 'FUND WINTER FESTIVAL (10 WOOD)'}
    </button>
  `;

  const festivalBtn = document.getElementById('btn-fund-festival');
  if (festivalBtn && canFundFestival) {
    festivalBtn.addEventListener('click', () => {
      unlockAudio();
      commitState(fundWinterFestival(app.state));
      playEraFanfare(app.state?.era);
      setBark(`Festival: "${app.state.lastNotice || 'Winter Festival hosted!'}"`);
      renderHub();
    });
  }

  const regionsSlot = document.getElementById('world-regions-slot');
  regionsSlot.innerHTML = regions
    .map((r) => {
      const isFocus = r.id === st.focusRegionId;
      const mallHot = r.mallPressure >= 45;
      return `
        <article class="parchment-panel region-card ${isFocus ? 'is-priority' : ''}">
          <div class="region-head">
            <span class="region-name">${esc(r.name)}</span>
            <span class="region-tradition">${esc(r.tradition)}</span>
          </div>
          <div class="region-flavor">${esc(r.flavor)}</div>
          ${
            WORLD_REGION_PERK_PILLS[r.id] || r.focusBonusLabel
              ? `<div class="region-bonus region-perk-pill" title="${esc(r.focusBonusLabel || '')}">★ ${esc(WORLD_REGION_PERK_PILLS[r.id] || r.focusBonusLabel)}</div>`
              : ''
          }
          <div class="region-footer">
            <div class="region-metrics">
              <span>BELIEF ${Math.round(r.belief)}%</span>
              <span class="${mallHot ? 'mall-hot' : ''}">MALL ${Math.round(r.mallPressure)}%</span>
            </div>
            <button type="button"
              class="snes-btn snes-btn-sm ${isFocus ? 'snes-btn-pine' : 'snes-btn-primary'}"
              data-focus-region="${esc(r.id)}"
              ${isFocus ? 'disabled' : ''}>
              ${isFocus ? 'PRIORITY ROUTE' : 'SET PRIORITY REGION'}
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  regionsSlot.querySelectorAll('[data-focus-region]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rid = btn.getAttribute('data-focus-region');
      playClick();
      commitState(selectFocusRegion(app.state, rid));
      const pickedIdx = app.state.regions.findIndex((r) => r.id === rid);
      if (pickedIdx >= 0) app.worldFocusIndex = pickedIdx;
      const picked = app.state.regions.find((r) => r.id === rid);
      setBark(`Santa: "Setting priority visit to ${picked?.name || rid} (${picked?.tradition || ''})!"`);
      renderHub();
    });
  });

  applyWorldRegionFocus({ scroll: false });
}

/* --- VIEW: WORKSHOP UPGRADES (2x2 AGE 2-3 / 3x2 AGE 4+ SPLIT CARDS — ZERO SCROLL) --- */

function mountOrPatchUpgradesStage(st) {
  liveHqCanvas = null;
  liveDeskCanvas = null;
  liveWorldMapCanvas = null;
  app.mountedHubLayout = 'upgrades_stage';

  const visibleUpgrades = UPGRADES.filter((u) => (u.minEra || 2) <= st.era);
  const isEra4Grid = visibleUpgrades.length > 4;

  const cards = visibleUpgrades
    .map((u) => {
      const owned = st.upgrades.includes(u.id);
      const canAfford = st.resources.materials >= u.costMaterials;
      const isEra4Card = (u.minEra || 2) >= 4;
      return `
        <article class="split-card">
          <header class="split-card-header">
            <span>${esc(u.name)}${isEra4Card ? '<span class="era4-badge">AGE 4</span>' : ''}</span>
            <span>${u.costMaterials} WOOD</span>
          </header>
          <div class="split-card-cols">
            <div class="split-col split-col-boost">
              <span class="split-tag-boost">+ BOOST</span>
              <div>${esc(u.boostText)}</div>
            </div>
            <div class="split-col split-col-penalty">
              <span class="split-tag-penalty">- TRADE-OFF</span>
              <div>${esc(u.disadvantageText)}</div>
            </div>
          </div>
          <footer class="split-card-footer">
            <span class="upgrade-footer-status">${owned ? 'ACTIVE' : canAfford ? 'READY' : `NEED WOOD ${quickBarterBtnHtml(st)}`}</span>
            <button type="button"
              class="snes-btn snes-btn-sm ${owned ? 'snes-btn-pine' : canAfford ? 'snes-btn-primary' : ''}"
              data-buy-upgrade="${esc(u.id)}"
              ${owned || !canAfford ? 'disabled' : ''}>
              ${owned ? 'BUILT' : `BUILD (${u.costMaterials})`}
            </button>
          </footer>
        </article>
      `;
    })
    .join('');

  let toyLineBannerHtml = '';
  if (st.era >= 3) {
    const curTierNum = Math.max(1, Math.min(3, Math.floor(Number(st.toyTier) || 1)));
    const curTier = TOY_TIERS[curTierNum] || TOY_TIERS[1];
    const nextTier = curTierNum < 3 ? TOY_TIERS[curTierNum + 1] : null;
    const cost = nextTier ? nextTier.upgradeCostMaterials || 12 : 0;
    const canEvolve = Boolean(nextTier) && st.resources.materials >= cost;
    const tierPath = [1, 2, 3]
      .map((n) => (n === curTierNum ? `<strong>${esc(TOY_TIERS[n].name)}</strong>` : esc(TOY_TIERS[n].name)))
      .join(' → ');
    const bonusSummary = nextTier
      ? `Next: -${nextTier.mallCounterPerYear}%/yr Mall Pressure & +${Math.round((nextTier.magicMult - 1) * 100)}% Belief Warmth`
      : `Max tier: -${curTier.mallCounterPerYear}%/yr Mall Pressure & +${Math.round((curTier.magicMult - 1) * 100)}% Belief Warmth`;

    toyLineBannerHtml = `
      <div class="wood-panel toyline-banner">
        <div class="toyline-meta">
          <div class="toyline-title">TOY LINE TIER ${curTierNum}/3 — ${esc(bonusSummary)}</div>
          <div class="toyline-tiers">${tierPath}</div>
        </div>
        <button id="btn-evolve-toy-line" type="button"
          class="snes-btn snes-btn-sm ${!nextTier ? 'snes-btn-pine' : canEvolve ? 'snes-btn-primary' : ''}"
          ${!canEvolve ? 'disabled' : ''}>
          ${nextTier ? `EVOLVE TOY LINE (${cost} WOOD)` : 'HEIRLOOM MAX ✓'}
        </button>
      </div>
    `;
  }

  const walkoutBannerHtml = getGuildWalkoutBannerHtml(st);
  hubMain.innerHTML = `
    <div class="upgrades-stage-wrap">
      ${walkoutBannerHtml}
      ${toyLineBannerHtml}
      <div class="upgrades-grid ${isEra4Grid ? 'is-era4' : ''}">${cards}</div>
    </div>
  `;

  const evolveBtn = document.getElementById('btn-evolve-toy-line');
  if (evolveBtn && !evolveBtn.disabled) {
    evolveBtn.addEventListener('click', () => {
      unlockAudio();
      commitState(evolveToyLine(app.state));
      playEraFanfare(app.state?.era);
      setBark(`Workshop: "${app.state.lastNotice || 'Toy Line evolved!'}"`);
      renderHub();
    });
  }

  bindQuickBarterButtons(hubMain);

  hubMain.querySelectorAll('[data-buy-upgrade]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.getAttribute('data-buy-upgrade');
      commitState(buyUpgrade(app.state, uid));
      if (uid === 'toy_robots' && app.state.robotUnrest) {
        playGrumble();
      } else {
        playCoinClink();
      }
      const upg = UPGRADES.find((u) => u.id === uid);
      setBark(`Bram: "Built ${upg?.name || 'upgrade'}! Mind the trade-off, Santa."`);
      renderHub();
    });
  });

  applyUpgradeFocus({ scroll: false });
}

/* ============================================================================
 * 5. MODALS: TAB X-RAY LEDGER (EXACT G RATIO), SAVE SLOTS & OPTIONS
 * ========================================================================== */

function openXrayModal() {
  if (!app.state) return;
  app.xrayOpen = true;
  modalXray.classList.remove('hidden');
  renderXrayLedger(xrayBody, app.state, app.activePaletteKey);
}

function closeXrayModal() {
  app.xrayOpen = false;
  modalXray.classList.add('hidden');
}

btnCloseXray.addEventListener('click', () => {
  playClick();
  closeXrayModal();
});

/* ============================================================================
 * 6. UNIFIED SNES CONTROLLER + KEYBOARD INPUT LAYER
 * ========================================================================== */

const HQ_DRAWER_TABS = ['room', 'elves', 'toys'];

function clearSnesFocus(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  root.querySelectorAll('.snes-focused').forEach((el) => el.classList.remove('snes-focused'));
}

function getVisibleEnabledButtons(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll('button:not(:disabled)')).filter(
    (btn) => btn.offsetParent !== null
  );
}

function getHqDrawerFocusableButtons(rightSlot) {
  if (!rightSlot) return [];
  const drawerRoot = rightSlot.matches?.('.hq-drawer')
    ? rightSlot
    : rightSlot.closest?.('.hq-drawer') || rightSlot;
  return Array.from(
    drawerRoot.querySelectorAll(
      '[data-event-choice]:not(:disabled), #btn-emergency-drive:not(:disabled), .hq-drawer-body button:not(:disabled)'
    )
  ).filter((btn) => btn.offsetParent !== null);
}

function applyHqDrawerFocus({ scroll = true } = {}) {
  const rightSlot = document.getElementById('workshop-right-slot');
  if (!rightSlot) return null;
  clearSnesFocus(rightSlot);
  if (app.hqFocusMode !== 'drawer') return null;

  const btns = getHqDrawerFocusableButtons(rightSlot);
  if (btns.length === 0) {
    // Highlight active tab so player sees they are in drawer mode and can cycle [ROOM]/[ELVES]/[TOYS]
    const activeTabBtn = rightSlot.querySelector(`[data-hq-tab="${app.hqDrawerTab}"]`);
    if (activeTabBtn) activeTabBtn.classList.add('snes-focused');
    return null;
  }

  app.drawerFocusIndex = ((app.drawerFocusIndex % btns.length) + btns.length) % btns.length;
  const target = btns[app.drawerFocusIndex];
  target.classList.add('snes-focused');
  if (scroll && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  return target;
}

function applyDeliverFocus() {
  const returnEventBtn = document.getElementById('btn-deliver-return-event');
  const manualBtn = document.getElementById('btn-launch-manual');
  if (returnEventBtn) returnEventBtn.classList.remove('snes-focused');
  if (manualBtn) manualBtn.classList.remove('snes-focused');
  if (!returnEventBtn) {
    app.deliverFocus = 'launch';
    return manualBtn || null;
  }
  if (app.deliverFocus === 'return_event') {
    returnEventBtn.classList.add('snes-focused');
    return returnEventBtn;
  }
  if (manualBtn) manualBtn.classList.add('snes-focused');
  return manualBtn || null;
}

function applyWorldRegionFocus({ scroll = true } = {}) {
  const regionsSlot = document.getElementById('world-regions-slot');
  if (!regionsSlot) return null;
  clearSnesFocus(regionsSlot);
  const cards = Array.from(regionsSlot.querySelectorAll('.region-card'));
  if (cards.length === 0) return null;
  app.worldFocusIndex = ((app.worldFocusIndex % cards.length) + cards.length) % cards.length;
  const target = cards[app.worldFocusIndex];
  target.classList.add('snes-focused');
  if (scroll && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  return target;
}

function applyUpgradeFocus({ scroll = true } = {}) {
  if (!hubMain) return null;
  clearSnesFocus(hubMain);
  const btns = Array.from(hubMain.querySelectorAll('#btn-evolve-toy-line, [data-buy-upgrade]')).filter(
    (btn) => btn.offsetParent !== null
  );
  if (btns.length === 0) return null;
  app.upgradeFocusIndex = ((app.upgradeFocusIndex % btns.length) + btns.length) % btns.length;
  const target = btns[app.upgradeFocusIndex];
  target.classList.add('snes-focused');
  if (scroll && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  return target;
}

function applySleighFocus({ scroll = true } = {}) {
  const drawerTop = document.getElementById('hq-drawer-top');
  if (!drawerTop) return null;
  clearSnesFocus(drawerTop);
  const btns = getVisibleEnabledButtons(drawerTop);
  if (btns.length === 0) return null;
  app.sleighFocusIndex = ((app.sleighFocusIndex % btns.length) + btns.length) % btns.length;
  const target = btns[app.sleighFocusIndex];
  target.classList.add('snes-focused');
  if (scroll && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  return target;
}

function stepHubAlmanacStage(dir) {
  if (!app.state || app.screen !== 'hub') return false;
  const steps = getInteractiveSteps(app.state);
  const idx = steps.findIndex((s) => s.id === app.activeStepId);
  const nextIdx = idx + (dir > 0 ? 1 : -1);
  if (nextIdx < 0 || nextIdx >= steps.length) return false;
  playPageTurn();
  setActiveHubStep(steps[nextIdx].id);
  return true;
}

function handleSnesAction(action, meta) {
  const prevent = () => {
    if (meta?.event) {
      meta.event.preventDefault();
      meta.event.__npmConsumed = true;
    }
  };

  // 1. Title Screen
  if (app.screen === 'title') {
    if (action === 'confirm' || action === 'start') {
      prevent();
      handlePressStart();
    }
    return;
  }

  // 1b. Help modal open over Menu: allow Cancel / Help to close cleanly
  if (app.screen === 'menu' && app.helpOpen && (action === 'cancel' || action === 'help')) {
    prevent();
    playClick();
    closeHelpModal();
    return;
  }

  // 2. Main Menu (3 Visual Difficulty Cards + Continue Default Focus + Create Your Santa)
  if (app.screen === 'menu') {
    const tab = menuCtrl.getTab();
    if (tab === 'campaign') {
      if (action === 'left') {
        prevent();
        menuCtrl.moveDifficultySelection(-1);
      } else if (action === 'right') {
        prevent();
        menuCtrl.moveDifficultySelection(1);
      } else if (action === 'up') {
        prevent();
        menuCtrl.setCampaignFocusMode('cards');
      } else if (action === 'down') {
        prevent();
        menuCtrl.setCampaignFocusMode('continue');
      } else if (action === 'confirm' || action === 'start') {
        prevent();
        menuCtrl.confirmCampaignAction();
      }
    } else if (tab === 'create_santa') {
      if (action === 'cancel') {
        prevent();
        if (menuCtrl.cancelOverwriteChooser()) return;
        playClick();
        menuCtrl.setTab('campaign');
        menuCtrl.renderMenu();
      } else if (menuCtrl.isOverwriteChooserOpen()) {
        return;
      } else if (action === 'up') {
        prevent();
        menuCtrl.moveCreatorCursor(-1);
      } else if (action === 'down') {
        prevent();
        menuCtrl.moveCreatorCursor(1);
      } else if (action === 'left') {
        prevent();
        menuCtrl.adjustFocusedCreatorStat(-1);
      } else if (action === 'right') {
        prevent();
        menuCtrl.adjustFocusedCreatorStat(1);
      } else if (action === 'confirm' || action === 'start') {
        prevent();
        menuCtrl.confirmCreatorAction();
      }
    }
    return;
  }

  // 3. Global Cancel / Back closes open modals first (otherwise falls through to stage handlers!)
  if (app.milestoneOpen) {
    const hasChoices = Array.isArray(app.milestoneData?.choices) && app.milestoneData.choices.length >= 2;
    if (hasChoices && (action === 'left' || action === 'right')) {
      prevent();
      playClick();
      const pickRight = action === 'right';
      btnWeddingCozy?.classList.toggle('snes-focused', !pickRight);
      btnWeddingFeast?.classList.toggle('snes-focused', pickRight);
      return;
    }
    if (action === 'confirm' || action === 'start' || (!hasChoices && action === 'cancel')) {
      prevent();
      closeMilestoneModal();
    }
    return;
  }

  if (action === 'cancel') {
    if (toybenchCtrl.isOpen()) {
      prevent();
      toybenchCtrl.close(false);
      return;
    }
    if (app.helpOpen) {
      prevent();
      closeHelpModal();
      return;
    }
    if (app.xrayOpen) {
      prevent();
      closeXrayModal();
      return;
    }
    if (menuCtrl.isSaveModalOpen()) {
      prevent();
      menuCtrl.closeSaveModal();
      return;
    }
    if (menuCtrl.isOptionsModalOpen()) {
      prevent();
      menuCtrl.closeOptionsModal();
      return;
    }
  }

  // 3b. Toybench skill overlay confirm / forge strike (before X-Ray so gamepad [X] strikes)
  if (toybenchCtrl.isOpen()) {
    if (action === 'confirm' || action === 'xray') {
      prevent();
      toybenchCtrl.stamp();
    }
    return;
  }

  // 4. Select / X (TAB / Gamepad Select / X) toggles X-Ray Ledger
  if (
    (action === 'select' || action === 'xray') &&
    app.state &&
    (app.screen === 'hub' || app.screen === 'climax' || app.screen === 'debrief')
  ) {
    prevent();
    if (app.xrayOpen) {
      closeXrayModal();
    } else {
      openXrayModal();
    }
    return;
  }

  // 4b. Y / Help action: pushReindeer in Climax manual, toggle Help modal in Hub (or close Help)
  if (action === 'help') {
    if (app.screen === 'climax' && climaxCtrl.getMode() === 'manual' && !anyModalOpen()) {
      prevent();
      climaxCtrl.pushReindeer();
      return;
    }
    if (app.screen === 'hub' || app.helpOpen) {
      prevent();
      toggleHelpModal();
      return;
    }
  }

  if (anyModalOpen()) return;

  // 6. Climax manual chimney drop
  if (app.screen === 'climax' && climaxCtrl.getMode() === 'manual') {
    if (action === 'confirm') {
      prevent();
      climaxCtrl.dropGift();
    } else if (action === 'r') {
      prevent();
      climaxCtrl.pushReindeer();
    }
    return;
  }

  // 7. Dec 26 Chronicle debrief advance
  if (app.screen === 'debrief') {
    if (action === 'confirm' || action === 'start') {
      prevent();
      almanacCtrl.advanceToNextChristmas();
    }
    return;
  }

  // 8. Gameplay Hub
  if (app.screen === 'hub' && app.state) {
    // L / R (Q / E / Shoulder buttons) switch Advent Almanac stages
    if (action === 'l') {
      prevent();
      stepHubAlmanacStage(-1);
      return;
    }
    if (action === 'r') {
      prevent();
      stepHubAlmanacStage(1);
      return;
    }

    const stepId = app.activeStepId;

    // 8A. HQ Stage (workshop_helpers / helpers): Grid <-> Drawer two-level SNES navigation
    if (stepId === 'workshop_helpers' || stepId === 'helpers') {
      if (action === 'zoom_in') {
        prevent();
        setHqZoom(app.hqCamera.zoom + 0.16);
        return;
      }
      if (action === 'zoom_out') {
        prevent();
        setHqZoom(app.hqCamera.zoom - 0.16);
        return;
      }

      if (app.hqFocusMode === 'drawer') {
        if (action === 'cancel') {
          prevent();
          playClick();
          app.hqFocusMode = 'grid';
          clearSnesFocus(document.getElementById('workshop-right-slot'));
          return;
        }
        if (action === 'left' || action === 'right') {
          prevent();
          playClick();
          const curIdx = Math.max(0, HQ_DRAWER_TABS.indexOf(app.hqDrawerTab));
          const delta = action === 'right' ? 1 : -1;
          app.hqDrawerTab = HQ_DRAWER_TABS[(curIdx + delta + HQ_DRAWER_TABS.length) % HQ_DRAWER_TABS.length];
          app.drawerFocusIndex = 0;
          const drawerTop = document.getElementById('hq-drawer-top');
          if (drawerTop) patchHqContextDrawer(drawerTop, app.state);
          applyHqDrawerFocus({ scroll: true });
          return;
        }
        if (action === 'up' || action === 'down') {
          prevent();
          const rightSlot = document.getElementById('workshop-right-slot');
          const btns = getHqDrawerFocusableButtons(rightSlot);
          if (btns.length > 0) {
            playClick();
            const delta = action === 'down' ? 1 : -1;
            app.drawerFocusIndex = (app.drawerFocusIndex + delta + btns.length) % btns.length;
            applyHqDrawerFocus({ scroll: true });
          }
          return;
        }
        if (action === 'confirm') {
          prevent();
          const focusedBtn = applyHqDrawerFocus({ scroll: false });
          if (focusedBtn && !focusedBtn.disabled) {
            focusedBtn.click();
          } else {
            playGrumble();
          }
          return;
        }
        return;
      }

      // HQ 'grid' mode
      if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
        prevent();
        const dr = action === 'up' ? -1 : action === 'down' ? 1 : 0;
        const dc = action === 'left' ? -1 : action === 'right' ? 1 : 0;
        const nextRow = Math.max(0, Math.min(3, app.hqCursor.row + dr));
        const nextCol = Math.max(0, Math.min(4, app.hqCursor.col + dc));
        if (nextRow !== app.hqCursor.row || nextCol !== app.hqCursor.col) {
          playClick();
          selectHqCell(nextRow, nextCol, { focusDrawer: false });
        }
        return;
      }
      if (action === 'confirm') {
        prevent();
        playClick();
        app.hqFocusMode = 'drawer';
        app.drawerFocusIndex = 0;
        applyHqDrawerFocus({ scroll: true });
        return;
      }
      if (action === 'cancel') {
        prevent();
        stepHubAlmanacStage(-1);
        return;
      }
      return;
    }

    // 8B. Sleigh & Route Stage (Year 2)
    if (stepId === 'sleigh_route') {
      if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
        prevent();
        const drawerTop = document.getElementById('hq-drawer-top');
        const btns = getVisibleEnabledButtons(drawerTop);
        if (btns.length > 0) {
          playClick();
          const delta = action === 'down' || action === 'right' ? 1 : -1;
          app.sleighFocusIndex = (app.sleighFocusIndex + delta + btns.length) % btns.length;
          applySleighFocus({ scroll: true });
        }
        return;
      }
      if (action === 'confirm') {
        prevent();
        const focusedBtn = applySleighFocus({ scroll: false });
        if (focusedBtn && !focusedBtn.disabled) focusedBtn.click();
        return;
      }
      if (action === 'cancel') {
        prevent();
        stepHubAlmanacStage(-1);
        return;
      }
      return;
    }

    // 8C. Santa's Desk (Letters): A = Stamp NICE, B = Stamp COAL (if letters remain, else step back)
    if (stepId === 'letters') {
      const letters = app.state.letters || [];
      if ((action === 'up' || action === 'down') && letters.length > 0) {
        prevent();
        playParchmentFlip();
        const curIdx = Math.max(
          0,
          letters.findIndex((l) => l.instanceId === app.selectedLetterId)
        );
        const delta = action === 'down' ? 1 : -1;
        const nextLetter = letters[(curIdx + delta + letters.length) % letters.length];
        if (nextLetter) {
          app.selectedLetterId = nextLetter.instanceId;
          app.stampAnim = null;
          renderHub();
        }
        return;
      }
      if (action === 'confirm') {
        prevent();
        const unread = getUnreadLetterCount(app.state);
        if (unread > 0) {
          const active = letters.find((l) => l.instanceId === app.selectedLetterId);
          if (!active || active.verdict) {
            const firstUnread = letters.find((l) => !l.verdict);
            if (firstUnread) app.selectedLetterId = firstUnread.instanceId;
          }
          stampActiveLetter('nice');
        } else {
          stepHubAlmanacStage(1);
        }
        return;
      }
      if (action === 'cancel') {
        prevent();
        const unread = getUnreadLetterCount(app.state);
        if (unread > 0) {
          const active = letters.find((l) => l.instanceId === app.selectedLetterId);
          if (!active || active.verdict) {
            const firstUnread = letters.find((l) => !l.verdict);
            if (firstUnread) app.selectedLetterId = firstUnread.instanceId;
          }
          stampActiveLetter('coal');
        } else {
          stepHubAlmanacStage(-1);
        }
        return;
      }
      if (action === 'left' || action === 'right') {
        prevent();
        stepHubAlmanacStage(action === 'right' ? 1 : -1);
        return;
      }
      return;
    }

    // 8D. World Map: Up/Down cycles 5 regions, A selects priority region (or funds festival if already selected)
    if (stepId === 'world_map') {
      const regions = app.state.regions || [];
      if ((action === 'up' || action === 'down') && regions.length > 0) {
        prevent();
        playClick();
        const delta = action === 'down' ? 1 : -1;
        app.worldFocusIndex = (app.worldFocusIndex + delta + regions.length) % regions.length;
        applyWorldRegionFocus({ scroll: true });
        return;
      }
      if (action === 'confirm' && regions.length > 0) {
        prevent();
        const idx = ((app.worldFocusIndex % regions.length) + regions.length) % regions.length;
        const targetReg = regions[idx];
        if (!targetReg) return;

        if (targetReg.id !== app.state.focusRegionId) {
          playClick();
          commitState(selectFocusRegion(app.state, targetReg.id));
          setBark(`Santa: "Setting priority visit to ${targetReg.name} (${targetReg.tradition})!"`);
          renderHub();
        } else if (!app.state.festivalUsedThisYear && app.state.resources.materials >= 10) {
          unlockAudio();
          commitState(fundWinterFestival(app.state));
          playEraFanfare(app.state?.era);
          setBark(`Festival: "${app.state.lastNotice || 'Winter Festival hosted!'}"`);
          renderHub();
        } else {
          playGrumble();
          setBark(
            app.state.festivalUsedThisYear
              ? 'Festival: "Winter Festival already hosted this year!"'
              : 'Festival: "Need 10 WOOD to fund a Winter Festival."'
          );
        }
        return;
      }
      if (action === 'cancel') {
        prevent();
        stepHubAlmanacStage(-1);
        return;
      }
      if (action === 'left' || action === 'right') {
        prevent();
        stepHubAlmanacStage(action === 'right' ? 1 : -1);
        return;
      }
      return;
    }

    // 8E. Upgrades: D-Pad steps through visible upgrade/evolve buttons with .snes-focused, A clicks focused card
    if (stepId === 'upgrades') {
      if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
        prevent();
        const btns = Array.from(hubMain.querySelectorAll('#btn-evolve-toy-line, [data-buy-upgrade]')).filter(
          (btn) => btn.offsetParent !== null
        );
        if (btns.length > 0) {
          playClick();
          const hasEvolve = btns[0]?.id === 'btn-evolve-toy-line';
          const gridCols = hubMain.querySelector('.upgrades-grid.is-era4') ? 3 : 2;
          let idx = ((app.upgradeFocusIndex % btns.length) + btns.length) % btns.length;
          if (action === 'left') {
            idx = (idx - 1 + btns.length) % btns.length;
          } else if (action === 'right') {
            idx = (idx + 1) % btns.length;
          } else if (action === 'down') {
            if (hasEvolve && idx === 0) idx = Math.min(1, btns.length - 1);
            else idx = (idx + gridCols) % btns.length;
          } else if (action === 'up') {
            if (hasEvolve && idx > 0 && idx <= gridCols) idx = 0;
            else idx = (idx - gridCols + btns.length) % btns.length;
          }
          app.upgradeFocusIndex = idx;
          applyUpgradeFocus({ scroll: true });
        }
        return;
      }
      if (action === 'confirm') {
        prevent();
        const focusedBtn = applyUpgradeFocus({ scroll: false });
        if (focusedBtn && !focusedBtn.disabled) {
          focusedBtn.click();
        } else {
          playGrumble();
        }
        return;
      }
      if (action === 'cancel') {
        prevent();
        stepHubAlmanacStage(-1);
        return;
      }
      return;
    }

    // 8F. Deliver Stage: A launches FLY & DROP YOURSELF (or DECIDE AT HQ when focused), B steps back
    if (stepId === 'deliver') {
      const returnEventBtn = document.getElementById('btn-deliver-return-event');
      if (returnEventBtn && (action === 'up' || action === 'left')) {
        prevent();
        if (app.deliverFocus !== 'return_event') {
          playClick();
          app.deliverFocus = 'return_event';
        }
        applyDeliverFocus();
        return;
      }
      if (returnEventBtn && (action === 'down' || action === 'right')) {
        prevent();
        if (app.deliverFocus !== 'launch') {
          playClick();
          app.deliverFocus = 'launch';
        }
        applyDeliverFocus();
        return;
      }
      if (action === 'confirm' || action === 'start') {
        prevent();
        if (returnEventBtn && app.deliverFocus === 'return_event') {
          app.deliverFocus = 'launch';
          returnEventBtn.click();
          return;
        }
        unlockAudio();
        playSleighBell();
        climaxCtrl.startManual();
        return;
      }
      if (action === 'cancel') {
        prevent();
        app.deliverFocus = 'launch';
        stepHubAlmanacStage(-1);
        return;
      }
      return;
    }
  }
}

createSnesInput(handleSnesAction);
onInputDeviceChange(() => {
  const legendEl = hubFooter?.querySelector('.footer-snes-legend');
  if (legendEl) {
    legendEl.textContent = getHqFooterHintText();
  }
  if (app.helpOpen) {
    renderHelpControls();
  }
  if (app.screen === 'hub' && app.activeStepId === 'letters') {
    refreshDeskStampPrompts();
  }
  if (app.milestoneOpen && Array.isArray(app.milestoneData?.choices) && app.milestoneData.choices.length >= 2) {
    const [optA, optB] = app.milestoneData.choices;
    if (btnWeddingCozyLabel && optA?.label) {
      btnWeddingCozyLabel.textContent = choiceLabel(optA.label.replace(/\s*\[\d+\]$/, ''), 1);
    }
    if (btnWeddingFeastLabel && optB?.label) {
      btnWeddingFeastLabel.textContent = choiceLabel(optB.label.replace(/\s*\[\d+\]$/, ''), 2);
    }
  }
});

// Companion keyboard shortcuts for Space (Title / Toybench / Chimney Drop), Help [H], and Desk [N]/[C]
window.addEventListener('keydown', (e) => {
  if (e.__npmConsumed || e.defaultPrevented) return;
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
    return;
  }
  if (e.repeat && (e.code === 'Space' || e.code === 'Enter')) return;

  if ((e.code === 'KeyH' || e.key === '?') && !e.repeat) {
    e.preventDefault();
    toggleHelpModal();
    return;
  }

  if (app.screen === 'title' && e.code === 'Space') {
    e.preventDefault();
    handlePressStart();
    return;
  }

  if (app.milestoneOpen) {
    const hasChoices = Array.isArray(app.milestoneData?.choices) && app.milestoneData.choices.length >= 2;
    if (hasChoices && e.code === 'Digit1') {
      e.preventDefault();
      chooseMilestoneOption(app.milestoneData.choices[0].id);
      return;
    }
    if (hasChoices && e.code === 'Digit2') {
      e.preventDefault();
      chooseMilestoneOption(app.milestoneData.choices[1].id);
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      closeMilestoneModal();
      return;
    }
  }

  if (toybenchCtrl.isOpen() && e.code === 'Space') {
    e.preventDefault();
    toybenchCtrl.stamp();
    return;
  }

  if (app.screen === 'climax' && climaxCtrl.getMode() === 'manual' && !anyModalOpen()) {
    if (e.code === 'Space') {
      e.preventDefault();
      climaxCtrl.dropGift();
      return;
    }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyR') {
      if (!e.repeat) {
        e.preventDefault();
        climaxCtrl.pushReindeer();
      }
      return;
    }
  }

  if (anyModalOpen()) return;

  if (app.screen === 'hub' && app.activeStepId === 'letters') {
    if (e.code === 'KeyN') {
      e.preventDefault();
      stampActiveLetter('nice');
      return;
    }
    if (e.code === 'KeyC') {
      e.preventDefault();
      stampActiveLetter('coal');
    }
  }
});

/* ============================================================================
 * 7. MAIN ANIMATION LOOP (60FPS CANVAS RENDERING & CLIMAX CLOCK)
 * ========================================================================== */

function drawLiveCanvases(time) {
  const pal = app.activePaletteKey;

  if (app.screen === 'title' && canvasTitle) {
    const ctx = canvasTitle.getContext('2d');
    drawTitleScene(ctx, canvasTitle.width, canvasTitle.height, pal, app.titleTime);
    return;
  }

  if (app.screen === 'menu') {
    menuCtrl.drawMenuCanvases(time, pal);
    return;
  }

  if (app.screen === 'hub' && app.state) {
    const st = app.state;

    // Animated 96x96 Milestone Story Modal Portraits (Wedding & Generational Handoffs)
    if (app.milestoneOpen && app.milestoneData) {
      if (canvasMilestoneLeft) {
        const lCtx = canvasMilestoneLeft.getContext('2d');
        const lp = app.milestoneData.leftPortrait;
        drawCharacterPortrait(lCtx, canvasMilestoneLeft.width, pal, lp.profile, lp.isSanta, time);
      }
      if (canvasMilestoneRight) {
        const rCtx = canvasMilestoneRight.getContext('2d');
        const rp = app.milestoneData.rightPortrait;
        drawCharacterPortrait(rCtx, canvasMilestoneRight.width, pal, rp.profile, rp.isSanta, time);
      }
    }

    // Compact Hearth Arch Strip in top Almanac Bar
    if (liveHearthStripCanvas) {
      const hCtx = liveHearthStripCanvas.getContext('2d');
      const f = forecastHearthRange(st);
      const fMinPct = Math.max(0, Math.min(100, f.minRatio * 50));
      const fMaxPct = Math.max(fMinPct + 4, Math.min(100, f.maxRatio * 50));
      drawCompactHearthStrip(
        hCtx,
        { x: 0, y: 0, w: liveHearthStripCanvas.width, h: liveHearthStripCanvas.height },
        pal,
        st.belief,
        {
          min: fMinPct,
          max: fMaxPct,
          minRatio: f.minRatio,
          maxRatio: f.maxRatio,
          expectedLanded: f.expectedLanded,
          estimatedDemand: f.estimatedDemand,
        },
        time
      );
    }

    if (app.mountedHubLayout === 'workshop_stage') {
      if (liveHqCanvas) {
        const ctx = liveHqCanvas.getContext('2d');
        const adj = getHqAdjacencyBonuses(st);
        let hqShakeX = 0;
        let hqShakeY = 0;
        if (!isReducedMotion() && app.hqShake && app.hqShake.timer > 0) {
          const frac = app.hqShake.timer / (app.hqShake.duration || 0.18);
          const mag = (app.hqShake.amp || 5) * frac;
          hqShakeX = Math.round(Math.sin(time * 92) * mag);
          hqShakeY = Math.round(Math.cos(time * 76) * mag);
        }
        drawXcomHqCutaway(
          ctx,
          { x: 0, y: 0, w: liveHqCanvas.width, h: liveHqCanvas.height },
          pal,
          st,
          app.hqCamera,
          app.santaActor,
          app.hqCursor,
          app.hqHovered,
          adj,
          time,
          { shakeX: hqShakeX, shakeY: hqShakeY, particles: app.hqParticles, reducedMotion: isReducedMotion() }
        );
      }
      if (liveSantaCardCanvas && liveSantaCardCanvas.isConnected) {
        const sCtx = liveSantaCardCanvas.getContext('2d');
        drawCharacterPortrait(
          sCtx,
          liveSantaCardCanvas.width,
          pal,
          { era: st.era, generation: Number(st.santa?.generation || 1), santaSick: Boolean(st.santaSick) },
          true,
          time
        );
      }
      drawElfDrawerPortraits(time, pal);
    } else if (app.mountedHubLayout === 'world_stage' && liveWorldMapCanvas) {
      const ctx = liveWorldMapCanvas.getContext('2d');
      drawWorldMap(
        ctx,
        { x: 0, y: 0, w: liveWorldMapCanvas.width, h: liveWorldMapCanvas.height },
        pal,
        st.regions,
        st.focusRegionId,
        time,
        { era: st.era, reducedMotion: isReducedMotion() }
      );
    } else if (app.mountedHubLayout === 'desk_stage' && liveDeskCanvas) {
      const ctx = liveDeskCanvas.getContext('2d');
      const letter = (st.letters || []).find((l) => l.instanceId === app.selectedLetterId) || st.letters?.[0];
      if (letter) {
        let anim = null;
        if (app.stampAnim && app.stampAnim.letterId === letter.instanceId) {
          const now = performance.now();
          const shakeElapsedSec = Math.max(0, (now - (app.stampAnim.slamAt ?? app.stampAnim.startTime)) / 1000);
          if (now < app.stampAnim.hitStopUntil) {
            anim = { decision: app.stampAnim.decision, progress: 0.08, shakeElapsedSec, shakeDuration: 0.18 };
          } else {
            const prog = Math.min(1, (now - app.stampAnim.startTime) / 260);
            app.stampAnim.progress = prog;
            anim = { decision: app.stampAnim.decision, progress: prog, shakeElapsedSec, shakeDuration: 0.18 };
          }
        }
        drawDeskLetter(
          ctx,
          { x: 0, y: 0, w: liveDeskCanvas.width, h: liveDeskCanvas.height },
          pal,
          {
            id: letter.instanceId || letter.id,
            name: letter.sender,
            region: `${letter.family} House`,
            wish: `${letter.giftDemand} Gift${letter.giftDemand > 1 ? 's' : ''}`,
            text: letter.text,
            deed: letter.clue,
            decision: letter.verdict,
          },
          anim,
          { letterMemory: st.letterMemory, reducedMotion: isReducedMotion() }
        );
      }
    }
    return;
  }

  if (app.screen === 'climax') {
    climaxCtrl.draw(time);
    return;
  }

  if (app.screen === 'debrief') {
    almanacCtrl.draw(time);
  }
}

function tick(nowMs) {
  const dt = Math.min(0.1, Math.max(0, (nowMs - app.lastFrameMs) / 1000));
  app.lastFrameMs = nowMs;
  app.elapsedSec += dt;
  if (app.screen === 'title') {
    app.titleTime += dt;
  }

  if (app.screen === 'hub' && app.mountedHubLayout === 'workshop_stage') {
    stepSantaActor(dt);
    stepHqJuice(dt);
  }

  if (toybenchCtrl.isOpen()) {
    toybenchCtrl.step(dt, app.elapsedSec);
  }

  if (app.screen === 'climax' && !anyModalOpen()) {
    climaxCtrl.step(dt);
  }

  drawLiveCanvases(app.elapsedSec);
  requestAnimationFrame(tick);
}

// Cycle 2 (F3): Phone Portrait Rotate Banner dismiss handler
const rotateBannerEl = document.getElementById('rotate-banner');
const btnDismissRotate = document.getElementById('btn-dismiss-rotate');
if (rotateBannerEl && btnDismissRotate) {
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('npm_rotate_dismissed') === '1') {
      rotateBannerEl.classList.add('is-dismissed');
      document.body?.classList?.add('portrait-fluid');
      resizeStage();
    }
  } catch {
    // Ignore storage restrictions
  }
  btnDismissRotate.addEventListener('click', () => {
    playClick();
    rotateBannerEl.classList.add('is-dismissed');
    document.body?.classList?.add('portrait-fluid');
    resizeStage();
    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('npm_rotate_dismissed', '1');
    } catch {
      // Ignore storage restrictions
    }
  });
}

requestAnimationFrame(tick);
