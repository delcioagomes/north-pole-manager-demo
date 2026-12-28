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
} from '../art/sprites.js';

import {
  playClick,
  playDeliveryChime,
  playPushReindeer,
} from '../audio/sfx.js';

export function computeManualSkipOutcome(m) {
  if (!m || !Array.isArray(m.houses)) {
    return { hits: 0, attempts: 1, maxStreak: 0, wastedGifts: 0, pushCount: 0 };
  }
  const sleighX = Number(m.sleighX) || 0;
  let remGifts = Math.max(0, Math.round(Number(m.giftsLeft) || 0));
  let simHits = 0;
  let simMisses = 0;
  let simAttempts = 0;

  // Preserve ALL hits/misses on already-passed houses; simulate ONLY remaining unvisited houses at ~70% ballpark accuracy
  const remaining = m.houses.filter(
    (h) => !h.hit && h.verdict !== 'unread' && h.chimneyX + h.chimneyW >= sleighX - 40
  );

  remaining.forEach((h, idx) => {
    const isCoal = h.verdict === 'coal';
    if (!isCoal && remGifts <= 0) {
      return;
    }
    if (!isCoal) {
      remGifts -= 1;
    }
    simAttempts += 1;
    // Deterministic ~70% ballpark accuracy (7 of 10 houses hit)
    const hitRemaining = ((idx + (h.index || 0)) * 7 + 3) % 10 < 7;
    if (hitRemaining) {
      simHits += 1;
    } else if (!isCoal) {
      simMisses += 1;
    }
  });

  const baseHits = Math.max(0, Math.round(Number(m.hits) || 0));
  const baseDrops = Math.max(0, Math.round(Number(m.dropsMade) || 0));
  const baseWasted = Math.max(0, Math.round(Number(m.wastedGifts) || 0));

  return {
    hits: Math.min(m.houses.length, baseHits + simHits),
    attempts: Math.max(baseDrops + simAttempts, m.houses.length),
    maxStreak: Math.max(0, Math.round(Number(m.maxStreak) || 0)),
    wastedGifts: baseWasted + simMisses,
    pushCount: Math.max(0, Math.round(Number(m.pushCount) || 0)),
  };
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
    return dropX0 + m.wind * tHit + scrollSpeed * tHit;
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

    const houses = run.stops.map((stop, idx) => {
      const hw = 136;
      const hh = 74 + (idx % 3) * 10;
      const spacing = 360 + (idx % 2) * 34;
      const hx = cw + 60 + idx * spacing;
      const chimW = Math.round(Math.max(30, Math.min(54, 34 * (stop.windowSec / 1.5))));
      const chimH = 26;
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
      };
    });

    const initialWind = Math.round((houses[0]?.weatherGust || 0) * 240);

    mode = 'manual';
    sim = null;
    manual = {
      run,
      elapsed: 0,
      hitStopUntil: 0,
      shakeTimer: 0,
      shakeDuration: 0.18,
      shakeAmp: 6,
      sleighX: Math.round(cw * 0.24),
      sleighY: Math.round(ch * 0.21),
      scrollX: 0,
      baseScrollSpeed: 165 * (run.sleighSpeedMult || 1.0) * (tune.speedMod || 1.0),
      gravity: 720,
      dropInitVy: 95,
      wind: initialWind,
      targetWind: initialWind,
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

    manual.gifts.push({
      x: manual.sleighX - 4,
      y: manual.sleighY + 12,
      vx: manual.wind,
      vy: manual.dropInitVy || 95,
      colorIdx: manual.dropsMade,
      payloadType: coalDrop ? 'coal' : 'gift',
    });

    updateManualHudUI();
  }

  function pushReindeer() {
    if (!manual || manual.finished || !isClimaxScreen() || mode !== 'manual') return;
    if (manual.elapsed < manual.pushCooldownUntil) return;
    playPushReindeer();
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
    const attempts = Math.max(m.dropsMade, m.houses.length);
    const nextState = resolveChristmasEve(st, {
      mode: 'manual',
      hits: m.hits,
      attempts,
      maxStreak: m.maxStreak,
      wastedGifts: m.wastedGifts,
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
    if (m.shakeTimer > 0) {
      m.shakeTimer = Math.max(0, m.shakeTimer - dt);
    }
    // Crisp 40ms hit-stop freeze on chimney bullseye
    if (m.elapsed < m.hitStopUntil) {
      return;
    }

    const pushed = m.elapsed < m.pushActiveUntil;
    const currentScrollSpeed = m.baseScrollSpeed * (pushed ? 1.38 : 1.0);
    const scrollDelta = currentScrollSpeed * dt;
    m.scrollX += scrollDelta;

    for (const h of m.houses) {
      h.x -= scrollDelta;
      h.chimneyX = h.x + h.chimneyOffset;
    }

    const upcoming = m.houses.find((h) => h.x + h.w > m.sleighX - 20) || m.houses[m.houses.length - 1];
    if (upcoming) {
      m.targetWind = Math.round((upcoming.weatherGust || 0) * 260);
    }
    m.wind += (m.targetWind - m.wind) * Math.min(1, dt * 2.4);

    const remainingGifts = [];
    for (const g of m.gifts) {
      g.vx = m.wind;
      g.vy += m.gravity * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;

      let resolved = false;
      for (const h of m.houses) {
        const hy = m.groundY - h.h;
        const roofTopY = hy - 22;
        const chimTopY = roofTopY - h.chimneyH + 10;
        const chimCx = h.chimneyX + h.chimneyW * 0.5;
        const hitHalfW = Math.max(28, h.chimneyW * 0.5 + 10);

        if (
          Math.abs(g.x - chimCx) <= hitHalfW &&
          g.y >= chimTopY - 12 &&
          g.y <= chimTopY + 30
        ) {
          resolved = true;
          if (h.verdict === 'unread') {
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
            m.hitStopUntil = m.elapsed + 0.04;
            m.shakeTimer = 0.18;
            m.shakeDuration = 0.18;
            m.shakeAmp = isCoalStop ? 5 : 6;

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
              playDeliveryChime(true);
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
              playDeliveryChime(true);
            }
          } else {
            // Prevent double-dipping already-lit chimneys from inflating m.hits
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
          break;
        }

        if (
          g.x >= h.x - 6 &&
          g.x <= h.x + h.w + 6 &&
          g.y >= roofTopY + 12 &&
          g.y <= m.groundY
        ) {
          resolved = true;
          m.streak = 0;
          m.wastedGifts += 1;
          spawnParticles(m, g.x, g.y, 'snow', 10);
          m.banners.push({
            x: g.x,
            y: g.y - 22,
            text: 'MISSED!',
            kind: 'miss',
            life: 0.9,
          });
          playDeliveryChime(false);
          break;
        }
      }

      if (!resolved && g.y >= m.groundY - 4) {
        resolved = true;
        m.streak = 0;
        m.wastedGifts += 1;
        spawnParticles(m, g.x, m.groundY - 4, 'snow', 10);
        m.banners.push({
          x: g.x,
          y: m.groundY - 28,
          text: 'MISSED!',
          kind: 'miss',
          life: 0.9,
        });
        playDeliveryChime(false);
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
      p.vy += 180 * dt;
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
    if (stopsLabelEl) stopsLabelEl.textContent = `STOPS: ${sim.stopsHit} / ${sim.run.stops.length}`;
    if (progressFillEl) progressFillEl.style.width = `${Math.min(100, ratio * 100).toFixed(1)}%`;
  }

  function startSimulate() {
    const st = getState();
    if (!st) return;

    const run = buildClimaxRun(st);
    const sack = getEffectiveSleighSack(st);
    const simGiftsLeft = sack.totalGifts;

    mode = 'simulate';
    manual = null;
    sim = {
      run,
      displayDurationSec: 3.0, // Snappy 3-second Elifoot ticker!
      elapsed: 0,
      nextStopIdx: 0,
      stopsHit: 0,
      simGiftsLeft,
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
      `0.0s — Sleigh airborne! ${run.stops.length} stops ahead (${run.giftName}).`,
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
      sim.currentRegion = stop.name;
      const dispT = ((sim.elapsed / sim.run.durationSec) * sim.displayDurationSec).toFixed(1);

      const toughGust = stop.weatherGust < -0.09;
      if (stop.verdict === 'unread' || stop.payloadType === 'skip') {
        house.lit = false;
        house.delivered = false;
        house.coal = false;
        house.unread = true;
        playClick();
        appendTicker(
          `${dispT}s — Unanswered letter from ${stop.sender || stop.name} — rode past in silence.`,
          'warn'
        );
      } else if (stop.verdict === 'coal' || stop.payloadType === 'coal') {
        house.lit = false;
        house.delivered = false;
        house.coal = true;
        sim.stopsHit += 1;
        playDeliveryChime(false);
        appendTicker(
          `${dispT}s — ${stop.consequenceLine || `Dropped coal at ${stop.name}!`}`,
          'warn'
        );
      } else if (sim.simGiftsLeft <= 0) {
        house.lit = false;
        house.delivered = false;
        house.coal = false;
        playDeliveryChime(false);
        appendTicker(`${dispT}s — ${stop.name}: Sack empty — waved from the snowy roof.`, 'warn');
      } else if (toughGust) {
        house.coal = true;
        house.lit = false;
        playDeliveryChime(false);
        appendTicker(`${dispT}s — ${stop.name}: Brisk crosswind rattled the chimney drop!`, 'warn');
      } else {
        sim.simGiftsLeft -= 1;
        house.lit = true;
        house.delivered = true;
        sim.stopsHit += 1;
        playDeliveryChime(true);
        appendTicker(
          `${dispT}s — ${stop.consequenceLine || `Delivered to ${stop.name}!`}`,
          'good'
        );
      }
      sim.nextStopIdx += 1;
    }

    updateSimControlsUI();

    if (sim.elapsed >= sim.run.durationSec) {
      sim.finished = true;
      const st = getState();
      const nextState = resolveChristmasEve(st, {
        mode: 'simulate',
        craftPolishBonus: typeof getCraftBonus === 'function' ? getCraftBonus() : 0,
      });
      reset();
      if (typeof onFinishRun === 'function') onFinishRun(nextState);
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
      let shakeX = 0;
      let shakeY = 0;
      if (m.shakeTimer > 0) {
        const frac = m.shakeTimer / (m.shakeDuration || 0.18);
        const mag = (m.shakeAmp || 6) * frac;
        shakeX = Math.round(Math.sin(m.elapsed * 95) * mag);
        shakeY = Math.round(Math.cos(m.elapsed * 78) * mag);
      }
      drawManualClimaxRun(
        ctx,
        { x: 0, y: 0, w: canvasEl.width, h: canvasEl.height },
        pal,
        {
          sleighX: m.sleighX,
          sleighY: m.sleighY,
          scrollX: m.scrollX,
          scrollSpeed: currentScrollSpeed,
          wind: m.wind,
          gravity: m.gravity,
          dropInitVx: 0,
          dropInitVy: m.dropInitVy || 95,
          nextDropCoal: isNextDropCoal(m),
          reindeer: st?.upgrades.includes('twin_runner_sleigh') ? 4 : 3,
          pushed,
          houses: m.houses,
          gifts: m.gifts,
          particles: m.particles,
          banners: m.banners,
          giftsLeft: m.giftsLeft,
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
    const outcome = computeManualSkipOutcome(manual);
    const nextState = resolveChristmasEve(st, {
      mode: 'manual',
      hits: outcome.hits,
      attempts: outcome.attempts,
      maxStreak: outcome.maxStreak,
      wastedGifts: outcome.wastedGifts,
      pushCount: outcome.pushCount,
      craftPolishBonus: typeof getCraftBonus === 'function' ? getCraftBonus() : 0,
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
