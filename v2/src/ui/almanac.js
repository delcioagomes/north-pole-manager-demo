// North Pole Manager v2 — Dec 26 Winter Chronicle Debrief & Dynasty Postcard PNG Exporter
// Extracted from game.js (Sprint 13B).

import { evaluateDynastyLegacy } from '../sim/sim.js';
import { ERAS } from '../sim/data.js';
import {
  drawChronicleVignette,
  drawDynastyPostcard,
} from '../art/sprites.js';
import {
  playClick,
  playHearthPop,
} from '../audio/sfx.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
}) {
  let liveChronicleCanvas = null;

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
    if (typeof onNextChristmas === 'function') {
      onNextChristmas();
    }
  }

  function render() {
    const st = getState();
    const r = st?.lastReport;
    if (!containerEl || !st || !r) return;

    const beliefBeforeRounded = Math.round(Number(r.beliefBefore) || 0);
    const beliefAfterRounded = Math.round(Number(r.beliefAfter) || 0);
    const roundedDelta = beliefAfterRounded - beliefBeforeRounded;
    const deltaSign = roundedDelta >= 0 ? '+' : '';
    const eraName = ERAS[r.era]?.name || `Era ${r.era}`;

    // Warm storybook narrative (exact G ratio lives inside [TAB] X-Ray Ledger)
    let headline = 'The Hearth Burned Warm Gold Till Dawn';
    let storyBody =
      'Every stocking held just enough wonder to keep eyes bright and fires tended through the long frost.';
    if (roundedDelta >= 5) {
      headline = 'A Golden Dawn Across the Valley';
      storyBody =
        'Lanterns glowed from ridge to ridge as children woke to joyful stockings—wonder surged warmly across every hearth.';
    } else if (roundedDelta < 0 && r.G < 0.75) {
      headline = 'A Chilly Dawn Across the Valley';
      storyBody =
        'Too many hearths woke to thin stockings. Villagers murmured in the snow, wondering if the fire had grown faint.';
    } else if (roundedDelta < 0 && r.G > 1.25) {
      headline = 'Overheated Porches, Careless Wishes';
      storyBody =
        'Presents spilled over every doorstep—so abundant that half the valley took the magic for granted before noon.';
    }

    let runNote = '';
    if (r.mode === 'manual') {
      const multPct = Math.round(((r.manualSkillMult || 1) - 1) * 100);
      const multStr = multPct >= 0 ? `+${multPct}% Belief Skill Bonus` : `${multPct}% Accuracy Dip`;
      runNote = `You flew the sleigh yourself: ${r.hits} clean chimney hits (best streak x${r.maxStreak || 0}) — ${multStr}.`;
    } else {
      runNote = 'The crew ran an automated ballpark route across the rooftops.';
    }
    if (r.craftPolishBonus > 0) {
      runNote += ` Hand-finished toys added +${Math.round(r.craftPolishBonus * 100)}% Magic warmth.`;
    }

    const banners = [];
    if (r.year === 12) {
      const legacy = evaluateDynastyLegacy(st);
      banners.push(`
        <div class="legacy-seal-banner">
          <span class="legacy-seal-badge">YEAR 12 DYNASTY SEAL</span>
          <div class="legacy-seal-body">
            <div class="legacy-seal-title">${esc(legacy.title)}</div>
            <div class="legacy-seal-epitaph">${esc(legacy.epitaph)}</div>
          </div>
        </div>
      `);
    }
    if (r.eraTransition) {
      const nextEraId = r.newEra || st.era;
      const nextEraDef = ERAS[nextEraId] || ERAS[2];
      const eraBannerCopy =
        nextEraId === 2
          ? "NEW AGE DAWNS — ERA 2: AGE OF LETTERS! Santa's Desk, Wooden Toys, Pip & Marta, and Workshop Upgrades are now open."
          : nextEraId === 3
            ? 'NEW AGE DAWNS — ERA 3: WORLD & GUILDS! The World Map (5 traditions) and Elf Guild Hiring Hall are now open!'
            : `NEW AGE DAWNS — ${nextEraDef.name.toUpperCase()}! Commercial Malls climb each winter — weigh Assembly Robots vs. Fair Elf Rights Charter.`;
      banners.push(`
        <div class="debrief-banner debrief-banner-era">
          ${esc(eraBannerCopy)}
        </div>
      `);
    }
    if (r.santaHandoff) {
      banners.push(`
        <div class="debrief-banner debrief-banner-handoff">
          GENERATIONAL HANDOFF (YEAR ${st.year}): ${esc(st.santa.name)} (${esc(st.santa.title)}) takes the reins!
        </div>
      `);
    }
    if (r.fadingHearth) {
      banners.push(`
        <div class="debrief-banner debrief-banner-fading">
          FADING HEARTH RECOVERY: One child left warm crusts by the fire (+3 Food, +3 Materials). The spark endures!
        </div>
      `);
    }

    const eventsHtml = (r.events || [])
      .slice(0, 6)
      .map((ev) => `<div class="debrief-event-item">${esc(ev)}</div>`)
      .join('');

    const showPostcardBtn = r.year >= 12;

    containerEl.innerHTML = `
      <header class="wood-header" style="padding:10px 14px; display:flex; justify-content:space-between; align-items:center;">
        <div class="menu-brand">WINTER CHRONICLE — DECEMBER 26, YEAR ${r.year}</div>
        <div>${esc(eraName)} · AUTO-SAVED TO SLOT 1</div>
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
            <div><strong>Presents Delivered:</strong> ${r.giftsDelivered} of ~${r.demand} wished${r.wastedGifts > 0 ? ` (${r.wastedGifts} lost in snowdrifts)` : ''}</div>
            <div><strong>Larder &amp; Reindeer:</strong> ${r.foodShortfall > 0 ? `Short ${r.foodShortfall} rations` : 'Crew well fed'} · Stamina ${r.reindeerStamina ?? 100}%</div>
          </div>
        </div>

        <div class="chronicle-page-right">
          <div class="panel-heading">VILLAGE, HEIRLOOM &amp; CREW NOTES</div>
          <div class="chronicle-events-list">
            ${eventsHtml || '<div class="debrief-event-item">Snow settled quietly across the valley.</div>'}
          </div>
        </div>
      </div>

      <div class="debrief-actions">
        <div class="debrief-actions-left">
          <button id="btn-debrief-xray" class="snes-btn" type="button">OPEN X-RAY LEDGER [TAB]</button>
          ${
            showPostcardBtn
              ? `<button id="btn-debrief-postcard" class="snes-btn snes-btn-primary" type="button">SAVE DYNASTY POSTCARD (PNG)</button>`
              : ''
          }
        </div>
        <button id="btn-next-christmas" class="wax-btn wax-btn-crimson" type="button">
          ${r.year === 12 ? `KEEP PLAYING ENDLESSLY (YEAR ${st.year}) →` : `NEXT CHRISTMAS (YEAR ${st.year}) →`}
          <span class="btn-sub">${r.year === 12 ? 'DYNASTY LEGACY SEALED · PRESS [ENTER]' : 'OPEN NEXT ALMANAC CHAPTER · [ENTER]'}</span>
        </button>
      </div>
    `;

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
  };
}
