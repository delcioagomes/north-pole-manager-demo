// North Pole Manager v2 — 1-Strike Masterwork Forge Overlay Controller
// Cycle 27: Replaced slow 5-toy conveyor with a snappy 1-Strike tiered forge bar (~1.5s round).
// Uses crisp drawToySilhouette(), >= 14px labels, imageSmoothingEnabled = false, and reduced-motion support.

import { getPalette } from '../art/palette.js';
import { drawToySilhouette } from '../art/sprites.js';
import {
  unlockAudio,
  playClick,
  playForgeStrike,
} from '../audio/sfx.js';
import {
  formatPrompt,
  getActiveInputDevice,
  isTouchDevice,
  onInputDeviceChange,
} from './input.js';

const TOYBENCH_TOYS = [
  { name: 'TIN TRAIN', type: 'train' },
  { name: 'PLUSH BEAR', type: 'bear' },
  { name: 'CLOCK ROBOT', type: 'robot' },
  { name: 'SNOW GLOBE', type: 'globe' },
  { name: 'WOODEN SLED', type: 'sled' },
];

const STRIKE_ZONES = {
  goldHalf: 0.065,   // [0.435, 0.565] -> +12%
  silverHalf: 0.165, // [0.335, 0.665] -> +8%
  bronzeHalf: 0.295, // [0.205, 0.795] -> +4%
};

const PAUSE_AFTER_STRIKE_SEC = 0.75;
const TOTAL_STARS = 3;

function isReducedMotion() {
  if (typeof document !== 'undefined' && document.body?.classList?.contains('reduced-motion')) {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)')?.matches);
  }
  return false;
}

function evaluateStrike(pos) {
  const dist = Math.abs(pos - 0.5);
  if (dist <= STRIKE_ZONES.goldHalf) {
    return {
      tier: 'gold',
      bonus: 0.12,
      stars: 3,
      total: TOTAL_STARS,
      label: 'MASTERWORK GOLD! +12%',
    };
  }
  if (dist <= STRIKE_ZONES.silverHalf) {
    return {
      tier: 'silver',
      bonus: 0.08,
      stars: 2,
      total: TOTAL_STARS,
      label: 'SILVER FINISH! +8%',
    };
  }
  if (dist <= STRIKE_ZONES.bronzeHalf) {
    return {
      tier: 'bronze',
      bonus: 0.04,
      stars: 1,
      total: TOTAL_STARS,
      label: 'BRONZE FINISH! +4%',
    };
  }
  return {
    tier: 'miss',
    bonus: 0.0,
    stars: 0,
    total: TOTAL_STARS,
    label: 'OFF-CENTER STRIKE — +0%',
  };
}

function getTierColor(tier, pal) {
  if (tier === 'gold') return pal.gold;
  if (tier === 'silver') return pal.coldGlow;
  if (tier === 'bronze') return pal.ember;
  return pal.crimsonBright;
}

function drawAnvil(ctx, cx, topY, pal) {
  // Wooden stump base
  ctx.fillStyle = pal.outline;
  ctx.fillRect(cx - 48, topY + 22, 96, 18);
  ctx.fillStyle = pal.woodDark;
  ctx.fillRect(cx - 45, topY + 24, 90, 14);
  ctx.fillStyle = pal.woodMid;
  ctx.fillRect(cx - 38, topY + 24, 76, 5);

  // Iron anvil horn + body
  ctx.fillStyle = pal.outline;
  ctx.fillRect(cx - 64, topY, 128, 12);
  ctx.fillRect(cx - 44, topY + 12, 88, 12);
  ctx.fillRect(cx - 76, topY + 2, 14, 7);
  ctx.fillRect(cx + 62, topY + 2, 14, 7);

  ctx.fillStyle = pal.hearthBrickDark;
  ctx.fillRect(cx - 61, topY + 2, 122, 8);
  ctx.fillRect(cx - 41, topY + 10, 82, 12);

  // Anvil gleaming top face
  ctx.fillStyle = pal.coldBlue;
  ctx.fillRect(cx - 58, topY + 2, 116, 4);
  ctx.fillStyle = pal.snow;
  ctx.fillRect(cx - 52, topY + 2, 104, 2);
}

