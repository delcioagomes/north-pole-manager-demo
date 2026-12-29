// North Pole Manager v2 — Christmas Eve Climax Controller
// Extracted from game.js (Sprint 13B): Manual Chimney Drop & 3s Elifoot Simulate Ticker.

import {
  getEffectiveSleighSack,
  buildClimaxRun,
  resolveChristmasEve,
} from '../sim/sim.js';

import { SLEIGH_TUNES } from '../sim/data.js';

import {
  drawClimaxRun,
  drawManualClimaxRun,
  getChimneyHitHalfWidth,
  isPointInEra4Searchlight,
} from '../art/sprites.js';

export { getChimneyHitHalfWidth };

import {
  playClick,
  playDeliveryChime,
  playPushReindeer,
  playSleighWhoosh,
  playSnowCrunch,
  playSpottedAlarm,
} from '../audio/sfx.js';

import { formatPrompt, getActiveInputDevice } from './input.js';

function isReducedMotion() {
  if (typeof document !== 'undefined' && document.body?.classList?.contains('reduced-motion')) {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)')?.matches);
  }
  return false;
}

export function computeManualSkipOutcome(m) {
  if (!m || !Array.isArray(m.houses)) {
    return { mode: 'simulate', skippedBeforeDrop: true };
  }
  const baseDrops = Math.max(0, Math.round(Number(m.dropsMade) || 0));
  const fallingGifts = Array.isArray(m.gifts) ? m.gifts : [];
  if (baseDrops === 0 && fallingGifts.length === 0) {
    return { mode: 'simulate', skippedBeforeDrop: true };
  }

  const sleighX = Number(m.sleighX) || 0;
  const groundY = Number(m.groundY) || 320;
  const gravity = Number(m.gravity) || 720;
  const scrollSpeed = Number(m.baseScrollSpeed) || 165;
  const wind = Number(m.wind) || 0;
  const settledHouseIdx = new Set();
  const claimedBonusIdx = new Set();

  let playerHits = Math.max(0, Math.round(Number(m.hits) || 0));
  let playerWasted = Math.max(0, Math.round(Number(m.wastedGifts) || 0));
  let bonusDrops = Math.max(0, Math.round(Number(m.bonusDrops) || 0));
  let snowBounces = Math.max(0, Math.round(Number(m.snowBounces) || 0));

  const allDeliverableHit = () =>
    m.houses.length > 0 &&
    m.houses.every((hh) => hh.verdict === 'unread' || hh.hit || settledHouseIdx.has(hh.index));

  // Settle any currently falling gifts deterministically along their ballistic arc
  for (const g of fallingGifts) {
    const gy = Number(g.y) || 0;
    const gvy = Number(g.vy) || 0;
    const gvx = Number(g.vx) || 0;
    const gx = Number(g.x) || 0;
    const isCoalGift = Boolean(g.isCoal || g.payloadType === 'coal');
    const landsOnHouse = (h) => {
      const targetY =
        Number.isFinite(Number(h.h)) && Number.isFinite(Number(h.chimneyH))
          ? groundY - Number(h.h) - 22 - Number(h.chimneyH) + 10
          : groundY;
      const dy = Math.max(0, targetY - gy);
      const disc = gvy * gvy + 2 * gravity * dy;
      const dt = (-gvy + Math.sqrt(Math.max(0, disc))) / gravity;
      const landX = gx + (gvx + wind * 0.35) * dt;
      const cw = Number.isFinite(Number(h.chimneyW)) ? Number(h.chimneyW) : 36;
      const chimCxAtLand = (Number(h.chimneyX) || 0) + cw * 0.5 - scrollSpeed * dt;
      return Math.abs(landX - chimCxAtLand) <= getChimneyHitHalfWidth(cw);
    };
    const landsOnRoof = (h) => {
      const roofTopY = Number.isFinite(Number(h.h)) ? groundY - Number(h.h) - 22 + 12 : groundY;
      const dy = Math.max(0, roofTopY - gy);
      const disc = gvy * gvy + 2 * gravity * dy;
      const dt = (-gvy + Math.sqrt(Math.max(0, disc))) / gravity;
      const landX = gx + (gvx + wind * 0.35) * dt;
      const hxAtLand = (Number(h.x) || 0) - scrollSpeed * dt;
      const hw = Number(h.w) || 0;
      if (hw <= 0) return false;
      return landX >= hxAtLand - 6 && landX <= hxAtLand + hw + 6;
    };
    const hitHouse = m.houses.find((h) => !h.hit && !settledHouseIdx.has(h.index) && landsOnHouse(h));
    if (hitHouse) {
      settledHouseIdx.add(hitHouse.index);
      if (hitHouse.verdict !== 'unread') playerHits += 1;
      else snowBounces += 1;
    } else if (!isCoalGift) {
      const hitAlready = m.houses.find((h) => (h.hit || settledHouseIdx.has(h.index)) && h.verdict !== 'unread' && landsOnHouse(h));
      if (hitAlready) {
        if (hitAlready.verdict !== 'coal' && !hitAlready.bonusClaimed && !claimedBonusIdx.has(hitAlready.index)) {
          claimedBonusIdx.add(hitAlready.index);
          bonusDrops += 1;
        } else {
          snowBounces += 1;
        }
      } else if (m.houses.some((h) => (h.hit || settledHouseIdx.has(h.index)) && h.verdict !== 'unread' && landsOnRoof(h))) {
        snowBounces += 1;
      } else if (allDeliverableHit()) {
        snowBounces += 1;
      } else {
        playerWasted += 1;
      }
    } else if (
      allDeliverableHit() ||
      m.houses.some((h) => (h.hit || settledHouseIdx.has(h.index)) && h.verdict !== 'unread' && landsOnHouse(h))
    ) {
      snowBounces += 1;
    }
  }

  // Houses the player already passed or dropped onto count as playerAttempts
  const deliverableCount = m.houses.filter((h) => h.verdict !== 'unread').length;
  const remaining = m.houses.filter(
    (h) =>
      !h.hit &&
      !settledHouseIdx.has(h.index) &&
      h.verdict !== 'unread' &&
      h.chimneyX + h.chimneyW >= sleighX - 40
  );
  const passedCount = Math.max(0, deliverableCount - remaining.length);
  const playerAttempts = Math.max(playerHits, Math.max(0, baseDrops - bonusDrops - snowBounces), passedCount);

  // Auto-deliver ONLY remaining unvisited houses at deterministic 74% accuracy
  let remGifts = Math.max(0, Math.round(Number(m.giftsLeft) || 0));
  let crewHits = 0;
  let crewMisses = 0;
  let crewAttempts = 0;

  remaining.forEach((h, idx) => {
    const isCoal = h.verdict === 'coal';
    if (!isCoal && remGifts <= 0) return;
    if (!isCoal) remGifts -= 1;
    crewAttempts += 1;
    const hitRemaining = ((idx * 37 + (h.index || 0) * 19 + 11) % 100) < 74;
    if (hitRemaining) {
      crewHits += 1;
    } else if (!isCoal) {
      crewMisses += 1;
    }
  });

  return {
    mode: 'manual',
    skippedMidFlight: true,
    skippedBeforeDrop: false,
    playerHits,
    playerAttempts,
    crewHits,
    crewAttempts,
    hits: Math.min(deliverableCount, playerHits + crewHits),
    attempts: Math.max(playerAttempts + crewAttempts, deliverableCount),
    maxStreak: Math.max(0, Math.round(Number(m.maxStreak) || 0)),
    wastedGifts: playerWasted + crewMisses,
    bonusDrops,
    snowBounces,
    pushCount: Math.max(0, Math.round(Number(m.pushCount) || 0)),
  };
}

