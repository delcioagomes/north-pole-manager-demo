// North Pole Manager v2 — Main Menu, LocalStorage Save Slots & Options Controller
// Extracted from game.js (Sprint 13B). Includes Custom Seed input & live difficulty switching.

import {
  createInitialState,
  setDifficulty,
  serializeState,
  deserializeState,
} from '../sim/sim.js';

import {
  resolveDifficulty,
  ERAS,
  SANTA_STAT_KEYS,
  SANTA_STAT_LABELS,
  SANTA_STAT_META,
} from '../sim/data.js';

import {
  drawDifficultyCardArt,
  drawCharacterPortrait,
} from '../art/sprites.js';

import {
  unlockAudio,
  setMuted,
  isMuted,
  setVolume,
  getVolume,
  startMusic,
  stopMusic,
  setMusicEnabled,
  isMusicEnabled,
  playClick,
  playHearthPop,
  playSleighBell,
} from '../audio/sfx.js';

import {
  formatPrompt,
  getActiveInputDevice,
  onInputDeviceChange,
  registerInputInterceptor,
} from './input.js';

const SETTINGS_KEY = 'npm_v2_settings';
const DAWN_CLEARED_KEY = 'npm_v2_dawn_cleared';
const REDUCED_MOTION_KEY = 'npm_v2_reduced_motion';
export const SLOT_KEYS = ['npm_v2_slot_1', 'npm_v2_slot_2', 'npm_v2_slot_3'];
export const SLOT_META_KEY = 'npm_v2_slot_meta';

export const MENU_DIFFICULTY_CARDS = [
  {
    id: 'cozy',
    shortTitle: 'EASY COZY',
    title: 'Easy Cozy Experience',
    cue: 'Generous Wood & Calm Skies',
    blurb: 'Warm hearth, forgiving supplies, calm winter skies',
  },
  {
    id: 'classic',
    shortTitle: 'CHALLENGING',
    title: 'Challenging',
    cue: 'Balanced Trade-Offs',
    blurb: 'Tight food & gift balance, real trade-offs, brisk wind',
  },
  {
    id: 'nightmare',
    shortTitle: 'NIGHTMARE',
    title: 'Christmas Nightmare',
    cue: 'Harsh Storms & Strict Belief',
    blurb: 'Harsh winters, picky belief curve, gusty skies',
  },
];

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isDawnCleared() {
  try {
    return localStorage.getItem(DAWN_CLEARED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markDawnCleared() {
  try {
    localStorage.setItem(DAWN_CLEARED_KEY, '1');
  } catch {
    // Ignore storage quota errors
  }
}

export function isReducedMotionEnabled() {
  try {
    return localStorage.getItem(REDUCED_MOTION_KEY) === '1';
  } catch {
    return typeof document !== 'undefined'
      ? Boolean(document.body?.classList?.contains('reduced-motion'))
      : false;
  }
}

function syncReducedMotionClass(enabled) {
  if (typeof document !== 'undefined' && document.body?.classList) {
    document.body.classList.toggle('reduced-motion', Boolean(enabled));
  }
}

export function setReducedMotionEnabled(enabled) {
  const next = Boolean(enabled);
  try {
    localStorage.setItem(REDUCED_MOTION_KEY, next ? '1' : '0');
  } catch {
    // Ignore storage quota errors; class toggle below still applies for session
  }
  syncReducedMotionClass(next);
  return next;
}

export function formatRelativeSaveTime(savedAt, now = Date.now()) {
  const ts = Number(savedAt);
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const diffSec = Math.floor(Math.max(0, now - ts) / 1000);
  if (diffSec < 60) return 'Saved just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Saved ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Saved ${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `Saved ${diffDay}d ago`;
}

function getEraBadgeStyle(eraId) {
  const era = Math.max(1, Math.min(4, Number(eraId) || 1));
  if (era === 1) return 'background:var(--npm-crimson); color:var(--npm-parchment);';
  if (era === 2) return 'background:var(--npm-gold); color:var(--npm-outline);';
  if (era === 3) return 'background:var(--npm-pine); color:var(--npm-parchment);';
  return 'background:var(--npm-skyDeep); color:var(--npm-snow);';
}

function getBeliefBarColor(beliefPct) {
  if (beliefPct < 40) return 'var(--npm-skyMid)';
  if (beliefPct < 70) return 'var(--npm-ember)';
  return 'var(--npm-pineLight)';
}

function renderRichSaveMetaHtml(slotIndex, saved, { activeTag = '' } = {}) {
  const eraNum = Math.max(1, Math.min(4, Number(saved.era) || 1));
  const eraName = ERAS[eraNum]?.name || `Era ${eraNum}`;
  const diffLabel = resolveDifficulty(saved.difficulty).label;
  const heirName = saved.santa?.name || 'Original Santa';
  const beliefPct = Math.max(0, Math.min(100, Math.round(Number(saved.belief) || 0)));
  const beliefColor = getBeliefBarColor(beliefPct);
  const relTime = formatRelativeSaveTime(readSaveSlotMeta(slotIndex)?.savedAt);
  const timeHtml = relTime
    ? `<span style="font-size:14px; color:var(--npm-woodDark); opacity:0.88; white-space:nowrap;">${esc(relTime)}</span>`
    : '';

  return `
    <div class="save-slot-meta" style="flex:1; min-width:0; gap:6px;">
      <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px; justify-content:space-between;">
        <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px; min-width:0;">
          <strong style="font-size:15px;">SLOT ${slotIndex + 1}${esc(activeTag)} — YEAR ${saved.year}</strong>
          <span title="${esc(eraName)}" style="display:inline-flex; align-items:center; font-size:14px; font-weight:700; line-height:1.1; padding:2px 8px; border-radius:3px; border:2px solid var(--npm-outline); white-space:nowrap; ${getEraBadgeStyle(eraNum)}">Age ${eraNum}</span>
        </div>
        ${timeHtml}
      </div>
      <div style="display:flex; align-items:center; flex-wrap:wrap; gap:10px; justify-content:space-between;">
        <span style="font-size:14px; color:var(--npm-ink);">${esc(heirName)} · ${esc(diffLabel)}</span>
        <div style="display:inline-flex; align-items:center; gap:8px; white-space:nowrap;" aria-label="Belief ${beliefPct}%">
          <span style="font-size:14px; font-weight:700; color:var(--npm-ink);">BELIEF</span>
          <div style="width:96px; height:12px; background:var(--npm-woodDark); border:2px solid var(--npm-outline); border-radius:2px; overflow:hidden; flex-shrink:0;">
            <div style="width:${beliefPct}%; height:100%; background:${beliefColor};"></div>
          </div>
          <span style="font-size:14px; font-weight:700; color:var(--npm-ink); min-width:40px; text-align:right;">${beliefPct}%</span>
        </div>
      </div>
    </div>
  `;
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { difficulty: 'classic', volume: 0.45, muted: false, musicEnabled: true };
    const parsed = JSON.parse(raw);
    const diff = resolveDifficulty(parsed.difficulty);
    return {
      difficulty: diff.id,
      volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.45,
      muted: Boolean(parsed.muted),
      musicEnabled: parsed.musicEnabled !== undefined ? Boolean(parsed.musicEnabled) : true,
    };
  } catch {
    return { difficulty: 'classic', volume: 0.45, muted: false, musicEnabled: true };
  }
}

export function saveSettings(s) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Ignore storage quota errors
  }
}