function drawHammerMarker(ctx, x, barY, barH, struck, tierColor, pal) {
  const mx = Math.round(x);
  // Vertical brass needle slicing through the bar
  ctx.fillStyle = pal.outline;
  ctx.fillRect(mx - 4, barY - 6, 8, barH + 12);
  ctx.fillStyle = struck ? tierColor : pal.gold;
  ctx.fillRect(mx - 2, barY - 4, 4, barH + 8);
  ctx.fillStyle = pal.snow;
  ctx.fillRect(mx - 1, barY - 2, 2, barH + 4);

  // Swinging brass hammer head perched above the bar (slams down on strike)
  const headY = struck ? barY - 12 : barY - 20;
  // Short handle
  ctx.fillStyle = pal.outline;
  ctx.fillRect(mx - 3, headY - 10, 6, 10);
  ctx.fillStyle = pal.woodLight;
  ctx.fillRect(mx - 1, headY - 9, 2, 8);
  // Hammer head
  ctx.fillStyle = pal.outline;
  ctx.fillRect(mx - 13, headY - 2, 26, 11);
  ctx.fillStyle = struck ? tierColor : pal.uiBorder;
  ctx.fillRect(mx - 11, headY, 22, 7);
  ctx.fillStyle = pal.gold;
  ctx.fillRect(mx - 9, headY + 1, 18, 2);
}