export function buildSimStopPlan(stops = [], finalReport = {}) {
  const safeStops = Array.isArray(stops) ? stops : [];
  const targetDelivered = Math.max(0, Math.round(Number(finalReport?.giftsDelivered) || 0));
  const demand = Math.max(0, Math.round(Number(finalReport?.demand) || 0));

  const plan = safeStops.map((stop, idx) => {
    if (stop?.verdict === 'unread' || stop?.payloadType === 'skip') {
      return { index: idx, outcome: 'unread', gifts: 0 };
    }
    if (stop?.verdict === 'coal' || stop?.payloadType === 'coal') {
      return { index: idx, outcome: 'coal', gifts: 0 };
    }
    return { index: idx, outcome: 'nice', gifts: 0 };
  });

  const niceEntries = plan.filter((entry) => entry.outcome === 'nice');
  if (niceEntries.length === 0) {
    return { plan, targetDelivered, demand };
  }

  let missCount = 0;
  if (targetDelivered === 0) {
    missCount = niceEntries.length;
  } else if (targetDelivered < niceEntries.length) {
    missCount = niceEntries.length - targetDelivered;
  } else if (demand > 0 && targetDelivered < demand && niceEntries.length >= 2) {
    const missFrac = (demand - targetDelivered) / demand;
    missCount = Math.min(niceEntries.length - 1, Math.floor(missFrac * niceEntries.length));
  }

  const hitCount = niceEntries.length - missCount;
  // Pick the windiest nice stops first as misses so ticker narrative matches weatherGust
  const orderedByWind = [...niceEntries].sort((a, b) => {
    const ga = Number(safeStops[a.index]?.weatherGust) || 0;
    const gb = Number(safeStops[b.index]?.weatherGust) || 0;
    if (ga !== gb) return ga - gb;
    return b.index - a.index;
  });

  const missedSet = new Set(orderedByWind.slice(0, missCount).map((entry) => entry.index));
  const hitEntries = niceEntries.filter((entry) => !missedSet.has(entry.index));

  for (const entry of niceEntries) {
    if (missedSet.has(entry.index)) {
      entry.outcome = 'missed';
      entry.gifts = 0;
    }
  }

  if (hitCount > 0 && targetDelivered > 0) {
    const base = Math.floor(targetDelivered / hitCount);
    const rem = targetDelivered % hitCount;
    hitEntries.forEach((entry, rank) => {
      entry.outcome = 'delivered';
      entry.gifts = base + (rank < rem ? 1 : 0);
    });
  }

  return { plan, targetDelivered, demand };
}