function readSlotMetaMap() {
  try {
    const raw = localStorage.getItem(SLOT_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeSlotMetaMap(meta) {
  try {
    localStorage.setItem(SLOT_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

export function readSaveSlotMeta(slotIndex) {
  const meta = readSlotMetaMap();
  const entry = meta[String(slotIndex)];
  if (!entry || typeof entry !== 'object') return null;
  const savedAt = Number(entry.savedAt);
  if (!Number.isFinite(savedAt) || savedAt <= 0) return null;
  return { savedAt };
}

export function readSaveSlot(slotIndex) {
  try {
    const raw = localStorage.getItem(SLOT_KEYS[slotIndex]);
    if (!raw) return null;
    return deserializeState(raw);
  } catch {
    return null;
  }
}

export function writeSaveSlot(slotIndex, state) {
  try {
    localStorage.setItem(SLOT_KEYS[slotIndex], serializeState(state));
    const meta = readSlotMetaMap();
    meta[String(slotIndex)] = { savedAt: Date.now() };
    writeSlotMetaMap(meta);
    return true;
  } catch {
    return false;
  }
}

export function deleteSaveSlot(slotIndex) {
  try {
    localStorage.removeItem(SLOT_KEYS[slotIndex]);
    const meta = readSlotMetaMap();
    if (Object.prototype.hasOwnProperty.call(meta, String(slotIndex))) {
      delete meta[String(slotIndex)];
      writeSlotMetaMap(meta);
    }
  } catch {
    // Ignore
  }
}

export function findFirstEmptySaveSlot() {
  for (let i = 0; i < SLOT_KEYS.length; i++) {
    if (!readSaveSlot(i)) return i;
  }
  return -1;
}

export function parseCustomSeed(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^seed:\s*/i, '')
    .replace(/^#/, '')
    .trim();
  if (!cleaned) {
    return (Date.now() & 0xfffffff) || 1225;
  }
  if (/^\d+$/.test(cleaned)) {
    const num = Number.parseInt(cleaned, 10);
    return (Math.abs(num) & 0x7fffffff) || 1225;
  }
  let hash = 2166136261;
  for (let i = 0; i < cleaned.length; i++) {
    hash ^= cleaned.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) & 0x7fffffff) || 1225;
}

export function createMenuController({
  settings,
  menuContentEl,
  menuBtnCampaignEl,
  menuBtnContinueEl,
  menuBtnSavesEl,
  menuBtnOptionsEl,
  menuBtnHelpEl,
  menuBtnTitleEl,
  modalSaveEl,
  saveModalBodyEl,
  btnCloseSaveEl,
  modalOptionsEl,
  optionsModalBodyEl,
  btnCloseOptionsEl,
  getState,
  setState,
  getActiveSaveSlot,
  setActiveSaveSlot,
  isHubScreen,
  isHelpOpen,
  onStartState,
  onShowTitle,
  onOpenHelp,
  onSetBark,
  onRenderHub,
}) {
  let menuTab = 'campaign'; // 'campaign' | 'create_santa' | 'saves' | 'options'
  let campaignFocusMode = 'continue'; // 'continue' | 'cards'
  let overwriteChooserOpen = false;
  let overwriteChooserCursor = 0; // 0..2 = slots, 3 = CANCEL
  let savesCursorSlot = 0; // 0..2
  let savesCursorCol = 0; // 0 = LOAD, 1 = DELETE
  let saveModalCursorSlot = 0; // 0..2
  let optionsTabCursor = 0; // 0=diff, 1=vol, 2=mute, 3=music, 4=bell, 5=reduced_motion, 6=seed
  let optionsModalCursor = 0; // 0=diff, 1=vol, 2=mute, 3=music, 4=bell, 5=reduced_motion, 6=seed
  let pendingDeleteSlot = null;
  let pendingDeleteTimer = null;
  let pendingOverwriteSlot = null;
  let pendingOverwriteTimer = null;
  let skipDawnStart = false;
  let customSeedInput = '';
  let saveModalOpen = false;
  let optionsModalOpen = false;
  let diffCanvases = new Map();
  let santaCreatorCanvas = null;

  const menuScreenEl = menuContentEl?.closest('#screen-menu') || null;
  const VOLUME_STEP = 0.05;
  const OPTIONS_ROW_COUNT = 7;

  function isMenuScreenVisible() {
    if (!menuScreenEl) return true;
    return !menuScreenEl.classList.contains('hidden');
  }

  function clearPendingDelete() {
    if (pendingDeleteTimer) {
      clearTimeout(pendingDeleteTimer);
      pendingDeleteTimer = null;
    }
    pendingDeleteSlot = null;
  }

  function clearPendingOverwrite() {
    if (pendingOverwriteTimer) {
      clearTimeout(pendingOverwriteTimer);
      pendingOverwriteTimer = null;
    }
    pendingOverwriteSlot = null;
  }

  function findContinueSlot() {
    const active = typeof getActiveSaveSlot === 'function' ? getActiveSaveSlot() : null;
    const meta = readSlotMetaMap();
    const occupied = [];
    for (let i = 0; i < SLOT_KEYS.length; i++) {
      const saved = readSaveSlot(i);
      if (!saved) continue;
      const rawTs = Number(meta[String(i)]?.savedAt);
      const savedAt = Number.isFinite(rawTs) && rawTs > 0 ? rawTs : 0;
      occupied.push({ idx: i, state: saved, savedAt });
    }
    if (occupied.length === 0) return null;

    // Prefer the slot with the most recent savedAt metadata timestamp
    const withTimestamp = occupied.filter((entry) => entry.savedAt > 0);
    if (withTimestamp.length > 0) {
      withTimestamp.sort((a, b) => {
        if (b.savedAt !== a.savedAt) return b.savedAt - a.savedAt;
        if (a.idx === active) return -1;
        if (b.idx === active) return 1;
        return a.idx - b.idx;
      });
      return { idx: withTimestamp[0].idx, state: withTimestamp[0].state };
    }

    // Legacy fallback when no slot metadata exists yet
    if (Number.isInteger(active) && active >= 0 && active < SLOT_KEYS.length) {
      const activeEntry = occupied.find((entry) => entry.idx === active);
      if (activeEntry) return { idx: activeEntry.idx, state: activeEntry.state };
    }
    return { idx: occupied[0].idx, state: occupied[0].state };
  }

  function getCampaignHintText(shouldFocusContinue) {
    return shouldFocusContinue
      ? `${formatPrompt('confirm')} CONTINUE SAVE · ${formatPrompt('nav_h')} NEW CAMPAIGN`
      : `${formatPrompt('nav_h')} SELECT · ${formatPrompt('confirm')} START`;
  }

  function getCreatorHintText() {
    return `${formatPrompt('nav')} STAT · ${formatPrompt('nav_h')} +/- · ${formatPrompt('confirm')} LIGHT HEARTH · ${formatPrompt('cancel')} BACK`;
  }

  function getOverwriteHintText() {
    return `${formatPrompt('nav_h')} SELECT SLOT · ${formatPrompt('confirm')} OVERWRITE · ${formatPrompt('cancel')} CANCEL`;
  }

  function getSavesHintText() {
    return `${formatPrompt('nav')} SLOT · ${formatPrompt('nav_h')} LOAD/DEL · ${formatPrompt('confirm')} SELECT · ${formatPrompt('cancel')} BACK`;
  }

  function getSaveModalHintText() {
    return `${formatPrompt('nav')} SLOT · ${formatPrompt('confirm')} SAVE · ${formatPrompt('cancel')} CLOSE`;
  }

  function getMenuOptionsHintText() {
    return `${formatPrompt('nav')} ROW · ${formatPrompt('nav_h')} ADJUST · ${formatPrompt('confirm')} TOGGLE · ${formatPrompt('cancel')} BACK`;
  }

  function getOptionsModalHintText() {
    return `${formatPrompt('nav')} ROW · ${formatPrompt('nav_h')} ADJUST · ${formatPrompt('confirm')} TOGGLE · ${formatPrompt('cancel')} CLOSE`;
  }

  function isCoarseOnlyDevice() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches;
  }

  let lastPromptMode = isCoarseOnlyDevice() ? 'touch' : 'keyboard';

  function isTouchPromptMode() {
    return getActiveInputDevice() !== 'gamepad' && lastPromptMode === 'touch';
  }

  function formatPromptPair(a, b) {
    const left = formatPrompt(a).replace(/^\[|\]$/g, '');
    const right = formatPrompt(b).replace(/^\[|\]$/g, '');
    return `[${left} / ${right}]`;
  }

  function setButtonPromptLabel(el, baseLabel, suffix) {
    if (!el) return;
    const nextText = suffix ? `${baseLabel} ${suffix}` : baseLabel;
    const hasSubEl = Boolean(el.querySelector && el.querySelector('.btn-sub'));
    if (hasSubEl && el.firstChild && el.firstChild.nodeType === 3) {
      el.firstChild.nodeValue = `${nextText} `;
    } else if (hasSubEl) {
      el.insertBefore(document.createTextNode(`${nextText} `), el.firstChild);
    } else {
      el.textContent = nextText;
    }
  }

  function syncModalCloseLabels() {
    const touchMode = isTouchPromptMode();
    const cancelSuffix = touchMode ? '' : formatPrompt('cancel');
    setButtonPromptLabel(btnCloseSaveEl, 'CLOSE', cancelSuffix);
    setButtonPromptLabel(btnCloseOptionsEl, 'CLOSE', cancelSuffix);

    if (typeof document === 'undefined') return;
    const staticPrompts = [
      ['[data-prompt="help"]', 'HOW TO PLAY', () => (touchMode ? '' : formatPrompt('help'))],
      ['[data-prompt="drop"]', 'DROP GIFT', () => (touchMode ? '' : formatPrompt('drop'))],
      ['[data-prompt="push"]', 'PUSH REINDEER', () => (touchMode ? '' : formatPrompt('push'))],
      ['[data-prompt="xray-close"]', 'CLOSE', () => (touchMode ? '' : formatPromptPair('xray', 'cancel'))],
      ['[data-prompt="options-close"]', 'CLOSE', () => cancelSuffix],
      ['[data-prompt="toybench-close"]', 'AUTO-CRAFT', () => cancelSuffix],
      ['[data-prompt="forge"]', 'STRIKE FORGE', () => (touchMode ? '' : formatPrompt('forge'))],
      ['[data-prompt="help-close"]', 'CLOSE', () => cancelSuffix],
      ['[data-prompt="milestone-continue"]', 'CELEBRATE & CONTINUE', () => (touchMode ? '' : formatPrompt('confirm'))],
    ];
    for (const [selector, baseLabel, getSuffix] of staticPrompts) {
      const el = document.querySelector(selector);
      if (el) setButtonPromptLabel(el, baseLabel, getSuffix());
    }
  }

  function syncDevicePrompts() {
    syncModalCloseLabels();
    const campaignHintEl = menuContentEl.querySelector('#menu-campaign-hint');
    if (campaignHintEl) {
      const cont = findContinueSlot();
      const shouldFocusContinue = menuTab === 'campaign' && Boolean(cont) && campaignFocusMode === 'continue';
      campaignHintEl.textContent = getCampaignHintText(shouldFocusContinue);
    }
    const creatorHintEl = menuContentEl.querySelector('#menu-creator-hint');
    if (creatorHintEl) creatorHintEl.textContent = getCreatorHintText();
    const overwriteHintEl = menuContentEl.querySelector('#menu-overwrite-hint');
    if (overwriteHintEl) overwriteHintEl.textContent = getOverwriteHintText();
    const savesHintEl = menuContentEl.querySelector('#menu-saves-hint');
    if (savesHintEl) savesHintEl.textContent = getSavesHintText();
    const optionsHintEl = menuContentEl.querySelector('#menu-options-hint');
    if (optionsHintEl) optionsHintEl.textContent = getMenuOptionsHintText();
    const saveModalHintEl = saveModalBodyEl?.querySelector('#save-modal-hint');
    if (saveModalHintEl) saveModalHintEl.textContent = getSaveModalHintText();
    const optionsModalHintEl = optionsModalBodyEl?.querySelector('#options-modal-hint');
    if (optionsModalHintEl) optionsModalHintEl.textContent = getOptionsModalHintText();
  }

  function syncContinueFocusUI() {
    const cont = findContinueSlot();
    const shouldFocusContinue = menuTab === 'campaign' && Boolean(cont) && campaignFocusMode === 'continue';
    menuBtnContinueEl.classList.toggle('snes-focused', shouldFocusContinue);
    const hintEl = menuContentEl.querySelector('#menu-campaign-hint');
    if (hintEl) {
      hintEl.textContent = getCampaignHintText(shouldFocusContinue);
    }
  }

  function continueLatestSave() {
    const cont = findContinueSlot();
    if (!cont) return false;
    unlockAudio();
    if (isMusicEnabled()) startMusic();
    playSleighBell();
    if (cont.state.era >= 2) markDawnCleared();
    if (typeof setActiveSaveSlot === 'function') setActiveSaveSlot(cont.idx);
    onStartState(cont.state, `Santa: "Welcome back to Year ${cont.state.year}!"`, cont.idx);
    return true;
  }

  const SANTA_CREATOR_BASE = 6;
  const SANTA_CREATOR_BONUS_POOL = 6;
  const SANTA_CREATOR_SHORT_DESC = {
    smarts: 'Craft & R&D · +4% Craft / pt',
    athletics: 'Sleigh & Speed · +4% Speed / pt',
    charm: 'Belief & Cheer · +0.5 Belief / pt',
    endurance: 'Stamina & Hunger · -6% Fatigue / pt',
  };
  let creatorSantaName = 'Original Santa';
  let creatorStats = { smarts: 6, athletics: 6, charm: 6, endurance: 6 };
  let creatorCursorIndex = 0; // 0..3 = stats, 4 = LIGHT THE HEARTH

  function getCreatorPointsLeft() {
    const spent = SANTA_STAT_KEYS.reduce(
      (sum, k) => sum + Math.max(0, (creatorStats[k] || SANTA_CREATOR_BASE) - SANTA_CREATOR_BASE),
      0
    );
    return Math.max(0, SANTA_CREATOR_BONUS_POOL - spent);
  }

  function resetCreatorStats() {
    creatorStats = {
      smarts: SANTA_CREATOR_BASE,
      athletics: SANTA_CREATOR_BASE,
      charm: SANTA_CREATOR_BASE,
      endurance: SANTA_CREATOR_BASE,
    };
    creatorCursorIndex = 0;
  }

  function autoDistributeCreatorStats() {
    const order = ['smarts', 'athletics', 'charm', 'endurance'];
    let guard = 0;
    while (getCreatorPointsLeft() > 0 && guard < 40) {
      let spent = false;
      for (const k of order) {
        if (getCreatorPointsLeft() > 0 && creatorStats[k] < 10) {
          creatorStats[k] += 1;
          spent = true;
        }
      }
      if (!spent) break;
      guard += 1;
    }
  }

  function openSantaCreator() {
    playClick();
    creatorSantaName = 'Original Santa';
    resetCreatorStats();
    overwriteChooserOpen = false;
    menuTab = 'create_santa';
    renderMenu();
  }

  function adjustCreatorStat(statKey, delta) {
    if (!SANTA_STAT_KEYS.includes(statKey)) return false;
    const cur = creatorStats[statKey] || SANTA_CREATOR_BASE;
    if (delta > 0) {
      if (getCreatorPointsLeft() <= 0 || cur >= 10) return false;
      creatorStats[statKey] = cur + 1;
    } else if (delta < 0) {
      if (cur <= SANTA_CREATOR_BASE) return false;
      creatorStats[statKey] = cur - 1;
    } else {
      return false;
    }
    playClick();
    syncSantaCreatorUI();
    return true;
  }

  function moveCreatorCursor(dir) {
    if (menuTab !== 'create_santa') return false;
    const total = SANTA_STAT_KEYS.length + 1; // 4 stats + launch button
    creatorCursorIndex = (creatorCursorIndex + (dir > 0 ? 1 : -1) + total) % total;
    playClick();
    syncSantaCreatorUI();
    return true;
  }

  function adjustFocusedCreatorStat(delta) {
    if (menuTab !== 'create_santa') return false;
    if (creatorCursorIndex >= 0 && creatorCursorIndex < SANTA_STAT_KEYS.length) {
      return adjustCreatorStat(SANTA_STAT_KEYS[creatorCursorIndex], delta);
    }
    return false;
  }

  function confirmCreatorAction() {
    if (menuTab !== 'create_santa') return false;
    if (overwriteChooserOpen) return false;
    launchSelectedCampaign();
    return true;
  }

  function syncSantaCreatorUI() {
    const ptsLeft = getCreatorPointsLeft();
    const ptsEl = menuContentEl.querySelector('#creator-points-left');
    if (ptsEl) ptsEl.textContent = String(ptsLeft);

    SANTA_STAT_KEYS.forEach((key, idx) => {
      const val = creatorStats[key];
      const row = menuContentEl.querySelector(`[data-creator-row="${key}"]`);
      if (row) row.classList.toggle('snes-focused', creatorCursorIndex === idx);
      const valEl = menuContentEl.querySelector(`[data-creator-val="${key}"]`);
      if (valEl) valEl.textContent = String(val);
      const minusBtn = menuContentEl.querySelector(`[data-creator-minus="${key}"]`);
      if (minusBtn) minusBtn.disabled = val <= SANTA_CREATOR_BASE;
      const plusBtn = menuContentEl.querySelector(`[data-creator-plus="${key}"]`);
      if (plusBtn) plusBtn.disabled = ptsLeft <= 0 || val >= 10;
    });

    const launchBtn = menuContentEl.querySelector('#btn-light-hearth');
    if (launchBtn) {
      launchBtn.classList.toggle('snes-focused', creatorCursorIndex === SANTA_STAT_KEYS.length);
    }
  }

  function launchSelectedCampaign(forcedSlotIndex = null) {
    let targetSlot = forcedSlotIndex;
    if (targetSlot === null || targetSlot === undefined) {
      const emptyIdx = findFirstEmptySaveSlot();
      if (emptyIdx === -1) {
        playClick();
        overwriteChooserOpen = true;
        overwriteChooserCursor = 0;
        renderMenuSantaCreator();
        return;
      }
      targetSlot = emptyIdx;
    }

    overwriteChooserOpen = false;
    const dawnCleared = isDawnCleared();
    const useFastStart = dawnCleared && skipDawnStart;
    unlockAudio();
    if (isMusicEnabled()) startMusic();
    playHearthPop();
    const seed = parseCustomSeed(customSeedInput);
    const chosenName = String(creatorSantaName || '').trim().slice(0, 22) || 'Original Santa';
    const nextState = createInitialState(settings.difficulty, seed, {
      startEra2: useFastStart,
      santaName: chosenName,
      santaStats: { ...creatorStats },
      santaStatPoints: getCreatorPointsLeft(),
    });
    if (typeof setActiveSaveSlot === 'function') setActiveSaveSlot(targetSlot);
    writeSaveSlot(targetSlot, nextState);
    const bark = useFastStart
      ? 'Age 2 Ready: Letters, Upgrades & Wooden Toys open!'
      : 'Build a Workshop, then a Dormitory. Keep Wood for toys.';
    onStartState(nextState, bark, targetSlot);
  }

  function syncDifficultySelectionUI() {
    const selectedCard =
      MENU_DIFFICULTY_CARDS.find((c) => c.id === settings.difficulty) || MENU_DIFFICULTY_CARDS[1];
    menuContentEl.querySelectorAll('.diff-visual-card').forEach((btn) => {
      const id = btn.getAttribute('data-diff');
      btn.classList.toggle('is-selected', id === settings.difficulty);
    });
    const labelEl = menuContentEl.querySelector('#menu-selected-diff-label');
    if (labelEl) {
      labelEl.textContent = selectedCard.shortTitle;
    }
  }

  function moveDifficultySelection(dir) {
    if (menuTab !== 'campaign') return false;
    campaignFocusMode = 'cards';
    const idx = MENU_DIFFICULTY_CARDS.findIndex((c) => c.id === settings.difficulty);
    const cur = idx >= 0 ? idx : 1;
    const nextIdx = (cur + (dir > 0 ? 1 : -1) + MENU_DIFFICULTY_CARDS.length) % MENU_DIFFICULTY_CARDS.length;
    settings.difficulty = MENU_DIFFICULTY_CARDS[nextIdx].id;
    saveSettings(settings);
    playClick();
    syncDifficultySelectionUI();
    syncContinueFocusUI();
    return true;
  }

  function confirmCampaignAction() {
    if (menuTab !== 'campaign') return false;
    if (campaignFocusMode === 'continue' && findContinueSlot()) {
      return continueLatestSave();
    }
    openSantaCreator();
    return true;
  }

  function setCampaignFocusMode(mode) {
    if (menuTab !== 'campaign') return false;
    if (mode === 'continue' && !findContinueSlot()) return false;
    if (campaignFocusMode === mode) return false;
    campaignFocusMode = mode;
    playClick();
    syncContinueFocusUI();
    return true;
  }

  function drawMenuCanvases(time, pal) {
    if (menuTab === 'create_santa' && santaCreatorCanvas && santaCreatorCanvas.isConnected) {
      const ctx = santaCreatorCanvas.getContext('2d');
      const dawnCleared = isDawnCleared();
      const useFastStart = dawnCleared && skipDawnStart;
      drawCharacterPortrait(
        ctx,
        santaCreatorCanvas.width,
        pal,
        { era: useFastStart ? 2 : 1 },
        true,
        time
      );
      return;
    }
    if (menuTab !== 'campaign' || diffCanvases.size === 0) return;
    for (const [diffId, canvas] of diffCanvases.entries()) {
      if (!canvas || !canvas.isConnected) continue;
      const ctx = canvas.getContext('2d');
      drawDifficultyCardArt(
        ctx,
        canvas.width,
        canvas.height,
        pal,
        diffId,
        settings.difficulty === diffId,
        time
      );
    }
  }

  function renderAudioControlsSection(container, onUpdate, options = {}) {
    const volPct = Math.round(getVolume() * 100);
    const muted = isMuted();
    const musicOn = isMusicEnabled();
    const reducedMotion = isReducedMotionEnabled();
    const reducedMotionId = options.reducedMotionId || 'btn-toggle-reduced-motion';
    const getCursor = typeof options.getCursor === 'function' ? options.getCursor : () => -1;
    const setCursor = typeof options.setCursor === 'function' ? options.setCursor : () => {};
    const focused = getCursor();

    container.innerHTML = `
      <div class="audio-controls-box">
        <label class="${focused === 1 ? 'snes-focused' : ''}" data-opt-row="1" for="opt-volume" style="display:flex; align-items:center; gap:8px; padding:4px 6px; border-radius:4px;">
          <strong>SFX VOLUME: <span id="opt-vol-val">${volPct}%</span></strong>
          <input id="opt-volume" type="range" min="0" max="100" value="${volPct}" />
        </label>
        <button id="opt-mute" data-opt-row="2" type="button" class="snes-btn snes-btn-sm ${muted ? 'snes-btn-primary' : 'snes-btn-pine'} ${focused === 2 ? 'snes-focused' : ''}">
          ${muted ? 'AUDIO: MUTED' : 'AUDIO: ON'}
        </button>
        <button id="opt-music" data-opt-row="3" type="button" class="snes-btn snes-btn-sm ${musicOn ? 'snes-btn-pine' : 'snes-btn-muted'} ${focused === 3 ? 'snes-focused' : ''}">
          ${musicOn ? 'MUSIC: ON' : 'MUSIC: OFF'}
        </button>
        <button id="opt-test-sfx" data-opt-row="4" type="button" class="snes-btn snes-btn-sm ${focused === 4 ? 'snes-focused' : ''}">TEST BELL</button>
        <button id="${esc(reducedMotionId)}" data-toggle-reduced-motion="1" data-opt-row="5" type="button" aria-pressed="${reducedMotion ? 'true' : 'false'}" class="snes-btn snes-btn-sm ${reducedMotion ? 'snes-btn-primary' : 'snes-btn-pine'} ${focused === 5 ? 'snes-focused' : ''}">
          ${reducedMotion ? 'REDUCED MOTION: ON' : 'REDUCED MOTION: OFF'}
        </button>
      </div>
      <div class="era-script-note">
        <strong>4-AGE COLOR SCRIPT (AUTOMATIC):</strong> Your workshop palette shifts naturally across history —
        <em>Crimson Ember</em> (Dawn Hearth) → <em>Golden Storybook</em> (Age of Letters) → <em>Pine &amp; Hearth</em> (Guilds) → <em>Twilight Frost</em> (Future).
      </div>
    `;

    const volInput = container.querySelector('#opt-volume');
    const volLabel = container.querySelector('#opt-vol-val');
    volInput.addEventListener('input', () => {
      setCursor(1);
      const v = Number(volInput.value) / 100;
      setVolume(v);
      settings.volume = v;
      volLabel.textContent = `${Math.round(v * 100)}%`;
      saveSettings(settings);
    });

    container.querySelector('#opt-mute').addEventListener('click', () => {
      setCursor(2);
      const nextMuted = !isMuted();
      setMuted(nextMuted);
      settings.muted = nextMuted;
      saveSettings(settings);
      if (!nextMuted) playClick();
      onUpdate();
    });

    container.querySelector('#opt-music').addEventListener('click', () => {
      setCursor(3);
      const nextMusic = !isMusicEnabled();
      setMusicEnabled(nextMusic);
      settings.musicEnabled = nextMusic;
      saveSettings(settings);
      if (nextMusic) {
        unlockAudio();
        startMusic();
        playClick();
      } else {
        stopMusic();
        playClick();
      }
      onUpdate();
    });

    container.querySelector('#opt-test-sfx').addEventListener('click', () => {
      setCursor(4);
      unlockAudio();
      playSleighBell();
    });

    container.querySelector('[data-toggle-reduced-motion]')?.addEventListener('click', (e) => {
      if (typeof e?.stopPropagation === 'function') e.stopPropagation();
      setCursor(5);
      toggleReducedMotionAndRefresh(onUpdate);
    });
  }

  function syncOptionsFocusUI(rootEl, cursor) {
    if (!rootEl) return;
    rootEl.querySelectorAll('[data-opt-row]').forEach((el) => {
      const row = Number(el.getAttribute('data-opt-row'));
      el.classList.toggle('snes-focused', row === cursor);
    });
  }

  function adjustAudioVolumeInPlace(rootEl, delta) {
    const nextVol = Math.max(0, Math.min(1, Math.round((getVolume() + delta) * 20) / 20));
    setVolume(nextVol);
    settings.volume = nextVol;
    saveSettings(settings);
    const volInput = rootEl?.querySelector('#opt-volume');
    const volLabel = rootEl?.querySelector('#opt-vol-val');
    if (volInput) volInput.value = String(Math.round(nextVol * 100));
    if (volLabel) volLabel.textContent = `${Math.round(nextVol * 100)}%`;
    if (!isMuted()) playClick();
  }

  function toggleAudioMuteAndRefresh(onUpdate) {
    const nextMuted = !isMuted();
    setMuted(nextMuted);
    settings.muted = nextMuted;
    saveSettings(settings);
    if (!nextMuted) playClick();
    onUpdate();
  }

  function toggleMusicAndRefresh(onUpdate) {
    const nextMusic = !isMusicEnabled();
    setMusicEnabled(nextMusic);
    settings.musicEnabled = nextMusic;
    saveSettings(settings);
    if (nextMusic) {
      unlockAudio();
      startMusic();
    } else {
      stopMusic();
    }
    playClick();
    onUpdate();
  }

  function toggleReducedMotionAndRefresh(onUpdate) {
    const next = setReducedMotionEnabled(!isReducedMotionEnabled());
    playClick();
    onUpdate();
    return next;
  }

  function cycleDifficultyId(currentId, dir) {
    const idx = MENU_DIFFICULTY_CARDS.findIndex((c) => c.id === currentId);
    const cur = idx >= 0 ? idx : 1;
    const nextIdx = (cur + (dir >= 0 ? 1 : -1) + MENU_DIFFICULTY_CARDS.length) % MENU_DIFFICULTY_CARDS.length;
    return MENU_DIFFICULTY_CARDS[nextIdx].id;
  }

  function renderMenuCampaign() {
    const diffCards = MENU_DIFFICULTY_CARDS.map((card) => {
      const selected = settings.difficulty === card.id;
      return `
        <button type="button" class="diff-visual-card ${selected ? 'is-selected' : ''}" data-diff="${esc(card.id)}">
          <canvas class="diff-card-canvas" data-diff-canvas="${esc(card.id)}" width="360" height="302"></canvas>
          <div class="diff-card-banner">
            <div class="diff-card-title">${esc(card.shortTitle)}</div>
            <div class="diff-card-cue">${esc(card.cue)}</div>
          </div>
        </button>
      `;
    }).join('');

    const selectedCard =
      MENU_DIFFICULTY_CARDS.find((c) => c.id === settings.difficulty) || MENU_DIFFICULTY_CARDS[1];
    const dawnCleared = isDawnCleared();
    const useFastStart = dawnCleared && skipDawnStart;

    menuContentEl.innerHTML = `
      <div class="menu-campaign-head">
        <h2 class="menu-section-title">CHOOSE WINTER CHALLENGE</h2>
        <span id="menu-campaign-hint" class="menu-control-hint">${esc(getCampaignHintText(Boolean(findContinueSlot()) && campaignFocusMode === 'continue'))}</span>
      </div>
      <div class="difficulty-visual-grid">${diffCards}</div>
      <div class="menu-cta-bar">
        <div class="menu-setup-controls">
          <div class="menu-setup-row">
            <span>MODE: <strong id="menu-selected-diff-label">${esc(selectedCard.shortTitle)}</strong></span>
            ${
              dawnCleared
                ? `<label class="menu-faststart-toggle">
                    <input id="chk-skip-dawn" type="checkbox" ${useFastStart ? 'checked' : ''} />
                    <span>SKIP DAWN TUTORIAL (START AGE 2)</span>
                  </label>`
                : ''
            }
          </div>
        </div>
        <button id="btn-launch-campaign" class="wax-btn wax-btn-crimson menu-begin-btn" type="button">
          ${useFastStart ? 'BEGIN AGE OF LETTERS' : 'BEGIN DAWN HEARTH'}
        </button>
      </div>
    `;

    diffCanvases = new Map();
    menuContentEl.querySelectorAll('[data-diff-canvas]').forEach((canvas) => {
      diffCanvases.set(canvas.getAttribute('data-diff-canvas'), canvas);
    });

    menuContentEl.querySelectorAll('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        playClick();
        campaignFocusMode = 'cards';
        settings.difficulty = btn.getAttribute('data-diff');
        saveSettings(settings);
        syncDifficultySelectionUI();
        syncContinueFocusUI();
      });
    });

    const chkSkipDawn = menuContentEl.querySelector('#chk-skip-dawn');
    if (chkSkipDawn) {
      chkSkipDawn.addEventListener('change', () => {
        playClick();
        skipDawnStart = Boolean(chkSkipDawn.checked);
        renderMenuCampaign();
      });
    }

    menuContentEl.querySelector('#btn-launch-campaign').addEventListener('click', () => {
      openSantaCreator();
    });
  }

  function renderMenuSantaCreator() {
    diffCanvases = new Map();
    const selectedCard =
      MENU_DIFFICULTY_CARDS.find((c) => c.id === settings.difficulty) || MENU_DIFFICULTY_CARDS[1];
    const dawnCleared = isDawnCleared();
    const useFastStart = dawnCleared && skipDawnStart;
    const ptsLeft = getCreatorPointsLeft();

    const statRowsHtml = SANTA_STAT_KEYS.map((key, idx) => {
      const label = (SANTA_STAT_LABELS[key] || key).toUpperCase();
      const shortDesc = SANTA_CREATOR_SHORT_DESC[key] || SANTA_STAT_META[key]?.effect || '';
      const val = creatorStats[key];
      return `
        <div class="creator-stat-row ${creatorCursorIndex === idx ? 'snes-focused' : ''}" data-creator-row="${esc(key)}">
          <div class="creator-stat-meta">
            <span class="creator-stat-name">${esc(label)}</span>
            <span class="creator-stat-desc">${esc(shortDesc)}</span>
          </div>
          <div class="creator-stat-controls">
            <button type="button" class="snes-btn snes-btn-sm creator-step-btn" data-creator-minus="${esc(key)}" ${val <= SANTA_CREATOR_BASE ? 'disabled' : ''}>-</button>
            <span class="creator-stat-val" data-creator-val="${esc(key)}">${val}</span>
            <button type="button" class="snes-btn snes-btn-sm snes-btn-pine creator-step-btn" data-creator-plus="${esc(key)}" ${ptsLeft <= 0 || val >= 10 ? 'disabled' : ''}>+</button>
          </div>
        </div>
      `;
    }).join('');

    const overwriteChooserHtml = overwriteChooserOpen
      ? `
      <div id="menu-overwrite-chooser" class="audio-controls-box" style="margin-top:8px; border:2px solid #d4a442; background:rgba(92,24,24,0.92); color:#fff7e6; flex-direction:column; align-items:stretch; gap:8px; padding:10px 14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div style="font-weight:700; color:#ffd77a;">All 3 save slots are full — choose which slot to overwrite:</div>
          <span id="menu-overwrite-hint" class="menu-control-hint">${esc(getOverwriteHintText())}</span>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
          ${SLOT_KEYS.map((_, idx) => {
            const s = readSaveSlot(idx);
            const meta = s ? `Yr ${s.year} · ${Math.round(s.belief)}%` : 'Empty';
            const focused = overwriteChooserCursor === idx ? 'snes-focused' : '';
            return `<button type="button" class="snes-btn snes-btn-primary snes-btn-sm ${focused}" data-overwrite-new-slot="${idx}">SLOT ${idx + 1} (${esc(meta)})</button>`;
          }).join('')}
          <button type="button" id="btn-cancel-overwrite-new" class="snes-btn snes-btn-muted snes-btn-sm ${overwriteChooserCursor === SLOT_KEYS.length ? 'snes-focused' : ''}">CANCEL</button>
        </div>
      </div>`
      : '';

    menuContentEl.innerHTML = `
      <div class="menu-campaign-head">
        <h2 class="menu-section-title">CREATE YOUR SANTA — ${esc(selectedCard.shortTitle)}</h2>
        <span id="menu-creator-hint" class="menu-control-hint">${esc(getCreatorHintText())}</span>
      </div>
      <div class="santa-creator-grid">
        <div class="santa-creator-left wood-panel">
          <div class="creator-portrait-frame">
            <canvas id="canvas-santa-creator" width="144" height="144"></canvas>
          </div>
          <label class="creator-name-field" for="input-santa-name">
            <span class="creator-name-lbl">SANTA NAME</span>
            <input id="input-santa-name" class="snes-input creator-name-input" type="text" maxlength="22" value="${esc(creatorSantaName)}" placeholder="Original Santa" autocomplete="off" spellcheck="false" />
          </label>
          <div class="creator-santa-era">${useFastStart ? 'Age 2 · Age of Letters' : 'Age 1 · Dawn Hearth'}</div>
          <div class="creator-points-badge" style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
            <span>BONUS POINTS: <strong id="creator-points-left">${ptsLeft}</strong> / ${SANTA_CREATOR_BONUS_POOL}</span>
            <button id="btn-creator-reset" class="snes-btn snes-btn-sm" type="button" title="Reset stats to 6/6/6/6">Reset</button>
          </div>
        </div>
        <div class="santa-creator-right">
          <div class="creator-guide-line">
            Belief: keep above 0% for 12 winters. Fatigue: rest Santa in Quarters when tired.
          </div>
          <div class="creator-stats-list">${statRowsHtml}</div>
          <div class="creator-tip-note">
            Baseline 6/6/6/6 · Distribute up to ${SANTA_CREATOR_BONUS_POOL} bonus points (max 10 each). Earn +1 stat point every 2 winters!
          </div>
        </div>
      </div>
      ${overwriteChooserHtml}
      <div class="menu-cta-bar">
        <button id="btn-creator-back" class="snes-btn snes-btn-muted" type="button">← BACK</button>
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; justify-content:flex-end;">
          <button id="btn-creator-quick-start" class="snes-btn snes-btn-pine" type="button">QUICK START (8/8/7/7)</button>
          <button id="btn-light-hearth" class="wax-btn wax-btn-crimson menu-begin-btn ${creatorCursorIndex === SANTA_STAT_KEYS.length ? 'snes-focused' : ''}" type="button">
            LIGHT THE HEARTH →
          </button>
        </div>
      </div>
    `;

    santaCreatorCanvas = menuContentEl.querySelector('#canvas-santa-creator');

    const nameInput = menuContentEl.querySelector('#input-santa-name');
    if (nameInput) {
      nameInput.addEventListener('input', () => {
        creatorSantaName = nameInput.value;
      });
    }

    SANTA_STAT_KEYS.forEach((key, idx) => {
      const minusBtn = menuContentEl.querySelector(`[data-creator-minus="${key}"]`);
      const plusBtn = menuContentEl.querySelector(`[data-creator-plus="${key}"]`);
      if (minusBtn) {
        minusBtn.addEventListener('click', () => {
          creatorCursorIndex = idx;
          adjustCreatorStat(key, -1);
        });
      }
      if (plusBtn) {
        plusBtn.addEventListener('click', () => {
          creatorCursorIndex = idx;
          adjustCreatorStat(key, 1);
        });
      }
    });

    menuContentEl.querySelector('#btn-creator-back').addEventListener('click', () => {
      playClick();
      overwriteChooserOpen = false;
      menuTab = 'campaign';
      renderMenu();
    });

    menuContentEl.querySelector('#btn-creator-quick-start')?.addEventListener('click', () => {
      playClick();
      resetCreatorStats();
      autoDistributeCreatorStats();
      syncSantaCreatorUI();
      launchSelectedCampaign();
    });

    menuContentEl.querySelector('#btn-creator-reset')?.addEventListener('click', () => {
      playClick();
      resetCreatorStats();
      syncSantaCreatorUI();
    });

    menuContentEl.querySelector('#btn-light-hearth').addEventListener('click', () => {
      launchSelectedCampaign();
    });

    menuContentEl.querySelectorAll('[data-overwrite-new-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-overwrite-new-slot'));
        launchSelectedCampaign(idx);
      });
    });

    const cancelOverwriteBtn = menuContentEl.querySelector('#btn-cancel-overwrite-new');
    if (cancelOverwriteBtn) {
      cancelOverwriteBtn.addEventListener('click', () => {
        playClick();
        overwriteChooserOpen = false;
        renderMenuSantaCreator();
      });
    }
  }

  function syncOverwriteChooserFocusUI() {
    const chooser = menuContentEl.querySelector('#menu-overwrite-chooser');
    if (!chooser) return;
    chooser.querySelectorAll('[data-overwrite-new-slot]').forEach((btn) => {
      const idx = Number(btn.getAttribute('data-overwrite-new-slot'));
      btn.classList.toggle('snes-focused', overwriteChooserCursor === idx);
    });
    const cancelBtn = chooser.querySelector('#btn-cancel-overwrite-new');
    if (cancelBtn) {
      cancelBtn.classList.toggle('snes-focused', overwriteChooserCursor === SLOT_KEYS.length);
    }
  }

  function loadSaveSlotByIndex(idx) {
    clearPendingDelete();
    const loaded = readSaveSlot(idx);
    if (!loaded) return false;
    unlockAudio();
    if (isMusicEnabled()) startMusic();
    playSleighBell();
    if (loaded.era >= 2) markDawnCleared();
    if (typeof setActiveSaveSlot === 'function') setActiveSaveSlot(idx);
    onStartState(loaded, `Santa: "Back to Year ${loaded.year}. Let's check the hearth."`, idx);
    return true;
  }

  function triggerDeleteSlotByIndex(idx) {
    if (!readSaveSlot(idx)) return false;
    playClick();
    if (pendingDeleteSlot === idx) {
      clearPendingDelete();
      deleteSaveSlot(idx);
      renderMenu();
      return true;
    }
    clearPendingDelete();
    pendingDeleteSlot = idx;
    pendingDeleteTimer = setTimeout(() => {
      pendingDeleteSlot = null;
      pendingDeleteTimer = null;
      if (menuTab === 'saves') renderMenuSaves();
    }, 4000);
    renderMenuSaves();
    return true;
  }

  function syncSavesFocusUI() {
    menuContentEl.querySelectorAll('[data-save-row]').forEach((row) => {
      const idx = Number(row.getAttribute('data-save-row'));
      const hasButtons = Boolean(row.querySelector('[data-load-slot]'));
      row.classList.toggle('snes-focused', !hasButtons && savesCursorSlot === idx);
    });
    menuContentEl.querySelectorAll('[data-load-slot]').forEach((btn) => {
      const idx = Number(btn.getAttribute('data-load-slot'));
      btn.classList.toggle('snes-focused', savesCursorSlot === idx && savesCursorCol === 0);
    });
    menuContentEl.querySelectorAll('[data-del-slot]').forEach((btn) => {
      const idx = Number(btn.getAttribute('data-del-slot'));
      btn.classList.toggle('snes-focused', savesCursorSlot === idx && savesCursorCol === 1);
    });
  }

  function renderMenuSaves() {
    const rows = SLOT_KEYS.map((_, idx) => {
      const saved = readSaveSlot(idx);
      const isRowSelected = savesCursorSlot === idx;
      if (!saved) {
        return `
          <div class="save-slot-row ${isRowSelected ? 'snes-focused' : ''}" data-save-row="${idx}">
            <div class="save-slot-meta">
              <strong>SLOT ${idx + 1} — EMPTY LEDGER</strong>
              <span>No saved winter chronicle in this slot.</span>
            </div>
            <div class="save-slot-actions">
              <button type="button" class="snes-btn snes-btn-sm" disabled>EMPTY</button>
            </div>
          </div>
        `;
      }
      const isConfirmingDelete = pendingDeleteSlot === idx;
      return `
        <div class="save-slot-row" data-save-row="${idx}">
          ${renderRichSaveMetaHtml(idx, saved)}
          <div class="save-slot-actions">
            <button type="button" class="snes-btn snes-btn-pine snes-btn-sm ${isRowSelected && savesCursorCol === 0 ? 'snes-focused' : ''}" data-load-slot="${idx}">LOAD</button>
            <button type="button" class="snes-btn snes-btn-primary snes-btn-sm ${isRowSelected && savesCursorCol === 1 ? 'snes-focused' : ''}" data-del-slot="${idx}" ${isConfirmingDelete ? 'style="background:#a31621; border-color:#ffd77a; box-shadow:0 0 0 2px #ff5a5f;"' : ''}>${isConfirmingDelete ? 'CONFIRM DELETE?' : 'DELETE'}</button>
          </div>
        </div>
      `;
    }).join('');

    menuContentEl.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div class="menu-campaign-head">
          <h2 class="menu-section-title">SAVED GAMES (3 LOCAL SLOTS)</h2>
          <span id="menu-saves-hint" class="menu-control-hint">${esc(getSavesHintText())}</span>
        </div>
        <p class="menu-lead">Active slot auto-saves after every committed action and December 26 Winter Chronicle.</p>
        <div class="save-slot-list">${rows}</div>
      </div>
    `;

    menuContentEl.querySelectorAll('[data-load-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-load-slot'));
        savesCursorSlot = idx;
        savesCursorCol = 0;
        loadSaveSlotByIndex(idx);
      });
    });

    menuContentEl.querySelectorAll('[data-del-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-del-slot'));
        savesCursorSlot = idx;
        savesCursorCol = 1;
        triggerDeleteSlotByIndex(idx);
      });
    });
  }

  function renderMenuOptions() {
    diffCanvases = new Map();
    const diffCard =
      MENU_DIFFICULTY_CARDS.find((c) => c.id === settings.difficulty) || MENU_DIFFICULTY_CARDS[1];
    menuContentEl.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:14px;">
        <div class="menu-campaign-head">
          <h2 class="menu-section-title">OPTIONS — DIFFICULTY, AUDIO &amp; SEED</h2>
          <span id="menu-options-hint" class="menu-control-hint">${esc(getMenuOptionsHintText())}</span>
        </div>
        <div class="audio-controls-box ${optionsTabCursor === 0 ? 'snes-focused' : ''}" data-opt-row="0" style="justify-content:space-between;">
          <span><strong>DEFAULT DIFFICULTY:</strong> ${esc(diffCard.shortTitle)} — <em>${esc(diffCard.cue)}</em></span>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            ${MENU_DIFFICULTY_CARDS.map((card) => {
              const selected = settings.difficulty === card.id;
              return `<button type="button" class="snes-btn snes-btn-sm ${selected ? 'snes-btn-primary' : ''}" data-opt-diff="${esc(card.id)}">${esc(card.shortTitle)}</button>`;
            }).join('')}
          </div>
        </div>
        <div id="menu-options-mount" style="display:flex; flex-direction:column; gap:12px;"></div>
        <div class="audio-controls-box ${optionsTabCursor === 6 ? 'snes-focused' : ''}" data-opt-row="6">
          <label class="menu-seed-field" for="input-custom-seed">
            <span>NEW CAMPAIGN SEED</span>
            <input id="input-custom-seed" class="snes-input" type="text" maxlength="20" placeholder="Random" value="${esc(customSeedInput)}" autocomplete="off" spellcheck="false" />
          </label>
          <span>Optional deterministic seed for sharing winter runs.</span>
        </div>
      </div>
    `;

    menuContentEl.querySelectorAll('[data-opt-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        optionsTabCursor = 0;
        settings.difficulty = btn.getAttribute('data-opt-diff');
        saveSettings(settings);
        playClick();
        renderMenuOptions();
      });
    });

    const mount = menuContentEl.querySelector('#menu-options-mount');
    renderAudioControlsSection(mount, renderMenuOptions, {
      reducedMotionId: 'btn-toggle-reduced-motion-menu',
      getCursor: () => optionsTabCursor,
      setCursor: (row) => { optionsTabCursor = row; },
    });

    const seedInput = menuContentEl.querySelector('#input-custom-seed');
    if (seedInput) {
      seedInput.addEventListener('focus', () => {
        optionsTabCursor = 6;
        syncOptionsFocusUI(menuContentEl, optionsTabCursor);
      });
      seedInput.addEventListener('input', () => {
        customSeedInput = seedInput.value;
      });
      seedInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          seedInput.blur();
        }
      });
    }
  }

  function renderMenu() {
    if (menuTab !== 'saves') clearPendingDelete();
    const cont = findContinueSlot();
    menuBtnContinueEl.classList.toggle('hidden', !cont);
    if (cont) {
      menuBtnContinueEl.textContent = `CONTINUE SAVE (YR ${cont.state.year})`;
    } else {
      campaignFocusMode = 'cards';
    }

    const secondaryBar = menuBtnTitleEl?.parentElement;
    if (secondaryBar) {
      secondaryBar.classList.toggle('hidden', menuTab === 'create_santa');
    }

    menuBtnCampaignEl.classList.toggle('hidden', menuTab === 'campaign' || menuTab === 'create_santa');
    menuBtnSavesEl.classList.toggle('is-active', menuTab === 'saves');
    menuBtnOptionsEl.classList.toggle('is-active', menuTab === 'options');

    if (menuTab === 'campaign') {
      santaCreatorCanvas = null;
      renderMenuCampaign();
    } else if (menuTab === 'create_santa') {
      renderMenuSantaCreator();
    } else if (menuTab === 'saves') {
      santaCreatorCanvas = null;
      renderMenuSaves();
    } else {
      santaCreatorCanvas = null;
      renderMenuOptions();
    }

    syncContinueFocusUI();
  }

  function openSaveModal() {
    if (!getState()) return;
    clearPendingOverwrite();
    const active = typeof getActiveSaveSlot === 'function' ? getActiveSaveSlot() : null;
    saveModalCursorSlot = Number.isInteger(active) && active >= 0 && active < SLOT_KEYS.length ? active : 0;
    saveModalOpen = true;
    modalSaveEl.classList.remove('hidden');
    syncModalCloseLabels();
    renderSaveModal();
  }

  function closeSaveModal() {
    clearPendingOverwrite();
    saveModalOpen = false;
    modalSaveEl.classList.add('hidden');
  }

  function triggerWriteSlotByIndex(idx) {
    const st = getState();
    if (!st) return false;
    const existing = readSaveSlot(idx);
    if (existing && pendingOverwriteSlot !== idx) {
      clearPendingOverwrite();
      pendingOverwriteSlot = idx;
      pendingOverwriteTimer = setTimeout(() => {
        pendingOverwriteSlot = null;
        pendingOverwriteTimer = null;
        if (saveModalOpen) renderSaveModal();
      }, 4000);
      playClick();
      renderSaveModal();
      return true;
    }
    clearPendingOverwrite();
    if (typeof setActiveSaveSlot === 'function') setActiveSaveSlot(idx);
    writeSaveSlot(idx, st);
    playSleighBell();
    onSetBark(`Santa: "Saved Year ${st.year} ledger to Slot ${idx + 1}."`);
    closeSaveModal();
    onRenderHub();
    return true;
  }

  function syncSaveModalFocusUI() {
    saveModalBodyEl.querySelectorAll('[data-write-slot]').forEach((btn) => {
      const idx = Number(btn.getAttribute('data-write-slot'));
      btn.classList.toggle('snes-focused', saveModalCursorSlot === idx);
    });
  }

  function renderSaveModal() {
    const activeSlot = typeof getActiveSaveSlot === 'function' ? getActiveSaveSlot() : null;
    const rows = SLOT_KEYS.map((_, idx) => {
      const existing = readSaveSlot(idx);
      const isConfirmingOverwrite = Boolean(existing) && pendingOverwriteSlot === idx;
      const activeTag = activeSlot === idx ? ' · ACTIVE' : '';
      const metaHtml = existing
        ? renderRichSaveMetaHtml(idx, existing, { activeTag })
        : `<div class="save-slot-meta" style="flex:1; min-width:0; gap:4px;">
            <strong style="font-size:15px;">SLOT ${idx + 1}${esc(activeTag)} — EMPTY LEDGER</strong>
            <span style="font-size:14px;">No saved winter chronicle in this slot.</span>
          </div>`;
      return `
        <div class="save-slot-row">
          ${metaHtml}
          <button type="button" class="snes-btn ${isConfirmingOverwrite ? 'snes-btn-primary' : 'snes-btn-pine'} snes-btn-sm ${saveModalCursorSlot === idx ? 'snes-focused' : ''}" data-write-slot="${idx}" ${isConfirmingOverwrite ? 'style="background:#a31621; border-color:#ffd77a; box-shadow:0 0 0 2px #d4a442;"' : ''}>${isConfirmingOverwrite ? 'OVERWRITE SLOT?' : 'SAVE HERE'}</button>
        </div>
      `;
    }).join('');

    saveModalBodyEl.innerHTML = `
      <div style="display:flex; justify-content:flex-end; margin-bottom:8px;">
        <span id="save-modal-hint" class="menu-control-hint">${esc(getSaveModalHintText())}</span>
      </div>
      <div class="save-slot-list">${rows}</div>
    `;
    saveModalBodyEl.querySelectorAll('[data-write-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-write-slot'));
        saveModalCursorSlot = idx;
        triggerWriteSlotByIndex(idx);
      });
    });
  }

  function openOptionsModal() {
    if (!getState()) return;
    optionsModalCursor = 0;
    optionsModalOpen = true;
    modalOptionsEl.classList.remove('hidden');
    syncModalCloseLabels();
    renderOptionsModal();
  }

  function closeOptionsModal() {
    optionsModalOpen = false;
    modalOptionsEl.classList.add('hidden');
  }

  function renderOptionsModal() {
    const st = getState();
    if (!st) return;

    const currentDiff = resolveDifficulty(st.difficulty).id;
    const diffCards = MENU_DIFFICULTY_CARDS.map((card) => {
      const selected = currentDiff === card.id;
      return `
        <button type="button" class="choice-card ${selected ? 'is-selected' : ''}" data-live-diff="${esc(card.id)}">
          <div class="choice-card-title">${esc(card.title)}</div>
          <div class="choice-card-desc"><em>"${esc(card.blurb)}"</em></div>
        </button>
      `;
    }).join('');

    optionsModalBodyEl.innerHTML = `
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
          <div class="panel-heading">LIVE CAMPAIGN DIFFICULTY (TAKES EFFECT IMMEDIATELY)</div>
          <span id="options-modal-hint" class="menu-control-hint">${esc(getOptionsModalHintText())}</span>
        </div>
        <div class="difficulty-grid ${optionsModalCursor === 0 ? 'snes-focused' : ''}" data-opt-row="0" style="padding:4px; border-radius:6px;">${diffCards}</div>
      </div>
      <div>
        <div class="panel-heading" style="margin-bottom:8px;">AUDIO &amp; CAMPAIGN SEED</div>
        <div id="modal-audio-mount" style="display:flex; flex-direction:column; gap:10px;"></div>
        <div class="audio-controls-box ${optionsModalCursor === 6 ? 'snes-focused' : ''}" data-opt-row="6" style="margin-top:10px;">
          <span>ACTIVE SEED: <strong>#${esc(st.seed)}</strong></span>
          <label class="menu-seed-field" for="modal-custom-seed">
            <span>NEXT RUN SEED</span>
            <input id="modal-custom-seed" class="snes-input" type="text" maxlength="20" placeholder="Random" value="${esc(customSeedInput)}" autocomplete="off" spellcheck="false" />
          </label>
        </div>
      </div>
    `;

    const modalSeedInput = optionsModalBodyEl.querySelector('#modal-custom-seed');
    if (modalSeedInput) {
      modalSeedInput.addEventListener('focus', () => {
        optionsModalCursor = 6;
        syncOptionsFocusUI(optionsModalBodyEl, optionsModalCursor);
      });
      modalSeedInput.addEventListener('input', () => {
        customSeedInput = modalSeedInput.value;
      });
      modalSeedInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          modalSeedInput.blur();
        }
      });
    }

    optionsModalBodyEl.querySelectorAll('[data-live-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        optionsModalCursor = 0;
        const id = btn.getAttribute('data-live-diff');
        playClick();
        const nextSt = setDifficulty(getState(), id);
        setState(nextSt);
        settings.difficulty = resolveDifficulty(id).id;
        saveSettings(settings);
        renderOptionsModal();
        if (isHubScreen()) onRenderHub();
      });
    });

    const audioMount = optionsModalBodyEl.querySelector('#modal-audio-mount');
    renderAudioControlsSection(audioMount, () => {
      renderOptionsModal();
    }, {
      reducedMotionId: 'btn-toggle-reduced-motion',
      getCursor: () => optionsModalCursor,
      setCursor: (row) => { optionsModalCursor = row; },
    });
  }

  function handleMenuAndModalInput(action) {
    // 0. Help Modal Esc/Cancel guard: let game.js close #modal-help FIRST
    if (typeof isHelpOpen === 'function' && isHelpOpen()) {
      return false;
    }

    // 1. In-game Save Ledger modal
    if (saveModalOpen) {
      if (action === 'up' || action === 'down') {
        const delta = action === 'down' ? 1 : -1;
        const nextSlot = (saveModalCursorSlot + delta + SLOT_KEYS.length) % SLOT_KEYS.length;
        if (pendingOverwriteSlot !== null && pendingOverwriteSlot !== nextSlot) {
          clearPendingOverwrite();
          saveModalCursorSlot = nextSlot;
          renderSaveModal();
        } else {
          saveModalCursorSlot = nextSlot;
          syncSaveModalFocusUI();
        }
        playClick();
        return true;
      }
      if (action === 'confirm' || action === 'start') {
        triggerWriteSlotByIndex(saveModalCursorSlot);
        return true;
      }
      if (action === 'cancel') {
        playClick();
        if (pendingOverwriteSlot !== null) {
          clearPendingOverwrite();
          renderSaveModal();
        } else {
          closeSaveModal();
        }
        return true;
      }
      return action === 'left' || action === 'right';
    }

    // 2. In-game Options modal
    if (optionsModalOpen) {
      const st = getState();
      if (!st) return false;
      if (action === 'up' || action === 'down') {
        const delta = action === 'down' ? 1 : -1;
        optionsModalCursor = (optionsModalCursor + delta + OPTIONS_ROW_COUNT) % OPTIONS_ROW_COUNT;
        playClick();
        syncOptionsFocusUI(optionsModalBodyEl, optionsModalCursor);
        return true;
      }
      if (action === 'left' || action === 'right') {
        const delta = action === 'right' ? 1 : -1;
        if (optionsModalCursor === 0) {
          const curDiff = resolveDifficulty(st.difficulty).id;
          const nextId = cycleDifficultyId(curDiff, delta);
          playClick();
          setState(setDifficulty(st, nextId));
          settings.difficulty = nextId;
          saveSettings(settings);
          renderOptionsModal();
          if (isHubScreen()) onRenderHub();
        } else if (optionsModalCursor === 1) {
          adjustAudioVolumeInPlace(optionsModalBodyEl, delta * VOLUME_STEP);
        } else if (optionsModalCursor === 2) {
          toggleAudioMuteAndRefresh(renderOptionsModal);
        } else if (optionsModalCursor === 3) {
          toggleMusicAndRefresh(renderOptionsModal);
        } else if (optionsModalCursor === 5) {
          toggleReducedMotionAndRefresh(renderOptionsModal);
        }
        return true;
      }
      if (action === 'confirm' || action === 'start') {
        if (optionsModalCursor === 0) {
          const curDiff = resolveDifficulty(st.difficulty).id;
          const nextId = cycleDifficultyId(curDiff, 1);
          playClick();
          setState(setDifficulty(st, nextId));
          settings.difficulty = nextId;
          saveSettings(settings);
          renderOptionsModal();
          if (isHubScreen()) onRenderHub();
        } else if (optionsModalCursor === 1) {
          if (!isMuted()) playClick();
        } else if (optionsModalCursor === 2) {
          toggleAudioMuteAndRefresh(renderOptionsModal);
        } else if (optionsModalCursor === 3) {
          toggleMusicAndRefresh(renderOptionsModal);
        } else if (optionsModalCursor === 4) {
          unlockAudio();
          playSleighBell();
        } else if (optionsModalCursor === 5) {
          toggleReducedMotionAndRefresh(renderOptionsModal);
        } else if (optionsModalCursor === 6) {
          optionsModalBodyEl.querySelector('#modal-custom-seed')?.focus();
        }
        return true;
      }
      if (action === 'cancel') {
        playClick();
        closeOptionsModal();
        return true;
      }
      return false;
    }

    if (!isMenuScreenVisible()) return false;

    // 3. Overwrite chooser inside Create Santa
    if (menuTab === 'create_santa' && overwriteChooserOpen) {
      const total = SLOT_KEYS.length + 1; // Slot 1..3 + CANCEL
      if (action === 'left' || action === 'up') {
        overwriteChooserCursor = (overwriteChooserCursor - 1 + total) % total;
        playClick();
        syncOverwriteChooserFocusUI();
        return true;
      }
      if (action === 'right' || action === 'down') {
        overwriteChooserCursor = (overwriteChooserCursor + 1) % total;
        playClick();
        syncOverwriteChooserFocusUI();
        return true;
      }
      if (action === 'confirm' || action === 'start') {
        if (overwriteChooserCursor < SLOT_KEYS.length) {
          launchSelectedCampaign(overwriteChooserCursor);
        } else {
          overwriteChooserOpen = false;
          playClick();
          renderMenuSantaCreator();
        }
        return true;
      }
      if (action === 'cancel') {
        overwriteChooserOpen = false;
        playClick();
        renderMenuSantaCreator();
        return true;
      }
      return false;
    }

    // 4. Main Menu → Saved Games tab
    if (menuTab === 'saves') {
      if (action === 'up' || action === 'down') {
        const delta = action === 'down' ? 1 : -1;
        const nextSlot = (savesCursorSlot + delta + SLOT_KEYS.length) % SLOT_KEYS.length;
        if (pendingDeleteSlot !== null && pendingDeleteSlot !== nextSlot) {
          clearPendingDelete();
          savesCursorSlot = nextSlot;
          renderMenuSaves();
        } else {
          savesCursorSlot = nextSlot;
          syncSavesFocusUI();
        }
        playClick();
        return true;
      }
      if (action === 'left' || action === 'right') {
        if (readSaveSlot(savesCursorSlot)) {
          const nextCol = action === 'left' ? 0 : 1;
          if (pendingDeleteSlot !== null && nextCol !== 1) {
            clearPendingDelete();
            savesCursorCol = nextCol;
            renderMenuSaves();
          } else {
            savesCursorCol = nextCol;
            syncSavesFocusUI();
          }
          playClick();
        }
        return true;
      }
      if (action === 'confirm' || action === 'start') {
        if (!readSaveSlot(savesCursorSlot)) return true;
        if (savesCursorCol === 0) {
          loadSaveSlotByIndex(savesCursorSlot);
        } else {
          triggerDeleteSlotByIndex(savesCursorSlot);
        }
        return true;
      }
      if (action === 'cancel') {
        playClick();
        if (pendingDeleteSlot !== null) {
          clearPendingDelete();
          renderMenuSaves();
        } else {
          menuTab = 'campaign';
          renderMenu();
        }
        return true;
      }
      return false;
    }

    // 5. Main Menu → Options tab
    if (menuTab === 'options') {
      if (action === 'up' || action === 'down') {
        const delta = action === 'down' ? 1 : -1;
        optionsTabCursor = (optionsTabCursor + delta + OPTIONS_ROW_COUNT) % OPTIONS_ROW_COUNT;
        playClick();
        syncOptionsFocusUI(menuContentEl, optionsTabCursor);
        return true;
      }
      if (action === 'left' || action === 'right') {
        const delta = action === 'right' ? 1 : -1;
        if (optionsTabCursor === 0) {
          settings.difficulty = cycleDifficultyId(settings.difficulty, delta);
          saveSettings(settings);
          playClick();
          renderMenuOptions();
        } else if (optionsTabCursor === 1) {
          adjustAudioVolumeInPlace(menuContentEl, delta * VOLUME_STEP);
        } else if (optionsTabCursor === 2) {
          toggleAudioMuteAndRefresh(renderMenuOptions);
        } else if (optionsTabCursor === 3) {
          toggleMusicAndRefresh(renderMenuOptions);
        } else if (optionsTabCursor === 5) {
          toggleReducedMotionAndRefresh(renderMenuOptions);
        }
        return true;
      }
      if (action === 'confirm' || action === 'start') {
        if (optionsTabCursor === 0) {
          settings.difficulty = cycleDifficultyId(settings.difficulty, 1);
          saveSettings(settings);
          playClick();
          renderMenuOptions();
        } else if (optionsTabCursor === 1) {
          if (!isMuted()) playClick();
        } else if (optionsTabCursor === 2) {
          toggleAudioMuteAndRefresh(renderMenuOptions);
        } else if (optionsTabCursor === 3) {
          toggleMusicAndRefresh(renderMenuOptions);
        } else if (optionsTabCursor === 4) {
          unlockAudio();
          playSleighBell();
        } else if (optionsTabCursor === 5) {
          toggleReducedMotionAndRefresh(renderMenuOptions);
        } else if (optionsTabCursor === 6) {
          menuContentEl.querySelector('#input-custom-seed')?.focus();
        }
        return true;
      }
      if (action === 'cancel') {
        playClick();
        menuTab = 'campaign';
        renderMenu();
        return true;
      }
      return false;
    }

    return false;
  }

  syncReducedMotionClass(isReducedMotionEnabled());
  registerInputInterceptor(handleMenuAndModalInput);
  onInputDeviceChange((device) => {
    if (device === 'keyboard') lastPromptMode = 'keyboard';
    syncDevicePrompts();
  });
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        if (lastPromptMode !== 'touch') {
          lastPromptMode = 'touch';
          syncDevicePrompts();
        }
      } else if (e.pointerType === 'mouse' && lastPromptMode !== 'keyboard') {
        lastPromptMode = 'keyboard';
        syncDevicePrompts();
      }
    }, { passive: true });
    window.addEventListener('keydown', () => {
      if (lastPromptMode !== 'keyboard') {
        lastPromptMode = 'keyboard';
        syncDevicePrompts();
      }
    }, { passive: true });
  }
  syncDevicePrompts();

  // Bind menu & modal buttons once
  menuBtnCampaignEl.addEventListener('click', () => {
    playClick();
    menuTab = 'campaign';
    renderMenu();
  });

  menuBtnContinueEl.addEventListener('click', () => {
    continueLatestSave();
  });

  menuBtnSavesEl.addEventListener('click', () => {
    playClick();
    menuTab = 'saves';
    const cont = findContinueSlot();
    savesCursorSlot = cont ? cont.idx : 0;
    savesCursorCol = 0;
    renderMenu();
  });

  menuBtnOptionsEl.addEventListener('click', () => {
    playClick();
    menuTab = 'options';
    optionsTabCursor = 0;
    renderMenu();
  });

  if (menuBtnHelpEl) {
    menuBtnHelpEl.addEventListener('click', () => {
      if (typeof onOpenHelp === 'function') {
        onOpenHelp();
      } else {
        playClick();
      }
    });
  }

  menuBtnTitleEl.addEventListener('click', () => {
    playClick();
    onShowTitle();
  });

  btnCloseSaveEl.addEventListener('click', () => {
    playClick();
    closeSaveModal();
  });

  btnCloseOptionsEl.addEventListener('click', () => {
    playClick();
    closeOptionsModal();
  });

  return {
    setTab: (tab) => {
      menuTab = tab;
      if (tab === 'campaign') {
        overwriteChooserOpen = false;
        campaignFocusMode = findContinueSlot() ? 'continue' : 'cards';
      } else if (tab === 'saves') {
        const cont = findContinueSlot();
        savesCursorSlot = cont ? cont.idx : 0;
        savesCursorCol = 0;
      } else if (tab === 'options') {
        optionsTabCursor = 0;
      }
    },
    getTab: () => menuTab,
    renderMenu,
    drawMenuCanvases,
    moveDifficultySelection,
    confirmCampaignAction,
    setCampaignFocusMode,
    isOverwriteChooserOpen: () => overwriteChooserOpen,
    cancelOverwriteChooser: () => {
      if (!overwriteChooserOpen) return false;
      overwriteChooserOpen = false;
      playClick();
      renderMenuSantaCreator();
      return true;
    },
    openSantaCreator,
    moveCreatorCursor,
    adjustFocusedCreatorStat,
    confirmCreatorAction,
    launchSelectedCampaign,
    openSaveModal,
    closeSaveModal,
    isSaveModalOpen: () => saveModalOpen,
    openOptionsModal,
    closeOptionsModal,
    isOptionsModalOpen: () => optionsModalOpen,
  };
}