export function createToybenchController({
  modalEl,
  canvasEl,
  btnCloseEl,
  btnStampEl,
  countLabelEl,
  starsLabelEl,
  bonusLabelEl,
  getState,
  getPaletteKey,
  getElapsedSec,
  onCommit,
}) {
  let openFlag = false;
  let tb = null;
  let unsubscribeDeviceChange = null;

  function teardownDeviceListener() {
    if (unsubscribeDeviceChange) {
      unsubscribeDeviceChange();
      unsubscribeDeviceChange = null;
    }
  }

  function updateHud() {
    if (!tb) return;
    const locked = tb.result !== null;
    const stars = locked ? tb.result.stars : 0;
    const bonusPct = locked ? Math.round(tb.result.bonus * 100) : 0;
    const tierMap = { gold: 'GOLD', silver: 'SILVER', bronze: 'BRONZE', miss: 'OFF' };
    if (countLabelEl) countLabelEl.textContent = locked ? (tierMap[tb.result.tier] || 'OFF') : 'READY';
    if (starsLabelEl) starsLabelEl.textContent = `${stars} / ${TOTAL_STARS}`;
    if (bonusLabelEl) bonusLabelEl.textContent = `+${bonusPct}%`;
    if (btnStampEl) {
      btnStampEl.disabled = locked;
      const forgePrompt = isTouchDevice() ? '' : formatPrompt('forge');
      const hasSubEl = Boolean(btnStampEl.querySelector && btnStampEl.querySelector('.btn-sub'));
      const label = forgePrompt ? `STRIKE FORGE ${forgePrompt}` : 'STRIKE FORGE';
      const titleNode = btnStampEl.firstChild;
      if (titleNode && titleNode.nodeType === 3) {
        titleNode.nodeValue = hasSubEl ? `${label} ` : label;
      }
    }
  }

  function draw(time) {
    if (!tb || !canvasEl) return;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;

    const palKey = getPaletteKey();
    const pal = getPalette(palKey);
    const w = canvasEl.width;
    const h = canvasEl.height;
    const cx = Math.round(w / 2);
    const reduced = isReducedMotion();
    const locked = tb.result !== null;
    const tierColor = locked ? getTierColor(tb.result.tier, pal) : pal.gold;

    // Subtle impact shake (suppressed under reduced motion)
    let shakeX = 0;
    let shakeY = 0;
    if (!reduced && tb.shakeTimer > 0) {
      shakeX = Math.round(Math.sin(time * 95) * 4 * (tb.shakeTimer / 0.22));
      shakeY = Math.round(Math.cos(time * 115) * 3 * (tb.shakeTimer / 0.22));
    }

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(shakeX, shakeY);

    // Cozy forge backdrop
    ctx.fillStyle = pal.bg;
    ctx.fillRect(-8, -8, w + 16, h + 16);

    // Recessed forge wall panel
    ctx.fillStyle = pal.uiPanel;
    ctx.fillRect(16, 8, w - 32, 102);
    ctx.strokeStyle = pal.woodDark;
    ctx.lineWidth = 2;
    ctx.strokeRect(17, 9, w - 34, 100);

    // Hearth aura behind centerpiece heirloom toy
    const toyY = 66;
    const glowAlpha = reduced
      ? (locked && tb.result.tier !== 'miss' ? 0.28 : 0.16)
      : (locked && tb.result.tier !== 'miss'
          ? 0.34 + 0.1 * Math.sin(time * 14)
          : 0.16 + 0.06 * Math.sin(time * 5));
    ctx.fillStyle = locked ? tierColor : pal.warmGlow;
    ctx.globalAlpha = glowAlpha;
    ctx.fillRect(cx - 88, 28, 176, 68);
    ctx.globalAlpha = Math.min(1, glowAlpha + 0.12);
    ctx.fillRect(cx - 52, 38, 104, 52);
    ctx.globalAlpha = 1;

    // Header label (>= 14px)
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = locked ? tierColor : pal.gold;
    ctx.fillText(`MASTERWORK FORGE — ${tb.toy.name}`, cx, 26);

    // Workshop anvil & heirloom toy silhouette
    drawAnvil(ctx, cx, 84, pal);
    const stampedStar = locked && tb.result.tier !== 'miss';
    drawToySilhouette(ctx, cx, toyY, tb.toy.type, palKey, stampedStar);

    // Crisp static accent brackets on hit (extra feedback for reduced motion)
    if (stampedStar) {
      ctx.strokeStyle = tierColor;
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - 38, 42, 76, 42);
    }

    // Horizontal tiered strike bar
    const barW = Math.min(600, w - 120);
    const barH = 26;
    const barX = Math.round((w - barW) / 2);
    const barY = 128;

    // Outer brass frame
    ctx.fillStyle = pal.outline;
    ctx.fillRect(barX - 4, barY - 4, barW + 8, barH + 8);
    ctx.strokeStyle = pal.uiBorder;
    ctx.lineWidth = 2;
    ctx.strokeRect(barX - 3, barY - 3, barW + 6, barH + 6);

    // Outer miss zone fill
    ctx.fillStyle = pal.hearthBrickDark;
    ctx.fillRect(barX, barY, barW, barH);

    // Helper for symmetric zone rectangles
    const drawBand = (halfWidth, fill, highlight) => {
      const x1 = Math.round(barX + (0.5 - halfWidth) * barW);
      const x2 = Math.round(barX + (0.5 + halfWidth) * barW);
      ctx.fillStyle = fill;
      ctx.fillRect(x1, barY, x2 - x1, barH);
      ctx.fillStyle = highlight;
      ctx.fillRect(x1, barY, x2 - x1, 4);
      return [x1, x2];
    };

    const [bx1, bx2] = drawBand(STRIKE_ZONES.bronzeHalf, pal.woodMid, pal.ember);
    const [sx1, sx2] = drawBand(STRIKE_ZONES.silverHalf, pal.coldBlue, pal.coldGlow);
    const [gx1, gx2] = drawBand(STRIKE_ZONES.goldHalf, pal.ember, pal.gold);

    // Inner gold sheen & pulsing core (pulse skipped in reduced motion)
    ctx.fillStyle = pal.gold;
    const goldPad = reduced ? 0 : Math.round(2 * Math.abs(Math.sin(time * 6)));
    ctx.fillRect(gx1 + 2, barY + 2, Math.max(4, gx2 - gx1 - 4), barH - 4 - goldPad);
    ctx.fillStyle = pal.snow;
    ctx.fillRect(cx - 1, barY, 2, barH);

    // Crisp tier divider lines
    ctx.fillStyle = pal.outline;
    for (const dx of [bx1, sx1, gx1, gx2, sx2, bx2]) {
      ctx.fillRect(dx, barY, 2, barH);
    }

    // Impact flash wash on lock (suppressed in reduced motion)
    if (!reduced && tb.flashTimer > 0) {
      ctx.fillStyle = tierColor;
      ctx.globalAlpha = Math.min(0.65, tb.flashTimer * 2.4);
      ctx.fillRect(barX, barY, barW, barH);
      ctx.globalAlpha = 1;
    }

    // Swinging brass hammer / needle marker
    const markerX = barX + tb.needleX * barW;
    drawHammerMarker(ctx, markerX, barY, barH, locked, tierColor, pal);

    // Tier payout legend directly below bands (>= 14px)
    const legendY = 174;
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';

    const bronzeMid = (STRIKE_ZONES.silverHalf + STRIKE_ZONES.bronzeHalf) / 2;
    const silverMid = (STRIKE_ZONES.goldHalf + STRIKE_ZONES.silverHalf) / 2;
    const missMid = (1.0 + STRIKE_ZONES.bronzeHalf) / 2;

    ctx.fillStyle = pal.parchmentShade;
    ctx.fillText('+0%', Math.round(barX + (1 - missMid) * barW), legendY);
    ctx.fillText('+0%', Math.round(barX + missMid * barW), legendY);

    ctx.fillStyle = pal.ember;
    ctx.fillText('+4%', Math.round(barX + (0.5 - bronzeMid) * barW), legendY);
    ctx.fillText('+4%', Math.round(barX + (0.5 + bronzeMid) * barW), legendY);

    ctx.fillStyle = pal.coldGlow;
    ctx.fillText('+8%', Math.round(barX + (0.5 - silverMid) * barW), legendY);
    ctx.fillText('+8%', Math.round(barX + (0.5 + silverMid) * barW), legendY);

    ctx.fillStyle = pal.gold;
    ctx.fillText('+12%', cx, legendY);

    // Spark particles (skipped in reduced motion)
    if (!reduced) {
      for (const p of tb.particles) {
        ctx.fillStyle = p.color || pal.gold;
        ctx.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 2, p.size, p.size);
      }
    }

    // Result banner or prompt (>= 14px)
    if (tb.banner) {
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = locked ? tierColor : pal.gold;
      ctx.fillText(tb.banner.text, cx, 204);
    } else {
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = pal.snow;
      const device = getActiveInputDevice();
      const promptText =
        device === 'touch'
          ? 'TAP TO STRIKE THE ANVIL!'
          : device === 'gamepad'
            ? `PRESS ${formatPrompt('forge')} WHEN THE HAMMER CROSSES GOLD!`
            : `STRIKE ${formatPrompt('forge')} OR CLICK WHEN THE HAMMER CROSSES GOLD!`;
      ctx.fillText(promptText, cx, 204);
    }

    ctx.restore();
  }

  function open() {
    const st = getState();
    if (!st || st.year < 2) return false;

    const toyIdx = Math.abs((st.year || 2) - 2) % TOYBENCH_TOYS.length;
    openFlag = true;
    tb = {
      toy: TOYBENCH_TOYS[toyIdx],
      needleX: 0.04,
      needleDir: 1,
      speed: 1.15, // bar-widths per second (~0.87s sweep)
      result: null,
      particles: [],
      banner: null,
      shakeTimer: 0,
      flashTimer: 0,
      finishedAt: null,
    };

    if (modalEl) modalEl.classList.remove('hidden');
    teardownDeviceListener();
    unsubscribeDeviceChange = onInputDeviceChange(() => {
      if (!openFlag || !tb) return;
      updateHud();
      draw(getElapsedSec());
    });
    updateHud();
    draw(getElapsedSec());
    return true;
  }

  function close(commit = false) {
    teardownDeviceListener();
    const current = tb;
    openFlag = false;
    tb = null;
    if (modalEl) modalEl.classList.add('hidden');

    if (commit && current && current.result) {
      const st = getState();
      if (typeof onCommit === 'function' && st) {
        onCommit({
          bonus: current.result.bonus,
          tier: current.result.tier,
          stars: current.result.stars,
          total: current.result.total,
          year: st.year,
        });
      }
    }
  }

  function stamp() {
    if (!tb || !openFlag || tb.finishedAt !== null) return;

    const res = evaluateStrike(tb.needleX);
    tb.result = res;
    tb.finishedAt = getElapsedSec();
    tb.banner = { text: res.label, kind: res.tier };

    const reduced = isReducedMotion();
    if (!reduced) {
      tb.flashTimer = 0.28;
      tb.shakeTimer = res.tier === 'gold' ? 0.22 : res.tier === 'miss' ? 0.12 : 0.16;

      const pal = getPalette(getPaletteKey());
      const cw = canvasEl ? canvasEl.width : 780;
      const barW = Math.min(600, cw - 120);
      const barX = Math.round((cw - barW) / 2);
      const hitX = barX + tb.needleX * barW;
      const tierColor = getTierColor(res.tier, pal);
      const count = res.tier === 'gold' ? 20 : res.tier === 'silver' ? 14 : res.tier === 'bronze' ? 8 : 5;

      for (let k = 0; k < count; k++) {
        const a = (Math.PI * 2 * k) / count;
        const speed = 75 + (k % 4) * 35;
        tb.particles.push({
          x: k % 2 === 0 ? hitX : Math.round(cw / 2),
          y: k % 2 === 0 ? 141 : 66,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed - 40,
          life: res.tier === 'gold' ? 0.62 : 0.45,
          size: res.tier === 'gold' ? 5 : 4,
          color: k % 3 === 0 ? pal.snow : tierColor,
        });
      }
    }

    playForgeStrike(res.tier);

    updateHud();
    draw(tb.finishedAt);
  }

  function step(dt, elapsedSec) {
    if (!tb || !openFlag) return;

    const clampedDt = Math.max(0, Math.min(0.1, Number(dt) || 0));
    const reduced = isReducedMotion();

    if (tb.finishedAt === null) {
      const moveSpeed = reduced ? tb.speed * 0.72 : tb.speed;
      tb.needleX += tb.needleDir * moveSpeed * clampedDt;
      if (tb.needleX >= 1) {
        tb.needleX = 1 - (tb.needleX - 1);
        tb.needleDir = -1;
      } else if (tb.needleX <= 0) {
        tb.needleX = Math.abs(tb.needleX);
        tb.needleDir = 1;
      }
    } else {
      if (tb.shakeTimer > 0) tb.shakeTimer = Math.max(0, tb.shakeTimer - clampedDt);
      if (tb.flashTimer > 0) tb.flashTimer = Math.max(0, tb.flashTimer - clampedDt);
    }

    tb.particles = tb.particles.filter((p) => {
      p.life -= clampedDt;
      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;
      p.vy += 210 * clampedDt;
      return p.life > 0;
    });

    if (tb.finishedAt !== null && elapsedSec - tb.finishedAt >= PAUSE_AFTER_STRIKE_SEC) {
      close(true);
      return;
    }

    draw(elapsedSec);
  }

  // Bind UI controls once
  if (btnCloseEl) {
    btnCloseEl.addEventListener('click', () => {
      playClick();
      close(false);
    });
  }
  if (btnStampEl) {
    btnStampEl.addEventListener('click', () => {
      unlockAudio();
      stamp();
    });
  }
  if (canvasEl) {
    canvasEl.addEventListener('click', () => {
      unlockAudio();
      stamp();
    });
  }

  return {
    isOpen: () => openFlag,
    open,
    close,
    stamp,
    step,
    draw,
    destroy: teardownDeviceListener,
  };
}
