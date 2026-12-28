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

const SETTINGS_KEY = 'npm_v2_settings';
const DAWN_CLEARED_KEY = 'npm_v2_dawn_cleared';
export const SLOT_KEYS = ['npm_v2_slot_1', 'npm_v2_slot_2', 'npm_v2_slot_3'];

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
    return true;
  } catch {
    return false;
  }
}

export function deleteSaveSlot(slotIndex) {
  try {
    localStorage.removeItem(SLOT_KEYS[slotIndex]);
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
  onStartState,
  onShowTitle,
  onSetBark,
  onRenderHub,
}) {
  let menuTab = 'campaign'; // 'campaign' | 'create_santa' | 'saves' | 'options'
  let campaignFocusMode = 'continue'; // 'continue' | 'cards'
  let overwriteChooserOpen = false;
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
    if (Number.isInteger(active) && active >= 0 && active < SLOT_KEYS.length) {
      const savedActive = readSaveSlot(active);
      if (savedActive) return { idx: active, state: savedActive };
    }
    for (let i = 0; i < SLOT_KEYS.length; i++) {
      const saved = readSaveSlot(i);
      if (saved) return { idx: i, state: saved };
    }
    return null;
  }

  function syncContinueFocusUI() {
    const cont = findContinueSlot();
    const shouldFocusContinue = menuTab === 'campaign' && Boolean(cont) && campaignFocusMode === 'continue';
    menuBtnContinueEl.classList.toggle('snes-focused', shouldFocusContinue);
    const hintEl = menuContentEl.querySelector('#menu-campaign-hint');
    if (hintEl) {
      hintEl.textContent = shouldFocusContinue
        ? '[ENTER] CONTINUE SAVE · [←/→] NEW CAMPAIGN'
        : '[←/→] SELECT · [A / ENTER] START';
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
    });
    if (typeof setActiveSaveSlot === 'function') setActiveSaveSlot(targetSlot);
    writeSaveSlot(targetSlot, nextState);
    const bark = useFastStart
      ? 'Age 2 Ready: Letters, Upgrades & Wooden Toys open!'
      : 'Pick an empty plot to build Quarters or Workshop!';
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

  function renderAudioControlsSection(container, onUpdate) {
    const volPct = Math.round(getVolume() * 100);
    const muted = isMuted();
    const musicOn = isMusicEnabled();

    container.innerHTML = `
      <div class="audio-controls-box">
        <label for="opt-volume"><strong>SFX VOLUME: <span id="opt-vol-val">${volPct}%</span></strong></label>
        <input id="opt-volume" type="range" min="0" max="100" value="${volPct}" />
        <button id="opt-mute" type="button" class="snes-btn snes-btn-sm ${muted ? 'snes-btn-primary' : 'snes-btn-pine'}">
          ${muted ? 'AUDIO: MUTED' : 'AUDIO: ON'}
        </button>
        <button id="opt-music" type="button" class="snes-btn snes-btn-sm ${musicOn ? 'snes-btn-pine' : 'snes-btn-muted'}">
          ${musicOn ? 'MUSIC: ON' : 'MUSIC: OFF'}
        </button>
        <button id="opt-test-sfx" type="button" class="snes-btn snes-btn-sm">TEST BELL</button>
      </div>
      <div class="era-script-note">
        <strong>4-AGE COLOR SCRIPT (AUTOMATIC):</strong> Your workshop palette shifts naturally across history —
        <em>Crimson Ember</em> (Dawn Hearth) → <em>Golden Storybook</em> (Age of Letters) → <em>Pine &amp; Hearth</em> (Guilds) → <em>Twilight Frost</em> (Future).
      </div>
    `;

    const volInput = container.querySelector('#opt-volume');
    const volLabel = container.querySelector('#opt-vol-val');
    volInput.addEventListener('input', () => {
      const v = Number(volInput.value) / 100;
      setVolume(v);
      settings.volume = v;
      volLabel.textContent = `${Math.round(v * 100)}%`;
      saveSettings(settings);
    });

    container.querySelector('#opt-mute').addEventListener('click', () => {
      const nextMuted = !isMuted();
      setMuted(nextMuted);
      settings.muted = nextMuted;
      saveSettings(settings);
      if (!nextMuted) playClick();
      onUpdate();
    });

    container.querySelector('#opt-music').addEventListener('click', () => {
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
      unlockAudio();
      playSleighBell();
    });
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
        <span id="menu-campaign-hint" class="menu-control-hint">[←/→] SELECT · [A / ENTER] START</span>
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
        <div style="font-weight:700; color:#ffd77a;">All 3 save slots are full — choose which slot to overwrite:</div>
        <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
          ${SLOT_KEYS.map((_, idx) => {
            const s = readSaveSlot(idx);
            const meta = s ? `Yr ${s.year} · ${Math.round(s.belief)}%` : 'Empty';
            return `<button type="button" class="snes-btn snes-btn-primary snes-btn-sm" data-overwrite-new-slot="${idx}">SLOT ${idx + 1} (${esc(meta)})</button>`;
          }).join('')}
          <button type="button" id="btn-cancel-overwrite-new" class="snes-btn snes-btn-muted snes-btn-sm">CANCEL</button>
        </div>
      </div>`
      : '';

    menuContentEl.innerHTML = `
      <div class="menu-campaign-head">
        <h2 class="menu-section-title">CREATE YOUR SANTA — ${esc(selectedCard.shortTitle)}</h2>
        <span class="menu-control-hint">[↑/↓] STAT · [←/→] +/- · [ENTER] LIGHT HEARTH</span>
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
          <div class="creator-points-badge">
            BONUS POINTS: <strong id="creator-points-left">${ptsLeft}</strong> / ${SANTA_CREATOR_BONUS_POOL}
          </div>
        </div>
        <div class="santa-creator-right">
          <div class="creator-stats-list">${statRowsHtml}</div>
          <div class="creator-tip-note">
            Baseline 6/6/6/6 · Distribute up to ${SANTA_CREATOR_BONUS_POOL} bonus points (max 10 each). Earn +1 stat point every 2 winters!
          </div>
        </div>
      </div>
      ${overwriteChooserHtml}
      <div class="menu-cta-bar">
        <button id="btn-creator-back" class="snes-btn snes-btn-muted" type="button">← BACK TO CHALLENGE</button>
        <div style="display:flex; align-items:center; gap:10px;">
          <button id="btn-creator-reset" class="snes-btn" type="button">RESET (6/6/6/6)</button>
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

    menuContentEl.querySelector('#btn-creator-reset').addEventListener('click', () => {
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

  function renderMenuSaves() {
    const rows = SLOT_KEYS.map((_, idx) => {
      const saved = readSaveSlot(idx);
      if (!saved) {
        return `
          <div class="save-slot-row">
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
      const eraName = ERAS[saved.era]?.name || `Era ${saved.era}`;
      const diffLabel = resolveDifficulty(saved.difficulty).label;
      const isConfirmingDelete = pendingDeleteSlot === idx;
      return `
        <div class="save-slot-row">
          <div class="save-slot-meta">
            <strong>SLOT ${idx + 1} — YEAR ${saved.year} · ${esc(eraName)}</strong>
            <span>Santa: ${esc(saved.santa?.name || 'Original Santa')} · Belief: ${Math.round(saved.belief)}% · ${esc(diffLabel)}</span>
          </div>
          <div class="save-slot-actions">
            <button type="button" class="snes-btn snes-btn-pine snes-btn-sm" data-load-slot="${idx}">LOAD</button>
            <button type="button" class="snes-btn snes-btn-primary snes-btn-sm" data-del-slot="${idx}" ${isConfirmingDelete ? 'style="background:#a31621; border-color:#ffd77a; box-shadow:0 0 0 2px #ff5a5f;"' : ''}>${isConfirmingDelete ? 'CONFIRM DELETE?' : 'DELETE'}</button>
          </div>
        </div>
      `;
    }).join('');

    menuContentEl.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:12px;">
        <h2 class="menu-section-title">SAVED GAMES (3 LOCAL SLOTS)</h2>
        <p class="menu-lead">Active slot auto-saves after every committed action and December 26 Winter Chronicle.</p>
        <div class="save-slot-list">${rows}</div>
      </div>
    `;

    menuContentEl.querySelectorAll('[data-load-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        clearPendingDelete();
        const idx = Number(btn.getAttribute('data-load-slot'));
        const loaded = readSaveSlot(idx);
        if (!loaded) return;
        unlockAudio();
        if (isMusicEnabled()) startMusic();
        playSleighBell();
        if (loaded.era >= 2) markDawnCleared();
        if (typeof setActiveSaveSlot === 'function') setActiveSaveSlot(idx);
        onStartState(loaded, `Santa: "Back to Year ${loaded.year}. Let's check the hearth."`, idx);
      });
    });

    menuContentEl.querySelectorAll('[data-del-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-del-slot'));
        playClick();
        if (pendingDeleteSlot === idx) {
          clearPendingDelete();
          deleteSaveSlot(idx);
          renderMenu();
          return;
        }
        clearPendingDelete();
        pendingDeleteSlot = idx;
        pendingDeleteTimer = setTimeout(() => {
          pendingDeleteSlot = null;
          pendingDeleteTimer = null;
          if (menuTab === 'saves') renderMenuSaves();
        }, 4000);
        renderMenuSaves();
      });
    });
  }

  function renderMenuOptions() {
    diffCanvases = new Map();
    menuContentEl.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:14px;">
        <h2 class="menu-section-title">OPTIONS — AUDIO &amp; CUSTOM SEED</h2>
        <div id="menu-options-mount" style="display:flex; flex-direction:column; gap:12px;"></div>
        <div class="audio-controls-box">
          <label class="menu-seed-field" for="input-custom-seed">
            <span>NEW CAMPAIGN SEED</span>
            <input id="input-custom-seed" class="snes-input" type="text" maxlength="20" placeholder="Random" value="${esc(customSeedInput)}" autocomplete="off" spellcheck="false" />
          </label>
          <span>Optional deterministic seed for sharing winter runs.</span>
        </div>
      </div>
    `;
    const mount = menuContentEl.querySelector('#menu-options-mount');
    renderAudioControlsSection(mount, renderMenuOptions);

    const seedInput = menuContentEl.querySelector('#input-custom-seed');
    if (seedInput) {
      seedInput.addEventListener('input', () => {
        customSeedInput = seedInput.value;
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
    saveModalOpen = true;
    modalSaveEl.classList.remove('hidden');
    renderSaveModal();
  }

  function closeSaveModal() {
    clearPendingOverwrite();
    saveModalOpen = false;
    modalSaveEl.classList.add('hidden');
  }

  function renderSaveModal() {
    const activeSlot = typeof getActiveSaveSlot === 'function' ? getActiveSaveSlot() : null;
    const rows = SLOT_KEYS.map((_, idx) => {
      const existing = readSaveSlot(idx);
      const label = existing
        ? `Year ${existing.year} · ${ERAS[existing.era]?.name || 'Era ' + existing.era} · ${Math.round(existing.belief)}% Belief`
        : 'Empty Slot';
      const isConfirmingOverwrite = Boolean(existing) && pendingOverwriteSlot === idx;
      const activeTag = activeSlot === idx ? ' · ACTIVE' : '';
      return `
        <div class="save-slot-row">
          <div class="save-slot-meta">
            <strong>SLOT ${idx + 1}${activeTag}</strong>
            <span>${esc(label)}</span>
          </div>
          <button type="button" class="snes-btn ${isConfirmingOverwrite ? 'snes-btn-primary' : 'snes-btn-pine'} snes-btn-sm" data-write-slot="${idx}" ${isConfirmingOverwrite ? 'style="background:#a31621; border-color:#ffd77a; box-shadow:0 0 0 2px #d4a442;"' : ''}>${isConfirmingOverwrite ? 'OVERWRITE SLOT?' : 'SAVE HERE'}</button>
        </div>
      `;
    }).join('');

    saveModalBodyEl.innerHTML = `<div class="save-slot-list">${rows}</div>`;
    saveModalBodyEl.querySelectorAll('[data-write-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-write-slot'));
        const st = getState();
        if (!st) return;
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
          return;
        }
        clearPendingOverwrite();
        if (typeof setActiveSaveSlot === 'function') setActiveSaveSlot(idx);
        writeSaveSlot(idx, st);
        playSleighBell();
        onSetBark(`Santa: "Saved Year ${st.year} ledger to Slot ${idx + 1}."`);
        closeSaveModal();
        onRenderHub();
      });
    });
  }

  function openOptionsModal() {
    if (!getState()) return;
    optionsModalOpen = true;
    modalOptionsEl.classList.remove('hidden');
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
        <div class="panel-heading" style="margin-bottom:8px;">LIVE CAMPAIGN DIFFICULTY (TAKES EFFECT IMMEDIATELY)</div>
        <div class="difficulty-grid">${diffCards}</div>
      </div>
      <div>
        <div class="panel-heading" style="margin-bottom:8px;">AUDIO &amp; CAMPAIGN SEED</div>
        <div id="modal-audio-mount" style="display:flex; flex-direction:column; gap:10px;"></div>
        <div class="audio-controls-box" style="margin-top:10px;">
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
      modalSeedInput.addEventListener('input', () => {
        customSeedInput = modalSeedInput.value;
      });
    }

    optionsModalBodyEl.querySelectorAll('[data-live-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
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
    });
  }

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
    renderMenu();
  });

  menuBtnOptionsEl.addEventListener('click', () => {
    playClick();
    menuTab = 'options';
    renderMenu();
  });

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
