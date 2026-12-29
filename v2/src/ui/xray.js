// North Pole Manager v2 — [TAB] X-Ray Ledger & Historical Belief Chart
// Modularized out of game.js (Sprint 11B). Includes COPY SEED button & >= 14px chart labels.

import {
  forecastHearthRange,
  evaluateDynastyLegacy,
  computeTotalFoodUpkeep,
  computeComplacencyDecay,
  sanitizeStats,
} from '../sim/sim.js';

import {
  resolveDifficulty,
  DELIVERY_MODES,
  UPGRADES,
  TOY_TIERS,
} from '../sim/data.js';

import { getPalette } from '../art/palette.js';
import { playClick } from '../audio/sfx.js';
import { exportDynastyPostcardPNG } from './almanac.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getXrayBeliefZone(belief) {
  const b = Number.isFinite(Number(belief)) ? Number(belief) : 0;
  if (b < 25) {
    return { id: 'fading', label: 'FADING HEARTH (< 25%)', showComplacency: false };
  }
  if (b < 50) {
    return { id: 'fragile', label: 'FRAGILE BELIEF (25–49%)', showComplacency: false };
  }
  if (b <= 80) {
    return { id: 'thriving', label: 'THRIVING ZONE (50–80%)', showComplacency: false };
  }
  return { id: 'high', label: 'HIGH BELIEF (> 80%) · COMPLACENCY ACTIVE', showComplacency: true };
}

function formatSignedDelta(val) {
  const num = Math.round((Number(val) || 0) * 100) / 100;
  const fixed = Number.isInteger(num) ? String(num) : num.toFixed(1).replace(/\.0$/, '');
  return num >= 0 ? `+${fixed}` : fixed;
}

export function drawXrayBeliefChart(canvas, history, palKey) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const pal = getPalette(palKey);
  const w = canvas.width;
  const h = canvas.height;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Background
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  const padL = 42;
  const padR = 14;
  const padT = 18;
  const padB = 24;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const yFor = (pct) => Math.round(padT + plotH * (1 - Math.max(0, Math.min(100, pct)) / 100));

  // Thriving Zone band (50% - 80%)
  const y80 = yFor(80);
  const y50 = yFor(50);
  ctx.fillStyle = pal.pine;
  ctx.globalAlpha = 0.24;
  ctx.fillRect(padL, y80, plotW, y50 - y80);
  ctx.globalAlpha = 1;

  // Horizontal guide lines (25, 50, 75)
  ctx.fillStyle = pal.woodLight;
  for (const pct of [25, 50, 75]) {
    const gy = yFor(pct);
    ctx.fillRect(padL, gy, plotW, 1);
  }

  // Axes
  ctx.fillStyle = pal.uiBorder;
  ctx.fillRect(padL, padT, 2, plotH);
  ctx.fillRect(padL, padT + plotH, plotW, 2);

  // Y labels (>= 14px)
  ctx.font = 'bold 14px monospace';
  ctx.fillStyle = pal.parchment;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('100', padL - 6, padT + 4);
  ctx.fillText('50', padL - 6, yFor(50));
  ctx.fillText('0', padL - 6, padT + plotH - 2);

  const entries = Array.isArray(history) ? history.slice(-30) : [];
  if (entries.length === 0) {
    ctx.fillStyle = pal.gold;
    ctx.textAlign = 'center';
    ctx.fillText(
      'COMPLETE YEAR 1 TO PLOT BELIEF CHRONICLE',
      padL + Math.round(plotW / 2),
      padT + Math.round(plotH / 2)
    );
    ctx.restore();
    return;
  }

  const xFor = (idx) =>
    entries.length === 1
      ? padL + Math.round(plotW / 2)
      : Math.round(padL + (idx / (entries.length - 1)) * plotW);

  // Mall Pressure stepped polyline (crimson) if any Age 4 pressure exists
  const hasMalls = entries.some((e) => (e.mallPressure || 0) > 0);
  if (hasMalls) {
    ctx.strokeStyle = pal.crimsonBright;
    ctx.lineWidth = 2;
    ctx.beginPath();
    entries.forEach((e, idx) => {
      const px = xFor(idx);
      const py = yFor(e.mallPressure || 0);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }

  // Belief polyline (gold) + pixel dots
  ctx.strokeStyle = pal.gold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  entries.forEach((e, idx) => {
    const px = xFor(idx);
    const py = yFor(e.belief ?? e.beliefAfter ?? 50);
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();

  entries.forEach((e, idx) => {
    const px = xFor(idx);
    const py = yFor(e.belief ?? e.beliefAfter ?? 50);
    ctx.fillStyle = pal.outline;
    ctx.fillRect(px - 3, py - 3, 6, 6);
    ctx.fillStyle = pal.gold;
    ctx.fillRect(px - 2, py - 2, 4, 4);

    // X-axis year ticks for first, last, and era starts
    const prevEra = idx > 0 ? entries[idx - 1].era : e.era;
    if (idx === 0 || idx === entries.length - 1 || e.era !== prevEra) {
      ctx.fillStyle = e.era !== prevEra ? pal.gold : pal.parchmentShade;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`Y${e.year}`, px, padT + plotH + 4);
    }
  });

  // Legend top-right (>= 14px)
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = pal.gold;
  ctx.fillText(
    hasMalls ? 'GOLD: BELIEF · RED: MALLS · THRIVING (50–80%)' : 'GOLD: BELIEF · THRIVING ZONE (50–80%)',
    w - 10,
    2
  );

  ctx.restore();
}

function copyTextToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).catch(() => {});
  }
  if (typeof document !== 'undefined') {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch {
      // Ignore fallback errors
    }
    document.body.removeChild(ta);
  }
  return Promise.resolve();
}

