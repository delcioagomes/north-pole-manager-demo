// North Pole Manager v2 — Dec 26 Winter Chronicle Debrief & Dynasty Postcard PNG Exporter
// Extracted from game.js (Sprint 13B).

import { evaluateDynastyLegacy } from '../sim/sim.js';
import { ERAS, LETTER_POOL } from '../sim/data.js';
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
}) {
  let liveChronicleCanvas = null;
  let showAllEvents = false;
  let lastRenderedYear = null;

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

    const beliefBeforeRounded = Math.round(Number(r.beliefBefore) || 0);
    const beliefAfterRounded = Math.round(Number(r.beliefAfter) || 0);
    const roundedDelta = beliefAfterRounded - beliefBeforeRounded;
    const deltaSign = roundedDelta >= 0 ? '+' : '';
    const eraName = ERAS[r.era]?.name || `Era ${r.era}`;

    // Truthful storybook narrative (exact G ratio lives inside [TAB] X-Ray Ledger)
    const deliveryRatio = Number(
      r.deliveryRatio ?? (r.demand > 0 ? r.giftsDelivered / r.demand : 1)
    );
    const gRatio = Number(r.G ?? deliveryRatio);
    const fellShort = deliveryRatio < 0.70 || gRatio < 0.75;
    const overheated = gRatio > 1.25;

    let headline = 'The Hearth Burned Warm Gold Till Dawn';
    let storyBody =
      'Every stocking held just enough wonder to keep eyes bright and fires tended through the long frost.';

    if (r.fadingHearth || beliefAfterRounded < 30) {
      headline = 'Fading Hearth in the Deep Frost';
      storyBody =
        'Embers shrank low across the snowbound valley. Only a few stubborn lanterns kept the winter spark from going dark.';
    } else if (fellShort) {
      headline = 'Thin Stockings Across the Valley';
      storyBody =
        'Too many hearths woke to empty or half-filled stockings. Villagers murmured in the snow, wondering if the sleigh had fallen short.';
    } else if (roundedDelta < 0 && overheated) {
      headline = 'Overheated Porches, Careless Wishes';
      storyBody =
        'Presents spilled over every doorstep—so abundant that half the valley took the magic for granted before noon.';
    } else if (roundedDelta < 0) {
      headline = 'A Fading Hearth Across the Valley';
      storyBody =
        'Winter headwinds cooled the valley’s wonder—Belief slipped despite the sleigh’s run. Tend letters, morale, and balance next winter.';
    } else if (roundedDelta >= 5 && deliveryRatio >= 0.70 && gRatio >= 0.75 && !overheated) {
      headline = 'A Golden Dawn Across the Valley';
      storyBody =
        'Lanterns glowed from ridge to ridge as children woke to joyful stockings—wonder surged warmly across every hearth.';
    } else if (overheated) {
      headline = 'Brimming Porches, Restless Wonder';
      storyBody =
        'Stockings overflowed on every stoop—warm for now, though too much excess can dull the magic if left unchecked.';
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
        </div>

        <div class="chronicle-page-right">
          <div class="panel-heading">VILLAGE, HEIRLOOM &amp; CREW NOTES</div>
          ${featuredLetterHtml}
          <div class="chronicle-events-list" style="overflow-y:auto; max-height:245px;">
            ${eventsHtml || '<div class="debrief-event-item">Snow settled quietly across the valley.</div>'}
          </div>
          ${toggleEventsHtml}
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