export function createClimaxController({
  topbarEl,
  stageEl,
  sidebarEl,
  canvasEl,
  tickerEl,
  simControlsEl,
  timerLabelEl,
  stopsLabelEl,
  progressFillEl,
  manualControlsEl,
  manualGiftsLeftEl,
  manualHitsLabelEl,
  manualStreakLabelEl,
  btnManualDropEl,
  btnManualPushEl,
  btnManualSkipEl,
  getState,
  getPaletteKey,
  isClimaxScreen,
  getCraftBonus,
  renderTopBar,
  onShowClimax,
  onFinishRun,
}) {
  let mode = 'simulate'; // 'manual' | 'simulate'
  let sim = null;
  let manual = null;

  /* ==========================================================================
   * MANUAL CHIMNEY GIFT-DROP MINI-GAME (EXACT AIM-ARC + HIT-STOP)
   * ======================================================================== */

  function computeManualTriggerX(m) {
    const pushed = m.elapsed < m.pushActiveUntil;
    const scrollSpeed = m.baseScrollSpeed * (pushed ? 1.38 : 1.0);
    const dropX0 = m.sleighX - 4;
    const dropY0 = m.sleighY + 12;
    const initVx = Number(m.dropInitVx) || 0;
    const initVy = m.dropInitVy || 95;
    const gravity = m.gravity || 720;
    const targetHouse =
      m.houses.find((h) => !h.hit && h.verdict !== 'unread' && h.chimneyX + h.chimneyW >= m.sleighX - 40) ||
      m.houses.find((h) => !h.hit && h.verdict !== 'unread') ||
      m.houses[0];
    const chimneyY = targetHouse
      ? m.groundY - targetHouse.h - 22 - targetHouse.chimneyH + 10
      : m.groundY - 122;
    const dy = Math.max(8, chimneyY - dropY0);
    const tHit = (-initVy + Math.sqrt(Math.max(0, initVy * initVy + 2 * gravity * dy))) / Math.max(1, gravity);
    const giftShift = (initVx + m.wind * 0.35) * tHit;
    const chimneyShift = scrollSpeed * tHit;
    return dropX0 + giftShift + chimneyShift;
  }

  function isNextDropCoal(m) {
    if (!m) return false;
    const triggerX = computeManualTriggerX(m);
    const nearCoal = m.houses.find(
      (h) =>
        !h.hit &&
        h.verdict === 'coal' &&
        Math.abs(h.chimneyX + h.chimneyW * 0.5 - triggerX) <= 105
    );
    if (nearCoal) return true;
    const nextDeliverable = m.houses.find(
      (h) => !h.hit && h.verdict !== 'unread' && h.chimneyX + h.chimneyW >= triggerX - 60
    );
    return Boolean(nextDeliverable && nextDeliverable.verdict === 'coal');
  }

  function updateManualHudUI() {
    if (!manual) return;

    if (manualGiftsLeftEl) manualGiftsLeftEl.textContent = String(manual.giftsLeft);
    if (manualHitsLabelEl) manualHitsLabelEl.textContent = `${manual.hits} / ${manual.houses.length}`;
    if (manualStreakLabelEl) manualStreakLabelEl.textContent = String(manual.streak);

    const coalReady = isNextDropCoal(manual);
    if (btnManualDropEl) btnManualDropEl.disabled = manual.finished || (!coalReady && manual.giftsLeft <= 0);

    const pushCd = Math.max(0, manual.pushCooldownUntil - manual.elapsed);
    if (btnManualPushEl) {
      btnManualPushEl.disabled = manual.finished || pushCd > 0;
      const subEl = btnManualPushEl.querySelector('.btn-sub');
      if (subEl) {
        subEl.textContent =
          pushCd > 0
            ? `RECOVERING (${pushCd.toFixed(1)}s)`
            : `BURST SPEED · PUSHED ${manual.pushCount}x`;
      }
    }
  }

  function startManual() {
    const st = getState();
    if (!st || !canvasEl) return;

    const run = buildClimaxRun(st);
    const sack = getEffectiveSleighSack(st);
    const tune = SLEIGH_TUNES[st.preFlight.sleighTune] || SLEIGH_TUNES.balanced;

    const cw = canvasEl.width; // 960
    const ch = canvasEl.height; // 540
    const groundY = Math.round(ch * 0.84);
    const era = Math.max(1, Math.min(4, Number(st?.era || 1)));
    const era3HouseHeights = [66, 98, 76, 108, 64, 92, 104, 78];
    const era3ChimneyHeights = [22, 46, 30, 54, 24, 42, 50, 28];

    const houses = run.stops.map((stop, idx) => {
      const hw = 136;
      const hh = era === 3
        ? era3HouseHeights[idx % era3HouseHeights.length]
        : era === 1
          ? 74 + (idx % 2) * 6
          : 74 + (idx % 3) * 10;
      const spacing = 360 + (idx % 2) * 34;
      const hx = cw + 60 + idx * spacing;
      const baseChimW = Math.round(Math.max(30, Math.min(54, 34 * (stop.windowSec / 1.5))));
      const chimW = era === 1 ? Math.min(58, baseChimW + 6) : baseChimW;
      const chimH = era === 3 ? era3ChimneyHeights[idx % era3ChimneyHeights.length] : 26;
      const chimOffset = 34 + (idx % 3) * 26;

      return {
        index: idx,
        id: stop.id,
        name: stop.name,
        family: stop.family,
        sender: stop.sender || stop.name,
        verdict: stop.verdict || 'nice',
        payloadType: stop.payloadType || 'gift',
        consequenceLine: stop.consequenceLine || null,
        x: hx,
        w: hw,
        h: hh,
        chimneyOffset: chimOffset,
        chimneyX: hx + chimOffset,
        chimneyW: chimW,
        chimneyH: chimH,
        weatherGust: stop.weatherGust,
        hit: false,
        coalHit: false,
        bonusClaimed: false,
      };
    });

    const windDamp = Math.max(0, Math.min(0.6, Number(run.sleighBayWindDamp) || 0));
    const windScale = era === 1 ? 140 : era === 2 ? 220 : 240;
    const initialWind = Math.round((houses[0]?.weatherGust || 0) * windScale);

    mode = 'manual';
    sim = null;
    manual = {
      run,
      era,
      windDamp,
      elapsed: 0,
      hitStopUntil: 0,
      shakeTimer: 0,
      shakeDuration: 0.18,
      shakeAmp: 6,
      sleighX: Math.round(cw * 0.24),
      sleighY: Math.round(ch * 0.21),
      baseSleighY: Math.round(ch * 0.21),
      sickWobble: run.sickWobble || 0,
      scrollX: 0,
      baseScrollSpeed: 165 * (run.sleighSpeedMult || 1.0) * (tune.speedMod || 1.0),
      gravity: 720,
      dropInitVx: 0,
      dropInitVy: 95,
      wind: initialWind,
      targetWind: initialWind,
      smokeGustActive: false,
      smokeGustDir: 1,
      smokeGustIdx: -1,
      spottedFlashUntil: -1,
      spottedCount: 0,
      groundY,
      houses,
      gifts: [],
      particles: [],
      banners: [],
      giftsLeft: sack.totalGifts,
      dropsMade: 0,
      hits: 0,
      streak: 0,
      maxStreak: 0,
      wastedGifts: 0,
      bonusDrops: 0,
      snowBounces: 0,
      pushCount: 0,
      pushActiveUntil: 0,
      pushCooldownUntil: 0,
      lastDropAt: -1,
      emptySince: null,
      finished: false,
    };

    if (stageEl) stageEl.classList.add('is-manual');
    if (sidebarEl) sidebarEl.classList.add('hidden');
    if (simControlsEl) simControlsEl.classList.add('hidden');
    if (manualControlsEl) manualControlsEl.classList.remove('hidden');

    if (typeof renderTopBar === 'function' && topbarEl) {
      renderTopBar(topbarEl, st, false);
    }
    updateManualHudUI();
    if (typeof onShowClimax === 'function') onShowClimax();
  }

  function dropGift() {
    if (!manual || manual.finished || !isClimaxScreen() || mode !== 'manual') return;
    const coalDrop = isNextDropCoal(manual);
    if (!coalDrop && manual.giftsLeft <= 0) return;
    if (manual.elapsed - manual.lastDropAt < 0.18) return;

    manual.lastDropAt = manual.elapsed;
    if (!coalDrop) {
      manual.giftsLeft -= 1;
    }
    manual.dropsMade += 1;
    playClick();

    const dropX0 = manual.sleighX - 4;
    const dropY0 = manual.sleighY + 12;
    const dropInitVx = Number(manual.dropInitVx) || 0;
    const dropInitVy = manual.dropInitVy || 95;

    manual.gifts.push({
      x: dropX0,
      y: dropY0,
      vx: dropInitVx,
      vy: dropInitVy,
      colorIdx: manual.dropsMade,
      payloadType: coalDrop ? 'coal' : 'gift',
    });

    // Era 4 (Malls & Crossroads): sweeping searchlight check on drop
    if (manual.era >= 4 && canvasEl) {
      const cw = canvasEl.width;
      const ch = canvasEl.height;
      const targetHouse =
        manual.houses.find((h) => !h.hit && h.verdict !== 'unread' && h.chimneyX + h.chimneyW >= manual.sleighX - 40) ||
        manual.houses[0];
      const chimY = targetHouse
        ? manual.groundY - targetHouse.h - 22 - targetHouse.chimneyH + 10
        : manual.groundY - 122;
      const dy = Math.max(8, chimY - dropY0);
      const dtDrop = (-dropInitVy + Math.sqrt(Math.max(0, dropInitVy * dropInitVy + 2 * manual.gravity * dy))) / Math.max(1, manual.gravity);
      const impactX = dropX0 + (dropInitVx + manual.wind * 0.35) * dtDrop;
      const inBeam =
        isPointInEra4Searchlight(dropX0, dropY0, cw, ch, manual.elapsed) ||
        isPointInEra4Searchlight(impactX, chimY, cw, ch, manual.elapsed);
      if (inBeam) {
        manual.spottedCount = (manual.spottedCount || 0) + 1;
        manual.spottedFlashUntil = manual.elapsed + 0.9;
        if (manual.streak > 0) {
          manual.streak = Math.max(0, manual.streak - 1);
        }
        manual.banners.push({
          x: dropX0,
          y: Math.max(58, dropY0 - 38),
          text: 'SPOTTED!',
          kind: 'miss',
          life: 0.95,
        });
        spawnParticles(manual, dropX0, dropY0, 'gold', 8);
        playSpottedAlarm();
      }
    }

    updateManualHudUI();
  }

  function pushReindeer() {
    if (!manual || manual.finished || !isClimaxScreen() || mode !== 'manual') return;
    if (manual.elapsed < manual.pushCooldownUntil) return;
    playPushReindeer();
    playSleighWhoosh();
    manual.pushCount += 1;
    manual.pushActiveUntil = manual.elapsed + 2.8;
    manual.pushCooldownUntil = manual.elapsed + 3.6;
    updateManualHudUI();
  }

  function spawnParticles(m, x, y, kind, count) {
    const christmasPalette = ['gold', 'crimson', 'pine', 'snow'];
    for (let k = 0; k < count; k++) {
      const angle = (Math.PI * 2 * k) / count + (k % 2) * 0.22;
      const isBurst = kind === 'christmas' || kind === 'gold';
      const speed = kind === 'christmas'
        ? 85 + (k % 5) * 42
        : kind === 'soot'
          ? 52 + (k % 4) * 32
          : kind === 'gold'
            ? 70 + (k % 4) * 38
            : 45 + (k % 3) * 28;
      m.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (isBurst ? 68 : kind === 'soot' ? 74 : 30),
        size: kind === 'christmas' ? (k % 3 === 0 ? 6 : 4) : kind === 'soot' ? (5 + (k % 3) * 2) : kind === 'gold' ? 5 : 4,
        kind,
        colorKey: kind === 'christmas' ? christmasPalette[k % christmasPalette.length] : null,
        star: kind === 'christmas' && k % 3 === 0,
        life: (kind === 'christmas' ? 0.62 : kind === 'soot' ? 0.72 : 0.55) + (k % 3) * 0.12,
      });
    }
  }

  function finishManualRun() {
    const m = manual;
    const st = getState();
    if (!m || !st) return;
    const bonusDrops = m.bonusDrops || 0;
    const snowBounces = m.snowBounces || 0;
    const deliverableCount = m.houses.filter((h) => h.verdict !== 'unread').length;
    const attempts = Math.max(m.hits, Math.max(0, m.dropsMade - bonusDrops - snowBounces), deliverableCount);
    const nextState = resolveChristmasEve(st, {
      mode: 'manual',
      hits: m.hits,
      attempts,
      maxStreak: m.maxStreak,
      wastedGifts: m.wastedGifts,
      bonusDrops,
      pushCount: m.pushCount,
      craftPolishBonus: typeof getCraftBonus === 'function' ? getCraftBonus() : 0,
    });
    reset();
    if (typeof onFinishRun === 'function') onFinishRun(nextState);
  }

  function stepManual(dt) {
    const m = manual;
    if (!m || m.finished) return;

    m.elapsed += dt;
    const reducedMotion = isReducedMotion();
    if (reducedMotion) {
      m.shakeTimer = 0;
      m.hitStopUntil = 0;
    } else {
      if (m.shakeTimer > 0) {
        m.shakeTimer = Math.max(0, m.shakeTimer - dt);
      }
      // Crisp 40ms hit-stop freeze on chimney bullseye
      if (m.elapsed < m.hitStopUntil) {
        return;
      }
    }

    const pushed = m.elapsed < m.pushActiveUntil;
    const currentScrollSpeed = m.baseScrollSpeed * (pushed ? 1.38 : 1.0);
    const scrollDelta = currentScrollSpeed * dt;
    m.scrollX += scrollDelta;

    for (const h of m.houses) {
      h.x -= scrollDelta;
      h.chimneyX = h.x + h.chimneyOffset;
    }

    const windDamp = Math.max(0, Math.min(0.6, Number(m.run?.sleighBayWindDamp ?? m.windDamp) || 0));
    const upcoming = m.houses.find((h) => h.x + h.w > m.sleighX - 20) || m.houses[m.houses.length - 1];
    const windScale = m.era === 1 ? 140 : m.era === 2 ? 220 : 260;
    let baseTargetWind = upcoming ? Math.round((upcoming.weatherGust || 0) * windScale) : 0;

    // Era 2 (Age of Letters): periodic mild chimney smoke gusts every ~4s
    if (m.era === 2 && m.elapsed >= 2.0) {
      const gustPeriod = 4.0;
      const gustIdx = Math.floor((m.elapsed - 2.0) / gustPeriod);
      const gustPhase = (m.elapsed - 2.0) % gustPeriod;
      const gustActive = gustPhase < 1.35;
      const gustDir = gustIdx % 2 === 0 ? 1 : -1;
      m.smokeGustActive = gustActive;
      m.smokeGustDir = gustDir;
      if (gustActive) {
        baseTargetWind += Math.round(gustDir * 32 * (1 - windDamp));
        if (gustIdx !== m.smokeGustIdx) {
          m.smokeGustIdx = gustIdx;
          const puffSource = upcoming || m.houses[0];
          const px0 = puffSource ? puffSource.chimneyX + puffSource.chimneyW * 0.5 : (canvasEl?.width || 960) * 0.6;
          const py0 = puffSource ? m.groundY - puffSource.h - 22 - puffSource.chimneyH - 6 : m.groundY - 120;
          for (let k = 0; k < 10; k++) {
            m.particles.push({
              x: px0 + (k - 5) * 6,
              y: py0 - (k % 3) * 10,
              vx: gustDir * (95 + (k % 4) * 26) * (1 - windDamp),
              vy: -14 - (k % 3) * 8,
              size: 7 + (k % 3) * 2,
              kind: 'smoke',
              life: 0.9 + (k % 3) * 0.18,
            });
          }
        }
      }
    } else {
      m.smokeGustActive = false;
    }

    m.targetWind = baseTargetWind;
    m.wind += (m.targetWind - m.wind) * Math.min(1, dt * 2.4);
    if (m.sickWobble > 0) {
      // Gentle sinusoidal vertical sway & slight wind wobble when Santa is sick (never slowing scroll or damped by sleigh bay!)
      m.sleighY = m.baseSleighY + Math.sin(m.elapsed * 3.1) * 9 * m.sickWobble;
      m.wind += Math.sin(m.elapsed * 2.2) * 28 * m.sickWobble * dt;
    }

    const allDeliverableHit = () =>
      Array.isArray(m.houses) &&
      m.houses.length > 0 &&
      m.houses.every((hh) => hh.verdict === 'unread' || hh.hit);

    const remainingGifts = [];
    for (const g of m.gifts) {
      g.vy += m.gravity * dt;
      g.x += ((Number(g.vx) || 0) + m.wind * 0.35) * dt;
      g.y += g.vy * dt;

      let resolved = false;
      for (const h of m.houses) {
        const hy = m.groundY - h.h;
        const roofTopY = hy - 22;
        const chimTopY = roofTopY - h.chimneyH + 10;
        const chimCx = h.chimneyX + h.chimneyW * 0.5;
        const hitHalfW = getChimneyHitHalfWidth(h.chimneyW);

        if (
          Math.abs(g.x - chimCx) <= hitHalfW &&
          g.y >= chimTopY - 12 &&
          g.y <= chimTopY + 30
        ) {
          resolved = true;
          if (h.verdict === 'unread') {
            m.snowBounces = (m.snowBounces || 0) + 1;
            m.banners.push({
              x: chimCx,
              y: chimTopY - 26,
              text: `UNANSWERED — RODE PAST ${String(h.sender || h.name).toUpperCase()}`,
              kind: 'miss',
              life: 1.0,
            });
            spawnParticles(m, chimCx, chimTopY, 'snow', 8);
            playClick();
          } else if (!h.hit) {
            const isCoalStop = h.verdict === 'coal' || g.payloadType === 'coal';
            h.hit = true;
            h.coalHit = isCoalStop;
            m.hits += 1;
            m.streak += 1;
            m.maxStreak = Math.max(m.maxStreak, m.streak);
            if (!reducedMotion) {
              m.hitStopUntil = m.elapsed + 0.04;
              m.shakeTimer = 0.18;
              m.shakeDuration = 0.18;
              m.shakeAmp = isCoalStop ? 5 : 6;
            }

            if (isCoalStop) {
              const coalText = h.consequenceLine || `Dropped coal at ${h.name}!`;
              m.banners.push({
                x: chimCx,
                y: chimTopY - 26,
                text: String(coalText).slice(0, 56),
                kind: 'coal',
                life: 1.35,
              });
              m.banners.push({
                x: chimCx,
                y: chimTopY - 54,
                text: 'POOF! LUMP OF COAL!',
                kind: 'coal',
                life: 1.05,
              });
              spawnParticles(m, chimCx, chimTopY, 'soot', 18);
              playDeliveryChime(m.streak);
            } else {
              const niceText = h.consequenceLine || `Delivered to ${h.name}!`;
              m.banners.push({
                x: chimCx,
                y: chimTopY - 26,
                text: String(niceText).slice(0, 56),
                kind: 'hit',
                life: 1.25,
              });
              m.banners.push({
                x: chimCx,
                y: chimTopY - 54,
                text: m.streak >= 2 ? `+STREAK x${m.streak}!` : '+STREAK!',
                kind: 'streak',
                life: 1.05,
              });
              spawnParticles(m, chimCx, chimTopY, 'christmas', 18);
              playDeliveryChime(m.streak);
            }
          } else {
            const isCoalGift = Boolean(g.isCoal || g.payloadType === 'coal');
            if (!isCoalGift && h.verdict !== 'coal' && !h.bonusClaimed) {
              // Spare gift into the chimney mouth of an already-hit non-coal house triggers BONUS CHEER once per house
              h.bonusClaimed = true;
              m.bonusDrops = (m.bonusDrops || 0) + 1;
              m.banners.push({
                x: chimCx,
                y: chimTopY - 26,
                text: m.bonusDrops <= 3 ? 'BONUS CHEER! +2 MORALE' : 'BONUS CHEER! (MAX MORALE)',
                kind: 'streak',
                life: 1.1,
              });
              spawnParticles(m, chimCx, chimTopY, 'gold', 14);
              playDeliveryChime(m.streak);
            } else if (!isCoalGift) {
              // Repeat spare gift or spare gift into a coal chimney does not award extra morale or lower accuracy
              m.snowBounces = (m.snowBounces || 0) + 1;
              m.banners.push({
                x: chimCx,
                y: chimTopY - 26,
                text: h.coalHit || h.verdict === 'coal' ? 'ALREADY SOOTED!' : 'ALREADY LIT!',
                kind: h.coalHit || h.verdict === 'coal' ? 'coal' : 'hit',
                life: 0.85,
              });
              spawnParticles(m, chimCx, chimTopY, h.coalHit || h.verdict === 'coal' ? 'soot' : 'gold', 6);
              playClick();
            } else {
              m.snowBounces = (m.snowBounces || 0) + 1;
              m.banners.push({
                x: chimCx,
                y: chimTopY - 26,
                text: h.coalHit ? 'ALREADY SOOTED!' : 'ALREADY LIT!',
                kind: h.coalHit ? 'coal' : 'hit',
                life: 0.85,
              });
              spawnParticles(m, chimCx, chimTopY, h.coalHit ? 'soot' : 'gold', 6);
              playClick();
            }
          }
          break;
        }

        if (
          g.x >= h.x - 6 &&
          g.x <= h.x + h.w + 6 &&
          g.y >= roofTopY + 12 &&
          g.y <= m.groundY
        ) {
          resolved = true;
          const isCoalGift = Boolean(g.isCoal || g.payloadType === 'coal');
          if (allDeliverableHit() || (h.hit && !isCoalGift)) {
            // Wide roof hit on an already-hit house, or harmless extra miss once all deliverable houses are hit
            m.snowBounces = (m.snowBounces || 0) + 1;
            spawnParticles(m, g.x, g.y, 'snow', 6);
            m.banners.push({
              x: g.x,
              y: g.y - 22,
              text: 'SNOW BOUNCE',
              kind: 'hit',
              life: 0.75,
            });
            playSnowCrunch();
          } else {
            m.streak = 0;
            if (!isCoalGift) m.wastedGifts += 1;
            spawnParticles(m, g.x, g.y, 'snow', 10);
            m.banners.push({
              x: g.x,
              y: g.y - 22,
              text: 'MISSED!',
              kind: 'miss',
              life: 0.9,
            });
            playDeliveryChime(false);
          }
          break;
        }
      }

      if (!resolved && g.y >= m.groundY - 4) {
        resolved = true;
        const isCoalGift = Boolean(g.isCoal || g.payloadType === 'coal');
        if (allDeliverableHit()) {
          m.snowBounces = (m.snowBounces || 0) + 1;
          spawnParticles(m, g.x, m.groundY - 4, 'snow', 6);
          m.banners.push({
            x: g.x,
            y: m.groundY - 28,
            text: 'SNOW BOUNCE',
            kind: 'hit',
            life: 0.75,
          });
          playSnowCrunch();
        } else {
          m.streak = 0;
          if (!isCoalGift) m.wastedGifts += 1;
          spawnParticles(m, g.x, m.groundY - 4, 'snow', 10);
          m.banners.push({
            x: g.x,
            y: m.groundY - 28,
            text: 'MISSED!',
            kind: 'miss',
            life: 0.9,
          });
          playSnowCrunch();
          playDeliveryChime(false);
        }
      }

      if (!resolved) {
        remainingGifts.push(g);
      }
    }
    m.gifts = remainingGifts;

    m.particles = m.particles.filter((p) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.kind === 'smoke' ? 12 : 180) * dt;
      return p.life > 0;
    });

    m.banners = m.banners.filter((b) => {
      b.life -= dt;
      b.y -= 34 * dt;
      return b.life > 0;
    });

    updateManualHudUI();

    const lastHouse = m.houses[m.houses.length - 1];
    const allHousesPassed = lastHouse && lastHouse.x + lastHouse.w < 40;
    const hasCoalRemaining = m.houses.some((h) => !h.hit && h.verdict === 'coal' && h.x + h.w > m.sleighX - 40);
    const allOut = m.giftsLeft <= 0 && m.gifts.length === 0 && !hasCoalRemaining;
    if (allOut && m.emptySince === null) {
      m.emptySince = m.elapsed;
      m.banners.push({
        x: Math.round((canvasEl?.width || 960) * 0.5),
        y: Math.round((canvasEl?.height || 540) * 0.34),
        text: 'SACK EMPTY — GLIDING HOME!',
        kind: 'hit',
        life: 0.9,
      });
    }
    const emptyGraceDone = m.emptySince !== null && m.elapsed - m.emptySince >= 0.85;

    if (allHousesPassed || emptyGraceDone) {
      m.finished = true;
      finishManualRun();
    }
  }

  /* ==========================================================================
   * SIMULATE RUN — SNAPPY 3-SECOND ELIFOOT DELIVERY TICKER (ZERO FAKE BUTTONS)
   * ======================================================================== */

  function appendTicker(msg, tone = 'good') {
    if (!tickerEl) return;
    const div = document.createElement('div');
    div.className = `ticker-entry ticker-${tone}`;
    div.textContent = msg;
    tickerEl.prepend(div);
  }

  function updateSimControlsUI() {
    if (!sim) return;
    const ratio = sim.elapsed / sim.run.durationSec;
    const displayTime = ratio * sim.displayDurationSec;

    if (timerLabelEl) timerLabelEl.textContent = `${displayTime.toFixed(1)}s / ${sim.displayDurationSec.toFixed(1)}s`;
    if (stopsLabelEl) {
      stopsLabelEl.textContent = `GIFTS: ${sim.deliveredGifts}/${sim.demand} · STOPS: ${sim.stopsHit}/${sim.run.stops.length}`;
    }
    if (progressFillEl) progressFillEl.style.width = `${Math.min(100, ratio * 100).toFixed(1)}%`;
  }

  function startSimulate() {
    const st = getState();
    if (!st) return;

    const run = buildClimaxRun(st);
    const craftPolishBonus = typeof getCraftBonus === 'function' ? getCraftBonus() : 0;
    // Pure sim.js: pre-compute exact Dec 26 outcome once so ticker & visuals match the Chronicle 1:1
    const finalState = resolveChristmasEve(st, {
      mode: 'simulate',
      craftPolishBonus,
    });
    const report = finalState?.lastReport || {};
    const { plan: stopPlan, targetDelivered, demand } = buildSimStopPlan(run.stops, report);

    mode = 'simulate';
    manual = null;
    sim = {
      run,
      finalState,
      stopPlan,
      targetDelivered,
      demand,
      deliveredGifts: 0,
      displayDurationSec: 3.0, // Snappy 3-second Elifoot ticker!
      elapsed: 0,
      nextStopIdx: 0,
      stopsHit: 0,
      simGiftsLeft: targetDelivered,
      houses: run.stops.map((s) => ({
        id: s.id,
        name: s.name,
        sender: s.sender || s.name,
        verdict: s.verdict || null,
        payloadType: s.payloadType || 'gift',
        lit: false,
        delivered: false,
        coal: false,
        unread: s.verdict === 'unread',
      })),
      currentRegion: run.stops[0]?.name || 'North Pole Takeoff',
      finished: false,
    };

    if (stageEl) stageEl.classList.remove('is-manual');
    if (sidebarEl) sidebarEl.classList.remove('hidden');
    if (simControlsEl) simControlsEl.classList.remove('hidden');
    if (manualControlsEl) manualControlsEl.classList.add('hidden');

    if (tickerEl) tickerEl.innerHTML = '';
    appendTicker(
      `0.0s — Sleigh airborne! ${run.stops.length} stops ahead (${run.giftName}). Demand: ${demand} gifts.`,
      'good'
    );

    if (typeof renderTopBar === 'function' && topbarEl) {
      renderTopBar(topbarEl, st, false);
    }
    updateSimControlsUI();
    if (typeof onShowClimax === 'function') onShowClimax();
  }

  function stepSimulate(dt) {
    if (!sim || sim.finished) return;

    const baseRate = sim.run.durationSec / sim.displayDurationSec; // 20s / 3s
    sim.elapsed = Math.min(sim.run.durationSec, sim.elapsed + dt * baseRate);

    while (sim.nextStopIdx < sim.run.stops.length && sim.elapsed >= sim.run.stops[sim.nextStopIdx].arriveSec) {
      const stop = sim.run.stops[sim.nextStopIdx];
      const house = sim.houses[sim.nextStopIdx];
      const entry = sim.stopPlan[sim.nextStopIdx] || { outcome: 'missed', gifts: 0 };
      sim.currentRegion = stop.name;
      const dispT = ((sim.elapsed / sim.run.durationSec) * sim.displayDurationSec).toFixed(1);

      if (entry.outcome === 'unread') {
        house.lit = false;
        house.delivered = false;
        house.coal = false;
        house.unread = true;
        playClick();
        appendTicker(
          `${dispT}s — Unanswered letter from ${stop.sender || stop.name} — rode past in silence.`,
          'warn'
        );
      } else if (entry.outcome === 'coal') {
        house.lit = false;
        house.delivered = false;
        house.coal = true;
        sim.stopsHit += 1;
        playDeliveryChime(false);
        appendTicker(
          `${dispT}s — ${stop.consequenceLine || `Dropped coal at ${stop.name}!`} (${sim.deliveredGifts}/${sim.demand} gifts)`,
          'warn'
        );
      } else if (entry.outcome === 'missed' || entry.gifts <= 0) {
        house.lit = false;
        house.delivered = false;
        house.coal = false;
        playDeliveryChime(false);
        const reason =
          sim.targetDelivered <= 0
            ? 'Sack empty — waved from the snowy roof.'
            : Number(stop.weatherGust) < -0.05
              ? 'Crosswind rattled the chimney drop!'
              : 'Flew wide — no gift landed.';
        appendTicker(
          `${dispT}s — ${stop.name}: ${reason} (0 gifts · ${sim.deliveredGifts}/${sim.demand})`,
          'warn'
        );
      } else {
        const dropped = entry.gifts;
        sim.simGiftsLeft = Math.max(0, sim.simGiftsLeft - dropped);
        sim.deliveredGifts += dropped;
        house.lit = true;
        house.delivered = true;
        house.coal = false;
        sim.stopsHit += 1;
        playDeliveryChime(true);
        const giftWord = dropped === 1 ? 'gift' : 'gifts';
        appendTicker(
          `${dispT}s — ${stop.consequenceLine || `Delivered to ${stop.name}!`} (+${dropped} ${giftWord} · ${sim.deliveredGifts}/${sim.demand})`,
          'good'
        );
      }
      sim.nextStopIdx += 1;
    }

    updateSimControlsUI();

    if (sim.elapsed >= sim.run.durationSec) {
      sim.finished = true;
      const finalState = sim.finalState;
      const exactDelivered = Number(finalState?.lastReport?.giftsDelivered ?? sim.deliveredGifts);
      appendTicker(
        `${sim.displayDurationSec.toFixed(1)}s — Route complete: ${exactDelivered} / ${sim.demand} gifts delivered!`,
        exactDelivered > 0 ? 'good' : 'warn'
      );
      reset();
      if (typeof onFinishRun === 'function') onFinishRun(finalState);
    }
  }

  function step(dt) {
    if (mode === 'manual' && manual && !manual.finished) {
      stepManual(dt);
    } else if (mode === 'simulate' && sim && !sim.finished) {
      stepSimulate(dt);
    }
  }

  function draw(time) {
    if (!canvasEl) return;
    const ctx = canvasEl.getContext('2d');
    const pal = getPaletteKey();
    const st = getState();

    if (mode === 'manual' && manual) {
      const m = manual;
      const pushed = m.elapsed < m.pushActiveUntil;
      const currentScrollSpeed = m.baseScrollSpeed * (pushed ? 1.38 : 1.0);
      const reducedMotion = isReducedMotion();
      let shakeX = 0;
      let shakeY = 0;
      if (!reducedMotion && m.shakeTimer > 0) {
        const frac = m.shakeTimer / (m.shakeDuration || 0.18);
        const mag = (m.shakeAmp || 6) * frac;
        shakeX = Math.round(Math.sin(m.elapsed * 95) * mag);
        shakeY = Math.round(Math.cos(m.elapsed * 78) * mag);
      }
      const isSpotted = m.elapsed < (m.spottedFlashUntil ?? -1);
      const nextDropCoal = isNextDropCoal(m);
      const dropKey = formatPrompt('drop');
      const inputDevice = getActiveInputDevice();
      const isGamepad = inputDevice === 'gamepad';
      const isTouch = inputDevice === 'touch';
      const dropVerb = isGamepad ? `PRESS ${dropKey}` : `PRESS ${dropKey} OR CLICK`;
      const dropPrompt = nextDropCoal
        ? isTouch
          ? 'TAP TO DROP COAL!'
          : `${dropVerb} TO DROP COAL!`
        : m.giftsLeft > 0
          ? isTouch
            ? 'TAP TO DROP GIFT!'
            : `${dropVerb} TO DROP GIFT`
          : 'SACK EMPTY — GLIDING HOME!';
      drawManualClimaxRun(
        ctx,
        { x: 0, y: 0, w: canvasEl.width, h: canvasEl.height },
        pal,
        {
          era: Number(st?.era || 1),
          sleighX: m.sleighX,
          sleighY: m.sleighY,
          scrollX: m.scrollX,
          scrollSpeed: currentScrollSpeed,
          wind: m.wind,
          gravity: m.gravity,
          dropInitVx: Number(m.dropInitVx) || 0,
          dropInitVy: m.dropInitVy || 95,
          nextDropCoal,
          dropPrompt,
          reindeer: st?.upgrades.includes('twin_runner_sleigh') ? 4 : 3,
          pushed,
          smokeGustActive: Boolean(m.smokeGustActive),
          smokeGustDir: m.smokeGustDir || 1,
          searchlightTime: m.elapsed,
          spottedFlash: isSpotted && !reducedMotion,
          spottedStatic: isSpotted && reducedMotion,
          houses: m.houses,
          gifts: m.gifts,
          particles: m.particles,
          banners: m.banners,
          giftsLeft: m.giftsLeft,
          bonusDrops: m.bonusDrops || 0,
          streak: m.streak,
          reducedMotion,
          finished: m.finished,
          shakeX,
          shakeY,
        },
        time
      );
    } else if (sim) {
      const progress = sim.elapsed / sim.run.durationSec;
      drawClimaxRun(
        ctx,
        { x: 0, y: 0, w: canvasEl.width, h: canvasEl.height },
        pal,
        {
          era: Number(st?.era || 1),
          progress,
          delivered: sim.stopsHit,
          reindeer: st?.upgrades.includes('twin_runner_sleigh') ? 4 : 3,
          houses: sim.houses,
          region: sim.currentRegion,
          giftsLeft: sim.simGiftsLeft,
        },
        time
      );
    }
  }

  function reset() {
    sim = null;
    manual = null;
  }

  // Bind Climax UI controls once
  if (canvasEl) {
    canvasEl.addEventListener('click', () => {
      if (isClimaxScreen() && mode === 'manual') {
        dropGift();
      }
    });
  }
  if (btnManualDropEl) {
    btnManualDropEl.addEventListener('click', dropGift);
  }
  if (btnManualPushEl) {
    btnManualPushEl.addEventListener('click', pushReindeer);
  }
  function skipManualToSim() {
    if (!manual || manual.finished) return;
    playClick();
    manual.finished = true;
    const st = getState();
    const craftPolishBonus = typeof getCraftBonus === 'function' ? getCraftBonus() : 0;
    const outcome = computeManualSkipOutcome(manual);
    const nextState =
      outcome.mode === 'simulate'
        ? resolveChristmasEve(st, { mode: 'simulate', craftPolishBonus })
        : resolveChristmasEve(st, {
            mode: 'manual',
            skippedMidFlight: true,
            playerHits: outcome.playerHits,
            playerAttempts: outcome.playerAttempts,
            crewHits: outcome.crewHits,
            crewAttempts: outcome.crewAttempts,
            hits: outcome.hits,
            attempts: outcome.attempts,
            maxStreak: outcome.maxStreak,
            wastedGifts: outcome.wastedGifts,
            bonusDrops: outcome.bonusDrops || 0,
            pushCount: outcome.pushCount,
            craftPolishBonus,
          });
    reset();
    if (typeof onFinishRun === 'function') onFinishRun(nextState);
  }

  if (btnManualSkipEl) {
    btnManualSkipEl.addEventListener('click', skipManualToSim);
  }

  return {
    startManual,
    startSimulate,
    skipManualToSim,
    dropGift,
    pushReindeer,
    step,
    draw,
    reset,
    getMode: () => mode,
  };
}