export function renderXrayLedger(container, st, paletteKey) {
  if (!container || !st) return;

  const diff = resolveDifficulty(st.difficulty);
  const forecast = forecastHearthRange(st);
  const mode = DELIVERY_MODES[st.preFlight.deliveryMode] || DELIVERY_MODES.solo;
  const {
    total: totalUpkeep,
    santa: santaFoodNeed,
    crew: crewUpkeep,
    upgrades: upgradeFoodDelta,
    messHallSave,
  } = computeTotalFoodUpkeep(st);
  const upkeepDetailParts = [`Santa ${santaFoodNeed}`, `Crew ${crewUpkeep}`];
  if (upgradeFoodDelta !== 0) upkeepDetailParts.push(`Upgrades ${formatSignedDelta(upgradeFoodDelta)}`);
  if (messHallSave > 0) upkeepDetailParts.push(`Mess Hall -${messHallSave}`);
  const dynastyStats = sanitizeStats(st.stats);
  const dynastyStatsHtml = `
    <div class="xray-card xray-dynasty-stats-card" role="region" aria-label="Dynasty Stats">
      <h3>DYNASTY STATS (LIFETIME LEDGER)</h3>
      <div style="display:flex; flex-wrap:wrap; gap:6px 16px; font-size:14px;">
        <span>Gifts Delivered: <strong>${dynastyStats.totalGiftsDelivered}</strong></span>
        <span>Letters Judged: <strong>${dynastyStats.totalLettersJudged}</strong></span>
        <span>Peak Streak: <strong>x${dynastyStats.peakStreak}</strong></span>
        <span>Rooms Built: <strong>${dynastyStats.totalRoomsBuilt}</strong></span>
        <span>Walkouts Survived: <strong>${dynastyStats.walkoutsSurvived}</strong></span>
      </div>
    </div>`;
  const annualEv = st?.annualEvent?.name ? st.annualEvent : null;
  const activeEvChoice =
    annualEv && st?.annualEventChoiceId && Array.isArray(annualEv.choices)
      ? annualEv.choices.find((c) => c.id === st.annualEventChoiceId) || null
      : null;
  const activeEcho = st?.activeEventEcho?.title ? st.activeEventEcho : null;
  const pendingEcho = st?.pendingEventEcho?.title ? st.pendingEventEcho : null;
  const echoRowsHtml = [
    activeEcho
      ? `<div class="event-echo-pill" style="margin-top:6px;"><strong>Last Winter Echo · ${esc(activeEcho.title)}:</strong> ${esc(activeEcho.summary || '')}</div>`
      : '',
    pendingEcho
      ? `<div class="event-echo-pill" style="margin-top:6px;"><strong>Queued for Next Winter · ${esc(pendingEcho.title)}:</strong> ${esc(pendingEcho.summary || '')}</div>`
      : '',
  ]
    .filter(Boolean)
    .join('');
  const annualEventCardHtml =
    annualEv || echoRowsHtml
      ? `
    <div class="xray-card xray-event-card" style="border-color:var(--npm-gold); background:var(--npm-woodDark); color:var(--npm-parchment);">
      <h3 style="color:var(--npm-gold); border-bottom-color:rgba(255,217,102,0.4);">${
        annualEv
          ? `ACTIVE WINTER EVENT · ${esc(annualEv.name)}${activeEvChoice ? ` · ${esc(activeEvChoice.label)}` : ''}`
          : 'SEASONAL EVENT ECHOES'
      }</h3>
      ${
        annualEv
          ? `<div>${esc(activeEvChoice ? activeEvChoice.summary || annualEv.summary || 'Seasonal conditions are active this winter.' : annualEv.summary || 'Seasonal conditions are active this winter.')}</div>`
          : ''
      }
      ${echoRowsHtml}
    </div>`
      : '';
  const lastG = st.lastReport ? st.lastReport.G.toFixed(2) : 'N/A';
  const beliefZone = getXrayBeliefZone(st.belief);
  const projectedComplacency = computeComplacencyDecay(diff.id, st.belief);
  const complacencyText =
    diff.id === 'nightmare'
      ? `Above 80% Belief: steepening Nightmare complacency drag projects -${projectedComplacency} Belief this winter (accelerates sharply near 90–100%) — stay active!`
      : `Above 80% Belief: natural complacency projects -${projectedComplacency} Belief this winter — stay active!`;
  const breakdownItems = Array.isArray(st.lastReport?.beliefBreakdown)
    ? st.lastReport.beliefBreakdown
    : [];
  const breakdownHtml =
    breakdownItems.length > 0
      ? `<div>Last Winter Belief Delta: <strong>${breakdownItems
          .map((item) => `${esc(item.label)} ${esc(formatSignedDelta(item.value))}`)
          .join(' · ')} = ${esc(formatSignedDelta(st.lastReport.beliefDelta))}</strong></div>`
      : '';
  const legacy = evaluateDynastyLegacy(st);
  const legacyVisible = Number(st.year || 1) >= 9;
  const legacyBannerHtml = legacyVisible
    ? `
    <div class="legacy-seal-banner">
      <span class="legacy-seal-badge">${legacy.unlocked ? 'DYNASTY SEAL' : 'PROJECTED LEGACY'}</span>
      <div class="legacy-seal-body">
        <div class="legacy-seal-title">${legacy.unlocked ? 'Final Legacy' : 'Projected Legacy'}: ${esc(legacy.title)}</div>
        <div class="legacy-seal-epitaph">${esc(legacy.epitaph)}</div>
        ${legacy.requirement ? `<div class="legacy-seal-req">${esc(legacy.requirement)}</div>` : ''}
      </div>
      <button id="btn-xray-postcard" type="button" class="snes-btn snes-btn-primary snes-btn-sm">SAVE DYNASTY POSTCARD (PNG)</button>
    </div>`
    : `
    <div class="legacy-seal-banner legacy-seal-locked">
      <span class="legacy-seal-badge">ERA 4 SEAL</span>
      <div class="legacy-seal-body">
        <div class="legacy-seal-title">Dynasty Seal unlocks in Era 4 (Year 9+)</div>
        <div class="legacy-seal-epitaph">Guide the North Pole through the first three eras before your dynasty verdict is revealed.</div>
      </div>
    </div>`;
  const toyTierDef = TOY_TIERS[st.toyTier || 1] || TOY_TIERS[1];
  const woodStock = st.economy?.wood ?? st.resources.materials;
  const metalStock = st.economy?.metal ?? 0;
  const plasticStock = st.economy?.plastics ?? 0;
  const stockLineHtml = [
    `Wood: <strong>${woodStock}</strong>`,
    st.era >= 3 ? `Metal: <strong>${metalStock}</strong>` : '',
    st.era >= 4 ? `Plastic: <strong>${plasticStock}</strong>` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const helperRows = st.helpers
    .map(
      (h) => `
      <tr>
        <td><strong>${esc(h.name)}</strong> (${esc(h.title)})</td>
        <td>${esc(h.role.toUpperCase())}</td>
        <td>${h.morale}%</td>
        <td>${h.upkeep} Food</td>
        <td>${esc(h.quirk)}</td>
      </tr>
    `
    )
    .join('');

  const activeUpgrades = UPGRADES.filter((u) => st.upgrades.includes(u.id));
  const upgradeRows =
    activeUpgrades.length > 0
      ? activeUpgrades
          .map(
            (u) => `
          <tr>
            <td><strong>${esc(u.name)}</strong></td>
            <td>${esc(u.boostText)}</td>
            <td>${esc(u.disadvantageText)}</td>
          </tr>
        `
          )
          .join('')
      : `<tr><td colspan="3">No active workshop upgrades yet.</td></tr>`;

  container.innerHTML = `
    <div class="xray-seed-bar">
      <span>RUN SEED: <strong style="color:var(--npm-gold);">#${esc(st.seed)}</strong> · SHARE FOR IDENTICAL DETERMINISTIC WINTERS</span>
      <button id="btn-xray-copy-seed" type="button" class="snes-btn snes-btn-pine snes-btn-sm">COPY SEED</button>
    </div>

    ${annualEventCardHtml}

    <div class="xray-grid">
      <div class="xray-card">
        <h3>BELIEF DRIVERS (INVERTED-U)</h3>
        <div>Current Belief: <strong>${Math.round(st.belief)}%</strong> · <strong>${esc(beliefZone.label)}</strong></div>
        ${
          beliefZone.showComplacency
            ? `<div class="xray-complacency-note">${esc(complacencyText)}</div>`
            : ''
        }
        ${breakdownHtml}
        <div>Forecast Generosity Ratio (G): <strong>${forecast.minRatio.toFixed(2)} – ${forecast.maxRatio.toFixed(2)}</strong> (Target ~1.00)</div>
        <div>Last Winter Exact Ratio (G): <strong>${lastG}</strong></div>
        <div>Delivery Mode: <strong>${esc(mode.label)}</strong> (${Math.round(mode.beliefMult * 100)}% magic)</div>
        <div>Santa Lineage: <strong>${esc(st.santa.name)}</strong> — ${esc(st.santa.bonusDesc)}</div>
        <div>Difficulty: <strong>${esc(diff.label)}</strong> (Decay -${diff.decayRate} / winter${projectedComplacency > 0 ? ` · Complacency -${projectedComplacency}` : ''})</div>
      </div>
      <div class="xray-card">
        <h3>FOOD, GIFTS, REGIONS &amp; MALLS</h3>
        <div>Food Stock: <strong>${st.resources.food}</strong> vs Total Food Upkeep: <strong>${totalUpkeep}</strong> (${esc(upkeepDetailParts.join(' · '))})</div>
        <div>${stockLineHtml} · Stored Gifts: <strong>${st.resources.gifts}</strong></div>
        <div>Projected Sleigh Load: <strong>${forecast.projectedGifts} / ${forecast.sleighCapacity}</strong> (Est. Demand: ${forecast.estimatedDemand})</div>
        <div>Toy Line: <strong>Tier ${toyTierDef.tier} — ${esc(toyTierDef.name)}</strong></div>
        <div>Reindeer Stamina: <strong>${Math.round(st.reindeerStamina ?? 100)}%</strong> · Miller Trust: <strong>${st.lineage.millerTrust}/10</strong></div>
        ${st.era >= 4 ? `<div>Commercial Mall Pressure: <strong>${Math.round(st.mallPressure || 0)}%</strong> · Robot Unrest: <strong>${st.robotUnrest ? 'ACTIVE (-12 Morale/yr)' : 'NONE'}</strong></div>` : ''}
      </div>
    </div>

    ${legacyBannerHtml}

    ${dynastyStatsHtml}

    <div class="xray-chart-wrap">
      <div class="panel-heading">HISTORICAL BELIEF LEDGER (${st.history.length} WINTER${st.history.length === 1 ? '' : 'S'})</div>
      <canvas id="canvas-xray-chart" width="840" height="126"></canvas>
    </div>

    <div>
      <div class="panel-heading">HELPER CREW BREAKDOWN</div>
      <table class="xray-table">
        <thead>
          <tr><th>HELPER</th><th>ROLE</th><th>MORALE</th><th>UPKEEP</th><th>QUIRK</th></tr>
        </thead>
        <tbody>${helperRows}</tbody>
      </table>
    </div>

    <div>
      <div class="panel-heading">ACTIVE TRADE-OFF UPGRADES</div>
      <table class="xray-table">
        <thead>
          <tr><th>UPGRADE</th><th>+ BOOST</th><th>- TRADE-OFF</th></tr>
        </thead>
        <tbody>${upgradeRows}</tbody>
      </table>
    </div>
  `;

  const copyBtn = container.querySelector('#btn-xray-copy-seed');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      playClick();
      copyTextToClipboard(String(st.seed));
      copyBtn.textContent = 'COPIED! ✓';
      setTimeout(() => {
        if (copyBtn.isConnected) copyBtn.textContent = 'COPY SEED';
      }, 1800);
    });
  }

  const postcardBtn = container.querySelector('#btn-xray-postcard');
  if (postcardBtn) {
    postcardBtn.addEventListener('click', () => {
      playClick();
      exportDynastyPostcardPNG(st, paletteKey);
      postcardBtn.textContent = 'POSTCARD SAVED! ✓';
      setTimeout(() => {
        if (postcardBtn.isConnected) postcardBtn.textContent = 'SAVE DYNASTY POSTCARD (PNG)';
      }, 2000);
    });
  }

  drawXrayBeliefChart(
    container.querySelector('#canvas-xray-chart'),
    st.history,
    paletteKey
  );
}
