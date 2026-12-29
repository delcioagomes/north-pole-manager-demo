/**
 * North Pole Manager — 16-Bit SNES Pixel-Art Drawing Routines
 * Pure HTML5 Canvas 2D, zero external dependencies.
 * Strict integer coordinates, `imageSmoothingEnabled = false`, 2px espresso outlines,
 * stepped 16-bit shading (ZERO blurry gradients, ZERO SaaS cards).
 */

import { getPalette } from './palette.js';
import { getAsset, drawCoverImage, preloadAllAssets } from './assets.js';

let lastKnownEra = 1;

function recordKnownEra(eraVal) {
  const n = Number(eraVal);
  if (Number.isFinite(n) && n >= 1) {
    lastKnownEra = Math.max(1, Math.min(4, Math.round(n)));
  }
  return lastKnownEra;
}

/**
 * Shared chimney hit half-width geometry helper.
 * Single source of truth used by both rendering (sprites.js) and physics/hit detection (climax.js).
 */
export function getChimneyHitHalfWidth(chimneyW) {
  const w = Number.isFinite(Number(chimneyW)) ? Number(chimneyW) : 36;
  return Math.max(28, w * 0.5 + 10);
}

/**
 * Pure geometry helper for Era 4 sweeping pale-gold searchlight beams.
 * Shared by both rendering (sprites.js) and gameplay detection (climax.js).
 */
export function getEra4SearchlightBeams(rw, rh, time = 0, rx = 0, ry = 0) {
  const beamOrigins = [
    { frac: 0.16, phase: 0.0, speed: 0.55 },
    { frac: 0.48, phase: 2.1, speed: 0.42 },
    { frac: 0.82, phase: 4.0, speed: 0.62 },
  ];
  const baseY = ry + i(rh * 0.86);
  const len = rh * 0.98;
  const halfW = Math.max(18, i(rw * 0.055));
  return beamOrigins.map((b) => {
    const ox = rx + i(rw * b.frac);
    const angle = Math.sin(time * b.speed + b.phase) * 0.46;
    const topX = ox + Math.sin(angle) * len;
    const topY = baseY - Math.cos(angle) * len;
    return { ox, baseY, topX, topY, baseHalfW: 5, topHalfW: halfW };
  });
}

/**
 * Pure point-in-cone hit test matching the exact rendered Era 4 searchlight beams.
 */
export function isPointInEra4Searchlight(pxX, pxY, rw, rh, time = 0, rx = 0, ry = 0) {
  const beams = getEra4SearchlightBeams(rw, rh, time, rx, ry);
  for (const b of beams) {
    const dx = b.topX - b.ox;
    const dy = b.topY - b.baseY;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 0.001) continue;
    const proj = ((pxX - b.ox) * dx + (pxY - b.baseY) * dy) / lenSq;
    if (proj < 0 || proj > 1) continue;
    const cx = b.ox + dx * proj;
    const cy = b.baseY + dy * proj;
    const dist = Math.hypot(pxX - cx, pxY - cy);
    const wAtP = b.baseHalfW + (b.topHalfW - b.baseHalfW) * proj;
    if (dist <= wAtP) return true;
  }
  return false;
}

/**
 * Era 4 sweeping pale-gold searchlight beams drawn in the sky behind the sleigh.
 */
function drawEraSearchlights(ctx, rx, ry, rw, rh, time, pal) {
  const beams = getEra4SearchlightBeams(rw, rh, time, rx, ry);
  ctx.save();
  for (const b of beams) {
    ctx.fillStyle = pal.gold;
    ctx.globalAlpha = 0.15;
    ctx.beginPath();
    ctx.moveTo(b.ox - b.baseHalfW, b.baseY);
    ctx.lineTo(b.topX - b.topHalfW, b.topY);
    ctx.lineTo(b.topX + b.topHalfW, b.topY);
    ctx.lineTo(b.ox + b.baseHalfW, b.baseY);
    ctx.closePath();
    ctx.fill();

    // Crisp brighter inner core beam
    ctx.fillStyle = pal.parchment;
    ctx.globalAlpha = 0.11;
    ctx.beginPath();
    ctx.moveTo(b.ox - 2, b.baseY);
    ctx.lineTo(b.topX - b.topHalfW * 0.4, b.topY);
    ctx.lineTo(b.topX + b.topHalfW * 0.4, b.topY);
    ctx.lineTo(b.ox + 2, b.baseY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Era 4 distant tall glass mall towers rising behind the rooftop delivery row.
 */
function drawEra4MallSkyline(ctx, rx, rw, groundY, scrollX, pal, time) {
  const span = 128;
  const scroll = scrollX * 0.24;
  const firstIdx = Math.floor(scroll / span) - 1;
  const count = Math.ceil(rw / span) + 3;
  for (let k = 0; k < count; k++) {
    const idx = firstIdx + k;
    const seed = Math.abs((idx * 2246822519) >>> 0);
    const bx = rx + idx * span - Math.floor(scroll);
    const bw = 62 + (seed % 34);
    const bh = 90 + ((seed >> 4) % 95);
    const by = groundY - bh;
    if (bx + bw < rx - 20 || bx > rx + rw + 20) continue;

    // Dark glass tower silhouette behind main delivery lane
    box(ctx, bx, by, bw, bh, '#16253b', pal.outline, 2);
    // Subtle vertical glass reflection band
    px(ctx, bx + 6, by + 4, 8, bh - 8, '#233b5c');
    px(ctx, bx + bw - 14, by + 4, 6, bh - 8, '#1e324d');
    // Glowing neon signage band near top
    const signCol = idx % 3 === 0 ? pal.coldGlow : idx % 3 === 1 ? pal.gold : pal.crimsonBright;
    const signY = by + 12 + ((seed >> 8) % 14);
    px(ctx, bx + 3, signY, bw - 6, 5, signCol);
    // Horizontal lit office/mall floors
    for (let fy = signY + 14; fy < groundY - 12; fy += 14) {
      const litRow = ((seed + fy) % 3) !== 0;
      for (let fx = bx + 8; fx < bx + bw - 10; fx += 12) {
        const blink = (Math.floor(time * 0.8 + fx + fy) % 7) === 0;
        px(ctx, fx, fy, 7, 6, litRow && !blink ? '#6ec6f5' : '#0f1a2b');
      }
    }
    // Roof antenna beacon
    const ax = bx + i(bw * 0.5);
    px(ctx, ax, by - 14, 2, 14, pal.outline);
    px(ctx, ax - 1, by - 16, 4, 4, Math.floor(time * 2.5 + idx) % 2 === 0 ? pal.crimsonBright : pal.gold);
  }
}

/**
 * Shared Era-specific rooftop facade & roof renderer preserving exact chimney hitboxes.
 */
function drawEraRooftopBody(ctx, { hx, hy, hw, hh, roofH, era, isUnread, isLit, isCoal, pal, time, idx, compact = false }) {
  if (era === 1) {
    // Era 1 (Dawn Hearth): Snow-capped rounded timber huts + flickering hearth bonfire
    const wallCol = isUnread ? pal.bg : pal.woodMid;
    const wallHi = isUnread ? pal.skyDeep : pal.woodLight;
    bevelBox(ctx, hx, hy, hw, hh, wallCol, wallHi, pal.outline, pal.outline, 2);
    // Horizontal log-cabin slats
    const logStep = compact ? 7 : 10;
    for (let ly = hy + logStep; ly < hy + hh - 3; ly += logStep) {
      px(ctx, hx + 2, ly, hw - 4, 2, pal.outline);
    }
    // Rounded stepped timber dome roof + heavy snow cap
    const step1H = Math.max(6, Math.round(roofH * 0.52));
    const step2H = Math.max(6, Math.round(roofH * 0.42));
    const step3H = Math.max(4, Math.round(roofH * 0.30));
    box(ctx, hx - 5, hy - step1H + 5, hw + 10, step1H, isUnread ? pal.skyDeep : pal.woodDark, pal.outline, 2);
    box(ctx, hx + 2, hy - step1H - step2H + 9, hw - 4, step2H, isUnread ? pal.coldBlue : pal.woodMid, pal.outline, 2);
    box(ctx, hx + Math.max(6, i(hw * 0.16)), hy - roofH + 2, Math.max(12, hw - Math.max(12, i(hw * 0.32))), step3H, isUnread ? pal.skyMid : pal.snow, pal.outline, 2);
    // Thick curved snow cap strips
    px(ctx, hx - 3, hy - step1H + 7, hw + 6, compact ? 3 : 5, pal.snow);
    px(ctx, hx + 5, hy - step1H - step2H + 11, hw - 10, compact ? 3 : 5, pal.snow);

    // Warm arched timber door
    const doorW = compact ? 10 : 18;
    const doorH = compact ? 12 : 24;
    const doorX = hx + i(hw * 0.5) - i(doorW * 0.5);
    const doorY = hy + hh - doorH - 2;
    box(ctx, doorX, doorY, doorW, doorH, isUnread ? '#0b101d' : isCoal ? pal.crimson : isLit ? pal.ember : pal.woodDark, pal.outline, 2);
    if (isLit && !isCoal && !isUnread) {
      px(ctx, doorX + 2, doorY + 3, Math.max(2, doorW - 4), Math.max(3, i(doorH * 0.45)), pal.gold);
    }

    // Flickering hearth bonfire just outside the hut door!
    if (!isUnread) {
      const fx = compact ? hx + hw - 8 : hx + hw - 22;
      const fy = hy + hh - 2;
      px(ctx, fx - 6, fy - 4, 12, 4, pal.outline);
      px(ctx, fx - 4, fy - 3, 8, 3, pal.woodDark);
      drawPixelFlame(
        ctx,
        fx,
        fy - 2,
        compact ? 1 : 2,
        pal,
        time + idx * 0.5,
        isCoal ? 'cold' : 'warm'
      );
    }
    return;
  }

  if (era === 3) {
    // Era 3 (World & Guilds): Alpine/guild-hall peaked roofs + golden clock-face gables + lantern strings
    const wallCol = isUnread ? pal.bg : pal.parchmentShade;
    const wallHi = isUnread ? pal.skyDeep : pal.parchment;
    bevelBox(ctx, hx, hy, hw, hh, wallCol, wallHi, pal.outline, pal.outline, 2);
    // Half-timbered guild cross-beams
    px(ctx, hx + 2, hy + 4, 4, hh - 6, pal.woodDark);
    px(ctx, hx + hw - 6, hy + 4, 4, hh - 6, pal.woodDark);
    px(ctx, hx + 2, hy + i(hh * 0.48), hw - 4, 3, pal.woodDark);

    // Steep peaked Alpine guild roof
    const tiers = 3;
    for (let t = 0; t < tiers; t++) {
      const inset = t * (compact ? 6 : 12);
      const ty = hy - i((t + 1) * (roofH / tiers)) + 4;
      const th = Math.max(7, i(roofH / tiers) + 3);
      const tw = Math.max(14, hw + 10 - inset * 2);
      box(ctx, hx - 5 + inset, ty, tw, th, isUnread ? pal.skyDeep : t === 0 ? pal.pine : pal.woodDark, pal.outline, 2);
      px(ctx, hx - 3 + inset, ty + 2, tw - 4, compact ? 2 : 4, pal.snow);
    }

    // Tiny golden clock-face gable emblem at upper center!
    const clockSz = compact ? 10 : 18;
    const clockX = hx + i(hw * 0.5) - i(clockSz * 0.5);
    const clockY = hy - i(roofH * 0.55) + (compact ? 1 : 0);
    box(ctx, clockX, clockY, clockSz, clockSz, isUnread ? pal.skyDeep : pal.gold, pal.outline, 2);
    px(ctx, clockX + 2, clockY + 2, Math.max(2, clockSz - 4), Math.max(2, clockSz - 4), isUnread ? pal.bg : pal.parchment);
    const midX = clockX + i(clockSz * 0.5);
    const midY = clockY + i(clockSz * 0.5);
    px(ctx, midX, midY - Math.max(2, i(clockSz * 0.25)), 2, Math.max(3, i(clockSz * 0.3)), pal.outline);
    px(ctx, midX, midY, Math.max(3, i(clockSz * 0.26)), 2, pal.outline);

    // Warm glowing arched guild windows
    const winCol = isUnread ? '#0b101d' : isCoal ? pal.crimsonBright : isLit ? pal.gold : pal.skyDeep;
    const winCount = compact ? (hw >= 54 ? 2 : 1) : (hw >= 120 ? 3 : 2);
    const winW = compact ? 10 : 16;
    const winH = compact ? 10 : 18;
    const winGap = Math.floor((hw - (compact ? 10 : 20)) / winCount);
    for (let wIdx = 0; wIdx < winCount; wIdx++) {
      const wx = winCount === 1 ? hx + i(hw * 0.5) - i(winW * 0.5) : hx + (compact ? 6 : 14) + wIdx * winGap;
      const wy = hy + (compact ? 8 : 18);
      if (isLit && !isCoal && !isUnread) px(ctx, wx - 2, wy - 2, winW + 4, winH + 4, pal.ember);
      box(ctx, wx, wy, winW, winH, winCol, pal.outline, 2);
      px(ctx, wx + i(winW * 0.5) - 1, wy + 2, 2, winH - 4, pal.outline);
      px(ctx, wx + 2, wy + i(winH * 0.5) - 1, winW - 4, 2, pal.outline);
    }

    // Warm hanging lantern strings along the eaves
    const lY = hy + 3;
    px(ctx, hx - 2, lY, hw + 4, 2, pal.outline);
    const lStep = compact ? 10 : 18;
    for (let lx = hx + 4; lx < hx + hw - 4; lx += lStep) {
      const sag = ((lx / lStep) % 2 === 0) ? 2 : 0;
      const glow = isUnread ? pal.skyDeep : Math.floor(time * 3 + lx + idx) % 2 === 0 ? pal.gold : pal.ember;
      px(ctx, lx - 1, lY + 2 + sag, 5, 5, pal.outline);
      px(ctx, lx, lY + 3 + sag, 3, 3, glow);
    }
    return;
  }

  if (era >= 4) {
    // Era 4 (Malls & Crossroads): Sleek glass/neon mall towers with lit signage bands
    const towerTop = hy - roofH + 6;
    const towerH = hh + roofH - 6;
    const wallCol = isUnread ? '#0f1826' : '#1e3552';
    const wallHi = isUnread ? '#18263b' : '#315780';
    bevelBox(ctx, hx, towerTop, hw, towerH, wallCol, wallHi, '#0d1826', pal.outline, 2);

    // Subtle snow dusting on flat parapet roof
    px(ctx, hx - 2, towerTop - 2, hw + 4, 4, pal.snow);

    // Lit neon signage band right below the parapet!
    const neonPalette = [pal.coldGlow, pal.gold, pal.crimsonBright];
    const signCol = isUnread
      ? '#213044'
      : isCoal
        ? pal.crimsonBright
        : neonPalette[idx % neonPalette.length];
    const bandY = towerTop + 6;
    const bandH = compact ? 5 : 9;
    box(ctx, hx + 2, bandY, hw - 4, bandH, signCol, pal.outline, 1);
    if (!isUnread) {
      const shimmerX = hx + 4 + (Math.floor(time * 28 + idx * 17) % Math.max(8, hw - 16));
      px(ctx, shimmerX, bandY + 1, compact ? 6 : 12, Math.max(2, bandH - 2), '#ffffff');
    }

    // Reflective glass curtain-wall window grid
    const cols = compact ? Math.max(2, Math.floor((hw - 8) / 14)) : Math.max(3, Math.floor((hw - 16) / 24));
    const cellW = Math.floor((hw - (compact ? 10 : 18)) / cols) - 3;
    const startY = bandY + bandH + (compact ? 4 : 6);
    const rowH = compact ? 8 : 13;
    const rowStep = compact ? 11 : 17;
    for (let gy = startY; gy + rowH < hy + hh - 4; gy += rowStep) {
      for (let c = 0; c < cols; c++) {
        const gx = hx + (compact ? 6 : 10) + c * (cellW + 3);
        const litPane = isLit && !isCoal && !isUnread;
        const paneCol = isUnread
          ? '#0b101d'
          : isCoal
            ? pal.crimson
            : litPane
              ? (c % 2 === 0 ? pal.gold : pal.coldGlow)
              : ((c + Math.floor(gy / rowStep) + idx) % 2 === 0 ? '#2f5f8f' : '#214266');
        px(ctx, gx, gy, Math.max(4, cellW), rowH, pal.outline);
        px(ctx, gx + 1, gy + 1, Math.max(2, cellW - 2), rowH - 2, paneCol);
        if (!isUnread && rowH >= 8) {
          px(ctx, gx + 2, gy + 2, 2, rowH - 4, '#ffffff');
        }
      }
    }
    return;
  }

  // Era 2 (Age of Letters): Classic brick cottages with warm glowing mullion windows & snowy pitched gables
  const wallBase = isUnread ? pal.bg : pal.hearthBrickDark;
  const wallHi = isUnread ? pal.skyDeep : pal.hearthBrick;
  bevelBox(ctx, hx, hy, hw, hh, wallBase, wallHi, pal.outline, pal.outline, 2);
  // Subtle brick mortar courses
  const brickH = compact ? 6 : 9;
  const brickW = compact ? 10 : 18;
  for (let by = hy + brickH; by < hy + hh - 2; by += brickH) {
    px(ctx, hx + 2, by, hw - 4, 1, pal.outline);
    const off = ((Math.floor((by - hy) / brickH) % 2) * i(brickW * 0.5));
    for (let bx = hx + 4 + off; bx < hx + hw - 4; bx += brickW) {
      px(ctx, bx, by - brickH + 1, 1, brickH - 1, pal.outline);
    }
  }
  // Pitched snowy gable roof
  box(ctx, hx - (compact ? 5 : 8), hy - roofH + (compact ? 6 : 8), hw + (compact ? 10 : 16), roofH - 4, isUnread ? pal.skyDeep : pal.woodDark, pal.outline, 2);
  box(ctx, hx + (compact ? 3 : 4), hy - roofH - (compact ? 2 : 4), hw - (compact ? 6 : 8), compact ? 10 : 14, isUnread ? pal.coldBlue : pal.crimson, pal.outline, 2);
  px(ctx, hx - (compact ? 4 : 6), hy - roofH + (compact ? 8 : 10), hw + (compact ? 8 : 12), compact ? 4 : 5, pal.snow);
  px(ctx, hx + (compact ? 5 : 6), hy - roofH - (compact ? 0 : 2), hw - (compact ? 10 : 12), compact ? 4 : 5, pal.snow);

  // Classic warm glowing mullion windows
  const winCol = isUnread ? '#0b101d' : isCoal ? pal.crimsonBright : isLit ? pal.gold : pal.skyDeep;
  const winCount = compact ? (hw >= 54 ? 2 : 1) : (hw >= 120 ? 3 : 2);
  const winW = compact ? 12 : 18;
  const winH = compact ? 12 : 20;
  for (let wIdx = 0; wIdx < winCount; wIdx++) {
    const wx = compact
      ? (winCount === 1 ? hx + i(hw * 0.5) - 6 : wIdx === 0 ? hx + 7 : hx + hw - 19)
      : hx + 14 + wIdx * Math.floor((hw - 20) / winCount);
    const wy = hy + (compact ? 8 : 16);
    if (isLit && !isCoal && !isUnread) {
      px(ctx, wx - 2, wy - 2, winW + 4, winH + 4, pal.ember);
    }
    box(ctx, wx, wy, winW, winH, winCol, pal.outline, 2);
    if (isLit && !isCoal && !isUnread) {
      px(ctx, wx + 3, wy + 3, compact ? 3 : 4, compact ? 3 : 5, pal.parchment);
      if (!compact) px(ctx, wx + 11, wy + 12, 4, 4, pal.parchment);
    }
    px(ctx, wx + i(winW * 0.5) - 1, wy + 2, 2, winH - 4, pal.outline);
    px(ctx, wx + 2, wy + i(winH * 0.5) - 1, winW - 4, 2, pal.outline);
  }
}

/* ============================================================================
 * LOW-LEVEL 16-BIT PIXEL PRIMITIVES
 * ========================================================================== */

function i(n) {
  return Math.round(n);
}

function px(ctx, x, y, w, h, color) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function box(ctx, x, y, w, h, fill, outline, border = 2) {
  const rx = i(x), ry = i(y), rw = i(w), rh = i(h), b = i(border);
  if (outline && b > 0) {
    ctx.fillStyle = outline;
    ctx.fillRect(rx, ry, rw, rh);
  }
  if (fill && rw > b * 2 && rh > b * 2) {
    ctx.fillStyle = fill;
    ctx.fillRect(rx + b, ry + b, rw - b * 2, rh - b * 2);
  }
}

function bevelBox(ctx, x, y, w, h, fill, hi, sh, outline, border = 2) {
  const rx = i(x), ry = i(y), rw = i(w), rh = i(h), b = i(border);
  box(ctx, rx, ry, rw, rh, fill, outline, b);
  if (rw > b * 2 + 4 && rh > b * 2 + 4) {
    if (hi) {
      px(ctx, rx + b, ry + b, rw - b * 2, 2, hi);
      px(ctx, rx + b, ry + b, 2, rh - b * 2, hi);
    }
    if (sh) {
      px(ctx, rx + b, ry + rh - b - 2, rw - b * 2, 2, sh);
      px(ctx, rx + rw - b - 2, ry + b, 2, rh - b * 2, sh);
    }
  }
}

function drawPixelGrid(ctx, x, y, scale, grid, colorMap) {
  const sx = i(x), sy = i(y), s = Math.max(1, i(scale));
  for (let row = 0; row < grid.length; row++) {
    const line = grid[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === '.' || ch === ' ') continue;
      const color = colorMap[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(sx + col * s, sy + row * s, s, s);
    }
  }
}

function hashStr(str) {
  const s = String(str || 'santa');
  let h = 2166136261;
  for (let k = 0; k < s.length; k++) {
    h ^= s.charCodeAt(k);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function drawPixelFlame(ctx, cx, baseY, scale, pal, time, mode = 'warm') {
  const s = Math.max(1, i(scale));
  const flick = Math.floor(time * 9) % 4;
  const wobble = (flick === 1 ? -1 : flick === 3 ? 1 : 0) * s;

  let outer = pal.ember;
  let mid = pal.gold;
  let core = pal.parchment;
  if (mode === 'cold') {
    outer = pal.coldBlue;
    mid = pal.skyMid;
    core = pal.snow;
  } else if (mode === 'hot') {
    outer = pal.crimson;
    mid = pal.crimsonBright;
    core = pal.gold;
  }

  // Dark outline silhouette
  px(ctx, cx - 4 * s, baseY - 3 * s, 8 * s, 3 * s, pal.outline);
  px(ctx, cx - 3 * s + wobble * 0.5, baseY - 6 * s, 6 * s, 4 * s, pal.outline);
  px(ctx, cx - 2 * s + wobble, baseY - 8 * s, 4 * s, 3 * s, pal.outline);

  // Outer flame
  px(ctx, cx - 3 * s, baseY - 3 * s, 6 * s, 3 * s, outer);
  px(ctx, cx - 2 * s + wobble * 0.5, baseY - 5 * s, 4 * s, 3 * s, outer);
  px(ctx, cx - 1 * s + wobble, baseY - 7 * s, 2 * s, 3 * s, outer);

  // Mid flame
  px(ctx, cx - 2 * s, baseY - 2 * s, 4 * s, 2 * s, mid);
  px(ctx, cx - 1 * s + wobble * 0.5, baseY - 4 * s, 2 * s, 3 * s, mid);

  // Hot core
  px(ctx, cx - 1 * s, baseY - 2 * s, 2 * s, 2 * s, core);

  // Rising pixel sparks
  for (let k = 0; k < 3; k++) {
    const phase = (time * 1.4 + k * 0.37) % 1;
    const sparkX = cx + Math.round(Math.sin(time * 4 + k * 2.1) * 3 * s);
    const sparkY = baseY - (4 + phase * 9) * s;
    px(ctx, sparkX, sparkY, s, s, phase < 0.5 ? mid : outer);
  }
}

function drawPineTree(ctx, cx, baseY, scale, pal, snowCap = true) {
  const s = Math.max(1, i(scale));
  // Trunk
  px(ctx, cx - s, baseY - 3 * s, 2 * s, 3 * s, pal.outline);
  px(ctx, cx - s * 0.5, baseY - 2.5 * s, s, 2 * s, pal.woodMid);

  // 3-tier pixel pine silhouette
  const tiers = [
    { y: -4, w: 6 },
    { y: -7, w: 5 },
    { y: -10, w: 3 },
  ];
  for (const t of tiers) {
    px(ctx, cx - (t.w + 1) * s, baseY + (t.y - 1) * s, (t.w * 2 + 2) * s, 4 * s, pal.outline);
    px(ctx, cx - t.w * s, baseY + t.y * s, t.w * 2 * s, 2 * s, pal.pine);
    px(ctx, cx - (t.w - 1) * s, baseY + (t.y - 1) * s, (t.w * 2 - 2) * s, 2 * s, pal.pineLight);
    if (snowCap) {
      px(ctx, cx - (t.w - 1) * s, baseY + (t.y - 1) * s, (t.w - 1) * s, s, pal.snow);
    }
  }
  // Tip
  px(ctx, cx - s, baseY - 12 * s, 2 * s, 2 * s, pal.outline);
  px(ctx, cx - s * 0.5, baseY - 11.5 * s, s, s, snowCap ? pal.snow : pal.pineLight);
}

/* ============================================================================
 * 1. TITLE SCENE — Cozy Winter Cabin, Animated Fireplace, Snowy Window & Kid
 * ========================================================================== */

const HERO_KID_SPRITE = [
  '........ooooooooo...........',
  '......ooHHhHHHHhHoo.........',
  '.....oHHhHHHHHHHhHHo........',
  '....oHhHHhHHHHHHhHHHo.......',
  '...oHhhHHoooooooHHhHoo......',
  '...oHhHooSSSSSSSooHHHo......',
  '....ooHoSoooSoooSoHoo.......',
  '.....oHoSoWoSoWoSoHo........',
  '.....oSoSoooSoooSoSo........',
  '......oSSrSSSSSrSSo.........',
  '......oSSSSoooSSSSo.........',
  '.......ooSSSSSSSoo..........',
  '.....ooooPPPPPPLoooo........',
  '....oPPPLPPLPPPLPPPoo..ooooo',
  '...oPPLPPPLPPPLPPLPPo.oWWWWo',
  '..oWWoPPPLPPLPPPLPoWWooWRRWo',
  '..oWmoooooPPPPPooooWmooWRRWo',
  '.oWWmWWWWoPPPLPoWWWWmooWWWWo',
  '.oWmmWWWWoPPLPPoWWWWmooWWWWo',
  '.oWWWWWWWoPPPLPoWWWWmmooooo.',
];

/**
 * Draws the warm 16-bit SNES winter cabin title backdrop:
 * - Planked cabin wall & floor
 * - Left: stone brick fireplace with kettle, flickering fire & stepped warm glow
 * - Right: snowy winter cabin window with falling snow & lit distant cottage
 * - Top: festive pine garland with twinkling lights
 * - Center-right: Director-inspired scarf-and-glasses pixel kid holding mittens letter
 */
export function drawTitleScene(ctx, w, h, palOrKey, time = 0) {
  const pal = getPalette(palOrKey);
  ctx.save();
  ctx.imageSmoothingEnabled = false;

  const keyArt = getAsset('title_keyart');
  const INTRO_REVEAL_T = 1.95;

  // Helper for crisp 4-point SNES pixel starlight glint (Zelda ALttP style)
  const drawGlint = (gx, gy, size, col) => {
    const s = Math.max(2, i(size));
    px(ctx, gx - 1, gy - s, 3, s * 2 + 1, col);
    px(ctx, gx - s, gy - 1, s * 2 + 1, 3, col);
    px(ctx, gx - 2, gy - 2, 5, 5, '#ffffff');
  };

  // BEAT 1 (0.0s -> 1.95s): Chrono Trigger pendulum + Zelda golden North Star descent
  if (time < INTRO_REVEAL_T) {
    // Smooth 16-bit Chrono Trigger dithered midnight-indigo starry sky
    px(ctx, 0, 0, w, h, '#090d1f');
    const skyStops = [
      { frac: 0.30, col: '#0c122a' },
      { frac: 0.50, col: '#101836' },
      { frac: 0.68, col: '#142044' },
      { frac: 0.84, col: '#192852' },
    ];
    for (const st of skyStops) {
      const sy = i(h * st.frac);
      drawDitherBand(ctx, 0, sy - 10, w, 6, st.col, 4, 0.45);
      drawDitherBand(ctx, 0, sy - 4, w, 6, st.col, 4, 0.85);
      px(ctx, 0, sy + 2, w, h - (sy + 2), st.col);
    }

    // Twinkling pixel stars (multi-tier depth + occasional 4-point sparkle)
    for (let s = 0; s < 72; s++) {
      const sx = (s * 97 + 31) % w;
      const sy = (s * 53 + 17) % i(h * 0.90);
      const phase = (Math.floor(time * 4.5) + s) % 6;
      if (s % 11 === 0 && phase === 0) {
        px(ctx, sx - 2, sy, 5, 1, '#fff6d6');
        px(ctx, sx, sy - 2, 1, 5, '#fff6d6');
        px(ctx, sx, sy, 1, 1, '#ffffff');
      } else {
        const twinkle = phase === 0;
        const col = twinkle ? '#fff6d6' : s % 3 === 0 ? '#c8e7ff' : '#8ec5ff';
        px(ctx, sx, sy, twinkle ? 3 : 2, twinkle ? 3 : 2, col);
      }
    }

    // Swinging Chrono Trigger golden pendulum bell from top-center
    const pivotX = i(w * 0.5);
    const pivotY = 0;
    const swingAngle = Math.sin(time * 4.4) * 0.36;
    const armLen = i(h * 0.48);
    const bobX = pivotX + i(Math.sin(swingAngle) * armLen);
    const bobY = pivotY + i(Math.cos(swingAngle) * armLen);
    for (let step = 0; step < 24; step++) {
      const f = step / 24;
      px(ctx, pivotX + i((bobX - pivotX) * f) - 1, pivotY + i((bobY - pivotY) * f), 3, 4, '#d99830');
    }
    // Golden pendulum emblem
    px(ctx, bobX - 14, bobY - 14, 28, 28, '#1b1218');
    px(ctx, bobX - 11, bobY - 11, 22, 22, '#f49d2a');
    px(ctx, bobX - 7, bobY - 7, 14, 14, '#ffd966');
    px(ctx, bobX - 3, bobY - 3, 6, 6, '#ffffff');

    // Descending Zelda-style Radiant North Star toward center
    const p = Math.min(1, time / INTRO_REVEAL_T);
    const ease = p * p * (3 - 2 * p);
    const starX = i(w * 0.5);
    const starY = i(h * 0.10 + ease * (h * 0.40));
    const pulse = 1 + Math.sin(time * 16) * 0.18;
    // Trail sparkles
    for (let k = 1; k <= 7; k++) {
      const ty = starY - k * 18;
      if (ty > 0) {
        const tx = starX + i(Math.sin(time * 10 + k) * (k * 3));
        px(ctx, tx - 2, ty - 2, 4, 4, k % 2 === 0 ? '#ffd966' : '#c8e7ff');
      }
    }
    drawGlint(starX, starY, i(28 * pulse), '#ffd966');
    drawGlint(starX, starY, i(16 * pulse), '#ffffff');

    // Pre-flash buildup right before 1.95s
    if (time > INTRO_REVEAL_T - 0.18) {
      const fAlpha = (time - (INTRO_REVEAL_T - 0.18)) / 0.18;
      ctx.fillStyle = `rgba(255, 250, 232, ${Math.min(1, fAlpha)})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
    return;
  }

  // BEAT 2 & 3 (1.95s+): Full-bleed crisp 640x360 Key Art + living SNES pixel animations!
  if (keyArt) {
    drawCoverImage(ctx, keyArt, 0, 0, w, h, 0.5);

    // 1. Flickering pixel firelight & rising embers over 12,000 BCE caveman campfire (left)
    const fireX = i(w * 0.115);
    const fireY = i(h * 0.34);
    const firePulse = 0.09 + Math.sin(time * 7.5) * 0.05;
    ctx.globalAlpha = Math.max(0.03, firePulse);
    px(ctx, fireX - i(w * 0.04), fireY - i(h * 0.08), i(w * 0.09), i(h * 0.16), '#ffae33');
    ctx.globalAlpha = 1;
    for (let e = 0; e < 12; e++) {
      const ph = (time * (0.55 + (e % 3) * 0.16) + e * 0.19) % 1;
      const ex = fireX + i(Math.sin(time * 4.2 + e * 1.9) * 14) + ((e * 11) % 18) - 9;
      const ey = fireY - i(ph * h * 0.22);
      px(ctx, ex, ey, ph < 0.45 ? 4 : 2, ph < 0.45 ? 4 : 2, ph < 0.4 ? '#ffd966' : '#f47b2a');
    }

    // 2. Zelda ALttP-style gleaming 4-point starlight glints on North Star & Logo!
    const northStarX = i(w * 0.725);
    const northStarY = i(h * 0.068);
    const nsPulse = 0.65 + Math.abs(Math.sin(time * 3.2)) * 0.55;
    drawGlint(northStarX, northStarY, i(14 * nsPulse), '#ffd966');

    const logoGlintCycle = (time * 0.75) % 2.4;
    if (logoGlintCycle < 1.0) {
      const lgX = i(w * (0.56 + logoGlintCycle * 0.32));
      const lgY = i(h * (0.13 + Math.sin(logoGlintCycle * Math.PI) * 0.09));
      const lgS = i(10 * Math.sin(logoGlintCycle * Math.PI));
      if (lgS >= 2) drawGlint(lgX, lgY, lgS, '#fff6d6');
    }

    // 3. Twinkling golden stardust trail behind Santa's sleigh along the Equator!
    for (let d = 0; d < 14; d++) {
      const dp = (time * 0.9 + d * 0.13) % 1;
      const dx = i(w * (0.56 - dp * 0.16));
      const dy = i(h * (0.78 - Math.sin(dp * 1.8) * 0.08)) + ((d % 3) - 1) * 4;
      const dsz = dp < 0.35 ? 4 : 2;
      px(ctx, dx, dy, dsz, dsz, d % 2 === 0 ? '#ffd966' : '#fff6d6');
    }

    // 4. Gentle drifting starlight / aurora snow in upper night sky
    for (let s = 0; s < 24; s++) {
      const drift = Math.floor(time * (10 + (s % 3) * 4));
      const sx = ((s * 67 + drift) % w + w) % w;
      const sy = ((s * 31 + Math.floor(time * (14 + (s % 4) * 5))) % i(h * 0.42));
      px(ctx, sx, sy, 2, 2, s % 3 === 0 ? '#b7f5d8' : '#e6f4ff');
    }

    // Classic SNES white flash fade-out right after 1.95s reveal!
    const sinceReveal = time - INTRO_REVEAL_T;
    if (sinceReveal < 0.55) {
      const flashAlpha = Math.max(0, 1 - sinceReveal / 0.55);
      ctx.fillStyle = `rgba(255, 250, 232, ${flashAlpha * flashAlpha})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
    return;
  }

  // 1. Cabin wooden plank wall background
  px(ctx, 0, 0, w, h, pal.woodDark);
  const plankH = Math.max(14, i(h / 11));
  for (let py = 0; py < h; py += plankH) {
    const shade = (Math.floor(py / plankH) % 2 === 0) ? pal.woodDark : pal.woodMid;
    px(ctx, 0, py, w, plankH - 2, shade);
    px(ctx, 0, py + plankH - 2, w, 2, pal.outline);
    // Subtle wood grain highlights
    px(ctx, (py * 3) % Math.max(40, w - 40), py + 3, 28, 2, pal.woodLight);
  }

  // Stepped firelight dither glow on the left wall (NO blurry gradients)
  const fireCx = i(w * 0.16);
  const fireCy = i(h * 0.68);
  const pulse = Math.sin(time * 6) * 4;
  for (let band = 3; band >= 1; band--) {
    const rx = i(w * (0.09 + band * 0.065) + pulse);
    const ry = i(h * (0.12 + band * 0.09) + pulse);
    ctx.fillStyle = band === 1 ? pal.ember : pal.woodLight;
    ctx.globalAlpha = band === 1 ? 0.22 : band === 2 ? 0.13 : 0.07;
    ctx.fillRect(fireCx - rx, fireCy - ry, rx * 2, ry * 2);
  }
  ctx.globalAlpha = 1;

  // 2. Left side — Stone Brick Fireplace + Hanging Kettle
  const fpW = i(Math.min(w * 0.27, 210));
  const fpH = i(h * 0.62);
  const fpX = i(w * 0.03);
  const fpY = h - fpH;

  // Chimney & brickwork
  bevelBox(ctx, fpX, fpY, fpW, fpH, pal.hearthBrick, pal.woodLight, pal.hearthBrickDark, pal.outline, 2);
  const brickH = 12;
  const brickW = 24;
  for (let by = fpY + 18; by < h - 6; by += brickH) {
    const off = ((Math.floor((by - fpY) / brickH) % 2) * (brickW / 2));
    px(ctx, fpX + 2, by, fpW - 4, 2, pal.outline);
    for (let bx = fpX + off; bx < fpX + fpW - 4; bx += brickW) {
      px(ctx, bx, by, 2, brickH, pal.outline);
    }
  }
  // Wooden mantelpiece
  bevelBox(ctx, fpX - 8, fpY - 4, fpW + 16, 16, pal.woodMid, pal.woodLight, pal.woodDark, pal.outline, 2);
  // Candle on mantel
  box(ctx, fpX + fpW - 26, fpY - 18, 10, 14, pal.parchment, pal.outline, 2);
  px(ctx, fpX + fpW - 23, fpY - 24 + (Math.floor(time * 8) % 2), 4, 6, pal.gold);

  // Firebox opening
  const fbX = fpX + i(fpW * 0.16);
  const fbW = i(fpW * 0.68);
  const fbH = i(fpH * 0.46);
  const fbY = h - fbH - 8;
  box(ctx, fbX, fbY, fbW, fbH, pal.outline, pal.outline, 2);
  px(ctx, fbX + 4, fbY + 4, fbW - 8, fbH - 8, pal.hearthBrickDark);

  // Hanging cast-iron kettle
  const kx = fbX + i(fbW * 0.34);
  const ky = fbY + 12;
  px(ctx, kx + 7, fbY + 2, 2, 12, pal.outline);
  box(ctx, kx, ky + 6, 16, 14, pal.bg, pal.outline, 2);
  px(ctx, kx + 3, ky + 9, 4, 3, pal.woodLight);

  // Logs & animated pixel fire
  box(ctx, fbX + 10, fbY + fbH - 14, fbW - 20, 8, pal.woodMid, pal.outline, 2);
  const fScale = Math.max(3, i(fbW / 18));
  drawPixelFlame(ctx, fbX + i(fbW * 0.5), fbY + fbH - 12, fScale, pal, time, 'warm');
  drawPixelFlame(ctx, fbX + i(fbW * 0.32), fbY + fbH - 10, Math.max(2, fScale - 1), pal, time + 0.4, 'warm');
  drawPixelFlame(ctx, fbX + i(fbW * 0.68), fbY + fbH - 10, Math.max(2, fScale - 1), pal, time + 0.8, 'warm');

  // 3. Right side — Frosty Winter Cabin Window
  const winW = i(Math.min(w * 0.34, 270));
  const winH = i(Math.min(h * 0.54, 230));
  const winX = w - winW - i(w * 0.04);
  const winY = i(h * 0.16);

  // Outer wooden frame
  bevelBox(ctx, winX - 8, winY - 8, winW + 16, winH + 16, pal.woodMid, pal.woodLight, pal.woodDark, pal.outline, 2);
  box(ctx, winX, winY, winW, winH, pal.skyDeep, pal.outline, 2);

  // Stepped winter sky bands inside window
  px(ctx, winX + 2, winY + i(winH * 0.42), winW - 4, i(winH * 0.25), pal.coldBlue);
  px(ctx, winX + 2, winY + i(winH * 0.64), winW - 4, i(winH * 0.14), pal.skyMid);

  // Snowy hills inside window
  px(ctx, winX + 2, winY + i(winH * 0.74), winW - 4, i(winH * 0.26) - 2, pal.snow);
  px(ctx, winX + i(winW * 0.45), winY + i(winH * 0.68), i(winW * 0.55) - 2, 12, pal.snow);

  // Distant snowy cottage with glowing golden window
  const cotX = winX + i(winW * 0.6);
  const cotY = winY + i(winH * 0.63);
  box(ctx, cotX, cotY, 30, 22, pal.skyDeep, pal.outline, 2);
  // Roof
  px(ctx, cotX - 4, cotY - 6, 38, 8, pal.snow);
  px(ctx, cotX + 2, cotY - 11, 26, 6, pal.snow);
  // Warm cottage window
  box(ctx, cotX + 10, cotY + 6, 10, 10, pal.gold, pal.outline, 2);

  // Winter pine silhouettes outside window
  drawPineTree(ctx, winX + i(winW * 0.2), winY + i(winH * 0.76), 2, pal, true);
  drawPineTree(ctx, winX + i(winW * 0.34), winY + i(winH * 0.78), 1.5, pal, true);

  // Falling snowflakes clipped to window
  for (let s = 0; s < 26; s++) {
    const sx = winX + 4 + ((s * 37 + Math.floor(time * (14 + (s % 3) * 6))) % Math.max(8, winW - 8));
    const sy = winY + 4 + ((s * 23 + Math.floor(time * (22 + (s % 4) * 7))) % Math.max(8, winH - 8));
    const sz = s % 3 === 0 ? 3 : 2;
    px(ctx, sx, sy, sz, sz, pal.snow);
  }

  // Window muntin crossbars
  const midX = winX + i(winW / 2) - 4;
  const midY = winY + i(winH / 2) - 4;
  bevelBox(ctx, midX, winY, 8, winH, pal.woodMid, pal.woodLight, pal.woodDark, pal.outline, 2);
  bevelBox(ctx, winX, midY, winW, 8, pal.woodMid, pal.woodLight, pal.woodDark, pal.outline, 2);
  // Window sill with frost
  bevelBox(ctx, winX - 12, winY + winH + 4, winW + 24, 12, pal.woodMid, pal.woodLight, pal.woodDark, pal.outline, 2);
  px(ctx, winX + 4, winY + winH - 4, winW - 8, 4, pal.snow);

  // 4. Top Festive Pine Garland with Crimson Berries & Gold Lights
  const garlandStep = 28;
  for (let gx = 0; gx < w + garlandStep; gx += garlandStep) {
    const sag = Math.round(Math.sin((gx / Math.max(1, w)) * Math.PI * 3) * 8);
    const gy = 10 + Math.abs(sag);
    box(ctx, gx - 10, gy, 24, 14, pal.pine, pal.outline, 2);
    px(ctx, gx - 6, gy + 2, 16, 4, pal.pineLight);
    if ((gx / garlandStep) % 2 === 0) {
      const lit = Math.floor(time * 2.5 + gx) % 2 === 0;
      box(ctx, gx - 2, gy + 8, 8, 8, lit ? pal.gold : pal.ember, pal.outline, 2);
    } else {
      box(ctx, gx, gy + 6, 6, 6, pal.crimsonBright, pal.outline, 1);
    }
  }

  // 5. Foreground Pixel-Art Portrait Silhouette (Director's Scarf-and-Glasses Kid!)
  const kidScale = Math.max(3, Math.min(7, Math.floor(Math.min(w, h) / 48)));
  const kidW = HERO_KID_SPRITE[0].length * kidScale;
  const kidH = HERO_KID_SPRITE.length * kidScale;
  const kidX = i(w * 0.52 - kidW * 0.5);
  const kidY = h - kidH + 2;

  const kidMap = {
    o: pal.outline,
    H: pal.hair,
    h: pal.hairLight,
    S: pal.skin,
    r: pal.crimsonBright,
    W: pal.parchment,
    P: pal.pine,
    L: pal.pineLight,
    m: pal.woodMid,
    R: pal.crimson,
  };
  drawPixelGrid(ctx, kidX, kidY, kidScale, HERO_KID_SPRITE, kidMap);

  // Subtle breathing bob glint on the wish-letter mittens
  if (Math.floor(time * 3) % 2 === 0) {
    px(ctx, kidX + 24 * kidScale, kidY + 13 * kidScale, kidScale, kidScale, pal.gold);
  }

  ctx.restore();
}

/* ============================================================================
 * 2. WORKSHOP AREA — SimCity-Style 2D North Pole Diorama
 * ========================================================================== */

const MOOD_ICONS = {
  happy: [
    '.oo.oo.',
    'oRRRoRo',
    'oRRRRRo',
    '.oRRRo.',
    '..oRo..',
    '...o...',
  ],
  tired: [
    'ooooo',
    '...o.',
    '..o..',
    '.o...',
    'ooooo',
  ],
  cold: [
    '..o..',
    'o.o.o',
    '.ooo.',
    'o.o.o',
    '..o..',
  ],
};

function drawElfSprite(ctx, x, y, pal, elf, time, idx) {
  const bob = Math.round(Math.sin(time * 6 + idx * 1.7) * 2);
  const ex = i(x);
  const ey = i(y) + bob;

  // Ground shadow
  px(ctx, ex - 7, i(y) + 12, 14, 4, pal.outline);

  // Tunic color by role
  const role = (elf.role || elf.task || 'craft').toLowerCase();
  let tunic = pal.pine;
  let hat = pal.crimson;
  if (role.includes('food') || role.includes('gather')) {
    tunic = pal.woodLight;
    hat = pal.pine;
  } else if (role.includes('mail') || role.includes('letter')) {
    tunic = pal.coldBlue;
    hat = pal.gold;
  } else if (role.includes('rest')) {
    tunic = pal.woodMid;
    hat = pal.pineLight;
  }

  // Boots
  px(ctx, ex - 5, ey + 8, 4, 4, pal.outline);
  px(ctx, ex + 1, ey + 8, 4, 4, pal.outline);

  // Body / tunic
  box(ctx, ex - 6, ey - 1, 12, 10, tunic, pal.outline, 2);
  // Belt
  px(ctx, ex - 4, ey + 4, 8, 2, pal.outline);
  px(ctx, ex - 1, ey + 4, 2, 2, pal.gold);

  // Head
  box(ctx, ex - 5, ey - 10, 10, 10, pal.skin, pal.outline, 2);
  // Eyes
  px(ctx, ex - 3, ey - 6, 2, 2, pal.outline);
  px(ctx, ex + 1, ey - 6, 2, 2, pal.outline);

  // Pointed elf hat
  box(ctx, ex - 6, ey - 14, 12, 5, hat, pal.outline, 2);
  box(ctx, ex - 3, ey - 18, 6, 5, hat, pal.outline, 2);
  px(ctx, ex + 2, ey - 19, 3, 3, pal.parchment);

  // Tiny mood icon above head
  const morale = elf.morale ?? elf.energy ?? 75;
  const moodKey = role.includes('rest') || morale < 35 ? 'tired' : morale >= 65 ? 'happy' : 'cold';
  const floatY = ey - 30 + Math.round(Math.sin(time * 4 + idx) * 2);
  if (moodKey === 'happy') {
    drawPixelGrid(ctx, ex - 6, floatY, 2, MOOD_ICONS.happy, { o: pal.outline, R: pal.crimsonBright });
  } else if (moodKey === 'tired') {
    drawPixelGrid(ctx, ex - 5, floatY, 2, MOOD_ICONS.tired, { o: pal.skyMid });
  } else {
    drawPixelGrid(ctx, ex - 5, floatY, 2, MOOD_ICONS.cold, { o: pal.snow });
  }

  // Held role silhouette beside elf (crisp tool / bundle silhouettes — NO nameplate boxes)
  if (role.includes('craft') || role.includes('toy')) {
    // Wooden hammer + tiny wrapped toy gift
    px(ctx, ex - 10, ey - 2, 2, 9, pal.woodMid);
    box(ctx, ex - 13, ey - 5, 7, 4, pal.parchmentShade, pal.outline, 1);
    box(ctx, ex + 7, ey - 1, 9, 9, pal.crimsonBright, pal.outline, 1);
    px(ctx, ex + 11, ey, 2, 7, pal.gold);
    px(ctx, ex + 8, ey + 3, 7, 2, pal.gold);
  } else if (role.includes('gather') || role.includes('food')) {
    // Flint / meat & pinewood bundle
    px(ctx, ex - 10, ey - 2, 2, 8, pal.woodLight);
    px(ctx, ex - 12, ey - 4, 5, 3, pal.snow);
    box(ctx, ex + 7, ey, 9, 8, pal.woodMid, pal.outline, 1);
    px(ctx, ex + 9, ey + 1, 5, 3, pal.crimsonBright);
    px(ctx, ex + 8, ey + 5, 7, 2, pal.pineLight);
  } else if (role.includes('mail') || role.includes('letter')) {
    // Wax-sealed letter envelope
    box(ctx, ex + 7, ey, 9, 7, pal.parchment, pal.outline, 1);
    px(ctx, ex + 10, ey + 2, 3, 3, pal.crimson);
  } else {
    // Steaming mug of cocoa for Rest
    box(ctx, ex + 7, ey + 1, 7, 7, pal.parchmentShade, pal.outline, 1);
    px(ctx, ex + 8, ey + 2, 5, 2, pal.woodDark);
    px(ctx, ex + 14, ey + 2, 2, 4, pal.outline);
    const steamOff = Math.floor(time * 4 + idx) % 2;
    px(ctx, ex + 9 + steamOff, ey - 4, 2, 4, pal.snow);
  }
}

/**
 * Draws Santa Claus visibly beside the central Hearth Fire with an era-evolving
 * 16-bit pixel silhouette (Dawn Fur-Cloak -> Classic Red Coat -> Brass-Goggled Guild -> Future Heirloom).
 */
function drawSantaSprite(ctx, x, y, pal, era, time) {
  const sx = i(x);
  const bob = Math.round(Math.sin(time * 3.2) * 1.5);
  const sy = i(y) + bob;
  const checkList = Math.floor(time * 1.4) % 4 === 0;

  // Ground shadow
  px(ctx, sx - 10, i(y) + 15, 20, 4, pal.outline);

  // Era-specific palette tokens for Santa's outfit
  let coat = pal.crimson;
  let coatHi = pal.crimsonBright;
  let trim = pal.parchment;
  let hat = pal.crimson;
  if (era === 1) {
    // Dawn Hearth: heavy fur-cloak Santa
    coat = pal.woodMid;
    coatHi = pal.woodLight;
    trim = pal.parchmentShade;
    hat = pal.woodDark;
  } else if (era === 3) {
    // World & Guilds: deep crimson guild coat + brass accents
    coat = pal.crimson;
    coatHi = pal.hearthBrick;
    trim = pal.gold;
    hat = pal.crimson;
  } else if (era >= 4) {
    // Malls & Future: heirloom crimson-gold coat + starlight badge
    coat = pal.crimson;
    coatHi = pal.crimsonBright;
    trim = pal.gold;
    hat = pal.crimson;
  }

  // Sturdy winter boots
  px(ctx, sx - 7, sy + 10, 5, 5, pal.outline);
  px(ctx, sx + 2, sy + 10, 5, 5, pal.outline);

  // Broad Santa coat torso
  box(ctx, sx - 9, sy - 3, 18, 14, coat, pal.outline, 2);
  px(ctx, sx - 7, sy - 1, 5, 10, coatHi);
  // Vertical fur/gold trim down coat front
  px(ctx, sx - 2, sy - 1, 4, 10, trim);
  // Belt + gold buckle
  px(ctx, sx - 7, sy + 4, 14, 3, pal.outline);
  px(ctx, sx - 2, sy + 4, 4, 3, pal.gold);

  // Era 4 glowing North Star lapel badge
  if (era >= 4) {
    px(ctx, sx + 4, sy, 3, 3, Math.floor(time * 4) % 2 === 0 ? pal.coldGlow : pal.gold);
  }

  // Head + rosy cheeks + fluffy white beard
  box(ctx, sx - 6, sy - 14, 12, 12, pal.skin, pal.outline, 2);
  px(ctx, sx - 4, sy - 10, 2, 2, pal.outline);
  px(ctx, sx + 2, sy - 10, 2, 2, pal.outline);
  px(ctx, sx - 5, sy - 8, 2, 2, pal.crimsonBright);
  px(ctx, sx + 3, sy - 8, 2, 2, pal.crimsonBright);
  // Full beard
  box(ctx, sx - 7, sy - 7, 14, 7, pal.parchment, pal.outline, 1);
  px(ctx, sx - 5, sy - 1, 10, 3, pal.parchment);
  px(ctx, sx - 3, sy + 1, 6, 2, pal.parchmentShade);

  // Era-specific headwear
  if (era === 1) {
    // Fur hood / winter cap
    box(ctx, sx - 8, sy - 18, 16, 6, hat, pal.outline, 2);
    px(ctx, sx - 6, sy - 15, 12, 2, trim);
  } else {
    // Classic Santa cap with white trim & pom-pom
    box(ctx, sx - 7, sy - 18, 14, 5, hat, pal.outline, 2);
    px(ctx, sx - 6, sy - 15, 12, 2, pal.parchment);
    box(ctx, sx - 4, sy - 22, 8, 5, hat, pal.outline, 2);
    px(ctx, sx + 4, sy - 21, 4, 4, pal.parchment);
  }

  // Era 3 brass goggles resting on brow/cap
  if (era === 3) {
    px(ctx, sx - 6, sy - 16, 12, 3, pal.outline);
    px(ctx, sx - 5, sy - 16, 4, 3, pal.gold);
    px(ctx, sx + 1, sy - 16, 4, 3, pal.gold);
    px(ctx, sx - 4, sy - 15, 2, 1, pal.parchment);
    px(ctx, sx + 2, sy - 15, 2, 1, pal.parchment);
  }

  // Held prop: Era 1 walking staff, Era 2-4 checking his Naughty/Nice list!
  if (era === 1) {
    px(ctx, sx - 12, sy - 10, 3, 24, pal.outline);
    px(ctx, sx - 11, sy - 9, 1, 22, pal.woodLight);
    px(ctx, sx - 13, sy - 12, 4, 3, pal.ember);
  } else {
    const listY = checkList ? sy - 4 : sy - 2;
    const listFill = era >= 4 ? pal.coldGlow : pal.parchment;
    box(ctx, sx + 9, listY, 10, 12, listFill, pal.outline, 2);
    px(ctx, sx + 11, listY + 3, 6, 1, pal.ink);
    px(ctx, sx + 11, listY + 6, 5, 1, pal.crimson);
    px(ctx, sx + 11, listY + 9, 6, 1, pal.ink);
  }
}

function drawReindeer(ctx, x, y, pal, time, idx, redNose = false) {
  const rx = i(x);
  const ry = i(y) + Math.round(Math.sin(time * 4 + idx * 1.3));
  // Legs
  px(ctx, rx - 7, ry + 5, 3, 6, pal.outline);
  px(ctx, rx + 4, ry + 5, 3, 6, pal.outline);
  // Body
  box(ctx, rx - 9, ry - 2, 18, 9, pal.woodMid, pal.outline, 2);
  px(ctx, rx - 6, ry, 10, 3, pal.woodLight);
  // Head
  box(ctx, rx + 5, ry - 9, 9, 8, pal.woodLight, pal.outline, 2);
  // Eye & nose
  px(ctx, rx + 10, ry - 7, 2, 2, pal.outline);
  px(ctx, rx + 13, ry - 5, 3, 3, redNose ? pal.crimsonBright : pal.outline);
  // Antlers
  px(ctx, rx + 6, ry - 14, 2, 5, pal.parchmentShade);
  px(ctx, rx + 4, ry - 13, 2, 2, pal.parchmentShade);
  px(ctx, rx + 9, ry - 14, 2, 5, pal.parchmentShade);
}

function drawSmokePlume(ctx, x, y, pal, time, seed = 0) {
  for (let sm = 0; sm < 3; sm++) {
    const sp = (time * 0.75 + seed * 0.31 + sm * 0.33) % 1;
    const sx = i(x + Math.sin(time * 2.2 + sm + seed) * 4);
    const sy = i(y - 4 - sp * 22);
    const sz = Math.max(3, 7 - sm * 2);
    px(ctx, sx - 1, sy - 1, sz + 2, sz + 1, pal.outline);
    px(ctx, sx, sy, sz, sz - 1, pal.parchmentShade);
  }
}

function drawEraWorkshopBuilding(ctx, x, y, w, h, pal, era, slot, time) {
  const rx = i(x), ry = i(y), rw = i(w), rh = i(h);
  const isLeft = slot === 'left';

  if (era === 1) {
    if (isLeft) {
      // Era 1 Left: Glowing Cave Hearth Shelter
      box(ctx, rx - 6, ry + i(rh * 0.24), rw + 12, i(rh * 0.76), pal.hearthBrickDark, pal.outline, 2);
      box(ctx, rx + 4, ry + i(rh * 0.08), rw - 8, i(rh * 0.28), pal.hearthBrick, pal.outline, 2);
      // Snow drifts on stone
      px(ctx, rx + 6, ry + i(rh * 0.08) + 2, rw - 12, 5, pal.snow);
      px(ctx, rx - 4, ry + i(rh * 0.24) + 2, 18, 4, pal.snow);
      // Firelit cavern opening
      box(ctx, rx + i(rw * 0.24), ry + i(rh * 0.44), i(rw * 0.52), i(rh * 0.56) - 2, pal.outline, pal.outline, 2);
      px(ctx, rx + i(rw * 0.30), ry + i(rh * 0.54), i(rw * 0.40), i(rh * 0.40), pal.ember);
      px(ctx, rx + i(rw * 0.38), ry + i(rh * 0.66), i(rw * 0.24), i(rh * 0.26), pal.gold);
      // Timber posts & hide awning
      px(ctx, rx + 6, ry + i(rh * 0.3), 4, i(rh * 0.68), pal.woodLight);
      px(ctx, rx + rw - 10, ry + i(rh * 0.3), 4, i(rh * 0.68), pal.woodLight);
      px(ctx, rx + 6, ry + i(rh * 0.34), rw - 12, 6, pal.woodMid);
    } else {
      // Era 1 Right: Hide-Tent Huts & Smokehouse
      const tentW = i(rw * 0.54);
      const t1x = rx;
      const t2x = rx + rw - tentW + 4;
      // Rear tent
      box(ctx, t2x + 6, ry + i(rh * 0.22), tentW - 12, i(rh * 0.26), pal.woodMid, pal.outline, 2);
      box(ctx, t2x, ry + i(rh * 0.42), tentW, i(rh * 0.58), pal.woodLight, pal.outline, 2);
      px(ctx, t2x + 8, ry + i(rh * 0.22) + 2, tentW - 16, 4, pal.snow);
      // Front hide tent with curling smoke
      drawSmokePlume(ctx, t1x + i(tentW * 0.5), ry + i(rh * 0.14), pal, time, 2);
      box(ctx, t1x + 8, ry + i(rh * 0.16), tentW - 16, i(rh * 0.26), pal.woodLight, pal.outline, 2);
      box(ctx, t1x, ry + i(rh * 0.38), tentW, i(rh * 0.62), pal.parchmentShade, pal.outline, 2);
      px(ctx, t1x + 10, ry + i(rh * 0.16) + 2, tentW - 20, 4, pal.snow);
      // Dark tent flap with warm ember interior
      box(ctx, t1x + i(tentW * 0.32), ry + i(rh * 0.58), i(tentW * 0.36), i(rh * 0.42) - 2, pal.outline, pal.outline, 2);
      px(ctx, t1x + i(tentW * 0.38), ry + i(rh * 0.7), i(tentW * 0.24), i(rh * 0.24), pal.ember);
      // Crossed ridge poles
      px(ctx, t1x + i(tentW * 0.46), ry + i(rh * 0.08), 3, 10, pal.woodDark);
      px(ctx, t1x + i(tentW * 0.54), ry + i(rh * 0.08), 3, 10, pal.woodDark);
    }
    return;
  }

  if (era === 2) {
    // Era 2: Timber Log Toyshop (left) & Mail Cottage (right) with warm paned windows & curling chimney smoke
    const roofCol = isLeft ? pal.crimson : pal.pine;
    const chimX = isLeft ? rx + rw - 20 : rx + 10;
    drawSmokePlume(ctx, chimX + 5, ry - 4, pal, time, isLeft ? 1 : 3);
    box(ctx, chimX, ry - 4, 12, 22, pal.hearthBrick, pal.outline, 2);

    // Log cabin walls
    bevelBox(ctx, rx, ry + i(rh * 0.34), rw, i(rh * 0.66), pal.woodMid, pal.woodLight, pal.woodDark, pal.outline, 2);
    for (let ly = ry + i(rh * 0.44); ly < ry + rh - 4; ly += 8) {
      px(ctx, rx + 2, ly, rw - 4, 1, pal.woodDark);
    }
    // Pitched snowy roof
    box(ctx, rx - 6, ry + i(rh * 0.18), rw + 12, i(rh * 0.22), roofCol, pal.outline, 2);
    box(ctx, rx + 4, ry + i(rh * 0.04), rw - 8, i(rh * 0.18), roofCol, pal.outline, 2);
    px(ctx, rx + 6, ry + i(rh * 0.04) + 2, rw - 12, 4, pal.snow);
    px(ctx, rx - 4, ry + i(rh * 0.18) + 2, rw + 8, 3, pal.snow);

    // Warm paned windows
    const winY = ry + i(rh * 0.48);
    box(ctx, rx + 10, winY, 18, 16, pal.gold, pal.outline, 2);
    px(ctx, rx + 18, winY, 2, 16, pal.outline);
    px(ctx, rx + 10, winY + 7, 18, 2, pal.outline);

    box(ctx, rx + rw - 28, winY, 18, 16, pal.gold, pal.outline, 2);
    px(ctx, rx + rw - 20, winY, 2, 16, pal.outline);
    px(ctx, rx + rw - 28, winY + 7, 18, 2, pal.outline);

    // Door with pine wreath
    const doorX = rx + i(rw * 0.5) - 8;
    box(ctx, doorX, ry + rh - 24, 16, 22, pal.woodDark, pal.outline, 2);
    px(ctx, doorX + 11, ry + rh - 13, 2, 2, pal.gold);
    px(ctx, doorX + 5, ry + rh - 20, 6, 6, pal.pineLight);
    px(ctx, doorX + 7, ry + rh - 18, 2, 2, pal.crimsonBright);
    return;
  }

  if (era === 3) {
    if (isLeft) {
      // Era 3 Left: Victorian Red-Brick Guildhall with Golden Clocktower
      const towerW = 30;
      const towerX = rx + i(rw * 0.5) - i(towerW * 0.5);
      const towerY = ry - 26;
      // Clocktower spire + belfry
      box(ctx, towerX + 6, towerY - 10, towerW - 12, 12, pal.gold, pal.outline, 2);
      box(ctx, towerX, towerY, towerW, 38, pal.crimson, pal.outline, 2);
      // Glowing clock face
      box(ctx, towerX + 6, towerY + 6, 18, 18, pal.parchment, pal.outline, 2);
      px(ctx, towerX + 14, towerY + 10, 2, 6, pal.outline);
      px(ctx, towerX + 14, towerY + 14, 5, 2, pal.crimson);
      px(ctx, towerX + 2, towerY + 2, towerW - 4, 3, pal.snow);

      // Red-brick guildhall body
      bevelBox(ctx, rx, ry + i(rh * 0.24), rw, i(rh * 0.76), pal.crimson, pal.crimsonBright, pal.hearthBrickDark, pal.outline, 2);
      for (let by = ry + i(rh * 0.34); by < ry + rh - 4; by += 8) {
        px(ctx, rx + 2, by, rw - 4, 1, pal.hearthBrickDark);
      }
      // Snow-trimmed mansard roof
      box(ctx, rx - 4, ry + i(rh * 0.14), rw + 8, 12, pal.uiPanel, pal.outline, 2);
      px(ctx, rx - 2, ry + i(rh * 0.14) + 2, rw + 4, 4, pal.snow);
      // Arched golden guild windows
      for (let k = 0; k < 3; k++) {
        const wx = rx + 10 + k * i((rw - 36) / 2);
        const wy = ry + i(rh * 0.42);
        box(ctx, wx, wy, 16, 18, pal.gold, pal.outline, 2);
        px(ctx, wx + 7, wy + 2, 2, 14, pal.outline);
      }
      // Grand brass-trimmed doors
      box(ctx, rx + i(rw * 0.5) - 10, ry + rh - 22, 20, 20, pal.woodDark, pal.outline, 2);
      px(ctx, rx + i(rw * 0.5) - 1, ry + rh - 20, 2, 18, pal.gold);
    } else {
      // Era 3 Right: Victorian Post-Office & Loading Dock
      drawSmokePlume(ctx, rx + rw - 16, ry + 2, pal, time, 4);
      box(ctx, rx + rw - 20, ry + 2, 10, 18, pal.hearthBrick, pal.outline, 2);
      bevelBox(ctx, rx, ry + i(rh * 0.26), rw, i(rh * 0.74), pal.hearthBrick, pal.woodLight, pal.hearthBrickDark, pal.outline, 2);
      box(ctx, rx - 4, ry + i(rh * 0.16), rw + 8, 12, pal.pine, pal.outline, 2);
      px(ctx, rx - 2, ry + i(rh * 0.16) + 2, rw + 4, 4, pal.snow);
      // Post-office golden windows
      box(ctx, rx + 10, ry + i(rh * 0.38), 22, 14, pal.gold, pal.outline, 2);
      px(ctx, rx + 20, ry + i(rh * 0.38), 2, 14, pal.outline);
      // Loading dock canopy & stacked mail sacks
      box(ctx, rx + rw - 42, ry + i(rh * 0.54), 38, 8, pal.crimson, pal.outline, 2);
      box(ctx, rx + rw - 38, ry + i(rh * 0.62), 32, i(rh * 0.38) - 2, pal.woodDark, pal.outline, 2);
      // Mail sacks on loading dock
      box(ctx, rx + rw - 34, ry + rh - 14, 10, 10, pal.parchmentShade, pal.outline, 1);
      box(ctx, rx + rw - 22, ry + rh - 14, 10, 10, pal.parchment, pal.outline, 1);
      box(ctx, rx + rw - 28, ry + rh - 22, 10, 9, pal.parchmentShade, pal.outline, 1);
    }
    return;
  }

  // Era 4: Glowing North Pole HQ with Radio/Satellite Dish & Workshop Bays
  if (isLeft) {
    // Radio / Satellite Dish mounted on roof
    const dishX = rx + i(rw * 0.72);
    const dishY = ry - 8;
    px(ctx, dishX, dishY + 6, 4, 14, pal.outline);
    box(ctx, dishX - 10, dishY - 4, 22, 10, pal.snow, pal.outline, 2);
    px(ctx, dishX - 2, dishY - 12, 4, 9, pal.gold);
    // Blinking beacon + stepped radio waves
    const blink = Math.floor(time * 4) % 2 === 0;
    px(ctx, dishX - 2, dishY - 14, 4, 4, blink ? pal.crimsonBright : pal.gold);
    if (blink) {
      px(ctx, dishX + 8, dishY - 16, 4, 2, pal.coldGlow);
      px(ctx, dishX + 13, dishY - 20, 6, 2, pal.coldGlow);
    }

    // Modern-heirloom North Pole HQ body
    bevelBox(ctx, rx, ry + i(rh * 0.18), rw, i(rh * 0.82), pal.uiPanel, pal.woodLight, pal.outline, pal.outline, 2);
    px(ctx, rx + 2, ry + i(rh * 0.18) + 2, rw - 4, 5, pal.snow);
    // Glowing panoramic command window band
    box(ctx, rx + 8, ry + i(rh * 0.34), rw - 16, 16, pal.gold, pal.outline, 2);
    px(ctx, rx + 12, ry + i(rh * 0.34) + 3, rw - 24, 4, pal.parchment);
    // Illuminated crimson & gold workshop bays
    box(ctx, rx + 10, ry + i(rh * 0.62), i(rw * 0.36), i(rh * 0.36), pal.ember, pal.outline, 2);
    box(ctx, rx + rw - 10 - i(rw * 0.36), ry + i(rh * 0.62), i(rw * 0.36), i(rh * 0.36), pal.ember, pal.outline, 2);
    px(ctx, rx + i(rw * 0.5) - 3, ry + i(rh * 0.64), 6, 6, pal.coldGlow);
  } else {
    // Era 4 Right: Dispatch Workshop Bays with runway beacons
    bevelBox(ctx, rx, ry + i(rh * 0.24), rw, i(rh * 0.76), pal.woodMid, pal.woodLight, pal.uiPanel, pal.outline, 2);
    box(ctx, rx - 4, ry + i(rh * 0.16), rw + 8, 10, pal.coldBlue, pal.outline, 2);
    px(ctx, rx - 2, ry + i(rh * 0.16) + 2, rw + 4, 4, pal.snow);
    // Twin glowing dispatch bays
    const bayW = i((rw - 24) / 2);
    for (let b = 0; b < 2; b++) {
      const bx = rx + 8 + b * (bayW + 8);
      box(ctx, bx, ry + i(rh * 0.44), bayW, i(rh * 0.54) - 2, pal.gold, pal.outline, 2);
      px(ctx, bx + 4, ry + i(rh * 0.44) + 4, bayW - 8, 4, pal.parchment);
      // Striped door header
      px(ctx, bx + 2, ry + i(rh * 0.44) - 4, bayW - 4, 4, b === 0 ? pal.crimsonBright : pal.pineLight);
    }
    // Pulsing runway beacon light on roof corner
    px(ctx, rx + 4, ry + i(rh * 0.1), 4, 6, pal.outline);
    px(ctx, rx + 4, ry + i(rh * 0.08), 4, 4, Math.floor(time * 5) % 2 === 0 ? pal.gold : pal.coldGlow);
  }
}

/**
 * Rich 1993 SNES 2D North Pole workshop diorama.
 * Features a starry winter horizon + stepped aurora + pine silhouette, 4 distinct Era
 * workshop architectures, visible Santa Claus beside the central Hearth Fire,
 * visible food/gift stocks, reindeer paddock, and animated elves with held tools.
 */
export function drawWorkshopArea(ctx, rect, palOrKey, state = {}, time = 0) {
  const pal = getPalette(palOrKey);
  const rx = i(rect?.x ?? 0);
  const ry = i(rect?.y ?? 0);
  const rw = i(rect?.w ?? ctx.canvas.width);
  const rh = i(rect?.h ?? ctx.canvas.height);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  const rawEra = state.era !== undefined ? Number(state.era) : (state.eraIndex !== undefined ? Number(state.eraIndex) + 1 : 1);
  const era = recordKnownEra(rawEra === 0 ? 1 : rawEra);
  const belief = Number(state.belief ?? 55);
  const food = Number(state.food ?? state.meat ?? 12);
  const gifts = Number(state.gifts ?? state.toys ?? state.presents ?? 8);

  // 1. Rich Top Winter Horizon (Starry Sky + Stepped Aurora + Pine Forest Silhouette)
  const horizonH = i(rh * 0.25);
  const horizonY = ry + horizonH;

  // Outer 2px frame & sky backdrop
  box(ctx, rx, ry, rw, rh, pal.skyDeep, pal.outline, 2);
  px(ctx, rx + 2, ry + i(horizonH * 0.56), rw - 4, horizonH - i(horizonH * 0.56), pal.coldBlue);

  // Gentle stepped 16-bit aurora ribbon (ZERO gradients!)
  const auroraColW = 14;
  for (let ax = rx + 8; ax < rx + rw - 16; ax += auroraColW) {
    const wave = Math.sin(time * 0.85 + ax * 0.025) * 9 + Math.cos(time * 0.5 + ax * 0.015) * 4;
    const ay = ry + 16 + i(wave);
    ctx.globalAlpha = 0.26;
    px(ctx, ax, ay, auroraColW - 2, 10, pal.pineLight);
    ctx.globalAlpha = 0.18;
    px(ctx, ax, ay + 6, auroraColW - 2, 8, pal.coldGlow);
    ctx.globalAlpha = 0.14;
    px(ctx, ax, ay - 4, auroraColW - 2, 6, pal.skyMid);
  }
  ctx.globalAlpha = 1;

  // Twinkling pixel stars
  for (let st = 0; st < 26; st++) {
    const sx = rx + 8 + ((st * 67) % Math.max(16, rw - 16));
    const sy = ry + 6 + ((st * 19) % Math.max(10, horizonH - 18));
    const tw = Math.floor(time * 2.8 + st) % 4 === 0;
    px(ctx, sx, sy, tw ? 3 : 2, tw ? 3 : 2, tw ? pal.gold : pal.parchment);
  }

  // Era 4 distant commercial mall skyline silhouette on the far horizon
  if (era >= 4) {
    const mallX = rx + i(rw * 0.36);
    const mallBuildings = [
      { dx: 0, w: 36, h: 24 },
      { dx: 34, w: 58, h: 32 },
      { dx: 90, w: 42, h: 22 },
      { dx: 130, w: 48, h: 28 },
    ];
    for (const mb of mallBuildings) {
      const bx = mallX + mb.dx;
      const by = horizonY - mb.h;
      box(ctx, bx, by, mb.w, mb.h, pal.uiPanel, pal.outline, 1);
      // Glowing commercial mall neon strips
      px(ctx, bx + 4, by + 5, mb.w - 8, 3, pal.crimsonBright);
      for (let wx = bx + 6; wx < bx + mb.w - 6; wx += 8) {
        px(ctx, wx, by + 12, 4, 4, pal.coldGlow);
      }
    }
  }

  // Snow-dusted pine forest silhouette along the horizon ridge
  for (let px0 = rx + 10; px0 < rx + rw - 6; px0 += 26) {
    const hVar = 12 + ((px0 * 7) % 10);
    px(ctx, px0 - 8, horizonY - hVar + 6, 16, hVar - 6, pal.outline);
    px(ctx, px0 - 6, horizonY - hVar + 4, 12, hVar - 4, pal.pine);
    px(ctx, px0 - 3, horizonY - hVar, 6, 6, pal.pineLight);
    px(ctx, px0 - 3, horizonY - hVar, 4, 2, pal.snow);
  }

  // 2. Snowy North Pole Ground below the horizon
  px(ctx, rx + 2, horizonY, rw - 4, ry + rh - horizonY - 2, pal.snow);
  px(ctx, rx + 2, horizonY, rw - 4, 4, pal.parchment);
  px(ctx, rx + 2, horizonY + 4, rw - 4, 12, pal.coldGlow);
  for (let tx = rx + 18; tx < rx + rw - 18; tx += 52) {
    for (let ty = horizonY + 24; ty < ry + rh - 16; ty += 36) {
      px(ctx, tx, ty, 12, 2, pal.skyMid);
    }
  }

  // Packed snow / cobble cross-paths connecting the central hearth
  const cx = rx + i(rw * 0.5);
  const cy = ry + i(rh * 0.60);
  px(ctx, rx + 24, cy - 10, rw - 48, 20, pal.parchmentShade);
  px(ctx, cx - 12, horizonY + 12, 24, ry + rh - horizonY - 24, pal.parchmentShade);

  // Foreground framing pixel pines
  drawPineTree(ctx, rx + 26, horizonY + 34, 2, pal, true);
  drawPineTree(ctx, rx + rw - 28, horizonY + 34, 2, pal, true);
  drawPineTree(ctx, rx + 26, ry + rh - 18, 2, pal, true);
  drawPineTree(ctx, rx + rw - 28, ry + rh - 18, 2, pal, true);

  // 3. Era-Specific Workshop Architectures (Left & Right)
  const bldW = Math.min(118, i(rw * 0.24));
  const bldH = Math.min(80, i(rh * 0.26));
  const bldY = horizonY + 8;

  drawEraWorkshopBuilding(ctx, rx + i(rw * 0.08), bldY, bldW, bldH, pal, era, 'left', time);
  drawEraWorkshopBuilding(ctx, rx + rw - i(rw * 0.08) - bldW, bldY, bldW, bldH, pal, era, 'right', time);

  // 4. Central Hearth Pit — Size & Color Reflect Inverted-U Belief!
  const hearthMode = belief < 35 ? 'cold' : belief > 75 ? 'hot' : 'warm';
  // Stepped hearth warmth ring on snow
  ctx.globalAlpha = 0.22;
  px(ctx, cx - 48, cy - 24, 96, 52, hearthMode === 'cold' ? pal.skyMid : hearthMode === 'hot' ? pal.crimsonBright : pal.gold);
  ctx.globalAlpha = 1;
  // Stone hearth ring
  box(ctx, cx - 32, cy - 15, 64, 32, pal.hearthBrick, pal.outline, 2);
  box(ctx, cx - 24, cy - 9, 48, 20, pal.hearthBrickDark, pal.outline, 2);
  // Animated flame scaled by belief zone
  const fScale = hearthMode === 'cold' ? 3 : hearthMode === 'hot' ? 6 : 5;
  drawPixelFlame(ctx, cx, cy + 7, fScale, pal, time, hearthMode);

  // 5. Santa Claus Visibly Beside the Central Hearth Fire!
  drawSantaSprite(ctx, cx - 50, cy + 2, pal, era, time);

  // 6. Visible Food & Gift Piles (Bottom-Left)
  const stockX = rx + i(rw * 0.08);
  const stockY = ry + rh - i(rh * 0.22);
  bevelBox(ctx, stockX - 6, stockY - 10, i(rw * 0.27), i(rh * 0.18), pal.parchmentShade, pal.parchment, pal.woodLight, pal.outline, 2);

  // Food crates / meat bundles
  const foodCount = Math.min(6, Math.max(0, Math.ceil(food / 4)));
  for (let f = 0; f < foodCount; f++) {
    const fx = stockX + (f % 3) * 16;
    const fy = stockY + Math.floor(f / 3) * 12;
    box(ctx, fx, fy, 14, 10, pal.woodLight, pal.outline, 2);
    px(ctx, fx + 3, fy + 3, 8, 4, pal.ember);
  }

  // Wrapped gifts / crafted tools
  const giftCount = Math.min(6, Math.max(0, Math.ceil(gifts / 3)));
  const giftBaseX = stockX + 56;
  for (let g = 0; g < giftCount; g++) {
    const gx = giftBaseX + (g % 3) * 16;
    const gy = stockY + Math.floor(g / 3) * 12;
    const gCol = g % 2 === 0 ? pal.crimson : pal.pine;
    box(ctx, gx, gy, 14, 12, gCol, pal.outline, 2);
    px(ctx, gx + 6, gy + 2, 2, 8, pal.gold);
    px(ctx, gx + 2, gy + 5, 10, 2, pal.gold);
  }

  // 7. Reindeer Paddock (Bottom-Right)
  const penW = i(rw * 0.28);
  const penH = i(rh * 0.20);
  const penX = rx + rw - penW - i(rw * 0.08);
  const penY = ry + rh - penH - i(rh * 0.05);
  // Wooden fence rails
  px(ctx, penX, penY, penW, 4, pal.woodMid);
  px(ctx, penX, penY + penH - 4, penW, 4, pal.woodMid);
  px(ctx, penX, penY, 4, penH, pal.woodMid);
  px(ctx, penX + penW - 4, penY, 4, penH, pal.woodMid);
  for (let fp = penX; fp <= penX + penW - 4; fp += 22) {
    box(ctx, fp, penY - 3, 6, 10, pal.woodDark, pal.outline, 1);
    box(ctx, fp, penY + penH - 7, 6, 10, pal.woodDark, pal.outline, 1);
  }
  const deerCount = Math.min(3, Math.max(1, Number(state.reindeer ?? state.reindeerLevel ?? 2)));
  for (let d = 0; d < deerCount; d++) {
    drawReindeer(
      ctx,
      penX + 24 + d * Math.min(34, (penW - 44) / Math.max(1, deerCount)),
      penY + i(penH * 0.56),
      pal,
      time,
      d,
      d === deerCount - 1 && (state.reindeerLevel > 1 || era >= 2)
    );
  }

  // 8. Animated Helpers / Elves with Held-Tool Silhouettes & Mood Sparkles
  const helpers = Array.isArray(state.elves) && state.elves.length > 0
    ? state.elves
    : Array.isArray(state.helpers) && state.helpers.length > 0
      ? state.helpers
      : [
          { name: 'Pip', role: 'craft', morale: 80 },
          { name: 'Bram', role: 'gather', morale: 72 },
          { name: 'Nori', role: 'rest', morale: 55 },
        ];

  helpers.slice(0, 6).forEach((elf, idx) => {
    const role = (elf.role || elf.task || 'craft').toLowerCase();
    let baseX = cx + 48;
    let baseY = cy + 6;
    if (role.includes('craft') || role.includes('toy')) {
      baseX = rx + i(rw * 0.25) + (idx % 2) * 28;
      baseY = horizonY + bldH + 22 + Math.floor(idx / 2) * 20;
    } else if (role.includes('gather') || role.includes('food')) {
      baseX = stockX + 36 + (idx % 2) * 26;
      baseY = stockY - 22;
    } else if (role.includes('mail') || role.includes('letter')) {
      baseX = rx + rw - i(rw * 0.24);
      baseY = horizonY + bldH + 22 + (idx % 2) * 18;
    } else {
      baseX = cx + 52 + (idx % 2) * 24;
      baseY = cy + 16 + Math.floor(idx / 2) * 16;
    }
    const wanderX = Math.round(Math.sin(time * 1.1 + idx * 2.3) * 10);
    const wanderY = Math.round(Math.cos(time * 0.9 + idx * 1.9) * 5);
    drawElfSprite(ctx, baseX + wanderX, baseY + wanderY, pal, elf, time, idx);
  });

  // 9. Gentle Drifting Pixel Snow Across the Entire North Pole
  for (let s = 0; s < 26; s++) {
    const sx = rx + ((s * 53 + Math.floor(time * (16 + (s % 3) * 5))) % Math.max(10, rw));
    const sy = ry + ((s * 31 + Math.floor(time * (24 + (s % 4) * 6))) % Math.max(10, rh));
    px(ctx, sx, sy, s % 4 === 0 ? 3 : 2, s % 4 === 0 ? 3 : 2, pal.parchment);
  }

  ctx.restore();
}

/* ============================================================================
 * 3. HEARTH ARCH — Signature 3-Zone Inverted-U Belief Gauge
 * ========================================================================== */

/**
 * Draws the 3-zone Sweet-Spot Hearth Arch:
 *   0–35  Cold Blue (Disillusioned)
 *   35–75 Warm Gold (Christmas Magic Sweet Spot)
 *   75–100 Overheated Crimson (Spoiled / Burned Out)
 * Includes a pulsing Ghost Needle forecast arc and flickering pixel flame needle.
 */
export function drawHearthArch(ctx, x, y, w, h, palOrKey, belief = 50, forecastRange = null, time = 0) {
  const pal = getPalette(palOrKey);
  const rx = i(x), ry = i(y), rw = i(w), rh = i(h);
  const clamped = Math.max(0, Math.min(100, Number(belief) || 0));

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Stone hearth bezel panel
  bevelBox(ctx, rx, ry, rw, rh, pal.uiPanel, pal.woodLight, pal.hearthBrickDark, pal.outline, 2);

  const cx = rx + i(rw * 0.5);
  const cy = ry + i(rh * 0.78);
  const radius = Math.max(24, Math.min(i(rw * 0.39), i(rh * 0.58)));
  const segCount = 30;
  const segSize = Math.max(5, i(radius * 0.22));

  // Draw pixel-stepped 3-zone arch segments from PI (left) to 0 (right)
  for (let k = 0; k < segCount; k++) {
    const pct = (k + 0.5) / segCount * 100;
    const angle = Math.PI + (pct / 100) * Math.PI;
    const sx = cx + Math.cos(angle) * radius;
    const sy = cy + Math.sin(angle) * radius;

    let col = pal.gold;
    if (pct < 35) col = pal.skyMid;
    else if (pct > 75) col = pal.crimsonBright;
    else if (pct >= 45 && pct <= 65) col = pal.gold;
    else col = pal.ember;

    box(ctx, sx - segSize / 2, sy - segSize / 2, segSize, segSize, col, pal.outline, 2);
  }

  // Fuzzy Ghost Needle Forecast Arc (pulsing dithered band)
  if (forecastRange) {
    const fMin = Math.max(0, Math.min(100, Number(Array.isArray(forecastRange) ? forecastRange[0] : forecastRange.min)));
    const fMax = Math.max(fMin, Math.min(100, Number(Array.isArray(forecastRange) ? forecastRange[1] : forecastRange.max)));
    const blink = Math.floor(time * 4) % 2 === 0;
    const steps = Math.max(4, Math.ceil((fMax - fMin) / 4));
    for (let s = 0; s <= steps; s++) {
      const pct = fMin + (fMax - fMin) * (s / steps);
      const angle = Math.PI + (pct / 100) * Math.PI;
      const gx = cx + Math.cos(angle) * (radius - segSize * 0.9);
      const gy = cy + Math.sin(angle) * (radius - segSize * 0.9);
      px(ctx, gx - 2, gy - 2, 4, 4, blink ? pal.parchment : pal.gold);
    }
  }

  // Flickering Flame Needle
  const needleAngle = Math.PI + (clamped / 100) * Math.PI;
  const needleLen = radius - segSize * 0.4;
  const steps = Math.max(8, i(needleLen / 3));
  for (let st = 0; st <= steps; st++) {
    const t = st / steps;
    const nx = cx + Math.cos(needleAngle) * (needleLen * t);
    const ny = cy + Math.sin(needleAngle) * (needleLen * t);
    px(ctx, nx - 2, ny - 2, 5, 5, pal.outline);
    px(ctx, nx - 1, ny - 1, 3, 3, t > 0.72 ? pal.gold : pal.parchment);
  }

  // Flickering flame tip at needle head
  const tipX = cx + Math.cos(needleAngle) * needleLen;
  const tipY = cy + Math.sin(needleAngle) * needleLen;
  const tipMode = clamped < 35 ? 'cold' : clamped > 75 ? 'hot' : 'warm';
  drawPixelFlame(ctx, tipX, tipY + 2, 2, pal, time, tipMode);

  // Hearth pivot boss
  box(ctx, cx - 8, cy - 8, 16, 16, pal.woodMid, pal.outline, 2);
  px(ctx, cx - 3, cy - 3, 6, 6, pal.gold);

  // Zone readout badge
  const zoneLabel = clamped < 35 ? 'COLD' : clamped > 75 ? 'OVERHEATED' : 'SWEET SPOT';
  const zoneColor = clamped < 35 ? pal.skyMid : clamped > 75 ? pal.crimsonBright : pal.gold;
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = zoneColor;
  ctx.fillText(`BELIEF ${Math.round(clamped)}% · ${zoneLabel}`, cx, ry + rh - 11);

  ctx.restore();
}

/* ============================================================================
 * 4. DESK LETTER — Papers, Please Parchment, Kid Portrait & Wax Seal Stamp
 * ========================================================================== */

function pickKidPortraitQuad(senderStr, seedStr) {
  const s = String(senderStr || '').toLowerCase();
  if (/(clara|girl|hannah|chloe|greta)/.test(s)) return 0; // Clara (top-left)
  if (/(timmy|barney|alistair|devon)/.test(s)) return 1; // Timmy (top-right)
  if (/(tomas|sam|otto|soren)/.test(s)) return 2; // Tomas (bottom-left)
  if (/(yuki|eda)/.test(s)) return 3; // Yuki (bottom-right)
  return hashStr(seedStr || senderStr) % 4;
}

function drawMiniKidPortrait(ctx, x, y, size, pal, seedStr, senderStr = '') {
  const h = hashStr(seedStr);
  const rx = i(x), ry = i(y);
  const frameSize = Math.max(32, i(size));

  // Adorable 90s-anime 2x2 child portrait sheet (ZERO moustaches or masks!)
  const kidsSheet = getAsset('portrait_kids_sheet');
  if (kidsSheet) {
    const quad = pickKidPortraitQuad(senderStr || seedStr, seedStr);
    const qCol = quad % 2;
    const qRow = Math.floor(quad / 2);
    const qw = Math.floor(kidsSheet.naturalWidth / 2);
    const qh = Math.floor(kidsSheet.naturalHeight / 2);
    // Inset ~3.5% inside each 160x160 quadrant to crop cleanly past any #141e18 divider seams
    const insetX = Math.max(4, Math.round(qw * 0.035));
    const insetY = Math.max(4, Math.round(qh * 0.035));

    bevelBox(ctx, rx, ry, frameSize, frameSize, pal.woodDark, pal.gold, pal.woodDark, pal.outline, 2);
    const pad = 4;
    const inner = Math.max(8, frameSize - pad * 2);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      kidsSheet,
      qCol * qw + insetX,
      qRow * qh + insetY,
      Math.max(1, qw - insetX * 2),
      Math.max(1, qh - insetY * 2),
      rx + pad,
      ry + pad,
      inner,
      inner
    );
    return;
  }

  const pxSize = Math.max(2, Math.floor(size / 16));

  // Framed portrait backing (frosty winter blue or warm hearth)
  const bgCol = (h % 2 === 0) ? pal.skyDeep : pal.hearthBrick;
  bevelBox(ctx, rx, ry, pxSize * 16, pxSize * 16, bgCol, pal.woodLight, pal.woodDark, pal.outline, 2);

  const hairColors = [pal.hair, pal.hairLight, pal.woodDark, pal.ember];
  const scarfColors = [pal.pine, pal.crimson, pal.coldBlue, pal.gold];
  const hairCol = hairColors[h % hairColors.length];
  const scarfCol = scarfColors[(h >> 3) % scarfColors.length];
  const hasGlasses = ((h >> 5) % 3) !== 0; // Director's signature glasses charm!

  const grid = [
    '................',
    '....oooooooo....',
    '...oHHHHHHHHo...',
    '..oHHhHHHHHHHo..',
    '..oHoSSSSSSoHo..',
    '..oSoSoSSoSoSo..',
    '..oSSrSSSSrSSo..',
    '...oSSooooSSo...',
    '....ooSSSSoo....',
    '..oooPPPPPPooo..',
    '.oPPPLPPPPPLPPo.',
    '.oWWWWPPPPWWWWo.',
    '.oWWWWWWWWWWWWo.',
  ];
  drawPixelGrid(ctx, rx + pxSize, ry + pxSize * 2, pxSize, grid, {
    o: pal.outline,
    H: hairCol,
    h: pal.hairLight,
    S: pal.skin,
    r: pal.crimsonBright,
    P: scarfCol,
    L: pal.parchment,
    W: pal.woodMid,
  });

  // Glasses overlay
  if (hasGlasses) {
    const gx = rx + pxSize * 4;
    const gy = ry + pxSize * 6;
    px(ctx, gx, gy, pxSize * 3, pxSize * 2, pal.outline);
    px(ctx, gx + pxSize, gy + pxSize * 0.5, pxSize, pxSize, pal.parchment);
    px(ctx, gx + pxSize * 5, gy, pxSize * 3, pxSize * 2, pal.outline);
    px(ctx, gx + pxSize * 6, gy + pxSize * 0.5, pxSize, pxSize, pal.parchment);
    px(ctx, gx + pxSize * 3, gy + pxSize * 0.5, pxSize * 2, pxSize, pal.outline);
  }
}

function drawWaxSeal(ctx, cx, cy, pal, isNice, progress = 1, reducedMotion = false) {
  const p = reducedMotion ? 1 : Math.max(0, Math.min(1, progress));
  // Heavy physical slam overshoot (crisp settled seal under reduced motion)
  const scale = reducedMotion
    ? 1
    : p < 0.35
      ? 1.55 - (p / 0.35) * 0.65
      : 0.9 + Math.sin(Math.min(1, (p - 0.35) / 0.65) * Math.PI * 0.5) * 0.1;
  const r = i(26 * scale);
  const sealFill = isNice ? pal.pine : pal.crimson;
  const sealHi = isNice ? pal.gold : pal.crimsonBright;

  // Brief impact ring on fresh slam (skipped under reduced motion)
  if (!reducedMotion && p < 0.45) {
    const ringAlpha = (1 - p / 0.45) * 0.45;
    const ringR = r + 6 + i(p * 20);
    ctx.save();
    ctx.globalAlpha = ringAlpha;
    px(ctx, cx - ringR, cy - ringR, ringR * 2, 2, sealHi);
    px(ctx, cx - ringR, cy + ringR - 2, ringR * 2, 2, sealHi);
    px(ctx, cx - ringR, cy - ringR, 2, ringR * 2, sealHi);
    px(ctx, cx + ringR - 2, cy - ringR, 2, ringR * 2, sealHi);
    ctx.restore();
  }

  // Pixel ink / wax splatters around seal
  const splats = [
    [-r - 8, -10, 4], [r + 6, -6, 5], [-r - 4, 12, 3], [r + 4, 14, 4], [0, -r - 7, 3],
  ];
  for (const [dx, dy, sz] of splats) {
    px(ctx, cx + dx, cy + dy, sz, sz, sealFill);
  }

  // Notched 16-bit wax seal octagon
  box(ctx, cx - r, cy - r + 4, r * 2, r * 2 - 8, sealFill, pal.outline, 2);
  box(ctx, cx - r + 4, cy - r, r * 2 - 8, r * 2, sealFill, pal.outline, 2);
  box(ctx, cx - r + 5, cy - r + 5, r * 2 - 10, r * 2 - 10, sealFill, sealHi, 2);

  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = pal.outline;
  ctx.fillText(isNice ? 'NICE' : 'COAL', cx + 1, cy + 1);
  ctx.fillStyle = pal.parchment;
  ctx.fillText(isNice ? 'NICE' : 'COAL', cx, cy);
}

function wrapLines(ctx, text, maxW, maxLines = 4) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxW && current) {
      lines.push(current);
      current = w;
      if (lines.length >= maxLines) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function resolveDeskFamilyMemory(letter, stampAnim, opts) {
  const candidate =
    opts?.letterMemory ??
    letter?.letterMemory ??
    stampAnim?.letterMemory ??
    letter?.familyMemory ??
    null;
  if (!candidate || typeof candidate !== 'object') return null;

  // Direct entry shape: { niceCount, coalCount }
  if (
    Object.prototype.hasOwnProperty.call(candidate, 'niceCount') ||
    Object.prototype.hasOwnProperty.call(candidate, 'coalCount')
  ) {
    return candidate;
  }

  // Map shape: { [familyName]: { niceCount, coalCount } }
  const familyKey =
    letter?.family ||
    (typeof letter?.region === 'string'
      ? letter.region.replace(/\s+House$/i, '').trim()
      : '');
  if (!familyKey) return null;
  if (candidate[familyKey] && typeof candidate[familyKey] === 'object') {
    return candidate[familyKey];
  }
  const lower = String(familyKey).toLowerCase();
  for (const [k, v] of Object.entries(candidate)) {
    if (String(k).toLowerCase() === lower && v && typeof v === 'object') return v;
  }
  return null;
}

/**
 * Draws a Papers, Please-style oak desk parchment letter with a tiny pixel-art
 * child portrait, wish & deed details, optional family-memory stamp badge,
 * and animated physical WAX SEAL STAMP.
 * Optional `opts` supports `{ letterMemory, reducedMotion }` while remaining
 * 100% backwards-compatible with 5-arg callers.
 */
export function drawDeskLetter(ctx, rect, palOrKey, letter = {}, stampAnim = null, opts = null) {
  const pal = getPalette(palOrKey);
  const rx = i(rect?.x ?? 0);
  const ry = i(rect?.y ?? 0);
  const rw = i(rect?.w ?? ctx.canvas.width);
  const rh = i(rect?.h ?? ctx.canvas.height);
  const reducedMotion = isReducedMotionActive(opts?.reducedMotion ?? stampAnim?.reducedMotion);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  // Wax Seal Stamp Slam micro screen-shake (5px damped decay over 180ms; suppressed under reduced motion)
  let shakeX = 0, shakeY = 0;
  if (stampAnim && !reducedMotion) {
    if (typeof stampAnim.shakeElapsedSec === 'number') {
      const dur = stampAnim.shakeDuration || 0.18;
      if (stampAnim.shakeElapsedSec >= 0 && stampAnim.shakeElapsedSec < dur) {
        const frac = 1 - stampAnim.shakeElapsedSec / dur;
        const mag = 5 * frac;
        shakeX = Math.round(Math.sin(stampAnim.shakeElapsedSec * 92) * mag);
        shakeY = Math.round(Math.cos(stampAnim.shakeElapsedSec * 74) * mag);
      }
    } else if (stampAnim.progress > 0 && stampAnim.progress < 0.45) {
      const frac = 1 - stampAnim.progress / 0.45;
      const mag = 5 * frac;
      shakeX = Math.round(Math.sin(stampAnim.progress * 64) * mag);
      shakeY = Math.round(Math.cos(stampAnim.progress * 52) * mag);
    }
  }
  if (shakeX !== 0 || shakeY !== 0) {
    ctx.translate(shakeX, shakeY);
  }

  // 1. Oak Desk Backdrop
  bevelBox(ctx, rx, ry, rw, rh, pal.woodMid, pal.woodLight, pal.woodDark, pal.outline, 2);
  for (let py = ry + 18; py < ry + rh - 6; py += 20) {
    px(ctx, rx + 2, py, rw - 4, 2, pal.woodDark);
  }

  // 2. Parchment Sheet with Drop Shadow & Folded Corner
  const pad = Math.max(10, i(Math.min(rw, rh) * 0.06));
  const px0 = rx + pad;
  const py0 = ry + pad;
  const pw = rw - pad * 2;
  const ph = rh - pad * 2;

  // Hard 16-bit shadow
  px(ctx, px0 + 4, py0 + 4, pw, ph, pal.outline);
  // Parchment body
  bevelBox(ctx, px0, py0, pw, ph, pal.parchment, pal.parchment, pal.parchmentShade, pal.outline, 2);

  // Ruled writing lines
  for (let ly = py0 + 68; ly < py0 + ph - 16; ly += 16) {
    px(ctx, px0 + 12, ly, pw - 24, 1, pal.parchmentShade);
  }

  // 3. Tiny Pixel-Art Child/Family Portrait (top-left)
  const bigDesk = rw >= 720 && rh >= 380;
  const portSize = bigDesk ? Math.min(112, i(ph * 0.32)) : Math.min(54, i(ph * 0.34));
  const sender = letter.sender || letter.name || letter.from || 'Toby (Age 8)';
  const region = letter.region || letter.town || 'Pinehollow';
  drawMiniKidPortrait(ctx, px0 + 16, py0 + 16, portSize, pal, letter.id || sender, sender);

  // Header metadata (zero truncation: split Name and (Region, Age X) onto clean wrapped lines)
  const textX = px0 + portSize + (bigDesk ? 32 : 18);
  const headerMaxW = Math.max(120, px0 + pw - textX - (bigDesk ? 22 : 14));
  const rawSender = String(sender || '').trim();
  const parenMatch = rawSender.match(/^(.+?)\s*\((.+)\)\s*$/);
  const senderName = parenMatch ? parenMatch[1].trim() : rawSender;
  const senderMeta = parenMatch ? parenMatch[2].trim() : '';

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  let headerY = py0 + (bigDesk ? 16 : 10);

  ctx.font = bigDesk ? 'bold 22px monospace' : 'bold 14px monospace';
  ctx.fillStyle = pal.ink;
  const nameLines = wrapLines(ctx, senderName, headerMaxW, 2);
  const nameStep = bigDesk ? 25 : 16;
  for (const nl of nameLines) {
    ctx.fillText(nl, textX, headerY);
    headerY += nameStep;
  }

  const rawAge = Number(letter.age);
  const parsedAgeMatch = !Number.isFinite(rawAge)
    ? /\bAge\s+(\d+)\b/i.exec(String(senderMeta || letter.sender || letter.name || ''))
    : null;
  const resolvedAge = Number.isFinite(rawAge)
    ? rawAge
    : parsedAgeMatch
      ? Number(parsedAgeMatch[1])
      : NaN;
  const isHeirloomAdult = Number.isFinite(resolvedAge) && resolvedAge >= 18;
  const effectiveMeta = senderMeta || (isHeirloomAdult ? `Age ${Math.floor(resolvedAge)}` : '');

  if (effectiveMeta) {
    ctx.font = bigDesk ? 'bold 15px monospace' : 'bold 14px monospace';
    ctx.fillStyle = pal.woodMid;
    const metaLines = wrapLines(ctx, effectiveMeta, headerMaxW, 2);
    const metaStep = bigDesk ? 20 : 16;
    for (let mi = 0; mi < metaLines.length; mi++) {
      const ml = metaLines[mi];
      ctx.fillText(ml, textX, headerY);
      if (isHeirloomAdult && mi === metaLines.length - 1) {
        const metaW = Math.ceil(ctx.measureText(ml).width);
        ctx.font = 'bold 14px monospace';
        const tagLabel = 'HEIRLOOM';
        const tagPadX = 6;
        const tagW = Math.ceil(ctx.measureText(tagLabel).width) + tagPadX * 2;
        const tagH = 18;
        const sameLine = metaW + 8 + tagW <= headerMaxW;
        const tagX = sameLine ? textX + metaW + 8 : textX;
        const tagY = sameLine ? headerY - 1 : headerY + metaStep;
        box(ctx, tagX, tagY, tagW, tagH, pal.parchmentShade, pal.woodMid, 1);
        ctx.fillStyle = pal.woodDark;
        ctx.textBaseline = 'middle';
        ctx.fillText(tagLabel, tagX + tagPadX, tagY + i(tagH * 0.5) + 1);
        ctx.textBaseline = 'top';
        ctx.font = bigDesk ? 'bold 15px monospace' : 'bold 14px monospace';
        ctx.fillStyle = pal.woodMid;
        if (!sameLine) headerY += tagH + 4;
      }
      headerY += metaStep;
    }
  }

  ctx.font = bigDesk ? 'bold 15px monospace' : '14px monospace';
  ctx.fillStyle = pal.woodMid;
  const fromLine = `FROM: ${String(region).toUpperCase()}`;
  const fromLines = wrapLines(ctx, fromLine, headerMaxW, 2);
  const fromStep = bigDesk ? 20 : 16;
  for (const fl of fromLines) {
    ctx.fillText(fl, textX, headerY);
    headerY += fromStep;
  }

  if (letter.wish) {
    ctx.font = bigDesk ? 'bold 16px monospace' : 'bold 14px monospace';
    ctx.fillStyle = pal.crimson;
    const wishLines = wrapLines(ctx, `WISH: ${String(letter.wish)}`, headerMaxW, 2);
    const wishStep = bigDesk ? 20 : 16;
    for (const wl of wishLines) {
      ctx.fillText(wl, textX, headerY);
      headerY += wishStep;
    }
  }

  // Optional diegetic family-history stamp badge inside header/margin (never overlaps body or Elf Note)
  let fullRowBadgeBottom = 0;
  const famMem = resolveDeskFamilyMemory(letter, stampAnim, opts);
  const memNice = famMem ? Math.max(0, Math.floor(Number(famMem.niceCount) || 0)) : 0;
  const memCoal = famMem ? Math.max(0, Math.floor(Number(famMem.coalCount) || 0)) : 0;
  if (memNice + memCoal >= 1) {
    const memLabel = `Family: ${memNice} Nice · ${memCoal} Coal`;
    ctx.font = 'bold 14px monospace';
    const badgePadX = 8;
    const badgeW = Math.min(pw - (bigDesk ? 44 : 26), Math.ceil(ctx.measureText(memLabel).width) + badgePadX * 2);
    const badgeH = 22;
    const fitsHeader = badgeW <= headerMaxW;
    const badgeX = fitsHeader ? textX : px0 + (bigDesk ? 22 : 14);
    const badgeY = fitsHeader
      ? headerY + (bigDesk ? 4 : 2)
      : Math.max(py0 + portSize + (bigDesk ? 12 : 8), headerY + (bigDesk ? 4 : 2));

    // Tactile muted parchment stamp tag with dark ink
    px(ctx, badgeX + 1, badgeY + 1, badgeW, badgeH, pal.woodDark);
    box(ctx, badgeX, badgeY, badgeW, badgeH, pal.parchmentShade, pal.woodDark, 2);
    px(ctx, badgeX + 2, badgeY + 2, badgeW - 4, 1, pal.parchment);
    ctx.fillStyle = pal.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(memLabel, badgeX + badgePadX, badgeY + i(badgeH * 0.5) + 1);
    ctx.textBaseline = 'top';

    if (fitsHeader) {
      headerY = badgeY + badgeH + (bigDesk ? 4 : 2);
    } else {
      fullRowBadgeBottom = badgeY + badgeH + (bigDesk ? 8 : 6);
    }
  }

  // Letter body text (full wrap, zero truncation)
  ctx.font = bigDesk ? '19px monospace' : '14px monospace';
  ctx.fillStyle = pal.ink;
  const body = letter.text || letter.body || 'Dear Santa, I shared my scarf with my sister and fed the stray dog.';
  const lineStep = bigDesk ? 26 : 18;
  const bodyStartY = Math.max(py0 + portSize + (bigDesk ? 28 : 18), headerY + (bigDesk ? 10 : 6), fullRowBadgeBottom);
  const lines = wrapLines(ctx, body, pw - (bigDesk ? 44 : 26), 6);
  lines.forEach((line, idx) => {
    ctx.fillText(line, px0 + (bigDesk ? 22 : 14), bodyStartY + idx * lineStep);
  });

  // Optional moral/deed footnote (full word-wrap across up to 3-4 lines, zero truncation, clears wax seal)
  if (letter.deed || letter.note) {
    ctx.font = bigDesk ? 'bold 15px monospace' : 'bold 14px monospace';
    ctx.fillStyle = pal.pine;
    const noteText = `ELF NOTE: ${String(letter.deed || letter.note)}`;
    const noteMaxW = Math.max(140, pw - (bigDesk ? 168 : 102));
    const noteLines = wrapLines(ctx, noteText, noteMaxW, 4);
    const noteStep = bigDesk ? 20 : 16;
    const noteStartY = Math.max(
      bodyStartY + lines.length * lineStep + (bigDesk ? 10 : 6),
      py0 + ph - (bigDesk ? 16 : 12) - noteLines.length * noteStep
    );
    noteLines.forEach((nl, idx) => {
      ctx.fillText(nl, px0 + (bigDesk ? 22 : 14), noteStartY + idx * noteStep);
    });
  }

  // 4. Physical Wax Seal Stamp (animated if stampAnim or letter.decision is set)
  const decision = stampAnim?.decision || letter.decision;
  if (decision) {
    const isNice = String(decision).toLowerCase() !== 'coal' && String(decision).toLowerCase() !== 'naughty';
    const progress = reducedMotion ? 1 : (stampAnim ? (stampAnim.progress ?? 1) : 1);
    drawWaxSeal(ctx, px0 + pw - (bigDesk ? 68 : 42), py0 + ph - (bigDesk ? 64 : 38), pal, isNice, progress, reducedMotion);
  }

  ctx.restore();
}

/* ============================================================================
 * 5. CLIMAX RUN — Carmen Sandiego / Elifoot Snowy Night Sleigh Delivery
 * ========================================================================== */

function isReducedMotionActive(overrideVal) {
  if (typeof overrideVal === 'boolean') return overrideVal;
  if (typeof document !== 'undefined' && document.body?.classList?.contains('reduced-motion')) return true;
  try {
    return typeof window !== 'undefined' && Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

/**
 * Soft drifting 16-bit aurora shimmer ribbons in the night sky.
 * Quietly flattened and static when reducedMotion is active.
 */
function drawAuroraRibbons(ctx, rx, ry, rw, rh, pal, time, reducedMotion = false) {
  const skyTop = ry + 6;
  const bandSpan = Math.max(20, i(rh * 0.28));
  const colStep = 8;
  ctx.save();
  if (reducedMotion) {
    // Calm, flattened static aurora veil for reduced-motion preference
    ctx.globalAlpha = 0.11;
    px(ctx, rx + 6, skyTop + 8, Math.max(8, rw - 12), Math.max(6, i(bandSpan * 0.26)), pal.pineLight);
    ctx.globalAlpha = 0.08;
    px(ctx, rx + 14, skyTop + 14 + Math.max(4, i(bandSpan * 0.16)), Math.max(8, rw - 28), Math.max(5, i(bandSpan * 0.20)), pal.coldGlow);
    ctx.restore();
    return;
  }

  for (let ax = rx + 2; ax < rx + rw - 2; ax += colStep) {
    const colW = Math.min(colStep, rx + rw - 2 - ax);
    const wave1 = Math.sin(ax * 0.017 + time * 0.65) * 9 + Math.cos(ax * 0.008 - time * 0.38) * 5;
    const wave2 = Math.sin(ax * 0.022 - time * 0.52 + 1.8) * 7;
    const shimmer = 0.5 + 0.5 * Math.sin(ax * 0.045 + time * 1.4);
    const y1 = skyTop + i(bandSpan * 0.34 + wave1);
    const y2 = skyTop + i(bandSpan * 0.58 + wave2);

    ctx.globalAlpha = 0.06 + shimmer * 0.08;
    px(ctx, ax, y1 - 8, colW, 18, pal.pineLight);
    ctx.globalAlpha = 0.08 + shimmer * 0.07;
    px(ctx, ax, y1, colW, 6, pal.coldGlow);
    // Faint drifting upper curtain rib
    ctx.globalAlpha = 0.05 + (1 - shimmer) * 0.06;
    px(ctx, ax, y2 - 5, colW, 12, pal.coldGlow);
    if (shimmer > 0.72) {
      ctx.globalAlpha = 0.12;
      px(ctx, ax, y1 + 4, colW, 2, pal.parchment);
    }
  }
  ctx.restore();
}

/**
 * Gentle rising pixel chimney hearth smoke wisps (warm on lit cottages, soot on coal).
 * Quietly flattened/static when reducedMotion is active.
 */
function drawChimneyHearthSmoke(ctx, cx, baseY, pal, time, seed = 0, opts = {}) {
  const { isCoal = false, isLit = false, isUnread = false, wind = 0, tall = false, reducedMotion = false } = opts;
  if (isUnread) return;

  const puffCount = reducedMotion ? 2 : (isLit ? 4 : 3);
  const riseMax = tall ? 34 : 24;
  const baseSz = tall ? 8 : 5;

  for (let sm = 0; sm < puffCount; sm++) {
    const sp = reducedMotion
      ? (sm === 0 ? 0.22 : 0.60)
      : (time * (isLit ? 0.72 : 0.62) + seed * 0.29 + sm / puffCount) % 1;
    const sway = reducedMotion
      ? (sm === 0 ? 1 : 3)
      : Math.round(wind * sp * (tall ? 0.11 : 0.04) + Math.sin(time * 2.1 + sm * 1.4 + seed) * (tall ? 4 : 3));
    const sx = i(cx + sway);
    const sy = i(baseY - 4 - sp * riseMax);
    const sz = Math.max(3, baseSz - sm + (reducedMotion ? 0 : (sp > 0.55 ? 1 : 0)));
    const sh = Math.max(2, sz - 1);

    const fill = isCoal
      ? (sm === 0 ? pal.ink : pal.hearthBrickDark)
      : isLit
        ? (sm === 0 ? pal.parchment : sm === 1 ? pal.snow : pal.parchmentShade)
        : pal.parchmentShade;
    const rim = isCoal ? pal.woodMid : isLit ? pal.parchment : pal.snow;

    // Subtle espresso bottom shadow so wisps separate crisply against bright sky/aurora
    if (sm < 2) {
      ctx.save();
      ctx.globalAlpha = isCoal ? 0.55 : 0.32;
      px(ctx, sx - i(sz * 0.5), sy + sh, sz, 1, pal.outline);
      ctx.restore();
    }
    ctx.save();
    ctx.globalAlpha = reducedMotion ? 0.62 : Math.max(0.32, 0.88 - sp * 0.45);
    px(ctx, sx - i(sz * 0.5), sy, sz, sh, fill);
    px(ctx, sx - i(sz * 0.5), sy, Math.max(2, sz - 1), 1, rim);
    ctx.restore();
  }

  // Tiny warm hearth spark drifting off lit non-coal cottages (suppressed under reducedMotion)
  if (isLit && !isCoal && !reducedMotion) {
    const ep = (time * 1.25 + seed * 0.41) % 1;
    const ex = i(cx + Math.round(Math.sin(time * 4.2 + seed) * 3) + wind * ep * 0.05);
    const ey = i(baseY - 4 - ep * (tall ? 26 : 16));
    px(ctx, ex, ey, 2, 2, ep < 0.45 ? pal.gold : pal.ember);
  }
}

/**
 * Crisp dark-espresso-outlined 16-bit ribbon-wrapped gift parcel with optional 4-frame tumble.
 */
function drawGiftParcel16Bit(ctx, x, y, size, pal, opts = {}) {
  const gx = i(x);
  const gy = i(y);
  const s = Math.max(9, i(size));
  const half = i(s * 0.5);
  const wrapCol = opts.wrapCol || pal.crimsonBright;
  const wrapSh = shadeHex(wrapCol, -36);
  const ribbonCol = opts.ribbonCol || pal.gold;
  const tumble = opts.reducedMotion ? 0 : (Math.abs(i(opts.tumbleFrame || 0)) % 4);
  const bow = Boolean(opts.bow);
  const ribW = s >= 14 ? 3 : 2;
  const ribOff = Math.floor(ribW * 0.5);

  if (opts.halo) {
    ctx.save();
    ctx.fillStyle = pal.gold;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(gx - half - 2, gy - half - 2, s + 4, s + 4);
    ctx.restore();
  }

  if (tumble === 0 || tumble === 2) {
    box(ctx, gx - half, gy - half, s, s, wrapCol, pal.outline, 2);
    px(ctx, gx - half + 2, gy + half - 4, s - 4, 2, wrapSh);
    px(ctx, gx + half - 4, gy - half + 2, 2, s - 4, wrapSh);
    px(ctx, gx - ribOff, gy - half + 2, ribW, s - 4, ribbonCol);
    px(ctx, gx - half + 2, gy - ribOff, s - 4, ribW, ribbonCol);
    px(ctx, gx - half + 2, gy - half + 2, 2, 2, pal.parchment);
    if (bow) {
      const bowY = tumble === 2 ? gy + half - 1 : gy - half - 4;
      px(ctx, gx - 5, bowY, 4, 4, pal.outline);
      px(ctx, gx + 1, bowY, 4, 4, pal.outline);
      px(ctx, gx - 4, bowY + 1, 2, 2, ribbonCol);
      px(ctx, gx + 2, bowY + 1, 2, 2, ribbonCol);
    }
    return;
  }

  // Stepped 16-bit tumbling skew frame (tumble 1 = tilt right, tumble 3 = tilt left)
  const dir = tumble === 1 ? 1 : -1;
  const bands = 4;
  const bandH = Math.max(2, Math.ceil(s / bands));
  // Dark espresso outline pass
  for (let b = 0; b < bands; b++) {
    const by = gy - half + b * bandH;
    const hNow = Math.min(bandH, gy + half - by);
    if (hNow <= 0) continue;
    const shift = Math.round((b - 1.5) * dir * (s >= 14 ? 1.4 : 1));
    px(
      ctx,
      gx - half + shift - 2,
      by - (b === 0 ? 2 : 0),
      s + 4,
      hNow + (b === 0 ? 2 : 0) + (b === bands - 1 ? 2 : 0),
      pal.outline
    );
  }
  // Stepped wrap & ribbon pass
  for (let b = 0; b < bands; b++) {
    const by = gy - half + b * bandH;
    const hNow = Math.min(bandH, gy + half - by);
    if (hNow <= 0) continue;
    const shift = Math.round((b - 1.5) * dir * (s >= 14 ? 1.4 : 1));
    px(ctx, gx - half + shift, by, s, hNow, b === bands - 1 ? wrapSh : wrapCol);
    px(ctx, gx - ribOff + shift, by, ribW, hNow, ribbonCol);
    if (b === 1 || b === 2) {
      px(ctx, gx - half + shift, gy - ribOff, s, Math.min(ribW, hNow), ribbonCol);
    }
  }
  const topShift = Math.round(-1.5 * dir * (s >= 14 ? 1.4 : 1));
  px(ctx, gx - half + topShift + 1, gy - half + 1, 2, 2, pal.parchment);
  if (bow) {
    px(ctx, gx + topShift - 4, gy - half - 4, 4, 4, pal.outline);
    px(ctx, gx + topShift + 1, gy - half - 4, 4, 4, pal.outline);
    px(ctx, gx + topShift - 3, gy - half - 3, 2, 2, ribbonCol);
    px(ctx, gx + topShift + 2, gy - half - 3, 2, 2, ribbonCol);
  }
}

function drawSleighTeam(ctx, x, y, pal, time, reindeerCount = 3, opts = {}) {
  const reducedMotion = Boolean(opts.reducedMotion);
  const sx = i(x);
  const sy = i(y) + (reducedMotion ? 0 : Math.round(Math.sin(time * 5) * 3));
  const leadX = sx + 22 + reindeerCount * 22;
  const bellPulse = reducedMotion ? 0 : Math.floor(time * 7) % 2;

  // 1. Dark-espresso-outlined golden reins connecting sleigh to lead reindeer
  px(ctx, sx + 10, sy - 6, leadX - (sx + 10) + 2, 4, pal.outline);
  px(ctx, sx + 11, sy - 5, leadX - (sx + 11), 2, pal.gold);
  // Tiny jingle bell pips along reins between reindeer
  for (let b = 0; b < reindeerCount - 1; b++) {
    const bx = sx + 37 + b * 22;
    const by = sy - 4 + (b % 2 === bellPulse ? 1 : 0);
    px(ctx, bx - 1, by - 1, 4, 4, pal.outline);
    px(ctx, bx, by, 2, 2, b % 2 === 0 ? pal.gold : pal.crimsonBright);
  }

  // 2. Two-frame galloping pixel reindeer (crisp espresso outlines, antlers, harness bells, glowing lead nose)
  for (let d = 0; d < reindeerCount; d++) {
    const dx = sx + 26 + d * 22;
    const frame = reducedMotion ? 0 : Math.floor(time * 8 + d * 0.7) % 2;
    const gallopY = reducedMotion ? 0 : (frame === 0 ? -2 : 1);
    const dy = sy + gallopY;
    const isLead = d === reindeerCount - 1;

    // 2-frame galloping legs with crisp dark espresso outlines
    if (frame === 0) {
      // Leap frame: front legs stretched forward, rear legs kicked back
      px(ctx, dx + 3, dy - 1, 6, 3, pal.outline);
      px(ctx, dx + 5, dy + 1, 4, 2, pal.outline);
      px(ctx, dx - 9, dy - 1, 5, 3, pal.outline);
      px(ctx, dx - 11, dy + 1, 4, 2, pal.outline);
      px(ctx, dx + 4, dy, 4, 1, pal.woodDark);
      px(ctx, dx - 8, dy, 3, 1, pal.woodDark);
    } else {
      // Stride frame: tucked push-off beneath belly
      px(ctx, dx + 2, dy, 4, 5, pal.outline);
      px(ctx, dx - 6, dy, 4, 5, pal.outline);
      px(ctx, dx + 3, dy + 1, 2, 3, pal.woodDark);
      px(ctx, dx - 5, dy + 1, 2, 3, pal.woodDark);
    }

    // Little fluffy parchment tail tuft
    px(ctx, dx - 10, dy - 7, 3, 3, pal.outline);
    px(ctx, dx - 9, dy - 6, 2, 2, pal.parchment);

    // Outlined body with warm back/chest highlight
    box(ctx, dx - 8, dy - 8, 15, 8, pal.woodMid, pal.outline, 2);
    px(ctx, dx - 6, dy - 6, 10, 2, pal.woodLight);
    px(ctx, dx - 5, dy - 2, 8, 1, pal.woodDark);

    // Harness collar strap & gleaming brass bell on chest
    px(ctx, dx + 3, dy - 8, 3, 7, pal.crimson);
    px(ctx, dx + 4, dy - 5 + (frame === 0 ? 0 : 1), 3, 3, pal.outline);
    px(ctx, dx + 5, dy - 4 + (frame === 0 ? 0 : 1), 1, 1, pal.gold);

    // Branching antler silhouette (dark espresso backing + parchment tines)
    px(ctx, dx + 3, dy - 16, 2, 6, pal.outline);
    px(ctx, dx + 1, dy - 15, 3, 2, pal.outline);
    px(ctx, dx + 7, dy - 16, 2, 6, pal.outline);
    px(ctx, dx + 8, dy - 14, 2, 2, pal.outline);
    px(ctx, dx + 4, dy - 15, 1, 4, pal.parchment);
    px(ctx, dx + 2, dy - 14, 2, 1, pal.parchmentShade);
    px(ctx, dx + 7, dy - 15, 1, 4, pal.parchment);
    px(ctx, dx + 8, dy - 13, 1, 1, pal.parchmentShade);

    // Outlined neck, head & bright eye
    box(ctx, dx + 3, dy - 12, 8, 6, pal.woodLight, pal.outline, 2);
    px(ctx, dx + 5, dy - 7, 2, 2, pal.parchment); // throat tuft
    px(ctx, dx + 7, dy - 10, 2, 2, pal.outline);

    // Lead reindeer glowing crimson nose (crisp halo + specular glint!)
    if (isLead) {
      ctx.save();
      ctx.fillStyle = pal.crimsonBright;
      ctx.globalAlpha = reducedMotion ? 0.30 : (0.28 + bellPulse * 0.16);
      ctx.fillRect(dx + 8, dy - 12, 9, 9);
      ctx.restore();
      px(ctx, dx + 9, dy - 11, 6, 6, pal.outline);
      px(ctx, dx + 10, dy - 10, 4, 4, pal.crimsonBright);
      px(ctx, dx + 10, dy - 10, 2, 2, pal.parchment);
    } else {
      px(ctx, dx + 10, dy - 9, 2, 2, pal.outline);
    }
  }

  // 3. Warm brass sleigh lantern aura (stepped pixel halo behind sleigh prow)
  const lantX = sx + 14;
  const lantY = sy - 7;
  ctx.save();
  ctx.fillStyle = pal.ember;
  ctx.globalAlpha = reducedMotion ? 0.14 : (0.12 + bellPulse * 0.06);
  ctx.fillRect(lantX - 9, lantY - 8, 18, 18);
  ctx.fillStyle = pal.gold;
  ctx.globalAlpha = reducedMotion ? 0.22 : (0.20 + bellPulse * 0.08);
  ctx.fillRect(lantX - 5, lantY - 4, 10, 10);
  ctx.restore();

  // 4. Sleigh runners (ornate curved gold with dark espresso outline)
  px(ctx, sx - 18, sy + 5, 34, 5, pal.outline);
  px(ctx, sx - 17, sy + 6, 32, 3, pal.gold);
  px(ctx, sx - 15, sy + 7, 26, 1, pal.parchment);
  // Upturned front curl & struts
  px(ctx, sx + 12, sy + 1, 6, 6, pal.outline);
  px(ctx, sx + 13, sy + 2, 4, 4, pal.gold);
  px(ctx, sx - 10, sy + 3, 4, 3, pal.outline);
  px(ctx, sx - 9, sy + 3, 2, 3, pal.gold);
  px(ctx, sx + 5, sy + 3, 4, 3, pal.outline);
  px(ctx, sx + 6, sy + 3, 2, 3, pal.gold);

  // 5. Toy sack in rear (bulging woodMid burlap with dark outline + peeking toy box)
  box(ctx, sx - 15, sy - 13, 12, 10, pal.woodMid, pal.outline, 2);
  px(ctx, sx - 13, sy - 11, 5, 3, pal.woodLight);
  px(ctx, sx - 11, sy - 15, 5, 4, pal.outline);
  px(ctx, sx - 10, sy - 14, 3, 2, pal.pineLight); // peeking green gift corner
  px(ctx, sx - 12, sy - 12, 7, 2, pal.gold); // tied cord

  // 6. Sleigh hull (crimson body + highlight rim + gilded scrollwork + espresso outline)
  box(ctx, sx - 16, sy - 6, 30, 11, pal.crimson, pal.outline, 2);
  px(ctx, sx - 14, sy - 4, 26, 2, pal.crimsonBright);
  px(ctx, sx - 14, sy + 1, 26, 2, pal.hearthBrickDark);
  px(ctx, sx - 12, sy - 2, 22, 2, pal.gold);
  px(ctx, sx + 10, sy - 8, 5, 5, pal.outline); // raised prow lip
  px(ctx, sx + 11, sy - 7, 3, 3, pal.gold);

  // Brass sleigh lantern mounted on prow
  px(ctx, lantX - 2, lantY - 3, 6, 7, pal.outline);
  px(ctx, lantX - 1, lantY - 2, 4, 1, pal.gold);
  px(ctx, lantX - 1, lantY + 2, 4, 1, pal.gold);
  px(ctx, lantX - 1, lantY - 1, 4, 3, bellPulse === 0 || reducedMotion ? pal.gold : pal.parchment);

  // 7. Santa's fluttering scarf (behind neck, crisp dark espresso outline)
  const scarfWave = reducedMotion ? 0 : (Math.floor(time * 9) % 2);
  px(ctx, sx - 10, sy - 14 + scarfWave, 10, 4, pal.outline);
  px(ctx, sx - 14, sy - 13 - scarfWave, 6, 4, pal.outline);
  px(ctx, sx - 9, sy - 13 + scarfWave, 8, 2, pal.crimsonBright);
  px(ctx, sx - 13, sy - 12 - scarfWave, 5, 2, pal.crimsonBright);
  px(ctx, sx - 13, sy - 12 - scarfWave, 2, 2, pal.gold); // gold tassel tip

  // 8. Santa silhouette (crisp espresso outline, gloved reins hand, rosy face, fluffy beard, curved cap)
  box(ctx, sx - 2, sy - 13, 11, 9, pal.crimsonBright, pal.outline, 2);
  px(ctx, sx, sy - 11, 3, 5, pal.parchment); // white fur trim front
  px(ctx, sx + 7, sy - 8, 4, 4, pal.outline); // gloved hand holding reins
  px(ctx, sx + 8, sy - 7, 2, 2, pal.gold);
  // Head + beard + cap
  box(ctx, sx, sy - 19, 8, 7, pal.skin, pal.outline, 2);
  px(ctx, sx + 4, sy - 16, 2, 1, pal.outline); // eye
  px(ctx, sx + 1, sy - 14, 6, 3, pal.parchment); // fluffy beard
  px(ctx, sx - 1, sy - 22, 9, 5, pal.outline);
  px(ctx, sx, sy - 21, 7, 3, pal.crimson);
  px(ctx, sx - 1, sy - 19, 9, 2, pal.parchment); // cap brim
  px(ctx, sx - 4, sy - 21, 4, 4, pal.outline);
  px(ctx, sx - 3, sy - 20, 2, 2, pal.parchment); // pom-pom

  // 9. Twinkling stardust wake behind sleigh
  const wakeCount = reducedMotion ? 3 : 5;
  for (let t = 1; t <= wakeCount; t++) {
    const tx = sx - 20 - t * 9;
    const ty = sy + (reducedMotion ? 0 : Math.round(Math.sin(time * 8 + t) * 4));
    const sz = t % 2 === 0 ? 3 : 2;
    px(ctx, tx - 1, ty - 1, sz + 2, sz + 2, pal.outline);
    px(ctx, tx, ty, sz, sz, t % 2 === 0 ? pal.gold : pal.snow);
  }
}

/**
 * Draws the Carmen Sandiego / Elifoot snowy night delivery climax:
 * - Stepped winter night sky, crescent moon, stars, snowy hills
 * - Village skyline with lit/unlit houses & rising chimney smoke
 * - Animated Santa's sleigh + reindeer flying across the skyline
 * - Parabolic twinkling gift arcs & snow particles
 */
export function drawClimaxRun(ctx, rect, palOrKey, climaxState = {}, time = 0) {
  const pal = getPalette(palOrKey);
  const rx = i(rect?.x ?? 0);
  const ry = i(rect?.y ?? 0);
  const rw = i(rect?.w ?? ctx.canvas.width);
  const rh = i(rect?.h ?? ctx.canvas.height);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  const era = recordKnownEra(climaxState.era ?? lastKnownEra);
  const reducedMotion = isReducedMotionActive(climaxState.reducedMotion);
  const progress = Math.max(0, Math.min(1, Number(climaxState.progress ?? ((time * 0.12) % 1))));
  const deliveredCount = Number(climaxState.delivered ?? Math.floor(progress * 8));
  const reindeerCount = Math.min(4, Math.max(2, Number(climaxState.reindeer ?? 3)));
  const groundY = ry + i(rh * 0.80);
  const scrollX = time * 18 + progress * 160;

  // 1. Lush Late-SNES Stepped Winter Night Sky (or 16-bit rooftop_skyline plate!)
  bevelBox(ctx, rx, ry, rw, rh, pal.skyDeep, pal.coldBlue, pal.outline, pal.outline, 2);
  const skylineImg = getAsset('rooftop_skyline');
  if (skylineImg) {
    drawCoverImage(ctx, skylineImg, rx + 2, ry + 2, rw - 4, rh - 4, 0.55);
    // Subtle twilight veil so sleigh, falling gifts, and lit village cottages pop cleanly
    ctx.fillStyle = 'rgba(14, 16, 34, 0.22)';
    ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);
  } else {
    px(ctx, rx + 2, ry + i(rh * 0.42), rw - 4, i(rh * 0.22), pal.coldBlue);
    drawDitherBand(ctx, rx + 2, ry + i(rh * 0.40), rw - 4, 6, pal.coldBlue, 4, 1);
    px(ctx, rx + 2, ry + i(rh * 0.62), rw - 4, i(rh * 0.18), pal.skyMid);
    drawDitherBand(ctx, rx + 2, ry + i(rh * 0.60), rw - 4, 6, pal.skyMid, 4, 1);

    // Twinkling pixel stars (gentle parallax)
    for (let st = 0; st < 26; st++) {
      const sx = rx + 10 + ((((st * 71) - Math.floor(scrollX * 0.06)) % Math.max(16, rw - 20) + Math.max(16, rw - 20)) % Math.max(16, rw - 20));
      const sy = ry + 10 + ((st * 29) % Math.max(16, i(rh * 0.42)));
      const tw = Math.floor(time * 3 + st) % 3 === 0;
      px(ctx, sx, sy, tw ? 3 : 2, tw ? 3 : 2, tw ? pal.gold : pal.snow);
    }

    // Round 16-Bit Shaded Crescent Moon with soft stepped halo
    const moonX = rx + rw - 54;
    const moonY = ry + 34;
    drawCrescentMoon16Bit(ctx, moonX, moonY, 15, pal.gold, pal.parchment, pal.coldGlow, pal.skyDeep);

    // Far Parallax: Jagged Multi-Peak Alpine Mountain Silhouettes
    drawJaggedAlpineRange(ctx, rx + 2, rw - 4, groundY - 2, scrollX * 0.6, pal, 0.92);

    // Mid Parallax: Varied Snow-Dusted Pine Forest Treeline
    const pineSpan = 40;
    const pineScroll = scrollX * 0.22;
    const firstTree = Math.floor(pineScroll / pineSpan) - 1;
    const treeCount = Math.ceil(rw / pineSpan) + 3;
    for (let k = 0; k < treeCount; k++) {
      const idx = firstTree + k;
      const seed = Math.abs((idx * 2654435761) >>> 0);
      const jitterX = (seed % 17) - 8;
      const tx = rx + idx * pineSpan - Math.floor(pineScroll) + jitterX;
      if (tx < rx - 24 || tx > rx + rw + 24) continue;
      const treeH = 20 + (seed % 20);
      const treeHW = 7 + ((seed >> 4) % 6);
      const style = (seed >> 8) % 3;
      const baseOff = (seed >> 11) % 4;
      drawVariedPineTree(ctx, tx, groundY - 1 + baseOff, treeH, treeHW, style, pal);
    }
  }

  // Curved Foreground Snowdrifts (or cohesive dark-indigo/snowy pixel edge over rooftop_skyline.png)
  drawAuroraRibbons(ctx, rx, ry, rw, rh, pal, time, reducedMotion);
  if (era >= 4) {
    drawEra4MallSkyline(ctx, rx, rw, groundY, scrollX * 0.6, pal, time);
    drawEraSearchlights(ctx, rx, ry, rw, rh, time, pal);
  }
  if (skylineImg) {
    drawSkylineGroundEdge(ctx, rx, rw, groundY, ry + rh, scrollX * 0.35);
  } else {
    drawCurvedSnowdrifts(ctx, rx, rw, groundY, ry + rh, scrollX * 0.35, pal);
  }

  // 2. Era-Specific Rooftops + Rising Chimney Smoke
  const houses = Array.isArray(climaxState.houses) ? climaxState.houses : null;
  const houseCount = houses
    ? houses.length
    : Math.max(5, Math.min(8, Math.floor(rw / 72)));
  const houseSpan = houseCount > 0 ? (rw - 24) / houseCount : rw - 24;

  for (let hIdx = 0; hIdx < houseCount; hIdx++) {
    const hSeed = (hIdx * 13 + 5) % 11;
    const hx = rx + 12 + i(hIdx * houseSpan) + ((hIdx % 2 === 0) ? 2 : -2);
    const hw = Math.max(38, i(houseSpan * (0.68 + (hIdx % 3) * 0.06)));
    const hh = 26 + (hSeed % 16);
    const hy = groundY - hh + 4;
    const roofH = 14 + (hIdx % 3) * 3;

    // Determine house lit state
    const hState = houses && houses[hIdx] ? houses[hIdx] : null;
    const isUnread = hState ? Boolean(hState.unread || hState.verdict === 'unread') : false;
    const isLit = isUnread ? false : hState ? Boolean(hState.lit ?? hState.delivered) : (hIdx < deliveredCount);
    const isCoal = hState ? Boolean(hState.coal) : false;

    // Warm golden window light spill on the snow when delivered
    if (isLit && !isCoal) {
      ctx.globalAlpha = 0.26;
      px(ctx, hx + 4, groundY + 2, hw - 8, 8, pal.gold);
      ctx.globalAlpha = 1;
    }

    // Chimney + gentle rising pixel hearth smoke wisps (dark soot puffs for coal stops!)
    const chimLeft = hIdx % 2 === 1;
    const chimX = chimLeft ? hx + 6 : hx + hw - 14;
    const chimY = hy - roofH - 8;
    box(ctx, chimX, chimY, 9, 14, era === 1 ? pal.woodDark : era >= 4 ? '#354961' : pal.hearthBrick, pal.outline, 2);
    px(ctx, chimX - 1, chimY - 2, 11, 3, pal.snow);
    drawChimneyHearthSmoke(ctx, chimX + 4, chimY - 2, pal, time, hIdx, {
      isCoal,
      isLit,
      isUnread,
      tall: false,
      reducedMotion,
    });

    drawEraRooftopBody(ctx, { hx, hy, hw, hh, roofH, era, isUnread, isLit, isCoal, pal, time, idx: hIdx, compact: true });
  }

  // 3. Santa's Sleigh & Reindeer Flying Across the Night Sky
  const sleighX = rx + 36 + i(progress * Math.max(40, rw - 140));
  const sleighY = ry + i(rh * 0.28);
  drawSleighTeam(ctx, sleighX, sleighY, pal, time, reindeerCount, { reducedMotion });

  // 4. Twinkling Gift Arcs Dropping to Chimneys (ONLY when sack has gifts; otherwise cozy sleigh-wave sparkle!)
  const hasGifts = climaxState.giftsLeft === undefined ? true : Number(climaxState.giftsLeft) > 0;
  if (hasGifts) {
    const dropCount = 3;
    for (let d = 0; d < dropCount; d++) {
      const dp = reducedMotion ? (0.28 + d * 0.22) : ((time * 0.95 + d * 0.33) % 1);
      const gx = sleighX - 10 - i(dp * 34);
      const gy = sleighY + 6 + i(dp * dp * (rh * 0.48));
      if (dp < 0.85) {
        drawGiftParcel16Bit(ctx, gx, gy, 10, pal, {
          wrapCol: d % 2 === 0 ? pal.crimsonBright : pal.pineLight,
          ribbonCol: pal.gold,
          tumbleFrame: Math.floor(time * 7 + d * 1.5),
          bow: true,
          halo: true,
          reducedMotion,
        });
      } else {
        // Golden touchdown sparkle burst!
        px(ctx, gx - 6, gy, 4, 2, pal.gold);
        px(ctx, gx + 4, gy, 4, 2, pal.gold);
        px(ctx, gx, gy - 6, 2, 4, pal.parchment);
        px(ctx, gx, gy + 4, 2, 4, pal.gold);
      }
    }
  } else {
    // Sack empty: cozy sleigh-wave starlight sparkles beside Santa (ZERO phantom falling gifts!)
    for (let wIdx = 0; wIdx < 4; wIdx++) {
      const phase = (time * 2.2 + wIdx * 0.25) % 1;
      const wx = sleighX + 4 + Math.round(Math.cos(time * 4 + wIdx * 1.6) * 10) - i(phase * 10);
      const wy = sleighY - 18 - i(phase * 14);
      const col = wIdx % 2 === 0 ? pal.gold : pal.snow;
      px(ctx, wx - 2, wy, 5, 1, col);
      px(ctx, wx, wy - 2, 1, 5, col);
      px(ctx, wx, wy, 1, 1, pal.parchment);
    }
  }

  // 5. Crisp Falling Snow Particles
  for (let s = 0; s < 28; s++) {
    const sx = rx + ((s * 47 + Math.floor(time * (20 + (s % 3) * 8))) % Math.max(10, rw));
    const sy = ry + ((s * 29 + Math.floor(time * (28 + (s % 4) * 6))) % Math.max(10, rh));
    const sz = s % 4 === 0 ? 3 : 2;
    px(ctx, sx, sy, sz, sz, pal.snow);
  }

  // Optional compact region banner (Carmen Sandiego touch!)
  if (climaxState.region) {
    const tag = `DELIVERING: ${String(climaxState.region).toUpperCase()}`;
    ctx.font = 'bold 14px monospace';
    const tw = Math.ceil(ctx.measureText(tag).width) + 16;
    bevelBox(ctx, rx + 10, ry + 10, tw, 24, pal.uiPanel, pal.woodLight, pal.outline, pal.outline, 2);
    ctx.fillStyle = pal.gold;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, rx + 18, ry + 22);
  }

  ctx.restore();
}

/* ============================================================================
 * 6. MANUAL CLIMAX RUN — Interactive Chimney Gift-Drop Mini-Game (60fps)
 * ========================================================================== */

/**
 * Draws the interactive 16-bit Chimney Gift-Drop mini-game:
 * - Stepped winter night sky, crescent moon, stars, distant pines, snowfield
 * - Scrolling village rooftops with prominent glowing chimneys & target zones
 * - Santa's sleigh + reindeer flying across top third + dotted gravity/wind aim arc
 * - Falling wrapped gifts, golden hit bursts, snow miss puffs, floating banners
 */
function drawCrescentMoon16Bit(ctx, cx, cy, radius, mainCol, hiCol, haloCol, skyCol) {
  const r = Math.max(8, i(radius));
  const mcx = i(cx);
  const mcy = i(cy);

  // Soft 2-ring stepped 16-bit halo
  ctx.globalAlpha = 0.14;
  for (let dy = -r - 8; dy <= r + 8; dy += 2) {
    const span = Math.floor(Math.sqrt(Math.max(0, (r + 8) * (r + 8) - dy * dy)));
    if (span > 0) px(ctx, mcx - span, mcy + dy, span * 2, 2, haloCol);
  }
  ctx.globalAlpha = 0.24;
  for (let dy = -r - 4; dy <= r + 4; dy += 2) {
    const span = Math.floor(Math.sqrt(Math.max(0, (r + 4) * (r + 4) - dy * dy)));
    if (span > 0) px(ctx, mcx - span, mcy + dy, span * 2, 2, mainCol);
  }
  ctx.globalAlpha = 1;

  // Proper round 16-bit shaded crescent moon via stepped integer scanlines
  const cutOx = Math.round(r * 0.48);
  const cutOy = -Math.round(r * 0.14);
  const cutR = Math.round(r * 0.86);
  for (let dy = -r; dy <= r; dy++) {
    const outerSpan = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
    if (outerSpan <= 0) continue;
    const xLeft = mcx - outerSpan;
    const xRight = mcx + outerSpan;

    // Cutout circle on upper-right to form crisp round crescent
    const cdy = dy - cutOy;
    let cutLeft = xRight + 1;
    let cutRight = xRight + 1;
    if (Math.abs(cdy) < cutR) {
      const cSpan = Math.floor(Math.sqrt(Math.max(0, cutR * cutR - cdy * cdy)));
      cutLeft = mcx + cutOx - cSpan;
      cutRight = mcx + cutOx + cSpan;
    }

    // Draw lit crescent segment left of cutout
    const litEnd = Math.min(xRight, cutLeft);
    if (litEnd > xLeft) {
      const segW = litEnd - xLeft;
      px(ctx, xLeft, mcy + dy, segW, 1, mainCol);
      // Warm bright highlight rim along outer left crescent curve
      const hiW = Math.min(segW, Math.max(2, Math.round(r * 0.28)));
      px(ctx, xLeft, mcy + dy, hiW, 1, hiCol);
    }
    // Draw any tiny tip segment right of cutout (bottom/top horn)
    if (cutRight < xRight) {
      px(ctx, Math.max(xLeft, cutRight), mcy + dy, xRight - Math.max(xLeft, cutRight), 1, mainCol);
    }
  }
}

function drawVariedPineTree(ctx, cx, baseY, heightPx, halfW, style, pal) {
  const bx = i(cx);
  const by = i(baseY);
  const h = Math.max(16, i(heightPx));
  const hw = Math.max(5, i(halfW));

  // Trunk
  const trunkW = Math.max(2, Math.round(hw * 0.28));
  const trunkH = Math.max(4, Math.round(h * 0.18));
  px(ctx, bx - Math.floor(trunkW / 2) - 1, by - trunkH, trunkW + 2, trunkH, pal.outline);
  px(ctx, bx - Math.floor(trunkW / 2), by - trunkH + 1, trunkW, trunkH - 1, pal.woodMid);

  // Varied tiered boughs (style 0: tall slender spire, 1: broad alpine fir, 2: bushy snow-laden)
  const tiers = style === 0 ? 5 : style === 1 ? 4 : 3;
  const canopyTop = by - h;
  const canopyH = h - trunkH + 2;
  for (let t = 0; t < tiers; t++) {
    const fracTop = t / tiers;
    const fracBot = (t + 1.18) / tiers;
    const ty0 = i(canopyTop + fracTop * canopyH);
    const ty1 = Math.min(by - trunkH + 3, i(canopyTop + fracBot * canopyH));
    const th = Math.max(4, ty1 - ty0);
    const tierMaxHW = Math.max(2, i(hw * (0.34 + 0.68 * ((t + 1) / tiers)) * (style === 0 ? 0.82 : style === 1 ? 1.08 : 0.96)));
    const lean = style === 2 ? (t % 2 === 0 ? -1 : 1) : 0;

    // Stepped 2px rows for tapered organic pine silhouette
    for (let ry0 = 0; ry0 < th; ry0 += 2) {
      const f = (ry0 + 1) / th;
      const curHW = Math.max(1, i(tierMaxHW * (0.25 + 0.75 * f)));
      const rowY = ty0 + ry0;
      px(ctx, bx + lean - curHW - 1, rowY, curHW * 2 + 2, 2, pal.outline);
      px(ctx, bx + lean - curHW, rowY, curHW * 2, 2, pal.pine);
      // Lit left foliage + snow dusting on top edge of each bough
      px(ctx, bx + lean - curHW, rowY, Math.max(1, curHW), 2, ry0 < 2 ? pal.snow : pal.pineLight);
    }
  }
}

function drawJaggedAlpineRange(ctx, rx, rw, groundY, scrollX, pal, scaleH = 1.0) {
  const stepX = 4;
  // Layer A (Far Ridge): Smooth multi-peak jagged silhouette
  for (let sx = rx; sx < rx + rw; sx += stepX) {
    const wx = sx + scrollX * 0.09;
    const ridge =
      Math.abs(Math.sin(wx * 0.0085)) * 46 +
      Math.abs(Math.sin(wx * 0.021 + 1.7)) * 26 +
      Math.abs(Math.cos(wx * 0.039 + 0.5)) * 12;
    const hFar = i((28 + ridge) * scaleH);
    const topY = groundY - hFar;
    px(ctx, sx, topY, stepX, hFar, pal.skyDeep);
    // Subtle moonlit far ridge crest
    if (hFar > 56 * scaleH) {
      px(ctx, sx, topY, stepX, Math.min(8, i((hFar - 52 * scaleH) * 0.45)), pal.coldBlue);
    }
  }

  // Layer B (Closer Alpine Peaks): Crisp jagged snow-capped peaks with lit left & shaded right slopes
  for (let sx = rx; sx < rx + rw; sx += stepX) {
    const wx = sx + scrollX * 0.16;
    const peakWave =
      Math.pow(Math.abs(Math.sin(wx * 0.0115 + 0.9)), 1.35) * 62 +
      Math.abs(Math.sin(wx * 0.029 - 0.6)) * 22 +
      Math.abs(Math.sin(wx * 0.061)) * 7;
    const hNear = i((18 + peakWave) * scaleH);
    const topY = groundY - hNear;

    // Determine slope direction for sunlit left vs shadowed right alpine facet
    const wxNext = wx + stepX;
    const peakNext =
      Math.pow(Math.abs(Math.sin(wxNext * 0.0115 + 0.9)), 1.35) * 62 +
      Math.abs(Math.sin(wxNext * 0.029 - 0.6)) * 22 +
      Math.abs(Math.sin(wxNext * 0.061)) * 7;
    const rising = peakNext >= peakWave;

    const rockCol = rising ? pal.coldBlue : pal.skyDeep;
    const snowCol = rising ? pal.snow : pal.skyMid;
    const snowLine = Math.max(0, i(hNear - 38 * scaleH));

    px(ctx, sx, topY - 1, stepX, 2, pal.outline);
    px(ctx, sx, topY, stepX, hNear, rockCol);
    if (snowLine > 0) {
      const capH = Math.min(hNear, Math.max(4, i(snowLine * 0.72 + 4)));
      px(ctx, sx, topY, stepX, capH, snowCol);
      if (rising && capH > 4) {
        px(ctx, sx, topY, stepX, 2, pal.parchment);
      }
    }
  }
}

function drawCurvedSnowdrifts(ctx, rx, rw, groundY, bottomY, scrollX, pal) {
  // Base snow ground
  px(ctx, rx + 2, groundY, rw - 4, Math.max(4, bottomY - groundY - 2), pal.snow);
  // Curved rolling foreground snowdrifts (stepped 4px sinusoidal mounds)
  for (let sx = rx + 2; sx < rx + rw - 2; sx += 4) {
    const wx = sx + scrollX;
    const drift1 = Math.round(Math.sin(wx * 0.022) * 5 + Math.cos(wx * 0.051) * 2);
    const y1 = groundY - Math.max(0, drift1);
    px(ctx, sx, y1, 4, groundY - y1 + 4, pal.snow);
    px(ctx, sx, y1, 4, 2, pal.parchment);

    // Soft cool shadow trough in lower foreground
    const drift2 = Math.round(Math.sin(wx * 0.018 + 2.1) * 4);
    const y2 = groundY + 12 + drift2;
    if (y2 < bottomY - 4) {
      px(ctx, sx, y2, 4, Math.max(2, bottomY - y2 - 2), pal.coldGlow);
      px(ctx, sx, y2, 4, 2, pal.snow);
    }
  }
}

function drawSkylineGroundEdge(ctx, rx, rw, groundY, bottomY, scrollX) {
  const edgeH = Math.max(4, bottomY - groundY - 2);
  // 60fps-optimized twilight ground base + crisp 3-band snowy horizon over rooftop_skyline.png
  ctx.fillStyle = 'rgba(13, 20, 42, 0.78)';
  ctx.fillRect(rx + 2, groundY + 2, rw - 4, Math.max(2, edgeH - 2));
  px(ctx, rx + 2, groundY, rw - 4, 2, '#dceeff');
  px(ctx, rx + 2, groundY + 2, rw - 4, 2, '#7fa4cf');
  px(ctx, rx + 2, groundY + 4, rw - 4, 2, '#24355e');
  // Sparse scrolling snow-crest tufts (lean 24px stride for buttery 60fps)
  const stride = 24;
  const off = ((Math.floor(scrollX) % stride) + stride) % stride;
  for (let sx = rx + 2 - off; sx < rx + rw - 2; sx += stride) {
    if (sx < rx + 2) continue;
    px(ctx, sx, groundY - 2, 10, 2, '#dceeff');
  }
}

export function drawManualClimaxRun(ctx, rect, palOrKey, manualState = {}, time = 0) {
  const pal = getPalette(palOrKey);
  const rx = i(rect?.x ?? 0);
  const ry = i(rect?.y ?? 0);
  const rw = i(rect?.w ?? ctx.canvas.width);
  const rh = i(rect?.h ?? ctx.canvas.height);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  // Micro screen-shake on manual chimney bullseye impact
  const shakeX = i(manualState?.shakeX || 0);
  const shakeY = i(manualState?.shakeY || 0);
  if (shakeX !== 0 || shakeY !== 0) {
    ctx.translate(shakeX, shakeY);
  }

  const era = recordKnownEra(manualState.era ?? lastKnownEra);
  const reducedMotion = isReducedMotionActive(manualState.reducedMotion);
  const drawHudText = (text, tx, ty, fill, align = 'left') => {
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.outline;
    ctx.fillText(text, tx - 1, ty);
    ctx.fillText(text, tx + 1, ty);
    ctx.fillText(text, tx, ty - 1);
    ctx.fillText(text, tx, ty + 1);
    ctx.fillText(text, tx + 1, ty + 2);
    ctx.fillStyle = fill;
    ctx.fillText(text, tx, ty);
  };
  const sleighX = rx + i(manualState.sleighX ?? rw * 0.24);
  const sleighY = ry + i(manualState.sleighY ?? rh * 0.22);
  const scrollX = Number(manualState.scrollX ?? 0);
  const scrollSpeed = Number(manualState.scrollSpeed ?? 165);
  const wind = Number(manualState.wind ?? 0);
  const gravity = Number(manualState.gravity ?? 720);
  const reindeerCount = Math.min(4, Math.max(2, Number(manualState.reindeer ?? 3)));
  const pushed = Boolean(manualState.pushed);
  const groundY = ry + i(rh * 0.84);

  // 1. Stepped 16-bit Winter Night Sky (or 16-bit rooftop_skyline plate!)
  bevelBox(ctx, rx, ry, rw, rh, pal.skyDeep, pal.coldBlue, pal.outline, pal.outline, 2);
  const skylineImg = getAsset('rooftop_skyline');
  if (skylineImg) {
    drawCoverImage(ctx, skylineImg, rx + 2, ry + 2, rw - 4, rh - 4, 0.52);
    // Subtle twilight veil so dotted aim arc, scrolling chimneys, gifts, and HUD pop cleanly
    ctx.fillStyle = 'rgba(14, 16, 32, 0.28)';
    ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);
  } else {
    px(ctx, rx + 2, ry + i(rh * 0.42), rw - 4, i(rh * 0.22), pal.coldBlue);
    px(ctx, rx + 2, ry + i(rh * 0.62), rw - 4, i(rh * 0.16), pal.skyMid);

    // Twinkling stars (slow parallax)
    for (let st = 0; st < 28; st++) {
      const sx = rx + 8 + ((((st * 83) - Math.floor(scrollX * 0.08)) % (rw - 16) + (rw - 16)) % (rw - 16));
      const sy = ry + 12 + ((st * 37) % Math.max(20, i(rh * 0.42)));
      const tw = Math.floor(time * 3.2 + st) % 3 === 0;
      px(ctx, sx, sy, tw ? 3 : 2, tw ? 3 : 2, tw ? pal.gold : pal.snow);
    }

    // Proper Round 16-Bit Shaded Crescent Moon with soft stepped halo
    const moonX = rx + rw - 62;
    const moonY = ry + 40;
    drawCrescentMoon16Bit(ctx, moonX, moonY, 16, pal.gold, pal.parchment, pal.coldGlow, pal.skyDeep);

    // Layer 1 (Far Parallax): Smooth Multi-Peak Jagged Alpine Mountain Silhouettes
    drawJaggedAlpineRange(ctx, rx + 2, rw - 4, groundY - 2, scrollX, pal, 1.0);

    // Layer 2 (Mid Parallax): Varied Snow-Dusted Pine Forest Treeline (distinct heights & shapes)
    const pineSpan = 42;
    const pineScroll = scrollX * 0.36;
    const firstIdx = Math.floor(pineScroll / pineSpan) - 1;
    const treeCount = Math.ceil(rw / pineSpan) + 3;
    for (let k = 0; k < treeCount; k++) {
      const idx = firstIdx + k;
      const seed = Math.abs((idx * 2654435761) >>> 0);
      const jitterX = (seed % 19) - 9;
      const tx = rx + idx * pineSpan - Math.floor(pineScroll) + jitterX;
      if (tx < rx - 30 || tx > rx + rw + 30) continue;
      const treeH = 22 + (seed % 24);
      const treeHW = 7 + ((seed >> 4) % 7);
      const style = (seed >> 8) % 3;
      const baseOff = (seed >> 11) % 5;
      drawVariedPineTree(ctx, tx, groundY - 1 + baseOff, treeH, treeHW, style, pal);
    }
  }

  // Era 4 distant mall towers & sweeping pale-gold searchlight beams behind the sleigh
  drawAuroraRibbons(ctx, rx, ry, rw, rh, pal, time, reducedMotion);
  const searchlightTime = Number.isFinite(manualState.searchlightTime) ? manualState.searchlightTime : time;
  const spottedFlash = Boolean(manualState.spottedFlash);
  const spottedStatic = Boolean(manualState.spottedStatic);
  const spottedActive = spottedFlash || spottedStatic;
  if (era >= 4) {
    drawEra4MallSkyline(ctx, rx, rw, groundY, scrollX, pal, searchlightTime);
    drawEraSearchlights(ctx, rx, ry, rw, rh, searchlightTime, pal);
  }

  // Era 2 visible drifting chimney smoke gust ribbon across sky when gust fires
  const smokeGustActive = Boolean(manualState.smokeGustActive);
  if (era === 2 && smokeGustActive) {
    const gustDir = Number(manualState.smokeGustDir ?? 1) >= 0 ? 1 : -1;
    ctx.save();
    for (let gRow = 0; gRow < 3; gRow++) {
      const gy = ry + 130 + gRow * 58;
      const gxBase = rx + ((((Math.floor(time * (gustDir * 135)) + gRow * 240) % (rw + 180)) + (rw + 180)) % (rw + 180)) - 90;
      ctx.globalAlpha = 0.30;
      px(ctx, gxBase, gy, 88, 14, pal.parchmentShade);
      px(ctx, gxBase + 16 * gustDir, gy - 8, 56, 10, pal.snow);
      ctx.globalAlpha = 0.46;
      px(ctx, gxBase + 8, gy + 4, 68, 4, pal.parchment);
    }
    ctx.restore();
  }

  // Curved Foreground Snowdrifts (or cohesive dark-indigo/snowy pixel ground edge over rooftop_skyline.png)
  if (skylineImg) {
    drawSkylineGroundEdge(ctx, rx, rw, groundY, ry + rh, scrollX);
  } else {
    drawCurvedSnowdrifts(ctx, rx, rw, groundY, ry + rh, scrollX, pal);
  }

  // 2. Era-Specific Rooftops & Prominent Glowing Chimneys (exact hitboxes preserved!)
  const houses = Array.isArray(manualState.houses) ? manualState.houses : [];
  for (const h of houses) {
    const hx = rx + i(h.x);
    const hw = i(h.w);
    const hh = i(h.h);
    const hy = groundY - hh;

    // Cull off-screen houses
    if (hx + hw < rx - 60 || hx > rx + rw + 60) continue;

    const isUnread = h.verdict === 'unread';
    const isCoalStop = h.verdict === 'coal';
    const isCoalHit = Boolean(h.coalHit);
    const roofH = 22;

    // Warm golden window light spill on the snow the instant a nice chimney is hit!
    if (h.hit && !isCoalHit && !isUnread) {
      ctx.globalAlpha = 0.28;
      px(ctx, hx + 6, groundY + 1, hw - 12, 10, pal.gold);
      ctx.globalAlpha = 1;
    }

    drawEraRooftopBody(ctx, {
      hx,
      hy,
      hw,
      hh,
      roofH,
      era,
      isUnread,
      isLit: Boolean(h.hit),
      isCoal: isCoalHit,
      pal,
      time,
      idx: h.index || 0,
      compact: false,
    });

    // Prominent Glowing Chimney
    const cx = rx + i(h.chimneyX);
    const cw = i(h.chimneyW);
    const ch = i(h.chimneyH);
    const cy = hy - roofH - ch + 10;

    // Gentle rising pixel hearth smoke wisps (warm on lit cottages, soot on coal hit, none for unread)
    drawChimneyHearthSmoke(ctx, cx + i(cw * 0.5), cy - 4, pal, time, h.index || 0, {
      isCoal: isCoalHit,
      isLit: Boolean(h.hit) && !isCoalHit,
      isUnread,
      wind,
      tall: true,
      reducedMotion,
    });

    // Chimney shaft styled to match the era (stacked stone / brick / guild stone / steel vent)
    const chimMain = era === 1 ? '#6e6a6e' : era === 3 ? '#7c7670' : era >= 4 ? '#354961' : pal.hearthBrick;
    const chimHi = era === 1 ? '#948f94' : era === 3 ? '#a69e94' : era >= 4 ? '#557294' : pal.woodLight;
    const chimSh = era === 1 ? '#454147' : era === 3 ? '#4c4743' : era >= 4 ? '#1c2b3d' : pal.hearthBrickDark;
    bevelBox(ctx, cx, cy, cw, ch + 6, chimMain, chimHi, chimSh, pal.outline, 2);
    if (era === 1) {
      // Stacked stone seams
      px(ctx, cx + 2, cy + 8, cw - 4, 2, pal.outline);
      px(ctx, cx + 2, cy + 16, cw - 4, 2, pal.outline);
      px(ctx, cx + i(cw * 0.5), cy + 2, 2, 6, pal.outline);
    }
    // Glowing rim & dark chute opening
    const rimCol = isUnread
      ? pal.skyDeep
      : isCoalHit
        ? '#453e4e'
        : h.hit
          ? pal.pineLight
          : isCoalStop
            ? (Math.floor(time * 5) % 2 === 0 ? pal.crimsonBright : pal.hearthBrick)
            : (Math.floor(time * 5) % 2 === 0 ? pal.gold : pal.ember);
    box(ctx, cx - 5, cy - 4, cw + 10, 9, rimCol, pal.outline, 2);
    px(ctx, cx + 3, cy - 2, cw - 6, 4, h.hit && !isCoalHit ? pal.gold : pal.outline);

    // Clear pulsing target indicator above unhit deliverable chimneys (skip unread!)
    if (!isUnread) {
      if (!h.hit) {
        const pulseY = cy - 16 + Math.round(Math.sin(time * 7 + h.index) * 3);
        const chevCol = isCoalStop ? pal.crimsonBright : '#6f8096';
        px(ctx, cx + i(cw / 2) - 7, pulseY, 14, 3, pal.outline);
        px(ctx, cx + i(cw / 2) - 5, pulseY + 1, 10, 2, chevCol);
        px(ctx, cx + i(cw / 2) - 3, pulseY + 3, 6, 2, chevCol);
        px(ctx, cx + i(cw / 2) - 1, pulseY + 5, 2, 2, chevCol);
      } else if (isCoalHit) {
        // Funny soot puff emblem on coal-hit chimney
        const puffY = cy - 15;
        px(ctx, cx + i(cw / 2) - 6, puffY, 12, 6, '#36303d');
        px(ctx, cx + i(cw / 2) - 3, puffY - 3, 6, 4, '#5a5266');
      } else {
        // Warm golden star badge on lit chimney
        const starY = cy - 14;
        px(ctx, cx + i(cw / 2) - 5, starY, 10, 4, pal.gold);
        px(ctx, cx + i(cw / 2) - 2, starY - 3, 4, 10, pal.gold);
        px(ctx, cx + i(cw / 2) - 1, starY, 2, 4, pal.parchment);
        // 3 tiny gentle rising stepped pixel smoke puffs above lit chimneys (static under reducedMotion)
        const puffBaseX = cx + i(cw * 0.5);
        const puffBaseY = starY - 8;
        ctx.save();
        for (let sp = 0; sp < 3; sp++) {
          const frac = reducedMotion
            ? 0.16 + sp * 0.31
            : (time * 0.55 + (h.index || 0) * 0.27 + sp / 3) % 1;
          const sway = reducedMotion
            ? sp * 2 - 2
            : Math.round(wind * frac * 0.04 + Math.sin(time * 2.0 + sp * 1.7 + (h.index || 0)) * 2);
          const puffX = puffBaseX + sway - (sp === 1 ? 2 : 1);
          const puffY = puffBaseY - i(frac * 18);
          const pw = sp === 1 ? 5 : 4;
          const ph = sp === 2 ? 2 : 3;
          ctx.globalAlpha = reducedMotion ? 0.58 - sp * 0.1 : Math.max(0.18, 0.72 - frac * 0.48);
          px(ctx, puffX, puffY, pw, ph, sp % 2 === 0 ? pal.parchment : pal.snow);
        }
        ctx.restore();
      }
    }

    // Crisp house nameplate cleanly below the house base (NEVER overlaps house sprite or clips bottom margin!)
    const rawName = String(h.name || `Stop ${h.index + 1}`).replace(/\s*\([^)]*\)/g, '').trim().slice(0, 22);
    const label = isUnread ? `${rawName} (UNREAD)` : isCoalStop ? `${rawName} [COAL]` : rawName;
    ctx.font = 'bold 14px monospace';
    const textW = Math.ceil(ctx.measureText(label).width);
    const tw = Math.max(hw + 14, textW + 22);
    const plateX = hx + i(hw / 2) - i(tw / 2);
    const plateY = Math.max(groundY + 6, Math.min(ry + rh - 26, groundY + 10));
    const plateFill = isUnread
      ? pal.bg
      : isCoalHit
        ? '#3b2430'
        : h.hit
          ? pal.pine
          : isCoalStop
            ? '#47222b'
            : pal.uiPanel;
    box(ctx, plateX, plateY, tw, 22, plateFill, pal.outline, 2);
    drawHudText(
      label,
      plateX + i(tw / 2),
      plateY + 11,
      isUnread ? pal.skyMid : isCoalStop ? pal.crimsonBright : h.hit ? pal.gold : pal.parchment,
      'center'
    );
  }

  // 3. HONEST BALLISTIC DROP-POINT INDICATOR (no misleading arc!)
  // Uses the exact same ballistic drop equation as climax.js:
  //   dt = (-vy + sqrt(vy^2 + 2*g*dy)) / g
  //   chimneyShift = scrollSpeed * dt
  //   giftShift = (vx + wind * 0.35) * dt
  const giftsLeft = Number(manualState.giftsLeft ?? 0);
  const nextDropCoal = Boolean(manualState.nextDropCoal);
  if ((giftsLeft > 0 || nextDropCoal) && !manualState.finished) {
    const dropX0 = sleighX - 4;
    const dropY0 = sleighY + 12;
    const initVx = Number(manualState.dropInitVx ?? 0);
    const initVy = Number(manualState.dropInitVy ?? 95);
    const targetHouse =
      houses.find((h) => !h.hit && h.verdict !== 'unread' && rx + i(h.chimneyX + h.chimneyW) >= sleighX - 40) ||
      houses.find((h) => !h.hit && h.verdict !== 'unread') ||
      houses[0];
    const chimneyY = targetHouse
      ? groundY - i(targetHouse.h) - 22 - i(targetHouse.chimneyH) + 10
      : groundY - 122;

    const dy = Math.max(8, chimneyY - dropY0);
    const disc = initVy * initVy + 2 * gravity * dy;
    const dtDrop = (-initVy + Math.sqrt(Math.max(0, disc))) / Math.max(1, gravity);
    const giftShift = (initVx + wind * 0.35) * dtDrop;
    const chimneyShift = scrollSpeed * dtDrop;
    const impactX = dropX0 + giftShift;

    // Check every unhit deliverable chimney using exact per-house height & scroll shift
    let alignedHouse = null;
    for (const h of houses) {
      if (h.hit || h.verdict === 'unread') continue;
      const hChimY = groundY - i(h.h) - 22 - i(h.chimneyH) + 10;
      const hDy = Math.max(8, hChimY - dropY0);
      const hDt = (-initVy + Math.sqrt(Math.max(0, initVy * initVy + 2 * gravity * hDy))) / Math.max(1, gravity);
      const hImpactX = dropX0 + (initVx + wind * 0.35) * hDt;
      const hChimCxAtImpact = rx + i(h.chimneyX) + i(h.chimneyW) * 0.5 - scrollSpeed * hDt;
      const hitHalfW = getChimneyHitHalfWidth(h.chimneyW);
      if (Math.abs(hImpactX - hChimCxAtImpact) <= hitHalfW) {
        alignedHouse = { house: h, chimY: hChimY, impactX: hImpactX, chimCx: rx + i(h.chimneyX) + i(h.chimneyW) * 0.5 };
        break;
      }
    }

    const isAligned = Boolean(alignedHouse);
    const markerY = i(alignedHouse ? alignedHouse.chimY : chimneyY);
    const markerImpactX = i(alignedHouse ? alignedHouse.impactX : impactX);
    const plumbCol = isAligned ? (nextDropCoal ? pal.crimsonBright : pal.pineLight) : '#7c8b9e';
    const markerCol = isAligned ? (nextDropCoal ? pal.crimsonBright : pal.gold) : pal.coldBlue;
    const markerHi = isAligned ? pal.parchment : pal.snow;

    // Dotted vertical plumb line directly under the sleigh to impact height
    for (let pyDot = dropY0 + 8; pyDot < markerY - 4; pyDot += 12) {
      px(ctx, dropX0 - 2, pyDot - 1, 5, 6, pal.outline);
      px(ctx, dropX0 - 1, pyDot, 3, 4, plumbCol);
    }

    // Crisp horizontal wind-offset tick from sleigh X to TRUE impact X at rim height
    const minX = Math.min(i(dropX0), markerImpactX);
    const maxX = Math.max(i(dropX0), markerImpactX);
    if (maxX - minX >= 4) {
      for (let wx = minX; wx <= maxX; wx += 8) {
        px(ctx, wx, markerY - 2, Math.min(5, maxX - wx + 1), 4, pal.outline);
        px(ctx, wx, markerY - 1, Math.min(5, maxX - wx + 1), 2, markerCol);
      }
    }

    // Crisp true impact X marker (diamond + vertical drop needle)
    const pulse = isAligned && !reducedMotion ? Math.round(Math.sin(time * 12) * 2) : 0;
    const arm = 8 + pulse;
    px(ctx, markerImpactX - arm - 1, markerY - 2, arm * 2 + 3, 5, pal.outline);
    px(ctx, markerImpactX - arm, markerY - 1, arm * 2 + 1, 3, markerCol);
    px(ctx, markerImpactX - 2, markerY - arm - 1, 5, arm * 2 + 3, pal.outline);
    px(ctx, markerImpactX - 1, markerY - arm, 3, arm * 2 + 1, markerCol);
    px(ctx, markerImpactX - 2, markerY - 2, 5, 5, markerHi);

    // Subtle rim lock marker showing WHERE the chimney sits right now when aligned
    if (isAligned && alignedHouse) {
      const h = alignedHouse.house;
      const hx = rx + i(h.chimneyX);
      const hw = i(h.chimneyW);
      const hc = hx + i(hw * 0.5);
      const badgeText = 'DROP!';
      ctx.font = 'bold 14px monospace';
      const btw = Math.ceil(ctx.measureText(badgeText).width) + 18;
      const bob = reducedMotion ? 0 : Math.round(Math.sin(time * 14) * 3);
      const bx = Math.max(rx + 6, Math.min(rx + rw - btw - 6, hc - i(btw * 0.5)));
      const by = markerY - 46 + bob;
      const badgeFill = nextDropCoal || h.verdict === 'coal' ? pal.crimson : pal.pine;
      const badgeHi = nextDropCoal || h.verdict === 'coal' ? pal.crimsonBright : pal.gold;
      // Glowing green/gold rim highlight bar on the aligned chimney
      box(ctx, hx - 7, markerY - 6, hw + 14, 12, badgeHi, pal.outline, 2);
      px(ctx, hx + 3, markerY - 3, Math.max(4, hw - 6), 5, pal.outline);
      // Pulsing DROP! badge + downward chevron pointer
      bevelBox(ctx, bx, by, btw, 24, badgeFill, badgeHi, pal.outline, pal.outline, 2);
      drawHudText(badgeText, bx + i(btw * 0.5), by + 12, pal.gold, 'center');
      // Chevron pointing down to the rim
      px(ctx, hc - 7, by + 24, 14, 3, pal.outline);
      px(ctx, hc - 5, by + 25, 10, 2, badgeHi);
      px(ctx, hc - 3, by + 27, 6, 2, badgeHi);
      px(ctx, hc - 1, by + 29, 2, 2, badgeHi);
    } else if (targetHouse && !targetHouse.hit && targetHouse.verdict !== 'unread') {
      // Muted slate alignment indicator badge on the true-impact X marker
      const badgeText = 'DROP!';
      ctx.font = 'bold 14px monospace';
      const btw = Math.ceil(ctx.measureText(badgeText).width) + 18;
      const bx = Math.max(rx + 6, Math.min(rx + rw - btw - 6, markerImpactX - i(btw * 0.5)));
      const by = markerY - 42;
      bevelBox(ctx, bx, by, btw, 24, pal.uiPanel, pal.coldBlue, pal.outline, pal.outline, 2);
      drawHudText(badgeText, bx + i(btw * 0.5), by + 12, pal.snow, 'center');
      px(ctx, markerImpactX - 5, by + 24, 10, 2, pal.outline);
      px(ctx, markerImpactX - 3, by + 26, 6, 2, pal.coldBlue);
      px(ctx, markerImpactX - 1, by + 28, 2, 2, pal.snow);
    }
    void chimneyShift;
  }

  // 4. Santa's Sleigh & Reindeer Team
  drawSleighTeam(ctx, sleighX, sleighY, pal, pushed ? time * 1.8 : time, reindeerCount, { reducedMotion });
  if (pushed && !reducedMotion) {
    // Speed burst golden trail lines
    for (let l = 0; l < 4; l++) {
      px(ctx, sleighX - 42 - l * 16, sleighY - 8 + l * 6, 18, 2, pal.gold);
    }
  }

  // 5. Active Falling Gifts & Dark Smoking Coal Lumps
  const gifts = Array.isArray(manualState.gifts) ? manualState.gifts : [];
  for (const g of gifts) {
    const gx = rx + i(g.x);
    const gy = ry + i(g.y);
    if (g.payloadType === 'coal') {
      // Rising dark smoke puffs behind falling lump of coal
      px(ctx, gx - 3, gy - 14, 6, 5, '#4b4454');
      px(ctx, gx - 1, gy - 22, 4, 4, pal.woodMid);
      // Jagged dark lump of coal (NOT a wrapped present!)
      box(ctx, gx - 8, gy - 6, 16, 13, '#25202b', pal.outline, 2);
      px(ctx, gx - 5, gy - 9, 10, 4, '#393242');
      px(ctx, gx - 4, gy - 4, 5, 4, '#564e63');
      px(ctx, gx + 2, gy, 4, 3, '#17141c');
    } else {
      // Stardust trail
      px(ctx, gx - 2, gy - 13, 4, 4, pal.gold);
      px(ctx, gx - 1, gy - 21, 3, 3, pal.snow);
      // Outlined tumbling ribbon-wrapped gift parcel
      drawGiftParcel16Bit(ctx, gx, gy, 16, pal, {
        wrapCol: g.colorIdx % 2 === 0 ? pal.crimsonBright : pal.pineLight,
        ribbonCol: pal.gold,
        tumbleFrame: Math.floor(time * 7 + (g.colorIdx || 0) + (g.x || 0) * 0.02),
        bow: true,
        halo: true,
        reducedMotion,
      });
    }
  }

  // 6. Burst Particles (Christmas Starlight / Funny Soot Puffs / Snow Puffs)
  const particles = Array.isArray(manualState.particles) ? manualState.particles : [];
  for (const p of particles) {
    let pCol = pal.snow;
    if (p.kind === 'christmas') {
      if (p.colorKey === 'gold') pCol = p.life > 0.25 ? pal.gold : pal.parchment;
      else if (p.colorKey === 'crimson') pCol = pal.crimsonBright;
      else if (p.colorKey === 'pine') pCol = pal.pineLight;
      else pCol = pal.snow;
    } else if (p.kind === 'soot') {
      pCol = p.life > 0.42 ? pal.ink : p.life > 0.2 ? pal.hearthBrickDark : pal.woodMid;
    } else if (p.kind === 'smoke') {
      pCol = p.life > 0.45 ? pal.snow : pal.parchmentShade;
    } else if (p.kind === 'gold') {
      pCol = p.life > 0.3 ? pal.gold : pal.parchment;
    }
    const sz = Math.max(2, i(p.size || 4));
    const ppx = rx + i(p.x);
    const ppy = ry + i(p.y);
    if (p.star) {
      // Crisp 4-point 16-bit Christmas starlight spark
      px(ctx, ppx - sz - 1, ppy - 1, sz * 2 + 2, 4, pal.outline);
      px(ctx, ppx - 1, ppy - sz - 1, 4, sz * 2 + 2, pal.outline);
      px(ctx, ppx - sz, ppy, sz * 2, 2, pCol);
      px(ctx, ppx, ppy - sz, 2, sz * 2, pCol);
      px(ctx, ppx, ppy, 2, 2, pal.parchment);
    } else {
      px(ctx, ppx - 1, ppy - 1, sz + 2, sz + 2, pal.outline);
      px(ctx, ppx, ppy, sz, sz, pCol);
    }
  }

  // 7. Floating Hit / Coal / Miss / +STREAK! Pixel Pop Banners
  const banners = Array.isArray(manualState.banners) ? manualState.banners : [];
  for (const b of banners) {
    ctx.font = 'bold 14px monospace';
    const text = String(b.text || '');
    const tw = Math.ceil(ctx.measureText(text).width) + 16;
    const bx = Math.max(rx + 8, Math.min(rx + rw - tw - 8, rx + i(b.x) - i(tw / 2)));
    const by = ry + i(b.y);
    const isStreak = b.kind === 'streak';
    const isHit = b.kind === 'hit';
    const isCoal = b.kind === 'coal';
    const fill = isCoal ? '#322a3a' : isStreak ? pal.crimson : isHit ? pal.pine : pal.crimson;
    const hi = isCoal ? pal.crimsonBright : isStreak ? pal.gold : isHit ? pal.pineLight : pal.crimsonBright;
    bevelBox(ctx, bx, by, tw, 24, fill, hi, pal.outline, pal.outline, 2);
    drawHudText(
      text,
      bx + i(tw / 2),
      by + 12,
      isCoal ? pal.parchment : isStreak || isHit ? pal.gold : pal.parchment,
      'center'
    );
  }

  // 8. Animated Snow-Gust Streaks & Falling Snow Matching manualState.wind
  const windMag = Math.abs(wind);
  if (windMag > 16) {
    const streakCount = Math.min(18, 6 + Math.floor(windMag / 10));
    const dir = wind >= 0 ? 1 : -1;
    const streakLen = Math.min(46, 12 + Math.floor(windMag * 0.35));
    for (let st = 0; st < streakCount; st++) {
      const speed = (wind * 2.2) + dir * (40 + (st % 4) * 22);
      const sx = rx + ((((st * 97 + Math.floor(time * speed)) % rw) + rw) % rw);
      const sy = ry + 48 + ((st * 43 + Math.floor(time * 24)) % Math.max(40, groundY - ry - 60));
      px(ctx, sx, sy, streakLen, 2, st % 2 === 0 ? pal.snow : pal.coldGlow);
      px(ctx, sx + dir * 4, sy + 2, Math.max(4, streakLen - 10), 1, pal.parchment);
    }
  }
  for (let s = 0; s < 36; s++) {
    const drift = Math.floor(time * (wind * 0.55 + 14 + (s % 3) * 6));
    const sx = rx + ((((s * 59 + drift) % rw) + rw) % rw);
    const sy = ry + ((s * 37 + Math.floor(time * (32 + (s % 4) * 8))) % rh);
    const sz = s % 4 === 0 ? 3 : 2;
    px(ctx, sx, sy, sz, sz, pal.snow);
  }

  // 9. Crisp Pixel Wind Direction Arrow + Bar Pips + Wind-Sock (Top-Left Corner)
  const windTone = windMag > 75 ? pal.crimsonBright : windMag > 35 ? pal.gold : pal.snow;
  const windPrefix = windMag < 18 ? 'WIND CALM' : wind > 0 ? 'WIND →' : '← WIND';
  const windValText = windMag < 18 ? '' : `${Math.round(windMag)}`;
  ctx.font = 'bold 14px monospace';
  const wpW = Math.ceil(ctx.measureText(windPrefix).width);
  const wvW = windValText ? Math.ceil(ctx.measureText(windValText).width) : 0;
  const pipCount = 5;
  const pipW = 5;
  const pipGap = 3;
  const pipsTotalW = pipCount * pipW + (pipCount - 1) * pipGap;
  const litPips = windMag < 18 ? 0 : Math.min(pipCount, Math.max(1, Math.ceil(windMag / 22)));
  const wtw = 10 + wpW + 8 + pipsTotalW + (windValText ? 8 + wvW : 0) + 10;
  bevelBox(ctx, rx + 12, ry + 12, wtw, 28, pal.uiPanel, pal.woodLight, pal.outline, pal.outline, 2);
  drawHudText(windPrefix, rx + 22, ry + 26, windTone, 'left');
  const pipStartX = rx + 22 + wpW + 8;
  for (let pk = 0; pk < pipCount; pk++) {
    const pipH = 8 + pk * 2;
    const pipX = pipStartX + pk * (pipW + pipGap);
    const pipY = ry + 34 - pipH;
    const isLit = pk < litPips;
    const pipCol = !isLit ? '#263142' : pk >= 4 ? pal.crimsonBright : pk >= 2 ? pal.gold : pal.snow;
    px(ctx, pipX - 1, pipY - 1, pipW + 2, pipH + 2, pal.outline);
    px(ctx, pipX, pipY, pipW, pipH, pipCol);
  }
  if (windValText) {
    drawHudText(windValText, pipStartX + pipsTotalW + 8, ry + 26, windTone, 'left');
  }

  // Pixel Wind-Sock Widget directly below wind badge
  const sockBoxX = rx + 12;
  const sockBoxY = ry + 44;
  bevelBox(ctx, sockBoxX, sockBoxY, 84, 38, pal.uiPanel, pal.woodLight, pal.outline, pal.outline, 2);
  const mastX = sockBoxX + 42;
  const mastTopY = sockBoxY + 7;
  // Wooden pole
  px(ctx, mastX - 1, mastTopY, 3, 25, pal.woodLight);
  px(ctx, mastX - 4, sockBoxY + 31, 9, 3, pal.woodDark);
  // 4-segment striped wind-sock billowing with wind direction & strength
  const sockDir = wind >= 0 ? 1 : -1;
  const strength = Math.min(1, windMag / 80);
  for (let seg = 0; seg < 4; seg++) {
    const flutter = reducedMotion
      ? 0
      : Math.round(Math.sin(time * (8 + strength * 10) - seg * 1.1) * (1 + strength * 2));
    const segLen = 7 - Math.floor(seg * 0.5);
    const segH = Math.max(4, 8 - seg);
    let sx, sy;
    if (windMag < 16) {
      // Limp downward droop when calm
      sx = mastX + 3 + (seg === 3 ? flutter : 0);
      sy = mastTopY + 2 + seg * 5;
    } else {
      const droop = Math.round((1 - strength) * seg * 3.5);
      sx = mastX + sockDir * (3 + seg * 7) - (sockDir < 0 ? segLen : 0);
      sy = mastTopY + 2 + droop + flutter;
    }
    const col = seg % 2 === 0 ? pal.crimsonBright : pal.parchment;
    box(ctx, sx, sy, segLen, segH, col, pal.outline, 1);
  }

  // Pulsing GUST! pill when Era 2 smoke gust is active (static under reducedMotion)
  if (era === 2 && smokeGustActive) {
    const gustLabel = 'GUST!';
    ctx.font = 'bold 14px monospace';
    const gtw = Math.ceil(ctx.measureText(gustLabel).width) + 20;
    const gustPulse = !reducedMotion && Math.floor(time * 8) % 2 === 0;
    const gustFill = gustPulse ? pal.crimson : pal.ember;
    const gustHi = gustPulse ? pal.gold : pal.parchment;
    const gustX = sockBoxX + 90;
    const gustY = sockBoxY + 5;
    bevelBox(ctx, gustX, gustY, gtw, 26, gustFill, gustHi, pal.outline, pal.outline, 2);
    drawHudText(gustLabel, gustX + i(gtw / 2), gustY + 13, gustPulse ? '#ffffff' : pal.gold, 'center');
  }

  // Subtle drop prompt in top-center
  const promptText =
    manualState.dropPrompt ||
    (nextDropCoal
      ? 'PRESS [SPACE] OR CLICK TO DROP COAL!'
      : giftsLeft > 0
        ? 'PRESS [SPACE] OR CLICK TO DROP GIFT'
        : 'SACK EMPTY — GLIDING HOME!');
  ctx.font = 'bold 14px monospace';
  const ptw = Math.ceil(ctx.measureText(promptText).width) + 20;
  bevelBox(ctx, rx + i(rw / 2) - i(ptw / 2), ry + 12, ptw, 28, pal.uiPanel, pal.woodLight, pal.outline, pal.outline, 2);
  drawHudText(
    promptText,
    rx + i(rw / 2),
    ry + 26,
    nextDropCoal ? pal.crimsonBright : giftsLeft > 0 ? pal.gold : pal.snow,
    'center'
  );

  // Live BONUS +2 MORALE badge when all unvisited deliverable houses ahead are already hit,
  // bonus morale cap (< 3 drops -> +6 morale) has not yet been reached,
  // and eligible unclaimed non-coal chimneys remain in [sleighX - 40, rx + rw] within the horizon!
  const hasUnhitAhead = houses.some(
    (h) => !h.hit && h.verdict !== 'unread' && rx + i(h.chimneyX + h.chimneyW) >= sleighX - 40
  );
  const dropX0Spare = sleighX - 4;
  const dropY0Spare = sleighY + 12;
  const initVxSpare = Number(manualState.dropInitVx ?? 0);
  const initVySpare = Number(manualState.dropInitVy ?? 95);
  let eligibleAheadCount = 0;
  for (const h of houses) {
    if (h.verdict === 'unread' || h.verdict === 'coal' || h.bonusClaimed) continue;
    const hLeft = rx + i(h.chimneyX);
    const hRight = rx + i(h.chimneyX + h.chimneyW);
    if (hRight < sleighX - 40 || hLeft > rx + rw) continue;
    const hChimY = groundY - i(h.h) - 22 - i(h.chimneyH) + 10;
    const hDy = Math.max(8, hChimY - dropY0Spare);
    const hDt = (-initVySpare + Math.sqrt(Math.max(0, initVySpare * initVySpare + 2 * gravity * hDy))) / Math.max(1, gravity);
    const hImpactX = dropX0Spare + (initVxSpare + wind * 0.35) * hDt;
    const hChimCxAtImpact = rx + i(h.chimneyX) + i(h.chimneyW) * 0.5 - scrollSpeed * hDt;
    const hitHalfW = getChimneyHitHalfWidth(h.chimneyW);
    if (hChimCxAtImpact + hitHalfW >= hImpactX && hChimCxAtImpact <= rx + rw) {
      eligibleAheadCount += 1;
    }
  }
  const bonusDrops = Math.max(0, Math.floor(Number(manualState.bonusDrops) || 0));
  const bonusLeft = Math.min(giftsLeft, Math.max(0, 3 - bonusDrops), eligibleAheadCount);
  if (bonusLeft > 0 && !hasUnhitAhead && !manualState.finished) {
    const spareText = `BONUS +2 MORALE (${bonusLeft} LEFT)`;
    ctx.font = 'bold 14px monospace';
    const stw = Math.ceil(ctx.measureText(spareText).width) + 20;
    const sparePulse = !reducedMotion && Math.floor(time * 5) % 2 === 0;
    const spareX = rx + i(rw / 2) - i(stw / 2);
    const spareY = ry + 44;
    bevelBox(ctx, spareX, spareY, stw, 26, pal.pine, sparePulse ? pal.parchment : pal.gold, pal.outline, pal.outline, 2);
    drawHudText(spareText, spareX + i(stw / 2), spareY + 13, pal.gold, 'center');
  }

  // Era flight rule badge (Top-Right Corner) — bold 14px monospace
  const eraRuleLabels = {
    1: 'ERA 1 · CALM HEARTH',
    2: smokeGustActive ? 'ERA 2 · SMOKE GUST!' : 'ERA 2 · SMOKE GUSTS',
    3: 'ERA 3 · TALL ROOFS',
    4: spottedActive ? 'ERA 4 · SPOTTED!' : 'ERA 4 · SPOTLIGHTS',
  };
  const eraText = eraRuleLabels[era] || 'ERA 1 · CALM HEARTH';
  ctx.font = 'bold 14px monospace';
  const etw = Math.ceil(ctx.measureText(eraText).width) + 20;
  const eraBadgeFill = spottedFlash ? pal.crimson : smokeGustActive ? pal.coldBlue : pal.uiPanel;
  const eraBadgeHi = spottedActive ? pal.gold : smokeGustActive ? pal.snow : pal.woodLight;
  bevelBox(ctx, rx + rw - etw - 12, ry + 12, etw, 28, eraBadgeFill, eraBadgeHi, pal.outline, pal.outline, 2);
  drawHudText(
    eraText,
    rx + rw - 22,
    ry + 26,
    spottedActive ? pal.gold : smokeGustActive ? pal.snow : era === 4 ? pal.gold : pal.parchment,
    'right'
  );

  // Live Combo Multiplier Badge (Top-Right, directly under Era Badge when streak >= 2)
  const streak = Math.max(0, Math.floor(Number(manualState.streak ?? 0)));
  if (streak >= 2) {
    const streakText = streak >= 4 ? `STREAK x${streak}!` : `STREAK x${streak}`;
    ctx.font = 'bold 14px monospace';
    const sbw = Math.ceil(ctx.measureText(streakText).width) + 20;
    const isHot = streak >= 4;
    const streakPulse = !reducedMotion && isHot && Math.floor(time * 8) % 2 === 0;
    const streakBob = !reducedMotion && isHot ? Math.round(Math.sin(time * 10) * 1) : 0;
    const sbX = rx + rw - sbw - 12;
    const sbY = ry + 44 + streakBob;
    const sbFill = isHot ? (streakPulse ? pal.crimsonBright : pal.crimson) : pal.crimson;
    const sbHi = streakPulse ? pal.parchment : pal.gold;
    bevelBox(ctx, sbX, sbY, sbw, 28, sbFill, sbHi, pal.outline, pal.outline, 2);
    drawHudText(streakText, sbX + i(sbw / 2), sbY + 14, streakPulse ? '#ffffff' : pal.gold, 'center');
  }

  // Brief pale-gold border flash when Era 4 searchlight spots a drop
  if (spottedFlash) {
    ctx.save();
    ctx.strokeStyle = pal.gold;
    ctx.lineWidth = 6;
    ctx.globalAlpha = 0.55;
    ctx.strokeRect(rx + 3, ry + 3, rw - 6, rh - 6);
    ctx.restore();
  }

  ctx.restore();
}

/* ============================================================================
 * 7. WINTER CHRONICLE VIGNETTE — 16-Bit Storybook Almanac Illustration (Dec 26)
 * ========================================================================== */

/**
 * Draws a charming 16-bit storybook illustration at the top of the Dec 26 Winter Chronicle
 * reflecting the exact year's outcome:
 *   - Warm Gold (0.75 <= G <= 1.25): glowing village, lit hearth & happy winter gathering
 *   - Cold Frost (G < 0.75): frosted twilight cottage, icicles & fading chimney spark
 *   - Overheated (G > 1.25): teetering mountain of overstuffed toys & ember-flushed sky
 */
export function drawChronicleVignette(ctx, rect, palOrKey, debrief = {}, state = {}, time = 0) {
  const pal = getPalette(palOrKey);
  const rx = i(rect?.x ?? 0);
  const ry = i(rect?.y ?? 0);
  const rw = i(rect?.w ?? ctx.canvas.width);
  const rh = i(rect?.h ?? ctx.canvas.height);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  if (state?.era) recordKnownEra(state.era);
  const G = Number(debrief?.G ?? 1.0);
  const outcome = G < 0.75 ? 'cold' : G > 1.25 ? 'hot' : 'warm';
  const groundY = ry + i(rh * 0.74);

  // 1. Storybook Sky Backdrop (16-bit rooftop_skyline plate or stepped bands fallback)
  const skyTop = outcome === 'hot' ? pal.hearthBrickDark : pal.skyDeep;
  const skyMid = outcome === 'hot' ? pal.hearthBrick : outcome === 'cold' ? pal.skyDeep : pal.coldBlue;
  const skyLow = outcome === 'hot' ? pal.ember : outcome === 'cold' ? pal.coldBlue : pal.skyMid;

  box(ctx, rx, ry, rw, rh, skyTop, pal.outline, 2);
  const skylineImg = getAsset('rooftop_skyline');
  if (skylineImg) {
    drawCoverImage(ctx, skylineImg, rx + 2, ry + 2, rw - 4, rh - 4, 0.55);
    // Subtle outcome-reactive atmospheric veil so Warm / Cold / Overheated read in 1 second
    ctx.fillStyle =
      outcome === 'hot'
        ? 'rgba(186, 56, 32, 0.28)'
        : outcome === 'cold'
          ? 'rgba(30, 74, 138, 0.32)'
          : 'rgba(255, 198, 92, 0.08)';
    ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);
  } else {
    px(ctx, rx + 2, ry + i(rh * 0.36), rw - 4, i(rh * 0.24), skyMid);
    px(ctx, rx + 2, ry + i(rh * 0.58), rw - 4, i(rh * 0.18), skyLow);

    // Stars & crescent moon
    for (let st = 0; st < 20; st++) {
      const sx = rx + 12 + ((st * 53) % Math.max(16, rw - 24));
      const sy = ry + 10 + ((st * 23) % Math.max(12, i(rh * 0.42)));
      const tw = Math.floor(time * 2.5 + st) % 3 === 0;
      px(ctx, sx, sy, tw ? 3 : 2, tw ? 3 : 2, outcome === 'warm' && tw ? pal.gold : pal.snow);
    }
    // Proper Round 16-Bit Shaded Crescent Moon with soft stepped halo
    const moonX = rx + rw - 38;
    const moonY = ry + 26;
    drawCrescentMoon16Bit(
      ctx,
      moonX,
      moonY,
      12,
      outcome === 'cold' ? pal.snow : pal.gold,
      pal.parchment,
      outcome === 'hot' ? pal.ember : pal.coldGlow,
      skyTop
    );

    // Smooth Multi-Peak Jagged Alpine Horizon Silhouette
    drawJaggedAlpineRange(ctx, rx + 2, rw - 4, groundY - 2, (Number(state?.year) || 1) * 47, pal, 0.52);
  }

  // Curved Foreground Snowdrifts (or cohesive dark-indigo/snowy edge over rooftop_skyline.png)
  if (skylineImg) {
    drawSkylineGroundEdge(ctx, rx, rw, groundY, ry + rh, (Number(state?.year) || 1) * 31);
  } else {
    drawCurvedSnowdrifts(ctx, rx, rw, groundY, ry + rh, (Number(state?.year) || 1) * 31, pal);
  }

  // Varied Framing Pines (distinct heights & shapes)
  drawVariedPineTree(ctx, rx + 20, groundY + 5, 34, 11, 0, pal);
  drawVariedPineTree(ctx, rx + 42, groundY + 6, 24, 9, 2, pal);
  drawVariedPineTree(ctx, rx + rw - 44, groundY + 6, 26, 9, 1, pal);
  drawVariedPineTree(ctx, rx + rw - 22, groundY + 5, 36, 12, 0, pal);

  const cx = rx + i(rw * 0.5);

  if (outcome === 'warm') {
    // WARM GOLD: Glowing 3-cottage village + festive hearth pine & happy hearth glow!
    const cottages = [
      { x: cx - 140, w: 66, h: 40 },
      { x: cx + 74, w: 68, h: 42 },
    ];
    for (const c of cottages) {
      const cy = groundY - c.h;
      drawSmokePlume(ctx, c.x + c.w - 14, cy - 12, pal, time, c.x);
      box(ctx, c.x + c.w - 18, cy - 12, 8, 14, pal.hearthBrick, pal.outline, 2);
      bevelBox(ctx, c.x, cy, c.w, c.h, pal.woodMid, pal.woodLight, pal.woodDark, pal.outline, 2);
      box(ctx, c.x - 5, cy - 8, c.w + 10, 10, pal.crimson, pal.outline, 2);
      px(ctx, c.x - 3, cy - 6, c.w + 6, 4, pal.snow);
      // Warm golden windows
      box(ctx, c.x + 10, cy + 12, 16, 14, pal.gold, pal.outline, 2);
      px(ctx, c.x + 17, cy + 12, 2, 14, pal.outline);
      px(ctx, c.x + 10, cy + 18, 16, 2, pal.outline);
      box(ctx, c.x + c.w - 24, cy + 16, 12, 22, pal.woodDark, pal.outline, 2);
      // Warm snow glow
      ctx.globalAlpha = 0.24;
      px(ctx, c.x + 4, groundY + 2, c.w - 8, 8, pal.gold);
      ctx.globalAlpha = 1;
    }

    // Central village hearth & decorated festive pine
    drawPineTree(ctx, cx, groundY - 2, 3, pal, true);
    // Twinkling golden ornaments on central tree
    const lit = Math.floor(time * 3) % 2 === 0;
    px(ctx, cx - 8, groundY - 16, 4, 4, lit ? pal.gold : pal.crimsonBright);
    px(ctx, cx + 5, groundY - 20, 4, 4, lit ? pal.crimsonBright : pal.gold);
    px(ctx, cx - 2, groundY - 28, 4, 4, pal.gold);
    px(ctx, cx - 2, groundY - 40, 4, 4, pal.gold);

    // Warm stone hearth & crackling flame in front of tree
    box(ctx, cx - 18, groundY + 4, 36, 14, pal.hearthBrick, pal.outline, 2);
    drawPixelFlame(ctx, cx, groundY + 12, 3, pal, time, 'warm');

    // Happy tiny villager silhouettes beside hearth
    for (const dx of [-34, 34]) {
      const vx = cx + dx;
      const vy = groundY + 6 + Math.round(Math.sin(time * 5 + dx) * 1);
      box(ctx, vx - 4, vy - 2, 8, 10, dx < 0 ? pal.crimson : pal.pine, pal.outline, 1);
      box(ctx, vx - 3, vy - 8, 6, 6, pal.skin, pal.outline, 1);
    }
  } else if (outcome === 'cold') {
    // COLD FROST: Lone frosted twilight cottage, icicles & tiny fading spark
    const cw = 112;
    const ch = 54;
    const cotX = cx - i(cw * 0.5);
    const cotY = groundY - ch;

    box(ctx, cotX + cw - 24, cotY - 16, 12, 18, pal.hearthBrickDark, pal.outline, 2);
    // Tiny lone fading blue-gold spark from chimney
    const sp = (time * 0.8) % 1;
    px(ctx, cotX + cw - 19, cotY - 20 - i(sp * 14), 3, 3, sp < 0.5 ? pal.gold : pal.coldGlow);

    bevelBox(ctx, cotX, cotY, cw, ch, pal.woodDark, pal.uiPanel, pal.outline, pal.outline, 2);
    box(ctx, cotX - 8, cotY - 10, cw + 16, 12, pal.coldBlue, pal.outline, 2);
    px(ctx, cotX - 6, cotY - 8, cw + 12, 5, pal.snow);

    // Icicles hanging from roof eaves
    for (let ix = cotX - 2; ix < cotX + cw; ix += 14) {
      const ih = 5 + ((ix * 3) % 6);
      px(ctx, ix, cotY + 2, 3, ih, pal.coldGlow);
      px(ctx, ix + 1, cotY + 2, 1, ih - 2, pal.parchment);
    }

    // Dim frosty windows (only one tiny candle flicker in the right pane)
    box(ctx, cotX + 16, cotY + 18, 20, 18, pal.skyDeep, pal.outline, 2);
    box(ctx, cotX + cw - 36, cotY + 18, 20, 18, pal.coldBlue, pal.outline, 2);
    px(ctx, cotX + cw - 28, cotY + 28, 4, 5, Math.floor(time * 5) % 2 === 0 ? pal.ember : pal.gold);

    // Blowing snow streaks across the cold twilight
    for (let s = 0; s < 14; s++) {
      const sx = rx + ((((s * 61) - Math.floor(time * 65)) % rw) + rw) % rw;
      const sy = ry + 14 + ((s * 29) % Math.max(20, rh - 24));
      px(ctx, sx, sy, 14, 2, pal.snow);
    }
  } else {
    // OVERHEATED: Cottage buried beneath a teetering mountain of wrapped toys!
    const cw = 96;
    const ch = 46;
    const cotX = cx - 96;
    const cotY = groundY - ch;

    box(ctx, cotX + 14, cotY - 16, 12, 18, pal.hearthBrick, pal.outline, 2);
    drawPixelFlame(ctx, cotX + 20, cotY - 14, 2, pal, time, 'hot');
    bevelBox(ctx, cotX, cotY, cw, ch, pal.woodMid, pal.woodLight, pal.woodDark, pal.outline, 2);
    box(ctx, cotX - 6, cotY - 8, cw + 12, 10, pal.crimson, pal.outline, 2);
    px(ctx, cotX - 4, cotY - 6, cw + 8, 4, pal.snow);
    box(ctx, cotX + 14, cotY + 14, 18, 16, pal.crimsonBright, pal.outline, 2);
    box(ctx, cotX + 52, cotY + 14, 18, 16, pal.ember, pal.outline, 2);

    // Teetering mountain of presents piling higher than the roof!
    const wobble = Math.round(Math.sin(time * 4.2) * 2);
    const pile = [
      { dx: 18, dy: 0, w: 32, h: 24, col: pal.crimson },
      { dx: 48, dy: 0, w: 34, h: 22, col: pal.pine },
      { dx: 80, dy: 0, w: 28, h: 20, col: pal.ember },
      { dx: 28, dy: -22, w: 30, h: 22, col: pal.pineLight },
      { dx: 56, dy: -20, w: 28, h: 22, col: pal.crimsonBright },
      { dx: 40 + wobble, dy: -42, w: 28, h: 20, col: pal.crimson },
      { dx: 48 + wobble * 2, dy: -60, w: 22, h: 18, col: pal.pine },
      { dx: 52 + wobble * 2, dy: -74, w: 16, h: 14, col: pal.gold },
    ];
    for (const p of pile) {
      const gx = cx + p.dx - 14;
      const gy = groundY - p.h + p.dy;
      box(ctx, gx, gy, p.w, p.h, p.col, pal.outline, 2);
      px(ctx, gx + i(p.w * 0.5) - 1, gy + 2, 3, p.h - 4, pal.gold);
      px(ctx, gx + 2, gy + i(p.h * 0.5) - 1, p.w - 4, 3, pal.gold);
    }
  }

  // Gentle falling snow overlay
  for (let s = 0; s < 16; s++) {
    const sx = rx + ((s * 43 + Math.floor(time * 16)) % Math.max(10, rw));
    const sy = ry + ((s * 29 + Math.floor(time * 22)) % Math.max(10, rh));
    px(ctx, sx, sy, 2, 2, pal.parchment);
  }

  // Ornamental 16-bit storybook almanac border & corner gold pips
  px(ctx, rx, ry, rw, 2, pal.outline);
  px(ctx, rx, ry + rh - 2, rw, 2, pal.outline);
  px(ctx, rx, ry, 2, rh, pal.outline);
  px(ctx, rx + rw - 2, ry, 2, rh, pal.outline);
  for (const [cx0, cy0] of [[rx + 4, ry + 4], [rx + rw - 10, ry + 4], [rx + 4, ry + rh - 10], [rx + rw - 10, ry + rh - 10]]) {
    box(ctx, cx0, cy0, 6, 6, pal.gold, pal.outline, 1);
  }

  ctx.restore();
}

/* ============================================================================
 * 8. WORLD MAP — 16-Bit Carmen Sandiego Global Expansion Map (Ready for Era 3)
 * ========================================================================== */

const DEFAULT_WORLD_REGIONS = [
  { id: 'nordic', name: 'Nordic Hearth', x: 0.52, y: 0.24, belief: 64, mallPressure: 10 },
  { id: 'alpine', name: 'Alpine Valley', x: 0.56, y: 0.44, belief: 60, mallPressure: 14 },
  { id: 'newyork', name: 'New York Skyline', x: 0.24, y: 0.36, belief: 58, mallPressure: 24 },
  { id: 'rio', name: 'Rio Summer Beach', x: 0.33, y: 0.72, belief: 63, mallPressure: 15 },
  { id: 'tokyo', name: 'Tokyo Lights', x: 0.83, y: 0.40, belief: 59, mallPressure: 20 },
];

/**
 * Draws a crisp 16-bit Carmen Sandiego pixel world map:
 * - Deep winter ocean with stepped lat/lon gridlines & compass rose
 * - Stylized pixel continents & Arctic ice cap with glowing North Pole hub
 * - Animated dashed golden sleigh-route arc & sparkles to focused region
 * - Era 4 pulsing Mall Pressure heat rings (>= 40) & warm gold focus halo
 */
export function drawWorldMap(ctx, rect, palOrKey, regions = null, selectedId = null, time = 0, opts = null) {
  const pal = getPalette(palOrKey);
  const rx = i(rect?.x ?? 0);
  const ry = i(rect?.y ?? 0);
  const rw = i(rect?.w ?? ctx.canvas.width);
  const rh = i(rect?.h ?? ctx.canvas.height);
  const focusRegionId = selectedId != null ? selectedId : (opts?.focusRegionId ?? null);
  const reducedMotion = isReducedMotionActive(opts?.reducedMotion);
  const era = opts?.era != null
    ? Math.max(1, Math.min(4, Math.round(Number(opts.era) || 1)))
    : lastKnownEra;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  // 1. Lush 16-Bit World Map Plate (or procedural winter ocean & continents fallback)
  bevelBox(ctx, rx, ry, rw, rh, pal.skyDeep, pal.coldBlue, pal.outline, pal.outline, 2);
  const worldMapImg = getAsset('world_map');
  if (worldMapImg) {
    ctx.imageSmoothingEnabled = false;
    drawCoverImage(ctx, worldMapImg, rx + 2, ry + 2, rw - 4, rh - 4, 0.5);
  } else {
    for (let gx = rx + 32; gx < rx + rw - 8; gx += 48) {
      for (let gy = ry + 8; gy < ry + rh - 8; gy += 8) {
        px(ctx, gx, gy, 1, 3, pal.coldBlue);
      }
    }
    for (let gy = ry + 28; gy < ry + rh - 8; gy += 42) {
      for (let gx = rx + 8; gx < rx + rw - 8; gx += 8) {
        px(ctx, gx, gy, 3, 1, pal.coldBlue);
      }
    }

    // 2. Stylized 16-Bit Pixel Continents (normalized bounding blocks with 2px outline)
    const drawLand = (nx, ny, nw, nh, fill = pal.pine, snowTop = false) => {
      const lx = rx + i(rw * nx);
      const ly = ry + i(rh * ny);
      const lw = Math.max(8, i(rw * nw));
      const lh = Math.max(8, i(rh * nh));
      box(ctx, lx, ly, lw, lh, fill, pal.outline, 2);
      px(ctx, lx + 2, ly + 2, lw - 4, Math.max(2, i(lh * 0.25)), snowTop ? pal.snow : pal.pineLight);
    };

    // Arctic Polar Ice Cap (top)
    drawLand(0.18, 0.04, 0.64, 0.10, pal.snow, true);
    drawLand(0.34, 0.12, 0.32, 0.05, pal.coldGlow, true);

    // North America (aligns cleanly with New York Skyline at 0.24, 0.36)
    drawLand(0.07, 0.22, 0.24, 0.22, pal.pine, true);
    drawLand(0.13, 0.42, 0.15, 0.11, pal.pineLight, false);
    drawLand(0.20, 0.51, 0.07, 0.07, pal.parchmentShade, false);

    // South America (aligns cleanly with Rio Summer Beach at 0.33, 0.72)
    drawLand(0.25, 0.58, 0.14, 0.16, pal.pineLight, false);
    drawLand(0.27, 0.70, 0.10, 0.18, pal.pine, false);

    // Northern & Central Europe (aligns Nordic Hearth 0.52, 0.24 & Alpine Valley 0.56, 0.44)
    drawLand(0.46, 0.20, 0.14, 0.13, pal.pine, true);
    drawLand(0.46, 0.32, 0.16, 0.16, pal.pineLight, true);

    // Africa (cleanly south of Alpine Valley)
    drawLand(0.47, 0.51, 0.15, 0.15, pal.parchmentShade, false);
    drawLand(0.51, 0.64, 0.10, 0.16, pal.woodLight, false);

    // Eurasia / East Asia + Japan Archipelago (aligns cleanly with Tokyo Lights at 0.83, 0.40)
    drawLand(0.61, 0.21, 0.22, 0.22, pal.pine, true);
    drawLand(0.64, 0.41, 0.16, 0.13, pal.pineLight, false);
    drawLand(0.80, 0.34, 0.07, 0.13, pal.pineLight, true);

    // Oceania / Australia
    drawLand(0.75, 0.68, 0.14, 0.14, pal.woodLight, false);
  }

  // 3. Glowing North Pole Hub (Top-Center)
  const hubX = rx + i(rw * 0.5);
  const hubY = ry + i(rh * 0.11);

  // 4. Sleigh Flight Arcs, Mall Pressure Heat Rings & Pulsing Country Pins
  const list = Array.isArray(regions) && regions.length > 0 ? regions : DEFAULT_WORLD_REGIONS;
  const resolvedPins = list.map((reg, idx) => {
    const pxPos = reg.x <= 1 ? rx + i(rw * reg.x) : rx + i(reg.x);
    const pyPos = reg.y <= 1 ? ry + i(rh * reg.y) : ry + i(reg.y);
    return { ...reg, px: pxPos, py: pyPos, idx };
  });

  // Helper: evaluate quadratic Bezier curve from North Pole Hub to a pin
  const getArcPoint = (ctrlX, ctrlY, endX, endY, t) => {
    const u = 1 - t;
    return {
      x: u * u * hubX + 2 * u * t * ctrlX + t * t * endX,
      y: u * u * hubY + 2 * u * t * ctrlY + t * t * endY,
    };
  };

  // Draw subtle dotted arcs for non-focused regions first
  let selectedPin = null;
  for (const pin of resolvedPins) {
    const isSel = focusRegionId != null && pin.id === focusRegionId;
    if (isSel) {
      selectedPin = pin;
      continue;
    }
    const steps = 14;
    const march = reducedMotion ? 0 : Math.floor(time * 6) % 3;
    for (let s = 1; s < steps; s++) {
      if ((s + march) % 2 !== 0) continue;
      const t = s / steps;
      const ax = hubX + (pin.px - hubX) * t;
      const arcLift = Math.sin(t * Math.PI) * Math.min(34, rh * 0.12);
      const ay = hubY + (pin.py - hubY) * t - arcLift;
      px(ctx, ax - 1, ay - 1, 4, 4, pal.outline);
      px(ctx, ax, ay, 2, 2, pal.parchment);
    }
  }

  // Draw crisp animated dashed golden sleigh-route arc to the focused region pin
  if (selectedPin) {
    const dx = selectedPin.px - hubX;
    const ctrlX = (hubX + selectedPin.px) * 0.5 + (Math.abs(dx) < rw * 0.12 ? (dx >= 0 ? rw * 0.08 : -rw * 0.08) : dx * 0.10);
    const ctrlY = Math.max(ry + 6, Math.min(hubY, selectedPin.py) - Math.min(48, Math.max(20, rh * 0.13)));
    const dashOffset = reducedMotion ? 0 : -(time * 28);

    if (typeof ctx.quadraticCurveTo === 'function' && typeof ctx.stroke === 'function') {
      ctx.save();
      ctx.lineCap = 'butt';
      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([8, 6]);
      if ('lineDashOffset' in ctx) ctx.lineDashOffset = dashOffset;

      // Dark espresso backing for crisp contrast over snow & ocean
      ctx.beginPath();
      ctx.moveTo(hubX, hubY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, selectedPin.px, selectedPin.py);
      ctx.strokeStyle = pal.outline;
      ctx.lineWidth = 5;
      ctx.stroke();

      // Golden dashed sleigh-route arc
      ctx.beginPath();
      ctx.moveTo(hubX, hubY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, selectedPin.px, selectedPin.py);
      ctx.strokeStyle = pal.gold;
      ctx.lineWidth = 3;
      ctx.stroke();

      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
      ctx.restore();
    } else {
      // Minimal canvas mock fallback using crisp integer dashes
      const steps = 22;
      const march = reducedMotion ? 0 : Math.floor(time * 8) % 3;
      for (let s = 1; s < steps; s++) {
        if ((s + march) % 3 === 0) continue;
        const pt = getArcPoint(ctrlX, ctrlY, selectedPin.px, selectedPin.py, s / steps);
        px(ctx, pt.x - 2, pt.y - 2, 5, 5, pal.outline);
        px(ctx, pt.x - 1, pt.y - 1, 3, 3, pal.gold);
      }
    }

    // Subtle moving sparkle dots gliding along the focused sleigh-route arc
    if (!reducedMotion) {
      const sparkleCount = 3;
      for (let k = 0; k < sparkleCount; k++) {
        const spT = 0.08 + ((time * 0.36 + k / sparkleCount) % 1) * 0.84;
        const pt = getArcPoint(ctrlX, ctrlY, selectedPin.px, selectedPin.py, spT);
        const sx = i(pt.x);
        const sy = i(pt.y);
        const glint = Math.sin(time * 10 + k * 2.1) > 0;
        px(ctx, sx - 2, sy - 2, 5, 5, pal.outline);
        px(ctx, sx - 1, sy - 1, 3, 3, glint ? pal.parchment : pal.gold);
        if (glint) {
          px(ctx, sx, sy - 4, 1, 9, pal.gold);
          px(ctx, sx - 4, sy, 9, 1, pal.gold);
          px(ctx, sx, sy, 1, 1, pal.parchment);
        }
      }
    }
  }

  // North Pole Beacon Star
  const hubPulse = reducedMotion ? true : Math.floor(time * 4) % 2 === 0;
  box(ctx, hubX - 7, hubY - 7, 14, 14, pal.crimson, pal.outline, 2);
  px(ctx, hubX - 3, hubY - 3, 6, 6, hubPulse ? pal.gold : pal.parchment);
  px(ctx, hubX - 1, hubY - 11, 2, 4, pal.gold);
  px(ctx, hubX - 1, hubY + 7, 2, 4, pal.gold);
  px(ctx, hubX - 11, hubY - 1, 4, 2, pal.gold);
  px(ctx, hubX + 7, hubY - 1, 4, 2, pal.gold);

  // Subtle pulsing Mall Pressure heat rings (Era 4 only, mallPressure >= 40)
  if (era >= 4) {
    for (const pin of resolvedPins) {
      const mall = Number(pin.mallPressure ?? 0);
      if (mall < 40) continue;
      const pressureRatio = Math.max(0, Math.min(1, (mall - 40) / 60));
      const ringCount = 2;
      for (let rIdx = 0; rIdx < ringCount; rIdx++) {
        const phase = reducedMotion ? (rIdx === 0 ? 0.35 : 0.72) : (time * (0.75 + pressureRatio * 0.45) + rIdx * 0.5 + pin.idx * 0.23) % 1;
        const radius = i(11 + phase * (13 + pressureRatio * 10));
        const alpha = reducedMotion
          ? (rIdx === 0 ? 0.42 : 0.24)
          : Math.max(0.08, (1 - phase) * (0.42 + pressureRatio * 0.24));
        const ringCol = mall >= 70 ? pal.crimsonBright : (rIdx === 0 ? pal.crimsonBright : pal.ember);

        ctx.save();
        ctx.globalAlpha = alpha;
        if (typeof ctx.arc === 'function' && typeof ctx.stroke === 'function') {
          ctx.beginPath();
          ctx.arc(pin.px, pin.py, radius, 0, Math.PI * 2);
          ctx.strokeStyle = ringCol;
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          px(ctx, pin.px - radius, pin.py - radius, radius * 2, 2, ringCol);
          px(ctx, pin.px - radius, pin.py + radius - 2, radius * 2, 2, ringCol);
          px(ctx, pin.px - radius, pin.py - radius, 2, radius * 2, ringCol);
          px(ctx, pin.px + radius - 2, pin.py - radius, 2, radius * 2, ringCol);
        }
        ctx.restore();
      }
    }
  }

  // Warm gold halo around the active focused region pin
  if (selectedPin) {
    const haloPulse = reducedMotion ? 0 : Math.sin(time * 3.8) * 2;
    const outerR = i(16 + haloPulse);
    const innerR = 12;
    ctx.save();
    if (typeof ctx.arc === 'function' && typeof ctx.stroke === 'function') {
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(selectedPin.px, selectedPin.py, outerR + 3, 0, Math.PI * 2);
      ctx.fillStyle = pal.gold;
      ctx.fill();

      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(selectedPin.px, selectedPin.py, outerR, 0, Math.PI * 2);
      ctx.strokeStyle = pal.gold;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(selectedPin.px, selectedPin.py, innerR, 0, Math.PI * 2);
      ctx.strokeStyle = pal.parchment;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.globalAlpha = 0.28;
      px(ctx, selectedPin.px - outerR, selectedPin.py - outerR, outerR * 2, outerR * 2, pal.gold);
      ctx.globalAlpha = 0.85;
      px(ctx, selectedPin.px - outerR, selectedPin.py - outerR, outerR * 2, 2, pal.gold);
      px(ctx, selectedPin.px - outerR, selectedPin.py + outerR - 2, outerR * 2, 2, pal.gold);
      px(ctx, selectedPin.px - outerR, selectedPin.py - outerR, 2, outerR * 2, pal.gold);
      px(ctx, selectedPin.px + outerR - 2, selectedPin.py - outerR, 2, outerR * 2, pal.gold);
    }
    ctx.restore();
  }

  // Country Pins colored by Belief / Mall Pressure
  for (const pin of resolvedPins) {
    const belief = Number(pin.belief ?? 55);
    const mall = Number(pin.mallPressure ?? 0);
    const isSel = selectedPin != null && pin.id === selectedPin.id;

    let pinCol = pal.gold;
    if (mall >= 60 || belief > 75) pinCol = pal.crimsonBright;
    else if (belief < 35) pinCol = pal.skyMid;
    else if (belief >= 45 && belief <= 70) pinCol = pal.gold;

    const pulse = reducedMotion ? false : (Math.floor(time * 4 + pin.idx) % 2 === 0);
    if (isSel || pulse) {
      const r = isSel ? 11 : 8;
      px(ctx, pin.px - r, pin.py - r, r * 2, 2, isSel ? pal.gold : pinCol);
      px(ctx, pin.px - r, pin.py + r - 2, r * 2, 2, isSel ? pal.gold : pinCol);
      px(ctx, pin.px - r, pin.py - r, 2, r * 2, isSel ? pal.gold : pinCol);
      px(ctx, pin.px + r - 2, pin.py - r, 2, r * 2, isSel ? pal.gold : pinCol);
    }

    box(ctx, pin.px - 5, pin.py - 5, 10, 10, pinCol, pal.outline, 2);
    px(ctx, pin.px - 1, pin.py - 1, 2, 2, pal.parchment);
  }

  // Selected Region Plaque
  if (selectedPin) {
    const label = `${String(selectedPin.name || selectedPin.id).toUpperCase()} · ${Math.round(selectedPin.belief ?? 55)}%`;
    ctx.font = 'bold 14px monospace';
    const tw = Math.ceil(ctx.measureText(label).width) + 16;
    const bx = Math.max(rx + 8, Math.min(rx + rw - tw - 8, selectedPin.px - i(tw * 0.5)));
    const by = Math.max(ry + 8, selectedPin.py - 32);
    bevelBox(ctx, bx, by, tw, 24, pal.uiPanel, pal.woodLight, pal.outline, pal.outline, 2);
    ctx.fillStyle = pal.gold;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + i(tw * 0.5), by + 12);
  }

  // 5. Crisp Pixel Compass Rose (Bottom-Left)
  const compX = rx + 24;
  const compY = ry + rh - 24;
  box(ctx, compX - 12, compY - 12, 24, 24, pal.uiPanel, pal.outline, 2);
  px(ctx, compX - 1, compY - 8, 2, 16, pal.gold);
  px(ctx, compX - 8, compY - 1, 16, 2, pal.parchment);
  px(ctx, compX - 2, compY - 8, 4, 3, pal.crimsonBright);

  ctx.restore();
}

/* ============================================================================
 * 9. HAND-CRAFTED 16-BIT PIXEL TOY SILHOUETTES (Toybench Minigame & Craft UI)
 * ========================================================================== */

const TOY_SILHOUETTES = {
  train: [
    '.........ooo..',
    '........oWWo..',
    '.ooooo...oo...',
    '.oRRRo..oooo..',
    '.oRGRooooPPo..',
    '.oRRRoPPPPPPo.',
    '.oRRRoPPPPPGoo',
    '.ooooooooooooo',
    '..oGoo...oGoo.',
    '..oooo...oooo.',
  ],
  bear: [
    '..ooo....ooo..',
    '.oMMMo..oMMMo.',
    '.oMLLooooLLMo.',
    '..oMMMMMMMMo..',
    '..oMoMLLMooMo.',
    '...oMLLLLMo...',
    '..ooMMooMMoo..',
    '.oMMoRRRRoMMo.',
    '.oMoMLLLLMoMo.',
    '..ooMMMMMMoo..',
    '...oMMooMMo...',
    '...ooo..ooo...',
  ],
  robot: [
    '......oo......',
    '......oGo.....',
    '....oooooo....',
    '...oBBBBBBoo..',
    '...oBoGBGoBo..',
    '....oooooo....',
    '..ooBBBBBBoo..',
    '.oBoBCCCBBBoBo',
    '.oBoBGCCGBBoBo',
    '..ooBBBBBBoo..',
    '....oBooBo....',
    '...ooo..ooo...',
  ],
  globe: [
    '....oooooo....',
    '..ooCCCCWWoo..',
    '.oCCWWPPCCCCo.',
    '.oCCWPPPPWCCo.',
    '.oCWWPPPPCCCo.',
    '.oCCWPRRPWCCo.',
    '.oWWWWWWWWWWo.',
    '..oooooooooo..',
    '..oMMMMMMMMo..',
    '.oMMGGGGGGMMo.',
    '.oooooooooooo.',
  ],
  sled: [
    '..........oo..',
    '.........oGGo.',
    '..ooooooooGo..',
    '.oRRRRRRRRRo..',
    '.oMLMLMLMLMo..',
    '.oooooooooo...',
    '...oMo..oMo.oo',
    '..oMooooMoooGo',
    '.oGGGGGGGGGGoo',
    '.oooooooooooo.',
  ],
};

const STAR_STAMP_GRID = [
  '..o..',
  '.oGo.',
  'oGGGo',
  '.oGo.',
  '..o..',
];

/**
 * Draws one of 5 unmistakable 16-bit pixel toys ('train', 'bear', 'robot', 'globe', 'sled')
 * centered on (x, y) with crisp espresso outlines and an optional golden star stamp.
 */
export function drawToySilhouette(ctx, x, y, type = 'train', palOrKey = null, stamped = false) {
  const pal = getPalette(palOrKey);
  const key = TOY_SILHOUETTES[type] ? type : 'train';
  const grid = TOY_SILHOUETTES[key];
  const scale = 3;
  const gw = grid[0].length * scale;
  const gh = grid.length * scale;
  const sx = i(x - gw * 0.5);
  const sy = i(y - gh * 0.5);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  const colorMap = {
    o: pal.outline,
    R: pal.crimsonBright,
    P: pal.pine,
    G: pal.gold,
    W: pal.snow,
    M: pal.woodMid,
    L: pal.woodLight,
    B: pal.skyMid,
    C: pal.coldGlow,
  };

  drawPixelGrid(ctx, sx, sy, scale, grid, colorMap);

  if (stamped) {
    drawPixelGrid(ctx, sx + gw - 12, sy - 4, 3, STAR_STAMP_GRID, {
      o: pal.outline,
      G: pal.gold,
    });
  }

  ctx.restore();
}

/* ============================================================================
 * 10. YEAR-12 DYNASTY KEEPSAKE POSTCARD (640x360 16-Bit SNES PNG Export)
 * ========================================================================== */

const TOY_TIER_LABELS = {
  1: 'Tier 1 · Hand-Carved',
  2: 'Tier 2 · Clockwork',
  3: 'Tier 3 · Heirloom Starlight',
};

/**
 * Renders a crisp 640x360 16-bit SNES holiday keepsake postcard ready for 1-click PNG export:
 * - Snowy North Pole hearth border, stepped winter sky & aurora header
 * - Santa lineage crest with 4-generation stars & pixel Santa portrait
 * - Dynasty Legacy Title & wrapped epitaph
 * - Final Belief, Toy Tier, Regions visited, and Seed #...
 * All canvas text strictly >= 14px.
 */
export function drawDynastyPostcard(ctx, w = 640, h = 360, palOrKey = null, state = {}, legacy = {}) {
  const pal = getPalette(palOrKey);
  const pw = i(w || 640);
  const ph = i(h || 360);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // 1. Outer Crimson & Gold 16-Bit Keepsake Postcard Border
  bevelBox(ctx, 0, 0, pw, ph, pal.hearthBrickDark, pal.crimsonBright, pal.outline, pal.outline, 4);
  bevelBox(ctx, 8, 8, pw - 16, ph - 16, pal.parchment, pal.parchment, pal.parchmentShade, pal.outline, 2);

  // Festive holly/gold corner rosettes
  const corners = [
    [14, 14],
    [pw - 26, 14],
    [14, ph - 26],
    [pw - 26, ph - 26],
  ];
  for (const [cx0, cy0] of corners) {
    box(ctx, cx0, cy0, 12, 12, pal.pine, pal.outline, 2);
    px(ctx, cx0 + 4, cy0 + 4, 4, 4, pal.crimsonBright);
  }

  // 2. Top Snowy North Pole Scenic Banner (Stepped Night Sky, Aurora, Pines & Hearth)
  const sceneX = 18;
  const sceneY = 18;
  const sceneW = pw - 36;
  const sceneH = Math.max(96, i(ph * 0.30));

  box(ctx, sceneX, sceneY, sceneW, sceneH, pal.skyDeep, pal.outline, 2);
  px(ctx, sceneX + 2, sceneY + i(sceneH * 0.48), sceneW - 4, i(sceneH * 0.28), pal.coldBlue);

  // Soft static aurora shimmer ribbons across the postcard sky
  drawAuroraRibbons(ctx, sceneX, sceneY, sceneW, sceneH, pal, 0.4, isReducedMotionActive(state?.reducedMotion));

  // Twinkling stars
  for (let st = 0; st < 24; st++) {
    const sx = sceneX + 10 + ((st * 59) % Math.max(16, sceneW - 20));
    const sy = sceneY + 8 + ((st * 17) % Math.max(12, i(sceneH * 0.45)));
    px(ctx, sx, sy, st % 3 === 0 ? 3 : 2, st % 3 === 0 ? 3 : 2, st % 4 === 0 ? pal.gold : pal.snow);
  }

  // Snowy ridge & pine trees
  const snowY = sceneY + i(sceneH * 0.72);
  px(ctx, sceneX + 2, snowY, sceneW - 4, sceneY + sceneH - snowY - 2, pal.snow);
  px(ctx, sceneX + 2, snowY, sceneW - 4, 3, pal.parchment);
  for (const tx of [sceneX + 34, sceneX + 68, sceneX + sceneW - 68, sceneX + sceneW - 34]) {
    drawPineTree(ctx, tx, snowY + 4, 2, pal, true);
  }

  // Banner Header Plaque
  const bannerLabel = 'NORTH POLE DYNASTY KEEPSAKE';
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const bannerW = Math.min(sceneW - 24, Math.ceil(ctx.measureText(bannerLabel).width) + 28);
  bevelBox(
    ctx,
    i(pw * 0.5 - bannerW * 0.5),
    sceneY + 14,
    bannerW,
    28,
    pal.crimson,
    pal.crimsonBright,
    pal.hearthBrickDark,
    pal.outline,
    2
  );
  ctx.fillStyle = pal.gold;
  ctx.fillText(bannerLabel, i(pw * 0.5), sceneY + 28);

  // 3. Left Column: Gilded Wooden Santa Portrait Frame + 4-Era Crest Badge Strip
  const bodyY = sceneY + sceneH + 10;
  const bodyH = ph - bodyY - 18;
  const crestW = Math.max(148, i(pw * 0.24));
  const crestX = 22;
  const crestY = bodyY;

  bevelBox(ctx, crestX, crestY, crestW, bodyH, pal.uiPanel, pal.woodLight, pal.outline, pal.outline, 2);

  // Active Santa era & generation (matches drawCharacterPortrait slicing math)
  const era = Math.max(1, Math.min(4, Number(state?.era) || 4));
  const gen = Math.max(1, Math.min(4, Number(state?.santa?.generation) || era));

  // Gilded wooden portrait frame
  const framePadX = 10;
  const frameW = crestW - framePadX * 2;
  const frameH = Math.min(130, bodyH - 70);
  const frameX = crestX + framePadX;
  const frameY = crestY + 8;

  // Outer carved wood molding & inner gilded fillet
  bevelBox(ctx, frameX, frameY, frameW, frameH, pal.woodMid, pal.woodLight, pal.woodDark, pal.outline, 2);
  bevelBox(ctx, frameX + 4, frameY + 4, frameW - 8, frameH - 8, pal.gold, pal.parchment, pal.ember, pal.outline, 2);
  // Corner brass rosettes on gilded frame
  px(ctx, frameX + 2, frameY + 2, 4, 4, pal.gold);
  px(ctx, frameX + frameW - 6, frameY + 2, 4, 4, pal.gold);
  px(ctx, frameX + 2, frameY + frameH - 6, 4, 4, pal.gold);
  px(ctx, frameX + frameW - 6, frameY + frameH - 6, 4, 4, pal.gold);

  const pX = frameX + 8;
  const pY = frameY + 8;
  const pW = Math.max(16, frameW - 16);
  const pH = Math.max(16, frameH - 16);

  // Painted portrait from portrait_santas_sheet with graceful headless procedural fallback
  const santasSheet = getAsset('portrait_santas_sheet');
  if (santasSheet) {
    const quad = Math.max(0, Math.min(3, gen - 1));
    const qCol = quad % 2;
    const qRow = Math.floor(quad / 2);
    const qw = Math.floor(santasSheet.naturalWidth / 2);
    const qh = Math.floor(santasSheet.naturalHeight / 2);
    const insetX = Math.max(4, Math.round(qw * 0.035));
    const insetY = Math.max(4, Math.round(qh * 0.035));
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      santasSheet,
      qCol * qw + insetX,
      qRow * qh + insetY,
      Math.max(1, qw - insetX * 2),
      Math.max(1, qh - insetY * 2),
      pX,
      pY,
      pW,
      pH
    );
    // Crisp dark inner aperture outline
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 2;
    ctx.strokeRect(pX, pY, pW, pH);
  } else {
    // Graceful procedural fallback (headless Node or before image load completes)
    box(ctx, pX, pY, pW, pH, pal.skyDeep, pal.outline, 2);
    px(ctx, pX + 2, pY + i(pH * 0.48), pW - 4, i(pH * 0.30), pal.coldBlue);
    px(ctx, pX + 2, pY + i(pH * 0.78), pW - 4, Math.max(4, i(pH * 0.22) - 2), pal.snow);
    drawSantaSprite(ctx, pX + i(pW * 0.5) - 2, pY + i(pH * 0.58), pal, era, 0.5);
    drawPixelFlame(ctx, pX + pW - 18, pY + pH - 12, 2, pal, 0.4, 'warm');
  }

  // Crisp 4-Era Crest Badge Strip (I · II · III · IV)
  const eraNumerals = ['I', 'II', 'III', 'IV'];
  const eraColors = [
    { fill: pal.ember, hi: pal.gold },
    { fill: pal.crimson, hi: pal.crimsonBright },
    { fill: pal.pine, hi: pal.pineLight },
    { fill: pal.coldBlue, hi: pal.coldGlow },
  ];
  const badgeCount = 4;
  const badgeGap = 5;
  const badgeW = Math.floor((frameW - badgeGap * (badgeCount - 1)) / badgeCount);
  const badgeH = 24;
  const stripW = badgeW * badgeCount + badgeGap * (badgeCount - 1);
  const stripX = crestX + i((crestW - stripW) * 0.5);
  const stripY = frameY + frameH + 6;

  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let eIdx = 0; eIdx < badgeCount; eIdx++) {
    const bx = stripX + eIdx * (badgeW + badgeGap);
    const reached = eIdx < era;
    const isActive = eIdx === era - 1;
    const colDef = eraColors[eIdx];
    const bFill = reached ? colDef.fill : pal.hearthBrickDark;
    const bHi = isActive ? pal.gold : reached ? colDef.hi : pal.bg;
    const bOutline = isActive ? pal.gold : pal.outline;
    bevelBox(ctx, bx, stripY, badgeW, badgeH, bFill, bHi, pal.outline, bOutline, 2);
    ctx.fillStyle = isActive ? pal.parchment : reached ? pal.gold : pal.woodLight;
    ctx.fillText(eraNumerals[eIdx], bx + i(badgeW * 0.5), stripY + i(badgeH * 0.5) + 1);
    if (eIdx < badgeCount - 1) {
      px(ctx, bx + badgeW + 2, stripY + i(badgeH * 0.5) - 1, 2, 2, pal.gold);
    }
  }

  // Santa name under 4-Era crest badge strip
  const santaName = String(state?.santa?.name || 'Clara Claus').slice(0, 14);
  ctx.font = 'bold 14px monospace';
  ctx.fillStyle = pal.parchment;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(santaName, crestX + i(crestW * 0.5), stripY + badgeH + 16, crestW - 12);

  // 4. Right Column: Dynasty Legacy Title, Epitaph & Stats Grid
  const rightX = crestX + crestW + 16;
  const rightW = pw - rightX - 22;

  const legacyTitle = String(legacy?.title || 'The Hearthkeeper').toUpperCase();
  ctx.font = 'bold 22px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = pal.crimson;
  ctx.fillText(legacyTitle, rightX, bodyY + 2);

  // Decorative gold rule under Legacy Title
  px(ctx, rightX, bodyY + 29, rightW, 3, pal.gold);
  px(ctx, rightX, bodyY + 32, rightW, 2, pal.outline);

  // Wrapped Legacy Epitaph
  const epitaph = String(
    legacy?.epitaph ||
      'Hand-crafted toys, fair-treated elves, and a golden hearth that warmed four generations of children.'
  );
  ctx.font = '14px monospace';
  ctx.fillStyle = pal.ink;
  const epiLines = wrapLines(ctx, epitaph, rightW - 4, 3);
  epiLines.forEach((line, idx) => {
    ctx.fillText(line, rightX, bodyY + 42 + idx * 19);
  });

  // 2x2 Keepsake Stat Plaques (Final Belief, Toy Tier, Regions Visited, Seed)
  const beliefVal = Math.round(Number(state?.belief ?? 75));
  const toyTierNum = Math.max(1, Math.min(3, Number(state?.toyTier) || 1));
  const toyTierText = TOY_TIER_LABELS[toyTierNum] || TOY_TIER_LABELS[1];
  const regionsList = Array.isArray(state?.regions) ? state.regions : DEFAULT_WORLD_REGIONS;
  const regionsCount = regionsList.length;
  const seedVal = state?.seed ?? 1225;

  const stats = [
    { label: `BELIEF: ${beliefVal}%`, col: beliefVal >= 60 ? pal.pine : beliefVal >= 35 ? pal.woodDark : pal.crimson },
    { label: `REGIONS: ${regionsCount}/5`, col: pal.coldBlue },
    { label: toyTierText, col: pal.woodDark },
    { label: `SEED #${seedVal}`, col: pal.hearthBrick },
  ];

  const statsY = bodyY + bodyH - 70;
  const colGap = 10;
  const cellW = i((rightW - colGap) / 2);
  const cellH = 30;

  stats.forEach((st, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const sx = rightX + col * (cellW + colGap);
    const sy = statsY + row * (cellH + 8);
    bevelBox(ctx, sx, sy, cellW, cellH, st.col, pal.woodLight, pal.outline, pal.outline, 2);
    ctx.font = 'bold 14px monospace';
    ctx.fillStyle = pal.parchment;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(st.label, sx + i(cellW * 0.5), sy + i(cellH * 0.5));
  });

  ctx.restore();
}

/* ============================================================================
 * 11. XCOM UNDERGROUND CUTAWAY HQ (4x5 Grid, Zoom/Pan, Walkable Santa & Elves)
 * ========================================================================== */

const HQ_ROOM_LABELS = {
  lift: 'Stairs',
  sleigh_bay: 'Sleigh Bay',
  quarters: 'Quarters',
  workshop: 'Workshop',
  packaging: 'Packaging',
  stables: 'Stables',
  mess_hall: 'Mess Hall',
  kitchen: 'Kitchen',
  dormitory: 'Dormitory',
  mailroom: 'Mailroom',
  rd_lab: 'R&D Lab',
  hearth_core: 'Hearth Core',
};

/**
 * Pure integer hex shade helper for authentic 3-step Late-SNES lighting (highlight/mid/shadow).
 * @param {string} hex - e.g. '#C84B31'
 * @param {number} delta - positive brightens, negative darkens (-255..255)
 */
function shadeHex(hex, delta) {
  if (typeof hex !== 'string' || !hex.startsWith('#')) return hex || '#888888';
  let h = hex.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const num = parseInt(h, 16);
  if (!Number.isFinite(num)) return hex;
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + delta));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + delta));
  const b = Math.max(0, Math.min(255, (num & 255) + delta));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

/**
 * Classic 16-bit SNES checkerboard pixel dithering band (strictly integer pixels, zero blur).
 */
function drawDitherBand(ctx, x, y, w, h, color, step = 2, alpha = 1) {
  const rx = i(x), ry = i(y), rw = i(w), rh = i(h), s = Math.max(1, i(step));
  if (rw <= 0 || rh <= 0) return;
  ctx.save();
  ctx.fillStyle = color;
  if (alpha < 1) ctx.globalAlpha = alpha;
  for (let py = 0; py < rh; py += s) {
    const rowShift = ((py / s) & 1) * s;
    for (let px0 = rowShift; px0 < rw; px0 += s * 2) {
      ctx.fillRect(rx + px0, ry + py, Math.min(s, rw - px0), Math.min(s, rh - py));
    }
  }
  ctx.restore();
}

/**
 * Stepped radial torchlight / hearth-lamp pool (Chrono Trigger / Yoshi's Island warmth).
 */
function drawWarmLightPool(ctx, cx, cy, radius, pal, time, intensity = 1) {
  const x0 = i(cx), y0 = i(cy);
  const pulse = Math.round(Math.sin(time * 7 + x0 * 0.1) * 2);
  const r1 = Math.max(8, i(radius + pulse));
  const r2 = Math.max(5, i(radius * 0.62 + pulse * 0.5));
  const r3 = Math.max(3, i(radius * 0.3));

  ctx.save();
  ctx.fillStyle = pal.ember;
  ctx.globalAlpha = 0.11 * intensity;
  ctx.fillRect(x0 - r1, y0 - i(r1 * 0.78), r1 * 2, i(r1 * 1.56));
  ctx.fillStyle = pal.warmGlow || pal.gold;
  ctx.globalAlpha = 0.16 * intensity;
  ctx.fillRect(x0 - r2, y0 - i(r2 * 0.76), r2 * 2, i(r2 * 1.52));
  ctx.fillStyle = pal.gold;
  ctx.globalAlpha = 0.2 * intensity;
  ctx.fillRect(x0 - r3, y0 - i(r3 * 0.72), r3 * 2, i(r3 * 1.44));
  ctx.restore();
}

/**
 * Draws a cozy Mrs. Claus sprite beside the hearth or kitchen when `state.mrsClaus` is active.
 */
function drawMrsClausSprite(ctx, x, y, pal, time) {
  const mx = i(x);
  const bob = Math.round(Math.sin(time * 2.8 + 1.1) * 1);
  const my = i(y) + bob;

  // Ground shadow
  px(ctx, mx - 8, i(y) + 12, 16, 3, pal.outline);
  // Warm crimson dress & white apron
  box(ctx, mx - 7, my - 2, 14, 14, pal.crimson, pal.outline, 2);
  px(ctx, mx - 5, my, 4, 10, pal.crimsonBright);
  box(ctx, mx - 4, my + 2, 8, 9, pal.parchment, pal.outline, 1);
  px(ctx, mx - 6, my + 1, 12, 2, pal.parchment); // apron waist tie
  // Head + rosy cheeks + golden spectacles
  box(ctx, mx - 5, my - 12, 10, 10, pal.skin, pal.outline, 2);
  px(ctx, mx - 4, my - 8, 3, 2, pal.gold);
  px(ctx, mx + 1, my - 8, 3, 2, pal.gold);
  px(ctx, mx - 3, my - 8, 1, 1, pal.outline);
  px(ctx, mx + 2, my - 8, 1, 1, pal.outline);
  px(ctx, mx - 4, my - 5, 2, 1, pal.crimsonBright);
  px(ctx, mx + 2, my - 5, 2, 1, pal.crimsonBright);
  // Cozy silver hair & top bun with holly sprig
  box(ctx, mx - 6, my - 14, 12, 4, pal.snow, pal.outline, 1);
  box(ctx, mx - 3, my - 18, 6, 5, pal.parchment, pal.outline, 1);
  px(ctx, mx + 2, my - 16, 3, 2, pal.pineLight);
  px(ctx, mx + 3, my - 15, 2, 2, pal.crimsonBright);
  // Steaming pie / kettle held warmly in front
  box(ctx, mx + 6, my + 1, 9, 6, pal.woodLight, pal.outline, 1);
  px(ctx, mx + 7, my + 1, 7, 2, pal.gold);
  const st = Math.floor(time * 4) % 2;
  px(ctx, mx + 8 + st, my - 4, 2, 4, pal.parchment);
}

function clampCamera(camera) {
  const rawZoom = Number(camera?.zoom);
  const zoom = Number.isFinite(rawZoom) ? Math.max(0.85, Math.min(1.85, rawZoom)) : 1.0;
  const panX = Number.isFinite(Number(camera?.panX)) ? Number(camera.panX) : 0;
  const panY = Number.isFinite(Number(camera?.panY)) ? Number(camera.panY) : 0;
  return { zoom, panX, panY };
}

/**
 * Computes exact un-zoomed world coordinates of the 4 rows x 5 cols XCOM HQ grid
 * inside `rect` (Row 0 = Snowy Surface, Rows 1-3 = Underground Cutaway, Col 2 = Central Lift).
 */
export function getXcomHqLayout(rect = {}) {
  const rx = i(rect.x || 0);
  const ry = i(rect.y || 0);
  const rw = Math.max(320, i(rect.w || 800));
  const rh = Math.max(240, i(rect.h || 500));

  const rows = 4;
  const cols = 5;
  const padX = Math.max(14, i(rw * 0.03));
  const padTop = Math.max(22, i(rh * 0.06));
  const padBottom = Math.max(12, i(rh * 0.03));
  const gapX = 6;
  const gapY = 8;

  const innerW = Math.max(280, rw - padX * 2 - gapX * (cols - 1));
  // Col 2 (Access Lift) is narrower like an XCOM central shaft (~0.56x of a full room)
  const liftWeight = 0.56;
  const totalWeight = 4 + liftWeight;
  const roomW = Math.max(56, Math.floor(innerW / totalWeight));
  const liftW = Math.max(46, innerW - roomW * 4);
  const colWidths = [roomW, roomW, liftW, roomW, roomW];

  const totalGridW = colWidths.reduce((sum, w0) => sum + w0, 0) + gapX * (cols - 1);
  const startX = rx + i((rw - totalGridW) * 0.5);

  const innerH = Math.max(196, rh - padTop - padBottom - gapY * (rows - 1));
  const surfaceH = Math.max(54, Math.floor(innerH * 0.27));
  const floorH = Math.max(46, Math.floor((innerH - surfaceH) / 3));
  const rowHeights = [surfaceH, floorH, floorH, floorH];

  const totalGridH = rowHeights.reduce((sum, h0) => sum + h0, 0) + gapY * (rows - 1);
  const startY = ry + padTop + Math.max(0, i((rh - padTop - padBottom - totalGridH) * 0.5));

  const cells = [];
  let curY = startY;
  for (let r = 0; r < rows; r++) {
    const rowArr = [];
    const h0 = rowHeights[r];
    let curX = startX;
    for (let c = 0; c < cols; c++) {
      const w0 = colWidths[c];
      rowArr.push({
        row: r,
        col: c,
        x: curX,
        y: curY,
        w: w0,
        h: h0,
        cx: curX + i(w0 * 0.5),
        cy: curY + i(h0 * 0.5),
      });
      curX += w0 + gapX;
    }
    cells.push(rowArr);
    curY += h0 + gapY;
  }

  const surfaceY = startY + surfaceH + i(gapY * 0.5);
  const pivotX = rx + i(rw * 0.5);
  const pivotY = ry + i(rh * 0.5);

  return {
    rows,
    cols,
    rect: { x: rx, y: ry, w: rw, h: rh },
    pivotX,
    pivotY,
    gapX,
    gapY,
    colWidths,
    rowHeights,
    surfaceY,
    worldBounds: {
      x: startX,
      y: startY,
      w: totalGridW,
      h: totalGridH,
      cx: startX + i(totalGridW * 0.5),
      cy: startY + i(totalGridH * 0.5),
    },
    cells,
  };
}

/**
 * Maps a pointer coordinate `(localX, localY)` back into `{ row, col }` (or `null`)
 * at any zoom (`0.85..1.85`) and pan `(panX, panY)`.
 */
export function hitTestXcomHq(localX, localY, rect, camera = {}) {
  const layout = getXcomHqLayout(rect);
  const { x: rx, y: ry, w: rw, h: rh } = layout.rect;
  if (localX < rx || localX > rx + rw || localY < ry || localY > ry + rh) {
    return null;
  }

  const { zoom, panX, panY } = clampCamera(camera);
  const wx = (localX - layout.pivotX - panX) / zoom + layout.pivotX;
  const wy = (localY - layout.pivotY - panY) / zoom + layout.pivotY;

  for (let r = 0; r < layout.rows; r++) {
    for (let c = 0; c < layout.cols; c++) {
      const cell = layout.cells[r][c];
      if (wx >= cell.x && wx <= cell.x + cell.w && wy >= cell.y && wy <= cell.y + cell.h) {
        return { row: r, col: c };
      }
    }
  }
  return null;
}

function drawMiniHqElf(ctx, x, y, pal, elf, time, idx) {
  const ex = i(x);
  const role = String(elf?.role || 'craft').toLowerCase();
  const isResting = role === 'rest';
  const fatigue = Number(elf?.fatigue ?? 0);
  const isNapping = isResting || fatigue >= 70;
  const breath = Math.sin(time * 2.4 + idx * 1.7) > 0.35 ? 1 : 0;
  const bob = isNapping ? breath : Math.round(Math.sin(time * 7 + idx * 1.9) * 1.5);
  const ey = i(y) + bob;

  let tunic = pal.pine;
  let hat = pal.crimson;
  if (role === 'gather') {
    tunic = pal.woodLight;
    hat = pal.pine;
  } else if (role === 'rest') {
    tunic = pal.woodMid;
    hat = pal.pineLight;
  }

  // Shadow
  px(ctx, ex - 5, i(y) + 6, 10, 2, pal.outline);
  // Boots & tunic
  px(ctx, ex - 3, ey + 4, 2, 3, pal.outline);
  px(ctx, ex + 1, ey + 4, 2, 3, pal.outline);
  box(ctx, ex - 4, ey - 2, 8, 7, tunic, pal.outline, 1);
  px(ctx, ex - 3, ey + 2, 6, 1, pal.outline);
  px(ctx, ex - 1, ey + 2, 2, 1, pal.gold);
  // Cozy woven blanket wrap when resting or exhausted (fatigue >= 70)
  if (isNapping) {
    box(ctx, ex - 5, ey - 1, 10, 6, pal.crimson, pal.outline, 1);
    px(ctx, ex - 4, ey, 8, 1, pal.parchmentShade);
    px(ctx, ex - 4, ey + 2, 8, 1, pal.gold);
    px(ctx, ex - 4, ey + 4, 8, 1, pal.parchmentShade);
  }
  // Head
  box(ctx, ex - 3, ey - 8, 6, 6, pal.skin, pal.outline, 1);
  if (isNapping) {
    // Closed sleepy eyes
    px(ctx, ex - 2, ey - 5, 2, 1, pal.outline);
    px(ctx, ex + 1, ey - 5, 2, 1, pal.outline);
  } else {
    px(ctx, ex - 2, ey - 6, 1, 1, pal.outline);
    px(ctx, ex + 1, ey - 6, 1, 1, pal.outline);
  }
  // Pointed hat (cozy soft nightcap tint when napping)
  const capCol = isNapping ? pal.coldBlue : hat;
  box(ctx, ex - 4, ey - 11, 8, 4, capCol, pal.outline, 1);
  px(ctx, ex - 2, ey - 13, 4, 2, capCol);
  px(ctx, ex + 2, ey - 13, 2, 2, pal.parchment);

  // Fatigue sweat drop (fatigue >= 75)
  if (fatigue >= 75) {
    const dropY = ey - 11 + (Math.floor(time * 6 + idx) % 3);
    px(ctx, ex - 7, dropY, 2, 3, pal.outline);
    px(ctx, ex - 7, dropY, 2, 2, pal.coldGlow);
  }

  // Tiny pulsing Z pixel icon when resting or fatigue >= 70
  if (isNapping) {
    const zPhase = Math.floor(time * 2.5 + idx) % 4;
    const pulseBright = Math.floor(time * 4 + idx) % 2 === 0;
    const zCol = pulseBright ? pal.gold : pal.parchment;
    const zx = ex + 5;
    const zy = ey - 15 - zPhase;
    // Crisp dark outline backing for readability on bright snow or stone
    px(ctx, zx - 1, zy - 1, 6, 6, pal.outline);
    px(ctx, zx, zy, 4, 1, zCol);
    px(ctx, zx + 2, zy + 1, 1, 1, zCol);
    px(ctx, zx + 1, zy + 2, 1, 1, zCol);
    px(ctx, zx, zy + 3, 4, 1, zCol);
    if (zPhase >= 2) {
      const z2x = zx + 4;
      const z2y = zy - 4;
      px(ctx, z2x - 1, z2y - 1, 5, 5, pal.outline);
      px(ctx, z2x, z2y, 3, 1, pal.parchment);
      px(ctx, z2x + 1, z2y + 1, 1, 1, pal.parchment);
      px(ctx, z2x, z2y + 2, 3, 1, pal.parchment);
    }
  }
}

function drawMiniParkedSleigh(ctx, cx, baseY, pal, time) {
  const sx = i(cx);
  const sy = i(baseY);
  // Gold curved runners
  px(ctx, sx - 20, sy - 2, 40, 2, pal.outline);
  px(ctx, sx - 19, sy - 3, 38, 2, pal.gold);
  px(ctx, sx + 17, sy - 7, 3, 5, pal.gold);
  // Struts
  px(ctx, sx - 12, sy - 7, 3, 4, pal.outline);
  px(ctx, sx + 8, sy - 7, 3, 4, pal.outline);
  // Crimson sleigh body
  box(ctx, sx - 18, sy - 17, 34, 11, pal.crimson, pal.outline, 2);
  px(ctx, sx - 16, sy - 15, 30, 3, pal.crimsonBright);
  px(ctx, sx - 16, sy - 9, 30, 2, pal.gold);
  // Gift sack & wrapped boxes peeking out
  box(ctx, sx - 14, sy - 24, 12, 9, pal.woodMid, pal.outline, 2);
  box(ctx, sx - 2, sy - 22, 9, 7, pal.pine, pal.outline, 1);
  px(ctx, sx + 2, sy - 22, 2, 7, pal.gold);
  // Subtle gleam
  if (Math.floor(time * 2.5) % 2 === 0) {
    px(ctx, sx + 12, sy - 15, 2, 2, pal.parchment);
  }
}

/**
 * Draws a rich, textured Late-SNES back-wall for a room interior (era-evolved masonry/planks,
 * top-ceiling cast shadow, baseboard trim, and subtle mortar/woodgrain highlights).
 */
function drawRoomBackdropWall(ctx, inX, inY, inW, inH, floorY, era, pal, seed = 0) {
  if (era === 1) {
    // Age 1 Caveman: Rough hewn cave stone blocks + warm earthy crevices + stalactites
    px(ctx, inX, inY, inW, inH, pal.hearthBrickDark);
    const rowH = 10;
    for (let ry = inY; ry < floorY; ry += rowH) {
      const rIdx = Math.floor((ry - inY) / rowH);
      const stagger = (rIdx % 2) * 11;
      px(ctx, inX, ry + rowH - 1, inW, 1, pal.outline);
      for (let bx = inX - stagger; bx < inX + inW; bx += 22) {
        const x0 = Math.max(inX, bx);
        const w0 = Math.min(inX + inW, bx + 20) - x0;
        if (w0 <= 3) continue;
        const tone = ((rIdx * 3 + Math.floor(bx / 22) + seed) % 3);
        const col = tone === 0 ? pal.hearthBrick : tone === 1 ? pal.woodDark : pal.hearthBrickDark;
        px(ctx, x0 + 1, ry + 1, w0 - 2, rowH - 2, col);
        px(ctx, x0 + 2, ry + 1, Math.max(2, w0 - 6), 2, pal.woodMid); // warm top rock highlight
      }
    }
    // Overhanging cave ceiling stalactites
    for (let sx = inX + 6; sx < inX + inW - 6; sx += 16) {
      const sh = 3 + ((sx + seed * 7) % 4);
      px(ctx, sx, inY, 4, sh, pal.outline);
      px(ctx, sx + 1, inY, 2, Math.max(1, sh - 1), pal.hearthBrick);
    }
    // Rough stone hearth floor
    px(ctx, inX, floorY, inW, 5, pal.hearthBrick);
    px(ctx, inX, floorY, inW, 1, pal.woodLight);
  } else if (era === 2) {
    // Age 2 Timber Cabin: Warm horizontal wood planks with grain knots & timber posts
    px(ctx, inX, inY, inW, inH, pal.woodDark);
    const plankH = 8;
    for (let py = inY; py < floorY; py += plankH) {
      const odd = (Math.floor((py - inY) / plankH) % 2) === 0;
      px(ctx, inX, py, inW, plankH - 1, odd ? pal.woodMid : pal.woodDark);
      px(ctx, inX, py + plankH - 1, inW, 1, pal.outline);
      // Woodgrain specular streak
      const gx = inX + 6 + ((py * 7 + seed * 13) % Math.max(12, inW - 22));
      px(ctx, gx, py + 2, 12, 1, pal.woodLight);
    }
    // Sturdy corner timber columns
    px(ctx, inX + 1, inY, 5, floorY - inY, pal.woodMid);
    px(ctx, inX + 2, inY, 2, floorY - inY, pal.woodLight);
    px(ctx, inX + inW - 6, inY, 5, floorY - inY, pal.woodMid);
    px(ctx, inX + inW - 5, inY, 2, floorY - inY, pal.woodLight);
    // Plank floor + baseboard trim
    px(ctx, inX, floorY - 3, inW, 3, pal.woodDark);
    px(ctx, inX, floorY, inW, 5, pal.woodLight);
    px(ctx, inX, floorY, inW, 1, pal.parchmentShade);
  } else if (era === 3) {
    // Age 3 Victorian Guild: Red-brick upper wall + dark wainscot paneling + brass piping
    const wainY = inY + i((floorY - inY) * 0.56);
    px(ctx, inX, inY, inW, wainY - inY, pal.hearthBrick);
    for (let by = inY; by < wainY; by += 6) {
      const off = ((Math.floor((by - inY) / 6) % 2) * 7);
      px(ctx, inX, by + 5, inW, 1, pal.hearthBrickDark);
      for (let bx = inX + off; bx < inX + inW; bx += 14) {
        px(ctx, bx, by, 1, 6, pal.hearthBrickDark);
      }
    }
    // Wainscot chair rail & wood panels
    px(ctx, inX, wainY, inW, 2, pal.gold);
    px(ctx, inX, wainY + 2, inW, floorY - wainY - 2, pal.woodDark);
    for (let wx = inX + 6; wx < inX + inW - 10; wx += 18) {
      box(ctx, wx, wainY + 5, 14, Math.max(6, floorY - wainY - 9), pal.woodMid, pal.outline, 1);
    }
    // Brass steam conduit near ceiling
    px(ctx, inX + 2, inY + 4, inW - 4, 2, pal.gold);
    // Polished floor
    px(ctx, inX, floorY, inW, 5, pal.woodMid);
    px(ctx, inX, floorY, inW, 1, pal.gold);
  } else {
    // Age 4 Heirloom Future: Deep starlight slate panels + riveted gold trim + aurora strip
    px(ctx, inX, inY, inW, inH, pal.bg);
    px(ctx, inX, inY, inW, i((floorY - inY) * 0.62), pal.skyDeep);
    for (let px0 = inX + 16; px0 < inX + inW - 8; px0 += 24) {
      px(ctx, px0, inY, 2, floorY - inY, pal.outline);
      px(ctx, px0 + 2, inY + 4, 1, floorY - inY - 8, pal.coldBlue);
    }
    // Starlight glowing ceiling strip
    px(ctx, inX + 4, inY + 3, inW - 8, 2, pal.coldGlow);
    px(ctx, inX + 4, inY + 5, inW - 8, 1, pal.gold);
    // Metallic floor deck
    px(ctx, inX, floorY, inW, 5, pal.uiPanel);
    px(ctx, inX, floorY, inW, 1, pal.coldGlow);
  }

  // Deep top-ceiling cast shadow for SNES 3D diorama recess depth!
  ctx.save();
  ctx.fillStyle = pal.outline;
  ctx.globalAlpha = 0.42;
  ctx.fillRect(inX, inY, inW, 4);
  ctx.globalAlpha = 0.2;
  ctx.fillRect(inX, inY + 4, inW, 3);
  ctx.restore();
}

/**
 * Compact 16-bit mini reindeer for scaling 2 / 4 / 6 visible reindeer in Stables.
 */
function drawMiniStallReindeer(ctx, x, y, pal, time, idx, redNose = false) {
  const rx = i(x);
  const ry = i(y) + Math.round(Math.sin(time * 4.5 + idx * 1.4));
  // Legs
  px(ctx, rx - 4, ry + 3, 2, 4, pal.outline);
  px(ctx, rx + 2, ry + 3, 2, 4, pal.outline);
  // Body
  box(ctx, rx - 6, ry - 2, 12, 6, pal.woodMid, pal.outline, 1);
  px(ctx, rx - 4, ry - 1, 7, 2, pal.woodLight);
  // Neck & head
  box(ctx, rx + 3, ry - 6, 6, 5, pal.woodLight, pal.outline, 1);
  px(ctx, rx + 6, ry - 5, 1, 1, pal.outline);
  px(ctx, rx + 8, ry - 4, 2, 2, redNose ? pal.crimsonBright : pal.outline);
  // Antlers
  px(ctx, rx + 4, ry - 9, 1, 3, pal.parchmentShade);
  px(ctx, rx + 6, ry - 9, 1, 3, pal.parchmentShade);
}

function drawXcomRoomInterior(ctx, cell, roomType, level, era, pal, time, roomSize = 'small') {
  const x = cell.x;
  const y = cell.y;
  const w = cell.w;
  const h = cell.h;
  const footerH = 20;
  const inX = x + 3;
  const inY = y + 3;
  const inW = w - 6;
  const inH = h - 6 - footerH;
  const floorY = inY + inH - 4;
  const sizeTier = roomSize === 'large' ? 3 : roomSize === 'medium' ? 2 : 1;

  // Era-styled outer structural frame
  const frameCol =
    era === 1 ? pal.hearthBrick : era === 2 ? pal.woodLight : era === 3 ? pal.crimson : pal.uiBorder;
  bevelBox(ctx, x, y, w, h, pal.outline, frameCol, pal.outline, pal.outline, 2);

  // Rich multi-shade textured interior back-wall + ceiling depth shadow + floor
  drawRoomBackdropWall(ctx, inX, inY, inW, inH, floorY, era, pal, cell.row * 7 + cell.col * 13);

  const cx = inX + i(inW * 0.5);

  // Warm radial hanging lamp or cave torch pool inside every room
  if (era === 1) {
    // Flickering cave wall torch illuminating stone
    drawWarmLightPool(ctx, cx, inY + i(inH * 0.48), Math.min(inW * 0.44, 46), pal, time, 1.0);
  } else {
    // Warm ceiling lantern + stepped light pool
    px(ctx, cx - 1, inY, 2, 5, pal.outline);
    box(ctx, cx - 4, inY + 4, 8, 5, pal.gold, pal.outline, 1);
    drawWarmLightPool(ctx, cx, inY + 14, Math.min(inW * 0.42, 42), pal, time, 0.75);
  }

  // Universal Size-Tier Architectural Distinction (M = Timber Arches & Festive Banners; L = Twin Hearth Sconces, Expanded Shelves & Golden Corner Crest)
  if (sizeTier >= 2) {
    // Carved timber corner arch brackets
    px(ctx, inX + 1, inY + 1, 14, 4, pal.woodLight);
    px(ctx, inX + 1, inY + 1, 4, 14, pal.woodLight);
    px(ctx, inX + 5, inY + 5, 5, 4, pal.woodMid);
    px(ctx, inX + inW - 15, inY + 1, 14, 4, pal.woodLight);
    px(ctx, inX + inW - 5, inY + 1, 4, 14, pal.woodLight);
    px(ctx, inX + inW - 10, inY + 5, 5, 4, pal.woodMid);

    // Festive pennant banners strung across upper wall
    px(ctx, inX + 12, inY + 3, Math.max(8, inW - 24), 1, pal.outline);
    const bCols = [pal.crimsonBright, pal.gold, pal.pineLight];
    for (let bx0 = inX + 16, bi = 0; bx0 < inX + inW - 18; bx0 += 14, bi++) {
      const col = bCols[bi % bCols.length];
      px(ctx, bx0, inY + 4, 6, 3, col);
      px(ctx, bx0 + 1, inY + 7, 4, 2, col);
      px(ctx, bx0 + 2, inY + 9, 2, 1, pal.outline);
    }
  }
  if (sizeTier >= 3) {
    // Twin chimney / hearth wall sconces on left & right flanks
    const scY = inY + Math.min(22, Math.max(14, i(inH * 0.38)));
    drawWarmLightPool(ctx, inX + 9, scY, 18, pal, time + 0.5, 0.75);
    drawWarmLightPool(ctx, inX + inW - 9, scY, 18, pal, time + 1.2, 0.75);
    box(ctx, inX + 5, scY + 2, 7, 5, pal.hearthBrick, pal.outline, 1);
    box(ctx, inX + inW - 12, scY + 2, 7, 5, pal.hearthBrick, pal.outline, 1);
    drawPixelFlame(ctx, inX + 8, scY + 2, 1, pal, time + 0.3, 'warm');
    drawPixelFlame(ctx, inX + inW - 9, scY + 2, 1, pal, time + 1.1, 'warm');

    // Expanded overhead timber supply shelf
    if (inW >= 72) {
      const shW = Math.min(inW - 36, 76);
      const shX = cx - i(shW * 0.5);
      const shY = inY + 13;
      px(ctx, shX, shY, shW, 3, pal.woodLight);
      px(ctx, shX, shY + 3, shW, 1, pal.outline);
      for (let sx0 = shX + 4, si = 0; sx0 < shX + shW - 8; sx0 += 12, si++) {
        const itemCol = si % 3 === 0 ? pal.gold : si % 3 === 1 ? pal.crimsonBright : pal.pineLight;
        box(ctx, sx0, shY - 6, 7, 6, itemCol, pal.outline, 1);
      }
    }

    // Gleaming Golden Corner Crest (ornate gold corner trim + diamond crest pips)
    px(ctx, x + 2, y + 2, 12, 3, pal.gold);
    px(ctx, x + 2, y + 2, 3, 12, pal.gold);
    px(ctx, x + w - 14, y + 2, 12, 3, pal.gold);
    px(ctx, x + w - 5, y + 2, 3, 12, pal.gold);
    box(ctx, x + 3, y + 3, 5, 5, pal.parchment, pal.outline, 1);
    box(ctx, x + w - 8, y + 3, 5, 5, pal.parchment, pal.outline, 1);
  }

  // Room-specific Late-SNES layered 16-bit interior props (scaled by sizeTier 1/2/3!)
  if (roomType === 'quarters') {
    if (era === 1) {
      // Caveman Quarters: Animal-pelt rug, roaring stone campfire, fur-draped timber bed
      px(ctx, cx - 22, floorY - 2, 44, 4, pal.woodMid);
      px(ctx, cx - 18, floorY - 2, 36, 2, pal.parchmentShade);
      // Stone-ringed bone-and-wood campfire on left
      const fpx = inX + 18;
      box(ctx, fpx - 10, floorY - 6, 20, 6, pal.hearthBrick, pal.outline, 1);
      px(ctx, fpx - 6, floorY - 7, 12, 3, pal.woodLight);
      drawPixelFlame(ctx, fpx, floorY - 6, 1, pal, time, 'warm');
      // Timber & fur-pelt bed on right
      const bx = inX + inW - 44;
      box(ctx, bx, floorY - 14, 38, 14, pal.woodDark, pal.outline, 2);
      box(ctx, bx + 3, floorY - 12, 32, 7, pal.woodLight, pal.outline, 1);
      px(ctx, bx + 4, floorY - 14, 10, 5, pal.parchmentShade);
      if (sizeTier >= 2) {
        // Medium: Extra fur tapestry & side stool with warm mug
        box(ctx, cx - 10, inY + 12, 20, 12, pal.crimson, pal.outline, 1);
        px(ctx, cx - 6, inY + 15, 12, 6, pal.gold);
      }
      if (sizeTier >= 3) {
        // Large: Twin hearth brazier on right flank
        box(ctx, bx - 14, floorY - 7, 12, 7, pal.hearthBrick, pal.outline, 1);
        drawPixelFlame(ctx, bx - 8, floorY - 7, 1, pal, time + 0.7, 'warm');
      }
    } else {
      // Cozy Stone Fireplace with mantelpiece & hanging stockings on left
      const fpx = inX + 6;
      box(ctx, fpx, floorY - 26, 24, 26, pal.hearthBrick, pal.outline, 2);
      px(ctx, fpx - 2, floorY - 27, 28, 4, pal.woodMid);
      box(ctx, fpx + 5, floorY - 15, 14, 14, pal.outline, pal.outline, 1);
      drawPixelFlame(ctx, fpx + 12, floorY - 3, 1, pal, time, 'warm');
      // Tiny crimson stockings
      px(ctx, fpx + 3, floorY - 23, 3, 5, pal.crimsonBright);
      px(ctx, fpx + 18, floorY - 23, 3, 5, pal.pineLight);
      // Braided hearth rug
      px(ctx, cx - 16, floorY - 2, 32, 3, pal.crimson);
      px(ctx, cx - 10, floorY - 2, 20, 2, pal.gold);
      // Plush Santa hearth-bed with quilted crimson cover & brass posts
      const bx = inX + inW - 46;
      box(ctx, bx, floorY - 16, 40, 16, pal.woodMid, pal.outline, 2);
      px(ctx, bx, floorY - 20, 4, 20, pal.woodLight);
      px(ctx, bx + 36, floorY - 18, 4, 18, pal.woodLight);
      box(ctx, bx + 4, floorY - 13, 32, 8, pal.crimson, pal.outline, 1);
      px(ctx, bx + 14, floorY - 12, 20, 3, pal.crimsonBright);
      px(ctx, bx + 5, floorY - 15, 10, 5, pal.parchment); // fluffy pillow
      if (sizeTier >= 2) {
        // Medium: Nightstand with glowing lamp between hearth & bed
        const nx = fpx + 28;
        if (nx + 12 < bx) {
          box(ctx, nx, floorY - 11, 11, 11, pal.woodMid, pal.outline, 1);
          box(ctx, nx + 2, floorY - 17, 7, 6, pal.gold, pal.outline, 1);
        }
      }
      if (sizeTier >= 3) {
        // Large: Golden canopy trim above bed + grand hearth chimney hood
        px(ctx, bx, floorY - 22, 40, 3, pal.gold);
        px(ctx, fpx + 4, inY + 4, 16, Math.max(4, floorY - 31 - (inY + 4)), pal.hearthBrick);
      }
    }
  } else if (roomType === 'dormitory') {
    // Bunk beds with colorful patchwork quilts (1 bunk small, 2 medium, 3 large)
    const bunkCount = Math.min(sizeTier, Math.max(1, Math.floor((inW - 10) / 36)));
    const bunkW = Math.min(38, Math.floor((inW - 12 - (bunkCount - 1) * 6) / bunkCount));
    const totalW = bunkCount * bunkW + (bunkCount - 1) * 6;
    const startX = cx - i(totalW * 0.5);
    const quiltCols = [pal.crimsonBright, pal.pineLight, pal.gold, pal.coldBlue];

    for (let b = 0; b < bunkCount; b++) {
      const bx = startX + b * (bunkW + 6);
      // Bunk frame posts
      px(ctx, bx, floorY - 28, 3, 28, pal.outline);
      px(ctx, bx + 1, floorY - 27, 2, 26, pal.woodLight);
      px(ctx, bx + bunkW - 3, floorY - 28, 3, 28, pal.outline);
      px(ctx, bx + bunkW - 2, floorY - 27, 2, 26, pal.woodLight);
      // Bottom & top bunk mattresses + patchwork quilts
      for (let tier = 0; tier < 2; tier++) {
        const by = floorY - (tier === 0 ? 11 : 24);
        box(ctx, bx + 2, by, bunkW - 4, 8, pal.woodMid, pal.outline, 1);
        px(ctx, bx + 3, by + 1, 7, 4, pal.parchment); // pillow
        const qx = bx + 10;
        const qw = Math.max(8, bunkW - 14);
        for (let sq = 0; sq < qw; sq += 5) {
          const col = quiltCols[(b + tier + Math.floor(sq / 5)) % quiltCols.length];
          px(ctx, qx + sq, by + 1, Math.min(5, qw - sq), 5, col);
        }
      }
      // Mini wooden bunk ladder
      px(ctx, bx + bunkW - 8, floorY - 23, 2, 22, pal.woodLight);
      px(ctx, bx + bunkW - 11, floorY - 19, 4, 1, pal.gold);
      px(ctx, bx + bunkW - 11, floorY - 13, 4, 1, pal.gold);
    }
    // Braided floor rug
    px(ctx, inX + 8, floorY - 2, inW - 16, 2, pal.crimson);
  } else if (roomType === 'kitchen' || roomType === 'mess_hall') {
    // Hanging dried herbs, garlic & festive spices from ceiling rafters
    for (let hx = inX + 10; hx < inX + inW - 10; hx += 16) {
      px(ctx, hx, inY + 2, 2, 5, pal.woodLight);
      px(ctx, hx - 2, inY + 7, 6, 4, (hx % 32 === 0) ? pal.crimsonBright : pal.pineLight);
      px(ctx, hx - 1, inY + 11, 4, 2, pal.gold);
    }
    // Pantry shelf with bread loaves & spice jars on right
    if (inW >= 80) {
      const sx = inX + inW - 34;
      px(ctx, sx, inY + 15, 28, 3, pal.woodLight);
      box(ctx, sx + 2, inY + 9, 8, 6, pal.ember, pal.outline, 1); // loaf
      box(ctx, sx + 12, inY + 8, 6, 7, pal.parchment, pal.outline, 1); // jar
      box(ctx, sx + 20, inY + 9, 6, 6, pal.crimsonBright, pal.outline, 1); // jam
    }
    // Stone hearth + bubbling iron stew cauldron
    const potX = sizeTier >= 2 ? inX + 26 : cx;
    box(ctx, potX - 13, floorY - 6, 26, 6, pal.hearthBrick, pal.outline, 1);
    drawPixelFlame(ctx, potX, floorY - 4, 1, pal, time, 'warm');
    box(ctx, potX - 10, floorY - 19, 20, 13, pal.bg, pal.outline, 2);
    px(ctx, potX - 7, floorY - 18, 14, 3, pal.pineLight); // simmering stew
    // Bubbling stew + rising steam wisps
    const bub = Math.floor(time * 6) % 3;
    px(ctx, potX - 4 + bub * 3, floorY - 19, 3, 2, pal.gold);
    const stOff = Math.floor(time * 4) % 3;
    px(ctx, potX - 3 + stOff, floorY - 25, 2, 4, pal.snow);
    px(ctx, potX + 3 - stOff, floorY - 27, 2, 4, pal.parchment);

    // Extra banquet table & steaming cocoa mugs for medium/large or mess_hall
    if (sizeTier >= 2 || roomType === 'mess_hall') {
      const tx = sizeTier >= 2 ? cx + 4 : inX + 8;
      const tw = Math.max(26, inX + inW - tx - 8);
      if (tw >= 24) {
        box(ctx, tx, floorY - 11, tw, 5, pal.woodLight, pal.outline, 2);
        px(ctx, tx + 3, floorY - 6, 3, 6, pal.woodDark);
        px(ctx, tx + tw - 6, floorY - 6, 3, 6, pal.woodDark);
        box(ctx, tx + 4, floorY - 16, 6, 5, pal.parchment, pal.outline, 1);
        box(ctx, tx + tw - 11, floorY - 16, 6, 5, pal.crimsonBright, pal.outline, 1);
      }
    }
  } else if (roomType === 'workshop') {
    // Detailed tool pegboard (saws, hammers, chisels)
    box(ctx, inX + 8, inY + 7, Math.max(24, inW - 16), 14, pal.woodMid, pal.outline, 2);
    for (let tx = inX + 14; tx < inX + inW - 14; tx += 12) {
      px(ctx, tx, inY + 10, 2, 8, pal.snow);
      px(ctx, tx - 2, inY + 10, 6, 2, pal.gold);
    }
    // Sturdy carving workbench with wood shavings
    const bw = Math.max(36, inW - 16);
    const bx = cx - i(bw * 0.5);
    box(ctx, bx, floorY - 14, bw, 6, pal.woodLight, pal.outline, 2);
    px(ctx, bx + 4, floorY - 8, 4, 8, pal.woodDark);
    px(ctx, bx + bw - 8, floorY - 8, 4, 8, pal.woodDark);
    // Half-carved toys & paint pots (scales with sizeTier)
    box(ctx, bx + 5, floorY - 20, 8, 6, pal.crimsonBright, pal.outline, 1);
    box(ctx, bx + 16, floorY - 19, 7, 5, pal.pineLight, pal.outline, 1);
    box(ctx, bx + bw - 15, floorY - 21, 9, 7, pal.gold, pal.outline, 1);
    if (sizeTier >= 2) {
      // Medium: Second elevated toy-assembly tier & wood-shaving pile
      box(ctx, bx + 26, floorY - 22, 10, 8, pal.skyMid, pal.outline, 1);
      box(ctx, bx + bw - 28, floorY - 20, 10, 6, pal.woodMid, pal.outline, 1);
      px(ctx, bx + 10, floorY - 2, 14, 2, pal.parchmentShade); // wood shavings
      px(ctx, bx + bw - 22, floorY - 2, 12, 2, pal.parchmentShade);
    }
    if (sizeTier >= 3) {
      // Large: Master craftsman anvil/vice + twin stacked toy crates
      box(ctx, bx + i(bw * 0.5) - 6, floorY - 24, 12, 10, pal.ember, pal.outline, 1);
      px(ctx, bx + i(bw * 0.5) - 3, floorY - 22, 6, 2, pal.gold);
      box(ctx, bx + 2, floorY - 8, 12, 8, pal.woodMid, pal.outline, 1);
      box(ctx, bx + bw - 14, floorY - 8, 12, 8, pal.woodMid, pal.outline, 1);
    }
  } else if (roomType === 'packaging') {
    // Ribbon spools rack on wall
    px(ctx, inX + 8, inY + 11, inW - 16, 2, pal.outline);
    const spoolCols = [pal.crimsonBright, pal.gold, pal.pineLight, pal.skyMid, pal.ember];
    const spoolCount = Math.min(5, 3 + sizeTier);
    for (let sp = 0; sp < spoolCount; sp++) {
      const sx = inX + 12 + sp * Math.max(10, i((inW - 28) / spoolCount));
      box(ctx, sx, inY + 7, 8, 10, spoolCols[sp % spoolCols.length], pal.outline, 1);
      px(ctx, sx + 2, inY + 9, 4, 2, pal.parchment);
    }
    // Wrapping table + towering stacks of ribboned gift boxes
    box(ctx, inX + 8, floorY - 12, inW - 16, 12, pal.woodLight, pal.outline, 2);
    const stackCols = [
      [pal.crimson, pal.gold],
      [pal.pine, pal.parchment],
      [pal.gold, pal.crimson],
      [pal.coldBlue, pal.gold],
    ];
    const boxCount = 2 + sizeTier;
    for (let g = 0; g < boxCount; g++) {
      const gx = inX + 12 + g * Math.max(12, i((inW - 34) / Math.max(1, boxCount)));
      const [bc, rc] = stackCols[g % stackCols.length];
      box(ctx, gx, floorY - 22, 11, 10, bc, pal.outline, 1);
      px(ctx, gx + 4, floorY - 22, 2, 10, rc);
      px(ctx, gx + 1, floorY - 18, 9, 2, rc);
      if (sizeTier >= 2 && g % 2 === 0) {
        box(ctx, gx + 1, floorY - 30, 9, 8, stackCols[(g + 1) % stackCols.length][0], pal.outline, 1);
        px(ctx, gx + 4, floorY - 30, 2, 8, pal.gold);
      }
    }
  } else if (roomType === 'stables') {
    // Rich straw bedding, wooden stall rails & hay bales
    px(ctx, inX + 2, floorY - 3, inW - 4, 4, pal.gold);
    px(ctx, inX + 4, floorY - 2, inW - 8, 1, pal.ember);
    px(ctx, inX + 4, inY + 11, inW - 8, 3, pal.woodLight);
    px(ctx, inX + 4, inY + 19, inW - 8, 2, pal.woodMid);
    // Hay bale
    box(ctx, inX + 5, floorY - 11, 14, 9, pal.ember, pal.outline, 2);
    px(ctx, inX + 8, floorY - 9, 8, 2, pal.gold);
    // Visible reindeer scaled strictly by cell.size: 2 (small), 4 (medium), 6 (large)!
    const deerCount = sizeTier === 3 ? 6 : sizeTier === 2 ? 4 : 2;
    const availW = Math.max(36, inW - 24);
    for (let d = 0; d < deerCount; d++) {
      const rowOff = deerCount >= 4 && d % 2 === 1 ? -7 : 0;
      const dx = inX + 22 + i(((d + 0.5) / deerCount) * availW);
      drawMiniStallReindeer(ctx, dx, floorY - 8 + rowOff, pal, time, d + cell.col, d === deerCount - 1);
    }
  } else if (roomType === 'sleigh_bay') {
    // Festive twinkling bunting lights across ceiling
    px(ctx, inX + 4, inY + 6, inW - 8, 1, pal.outline);
    for (let lx = inX + 8; lx < inX + inW - 8; lx += 10) {
      const lit = (Math.floor(time * 4 + lx) % 2) === 0;
      px(ctx, lx, inY + 6, 4, 4, lit ? pal.gold : pal.crimsonBright);
    }
    if (era === 1) {
      // Era 1 Caveman Timber & Hide Sled!
      px(ctx, cx - 20, floorY - 3, 40, 3, pal.woodMid);
      px(ctx, cx + 17, floorY - 7, 3, 5, pal.woodLight);
      box(ctx, cx - 16, floorY - 14, 30, 10, pal.woodDark, pal.outline, 2);
      px(ctx, cx - 14, floorY - 12, 26, 3, pal.parchmentShade);
      box(ctx, cx - 12, floorY - 20, 12, 7, pal.woodLight, pal.outline, 1);
    } else {
      drawMiniParkedSleigh(ctx, cx, floorY, pal, time);
    }
  } else if (roomType === 'mailroom') {
    // Pigeonhole sorting wall stuffed with wax-sealed letters
    const pw = Math.max(36, inW - 22);
    const px0 = inX + 8;
    box(ctx, px0, inY + 6, pw, Math.max(16, inH - 22), pal.woodMid, pal.outline, 2);
    for (let gx = px0 + 4; gx < px0 + pw - 6; gx += 10) {
      for (let gy = inY + 9; gy < inY + Math.max(16, inH - 22) - 2; gy += 8) {
        px(ctx, gx, gy, 7, 5, pal.parchment);
        px(ctx, gx + 2, gy + 2, 3, 2, pal.crimson);
      }
    }
    // Overflowing mail sacks
    for (let s = 0; s < sizeTier; s++) {
      const sx = inX + inW - 20 - s * 11;
      box(ctx, sx, floorY - 14, 13, 14, pal.parchmentShade, pal.outline, 2);
      px(ctx, sx + 3, floorY - 16, 7, 3, pal.crimson);
    }
  } else if (roomType === 'rd_lab') {
    // Illuminated blueprint drafting board
    box(ctx, inX + 6, inY + 7, Math.max(24, i(inW * 0.44)), Math.max(16, inH - 19), pal.coldBlue, pal.outline, 2);
    px(ctx, inX + 10, inY + 11, Math.max(14, i(inW * 0.3)), 2, pal.coldGlow);
    px(ctx, inX + 10, inY + 16, Math.max(10, i(inW * 0.24)), 2, pal.parchment);
    // Glowing magical snowglobe on wooden pedestal
    const sgX = cx + 4;
    box(ctx, sgX - 6, floorY - 7, 12, 7, pal.woodMid, pal.outline, 1);
    box(ctx, sgX - 7, floorY - 21, 14, 14, pal.skyMid, pal.outline, 2);
    px(ctx, sgX - 4, floorY - 19, 4, 4, pal.snow);
    px(ctx, sgX - 1 + (Math.floor(time * 5) % 3), floorY - 14, 2, 2, pal.gold);
    // Spinning interlocking brass gear
    const gx = inX + inW - 16;
    const gy = inY + i(inH * 0.5);
    const spin = Math.floor(time * 5) % 2;
    box(ctx, gx - 6, gy - 6, 12, 12, pal.gold, pal.outline, 2);
    px(ctx, gx - 2, gy - 2, 4, 4, pal.outline);
    px(ctx, gx - 8 + spin, gy - 1, 16, 2, pal.gold);
    px(ctx, gx - 1, gy - 8 + spin, 2, 16, pal.gold);
  } else if (roomType === 'hearth_core') {
    drawWarmLightPool(ctx, cx, floorY - 14, Math.min(inW * 0.5, 52), pal, time, 1.3);
    const fw = Math.min(46, inW - 14);
    box(ctx, cx - i(fw * 0.5), floorY - 26, fw, 26, pal.hearthBrick, pal.outline, 2);
    box(ctx, cx - i(fw * 0.34), floorY - 20, i(fw * 0.68), 18, pal.outline, pal.outline, 1);
    drawPixelFlame(ctx, cx, floorY - 3, 2, pal, time, 'warm');
    // Brass energy conduits left & right
    px(ctx, inX + 2, floorY - 14, cx - i(fw * 0.5) - inX - 2, 3, pal.gold);
    px(ctx, cx + i(fw * 0.5), floorY - 14, inX + inW - (cx + i(fw * 0.5)) - 2, 3, pal.gold);
  }

  // Room Title Plaque + Level Pips at bottom of built room (strictly >= 14px)
  const plaqueY = y + h - footerH - 1;
  px(ctx, x + 2, plaqueY, w - 4, footerH - 1, pal.uiPanel);
  px(ctx, x + 2, plaqueY, w - 4, 2, pal.outline);

  const label = HQ_ROOM_LABELS[roomType] || String(roomType || 'Room');
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = pal.parchment;
  ctx.fillText(label, x + 6, plaqueY + i(footerH * 0.5) + 1);

  // Level pip dots (1..3) on bottom-right
  const lvl = Math.max(1, Math.min(3, Number(level) || 1));
  for (let p = 0; p < 3; p++) {
    const pipX = x + w - 8 - (2 - p) * 8;
    const pipY = plaqueY + i(footerH * 0.5) - 2;
    box(ctx, pipX, pipY, 6, 6, p < lvl ? pal.gold : pal.hearthBrickDark, pal.outline, 1);
  }
}

function drawXcomSelectionBrackets(ctx, cell, color, outline, time, isPrimary = true) {
  const pulse = isPrimary ? Math.round(Math.sin(time * 7) * 1.5) : 0;
  const x0 = cell.x - 2 - pulse;
  const y0 = cell.y - 2 - pulse;
  const x1 = cell.x + cell.w + 2 + pulse;
  const y1 = cell.y + cell.h + 2 + pulse;
  const arm = isPrimary ? 13 : 9;
  const thick = isPrimary ? 3 : 2;

  const corners = [
    [x0, y0, 1, 1],
    [x1, y0, -1, 1],
    [x0, y1, 1, -1],
    [x1, y1, -1, -1],
  ];

  for (const [cx0, cy0, dx, dy] of corners) {
    const hx = dx > 0 ? cx0 : cx0 - arm;
    const hy = dy > 0 ? cy0 : cy0 - thick;
    const vx = dx > 0 ? cx0 : cx0 - thick;
    const vy = dy > 0 ? cy0 : cy0 - arm;

    if (isPrimary && outline) {
      px(ctx, hx - 1, hy - 1, arm + 2, thick + 2, outline);
      px(ctx, vx - 1, vy - 1, thick + 2, arm + 2, outline);
    }
    px(ctx, hx, hy, arm, thick, color);
    px(ctx, vx, vy, thick, arm, color);
  }
}

/**
 * Draws a stepped 16-bit SNES snow-capped alpine peak (far or mid layer) with lit left snow-face
 * and shadowed right slope.
 */
function drawAlpinePeak(ctx, cx, baseY, halfW, height, rockCol, shadowCol, snowCol, hiSnowCol) {
  const steps = Math.max(5, Math.floor(height / 4));
  const stepH = Math.max(2, Math.ceil(height / steps));
  for (let s = 0; s < steps; s++) {
    const t = s / steps;
    const curW = Math.max(4, i(halfW * 2 * ((s + 1) / steps)));
    const x0 = i(cx - curW * 0.5);
    const y0 = i(baseY - height + s * stepH);
    const leftW = i(curW * 0.52);
    const rightW = curW - leftW;

    // Upper 38% is snow-capped with crisp lit vs shaded facet
    if (t < 0.38) {
      px(ctx, x0, y0, leftW, stepH + 1, hiSnowCol);
      px(ctx, x0 + leftW, y0, rightW, stepH + 1, snowCol);
    } else {
      px(ctx, x0, y0, leftW, stepH + 1, rockCol);
      px(ctx, x0 + leftW, y0, rightW, stepH + 1, shadowCol);
    }
  }
}

/**
 * Draws the full zoomable/pannable Late-SNES (1994-1996) Underground Cutaway HQ:
 * - Row 0 Lush Layered Surface Sky & Alps (multi-layer snow-capped peaks, billowing aurora, moon, stars,
 *   hanging cave lanterns, snowdrifts & icicles piled on roofs)
 * - Rows 1-3 Authentic Layered Subterranean Rock & Permafrost Cutaway evolving across Ages 1-4
 * - Age 1-2 Carved Stone & Timber STAIRS in Col 2 -> Gleaming Brass Mechanical ELEVATOR when hasElevator || era >= 3
 * - ZERO flat blue locked rectangles: layered rock/ice-vein permafrost strata with subtly carved stone AGE II / AGE III plaques
 * - Rich Multi-Shade Interiors for ALL rooms (including kitchen, dormitory, 2/4/6 reindeer stables by cell.size)
 * - Mrs. Claus beside hearth/kitchen (`state.mrsClaus`) & Santa Sickness visual tell (`state.santaSick`)
 */
/**
 * Draws stacked unread burlap mailbags and wax-sealed envelopes beside Santa's desk / Mailroom.
 */
function drawUnreadMailStack(ctx, cx, floorY, unreadCount, pal, time) {
  const sx = i(cx);
  const sy = i(floorY);
  const big = unreadCount >= 3;

  // Back mailbag (when 3+ unread letters are waiting)
  if (big) {
    box(ctx, sx + 2, sy - 16, 14, 16, pal.woodMid, pal.outline, 2);
    px(ctx, sx + 4, sy - 14, 10, 4, pal.parchmentShade);
    px(ctx, sx + 5, sy - 18, 8, 3, pal.crimson);
    // Corner envelopes peeking out of back bag
    box(ctx, sx + 5, sy - 21, 7, 5, pal.parchment, pal.outline, 1);
    px(ctx, sx + 8, sy - 19, 2, 2, pal.crimsonBright);
  }

  // Front bulging mailbag
  box(ctx, sx - 10, sy - 13, 15, 13, pal.parchmentShade, pal.outline, 2);
  px(ctx, sx - 8, sy - 11, 11, 3, pal.parchment);
  px(ctx, sx - 6, sy - 15, 7, 3, pal.crimson);

  // Stacked unread envelopes with crimson wax seals leaning against the bag
  const envLayers = Math.min(3, Math.max(1, unreadCount));
  for (let e = 0; e < envLayers; e++) {
    const ex = sx - 13 + e * 2;
    const ey = sy - 7 - e * 4;
    box(ctx, ex, ey, 10, 6, pal.parchment, pal.outline, 1);
    px(ctx, ex + 1, ey + 1, 8, 1, pal.parchmentShade);
    const pulse = e === envLayers - 1 && Math.floor(time * 4) % 2 === 0;
    px(ctx, ex + 4, ey + 2, 2, 2, pulse ? pal.gold : pal.crimsonBright);
  }
}

/**
 * Returns a crisp 1-line adjacency bonus legend string strictly grounded in sim.js rules.
 */
function getAdjLegendForRoom(roomType, maxWidth) {
  const short = maxWidth < 460;
  switch (roomType) {
    case 'workshop':
      return short
        ? '+ ADJ BONUS: +2 GIFTS / +10% CRAFT'
        : '+ ADJACENT BONUS: PAIR WORKSHOP/PKG FOR +2 GIFTS & +10% CRAFT';
    case 'packaging':
      return short
        ? '+ ADJ BONUS: +2 GIFTS / +10% CRAFT'
        : '+ ADJACENT BONUS: PAIR W/ WORKSHOP FOR +2 GIFTS & +10% CRAFT';
    case 'quarters':
      return short
        ? '+ ADJ BONUS: -10 FATIGUE / +5 MORALE'
        : '+ ADJACENT BONUS: PAIR W/ MESS HALL FOR -10 FATIGUE & +5 MORALE';
    case 'mess_hall':
      return short
        ? '+ ADJ BONUS: -10 FATIGUE / +5 MORALE'
        : '+ ADJACENT BONUS: PAIR W/ QUARTERS FOR -10 FATIGUE & +5 MORALE';
    case 'stables':
      return short
        ? '+ ADJ BONUS: +15% STAMINA & SPEED'
        : '+ ADJACENT BONUS: PAIR W/ SLEIGH BAY FOR +15% STAMINA & SPEED';
    case 'sleigh_bay':
      return short
        ? '+ ADJ BONUS: +15% STAMINA & SPEED'
        : '+ ADJACENT BONUS: PAIR W/ STABLES FOR +15% STAMINA & SPEED';
    case 'rd_lab':
      return short
        ? '+ ADJ BONUS: -4% MALL / +1 DUST/YR'
        : '+ ADJACENT BONUS: PAIR WORKSHOP/MAIL FOR -4% MALL & +1 DUST/YR';
    case 'mailroom':
      return short
        ? '+ ADJ BONUS: -4% MALL / +1 DUST/YR'
        : '+ ADJACENT BONUS: PAIR W/ R&D LAB FOR -4% MALL & +1 DUST/YR';
    default:
      return short
        ? '+ ADJ BONUS: +2 GIFTS / +10% SPEED'
        : '+ ADJACENT BONUS: LINK MATCHING ROOMS (+2 GIFTS / +10% SPEED)';
  }
}

/**
 * Formats an active link's label compactly so it fits in 1 crisp monospace footer line.
 */
function formatActiveLinkLegend(link, extraCount, maxWidth) {
  const short = maxWidth < 460;
  let core = '+2 GIFTS / +10% CRAFT';
  if (link?.key === 'workshop_craft') {
    core = short ? '+2 GIFTS / +10% CRAFT' : '+2 BONUS GIFTS & +10% CRAFT EFFICIENCY';
  } else if (link?.key === 'quarters_mess') {
    core = short ? '-10 FATIGUE / +5 MORALE' : '-10 ELF FATIGUE & +5 MORALE';
  } else if (link?.key === 'stables_sleigh') {
    core = short ? '+15% STAMINA & SPEED' : '+15% REINDEER STAMINA & SLEIGH SPEED';
  } else if (link?.key === 'rd_synergy') {
    core = short ? '-4% MALL / +1 DUST/YR' : '-4% MALL PRESSURE & +1 MAGIC DUST/YR';
  } else if (link?.label) {
    core = String(link.label).toUpperCase();
  }
  const suffix = extraCount > 0 ? ` (+${extraCount})` : '';
  return `+ ADJACENT BONUS: ${core}${suffix}`;
}

export function drawXcomHqCutaway(
  ctx,
  rect,
  palOrKey,
  state = {},
  camera = {},
  santaActor = null,
  cursorCoord = null,
  hoveredCoord = null,
  adjBonuses = null,
  time = 0,
  fx = null
) {
  const pal = getPalette(palOrKey);
  const layout = getXcomHqLayout(rect);
  const { x: rx, y: ry, w: rw, h: rh } = layout.rect;
  const { zoom, panX, panY } = clampCamera(camera);
  const shakeX = i(fx?.shakeX || 0);
  const shakeY = i(fx?.shakeY || 0);
  const era = recordKnownEra(state?.era ?? 1);
  const hasElevator = Boolean(state?.hasElevator) || era >= 3;
  const reducedMotion = isReducedMotionActive(fx?.reducedMotion);
  const annualEventId = state?.annualEvent?.id || null;
  const hasCraftingElves = (Array.isArray(state?.helpers) ? state.helpers : []).some(
    (elf) => String(elf?.role || 'craft').toLowerCase() === 'craft'
  );

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Clip strictly to viewport rect
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  // Outer fallback fill
  px(ctx, rx, ry, rw, rh, pal.bg);

  // Apply zoom, pan & micro screen-shake around viewport center (nested save keeps outer clip for screen-space footer bar!)
  ctx.save();
  ctx.translate(i(layout.pivotX + panX + shakeX), i(layout.pivotY + panY + shakeY));
  ctx.scale(zoom, zoom);
  ctx.translate(-layout.pivotX, -layout.pivotY);

  const bgPad = 240;
  const bgX = rx - bgPad;
  const bgW = rw + bgPad * 2;
  const bgTop = ry - bgPad;
  const surfY = layout.surfaceY;

  // 1. LUSH LAYERED LATE-SNES SURFACE SKY & ALPS + SUBTERRANEAN STRATA (16-bit hq_cutaway_bg plate or procedural fallback)
  const ugBottom = ry + rh + bgPad;
  const ugH = Math.max(120, ugBottom - surfY);
  const strataBase =
    era === 1 ? pal.hearthBrickDark : era === 2 ? pal.woodDark : era === 3 ? pal.hearthBrickDark : pal.bg;
  const strataMid =
    era === 1 ? pal.woodDark : era === 2 ? pal.hearthBrickDark : era === 3 ? pal.hearthBrick : pal.skyDeep;

  const hqBgImg = getAsset('hq_cutaway_bg');
  if (hqBgImg) {
    // Fill far-pan fallback margins behind the plate
    px(ctx, bgX, bgTop, bgW, Math.max(40, surfY - bgTop), pal.skyDeep);
    px(ctx, bgX, surfY, bgW, ugH, strataBase);

    // Align hq_cutaway_bg.png so its snowy ground-to-soil line (~42.5% from top) sits flush right underneath Row 0's floor (surfY)!
    const iw = hqBgImg.naturalWidth;
    const ih = hqBgImg.naturalHeight;
    const imgHorizonY = Math.round(ih * 0.425);
    const needAbove = Math.max(80, surfY - (ry - 48));
    const needBelow = Math.max(140, (ry + rh + 64) - surfY);
    const scale = Math.max(
      (rw + 140) / iw,
      needAbove / imgHorizonY,
      needBelow / Math.max(1, ih - imgHorizonY)
    );
    const drawW = Math.round(iw * scale);
    const drawH = Math.round(ih * scale);
    const drawX = Math.round(layout.pivotX - drawW * 0.5);
    const drawY = Math.round(surfY - imgHorizonY * scale);

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(hqBgImg, drawX, drawY, drawW, drawH);

    // Light veil on underground strata so Chrono Trigger permafrost rock, ice crystals, timber supports & lanterns shine through!
    ctx.fillStyle = 'rgba(14, 10, 18, 0.16)';
    ctx.fillRect(bgX, surfY, bgW, ugH);
  } else {
    const skyH = Math.max(40, surfY - bgTop);
    px(ctx, bgX, bgTop, bgW, skyH, pal.bg);
    px(ctx, bgX, surfY - 120, bgW, 120, pal.skyDeep);
    drawDitherBand(ctx, bgX, surfY - 124, bgW, 8, pal.skyDeep, 4, 1);
    px(ctx, bgX, surfY - 68, bgW, 68, pal.coldBlue);
    drawDitherBand(ctx, bgX, surfY - 72, bgW, 8, pal.coldBlue, 4, 1);
    px(ctx, bgX, surfY - 26, bgW, 26, pal.skyMid);
    drawDitherBand(ctx, bgX, surfY - 30, bgW, 8, pal.skyMid, 4, 0.75);

    // Glowing Winter Moon with stepped pixel halo (top-right of horizon)
    const moonX = rx + i(rw * 0.84);
    const moonY = ry + 16;
    ctx.globalAlpha = 0.16;
    px(ctx, moonX - 18, moonY - 18, 36, 36, pal.coldGlow);
    ctx.globalAlpha = 0.28;
    px(ctx, moonX - 12, moonY - 12, 24, 24, pal.snow);
    ctx.globalAlpha = 1;
    box(ctx, moonX - 8, moonY - 8, 16, 16, pal.parchment, pal.outline, 1);
    px(ctx, moonX - 5, moonY - 5, 6, 5, pal.gold);
    px(ctx, moonX + 1, moonY + 1, 4, 4, pal.parchmentShade);

    // Billowing Multi-Layered 16-Bit Aurora Curtains (calm static veil when reducedMotion)
    for (let ax = bgX + 12; ax < bgX + bgW - 12; ax += 10) {
      const wave1 = reducedMotion ? 0 : Math.round(Math.sin(ax * 0.02 + time * 1.1) * 9);
      const wave2 = reducedMotion ? 0 : Math.round(Math.cos(ax * 0.031 - time * 0.85) * 6);
      const ribbonY = ry + 6 + wave1;
      const hCurtain = 16 + ((Math.abs(ax) * 3) % 12);
      ctx.globalAlpha = 0.26;
      px(ctx, ax, ribbonY, 8, hCurtain, pal.pineLight);
      ctx.globalAlpha = 0.22;
      px(ctx, ax, ribbonY + 6 + wave2 * 0.4, 8, Math.max(8, hCurtain - 4), pal.coldGlow);
      if ((Math.floor(ax / 10) % 3) === 0) {
        ctx.globalAlpha = 0.24;
        px(ctx, ax + 2, ribbonY - 4, 4, 8, pal.gold);
      }
    }
    ctx.globalAlpha = 1;

    // Glowing 4-point SNES Stars & twinkling starfield (static under reducedMotion)
    for (let st = 0; st < 42; st++) {
      const sx = rx - 80 + ((st * 73) % (rw + 160));
      const sy = ry - 26 + ((st * 29) % Math.max(28, surfY - ry - 30));
      const blink = reducedMotion ? 3 : Math.floor(time * 2.6 + st) % 6;
      if (!reducedMotion && st % 7 === 0 && blink < 2) {
        // 4-point SNES sparkle cross
        px(ctx, sx - 2, sy, 5, 1, pal.gold);
        px(ctx, sx, sy - 2, 1, 5, pal.gold);
        px(ctx, sx, sy, 1, 1, pal.parchment);
      } else {
        const sz = !reducedMotion && blink === 0 ? 3 : 2;
        px(ctx, sx, sy, sz, sz, st % 4 === 0 ? pal.gold : pal.snow);
      }
    }

    // Layer 1 (Far): Jagged Dark-Blue Snow-Capped Alpine Peaks
    for (let mx = bgX - 20; mx < bgX + bgW + 40; mx += 76) {
      const mh = 42 + ((Math.abs(mx) * 13) % 32);
      const hw = 46 + ((Math.abs(mx) * 7) % 20);
      drawAlpinePeak(ctx, mx + 36, surfY - 6, hw, mh, pal.skyDeep, pal.bg, pal.coldGlow, pal.snow);
    }

    // Layer 2 (Mid): Pine-Covered Mountain Ridge
    for (let rx0 = bgX; rx0 < bgX + bgW + 30; rx0 += 54) {
      const mh = 22 + ((Math.abs(rx0) * 11) % 18);
      drawAlpinePeak(ctx, rx0 + 24, surfY - 4, 34, mh, pal.pine, pal.bg, pal.snow, pal.parchment);
    }

    // Layer 3 (Foreground): Rolling Stepped Snowdrifts behind surface buildings
    for (let sx = bgX; sx < bgX + bgW; sx += 18) {
      const driftH = 7 + Math.round(Math.sin(sx * 0.045) * 3);
      px(ctx, sx, surfY - driftH, 18, driftH, pal.snow);
      px(ctx, sx, surfY - driftH, 18, 2, pal.parchment);
    }

    // 2. LAYERED SUBTERRANEAN ROCK & PERMAFROST STRATA (Below surfaceY)
    px(ctx, bgX, surfY, bgW, ugH, strataBase);

    // Staggered geological rock strata & subtle ice-crystal veins across underground margins
    for (let sy = surfY + 12; sy < ugBottom; sy += 24) {
      const bandIdx = Math.floor((sy - surfY) / 24);
      px(ctx, bgX, sy, bgW, 9, strataMid);
      drawDitherBand(ctx, bgX, sy + 9, bgW, 4, strataMid, 8, 0.55);
      // Embedded permafrost ice-vein flecks in deeper layers
      if (bandIdx >= 3) {
        for (let ix = bgX + (bandIdx * 37) % 60; ix < bgX + bgW; ix += 84) {
          px(ctx, ix, sy + 3, 14, 2, pal.coldBlue);
          px(ctx, ix + 4, sy + 2, 6, 1, pal.coldGlow);
        }
      }
    }
  }

  // Seasonal 16-bit SNES atmosphere overlays (subtle, reduced-motion safe)
  if (annualEventId === 'aurora_solstice') {
    const skySpan = Math.max(40, surfY - ry);
    ctx.save();
    for (let ax = bgX + 8; ax < bgX + bgW - 8; ax += 12) {
      const colW = Math.min(10, bgX + bgW - ax);
      const stepWave1 = reducedMotion ? 0 : Math.round(Math.sin(ax * 0.019 + time * 0.85) * 6);
      const stepWave2 = reducedMotion ? 0 : Math.round(Math.cos(ax * 0.025 - time * 0.62) * 5);
      const shimmer = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(ax * 0.036 + time * 1.45);
      const ribbonY = ry + Math.max(6, i(skySpan * 0.14)) + stepWave1;
      ctx.globalAlpha = 0.12 + shimmer * 0.11;
      px(ctx, ax, ribbonY, colW, 12, pal.pineLight);
      ctx.globalAlpha = 0.1 + shimmer * 0.09;
      px(ctx, ax, ribbonY + 6 + i(stepWave2 * 0.5), colW, 8, pal.coldGlow);
      if (!reducedMotion && shimmer > 0.72) {
        ctx.globalAlpha = 0.16;
        px(ctx, ax, ribbonY + 2, colW, 2, pal.snow);
      }
    }
    ctx.restore();
  } else if (annualEventId === 'midnight_lantern_parade') {
    const lanternCount = 6;
    const lanternSpan = Math.max(180, rw - 60);
    ctx.save();
    for (let l = 0; l < lanternCount; l++) {
      const baseX = rx + 30 + i((l / (lanternCount - 1)) * lanternSpan);
      const driftX = reducedMotion ? 0 : Math.round(((time * 9 + l * 37) % 44) - 22);
      const bobY = reducedMotion ? 0 : Math.round(Math.sin(time * 1.3 + l * 1.7) * 5);
      const lx = baseX + driftX;
      const ly = surfY - 28 - (l % 3) * 14 + bobY;
      ctx.globalAlpha = 0.16;
      px(ctx, lx - 4, ly - 4, 14, 16, pal.gold);
      ctx.globalAlpha = 0.92;
      px(ctx, lx, ly, 6, 8, pal.ember);
      px(ctx, lx + 1, ly + 1, 4, 5, pal.parchment);
      px(ctx, lx + 1, ly - 1, 4, 1, pal.woodDark);
      px(ctx, lx + 2, ly + 8, 2, 2, pal.woodLight);
    }
    ctx.restore();
  } else if (annualEventId === 'hearth_frostbite_gust') {
    const skySpan = Math.max(40, surfY - ry);
    const streakCount = 5;
    const spanW = bgW + 80;
    ctx.save();
    for (let sIdx = 0; sIdx < streakCount; sIdx++) {
      const baseOff = i((sIdx / streakCount) * spanW);
      const scrollX = reducedMotion
        ? baseOff
        : (baseOff + i(time * (52 + (sIdx % 3) * 14))) % spanW;
      const sx = bgX - 40 + scrollX;
      const sy = ry + 6 + i(((sIdx * 0.19 + 0.08) % 0.68) * skySpan);
      const segW = 14 + (sIdx % 2) * 6;
      ctx.globalAlpha = 0.22 + (sIdx % 2) * 0.06;
      px(ctx, sx, sy, segW, 2, pal.snow);
      px(ctx, sx - 8, sy + 2, segW - 2, 2, pal.coldGlow);
      ctx.globalAlpha = 0.14;
      px(ctx, sx - 16, sy + 4, segW - 6, 1, pal.snow);
    }
    ctx.restore();
  } else if (annualEventId === 'black_friday_mall_blitz') {
    const edgeW = Math.min(110, Math.max(48, i(rw * 0.18)));
    const pulseA = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(time * 2.1);
    const pulseB = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(time * 2.1 + Math.PI);
    ctx.save();
    // Left far-horizon neon rim glint (subtle crimson + gold)
    ctx.globalAlpha = 0.1 + pulseA * 0.12;
    px(ctx, rx, surfY - 5, edgeW, 3, pal.crimson);
    ctx.globalAlpha = 0.14 + pulseA * 0.14;
    px(ctx, rx, surfY - 3, i(edgeW * 0.65), 2, pal.crimsonBright);
    ctx.globalAlpha = 0.12 + pulseB * 0.12;
    px(ctx, rx + 8, surfY - 7, i(edgeW * 0.35), 2, pal.gold);
    // Right far-horizon neon rim glint (alternating gold + crimson)
    const rightX = rx + rw - edgeW;
    ctx.globalAlpha = 0.1 + pulseB * 0.12;
    px(ctx, rightX, surfY - 5, edgeW, 3, pal.crimson);
    ctx.globalAlpha = 0.14 + pulseB * 0.14;
    px(ctx, rx + rw - i(edgeW * 0.65), surfY - 3, i(edgeW * 0.65), 2, pal.crimsonBright);
    ctx.globalAlpha = 0.12 + pulseA * 0.12;
    px(ctx, rx + rw - i(edgeW * 0.35) - 8, surfY - 7, i(edgeW * 0.35), 2, pal.gold);
    ctx.restore();
  } else if (annualEventId === 'caroler_choir_tour') {
    const noteCount = 4;
    const noteSpan = Math.max(160, rw - 84);
    const riseH = Math.min(44, Math.max(26, i((surfY - ry) * 0.45)));
    ctx.save();
    for (let nIdx = 0; nIdx < noteCount; nIdx++) {
      const frac = reducedMotion
        ? 0.2 + (nIdx % 3) * 0.26
        : (time * (0.24 + (nIdx % 2) * 0.08) + nIdx * 0.27) % 1;
      const swayX = reducedMotion ? 0 : Math.round(Math.sin(time * 1.8 + nIdx * 2.1) * 5);
      const nx = rx + 42 + i((nIdx / (noteCount - 1)) * noteSpan) + swayX;
      const ny = surfY - 12 - i(frac * riseH);
      const noteCol = nIdx % 2 === 0 ? pal.gold : pal.parchment;
      ctx.globalAlpha = reducedMotion ? 0.72 : Math.max(0.18, 0.86 - frac * 0.62);
      // Tiny 16-bit pixel eighth note (head + stem + flag)
      px(ctx, nx, ny + 4, 3, 2, noteCol);
      px(ctx, nx + 2, ny, 1, 5, noteCol);
      px(ctx, nx + 3, ny, 2, 1, noteCol);
      if (nIdx % 2 === 0) {
        px(ctx, nx + 4, ny + 1, 1, 1, noteCol);
      }
    }
    ctx.restore();
  } else if (annualEventId === 'northern_timber_thaw') {
    const speckCount = 6;
    const speckSpan = Math.max(160, rw - 48);
    ctx.save();
    for (let sp = 0; sp < speckCount; sp++) {
      const frac = reducedMotion
        ? 0.25 + (sp % 3) * 0.22
        : (time * (0.28 + (sp % 3) * 0.08) + sp * 0.19) % 1;
      const driftX = reducedMotion ? 0 : Math.round(Math.sin(time * 1.4 + sp * 2.3) * 4);
      const sx = rx + 24 + i((sp / (speckCount - 1)) * speckSpan) + driftX;
      const sy = surfY - 22 + i(frac * 18);
      ctx.globalAlpha = reducedMotion ? 0.44 : Math.max(0.14, 0.58 - frac * 0.36);
      px(ctx, sx, sy, sp % 2 === 0 ? 2 : 3, 2, sp % 2 === 0 ? pal.pineLight : pal.snow);
    }
    ctx.restore();
  } else if (annualEventId === 'neighboring_hearth_pact') {
    const ridgeXs = [rx + Math.max(24, i(rw * 0.09)), rx + rw - Math.max(24, i(rw * 0.09))];
    ctx.save();
    for (let rIdx = 0; rIdx < ridgeXs.length; rIdx++) {
      const baseX = ridgeXs[rIdx];
      ctx.globalAlpha = 0.65;
      px(ctx, baseX - 3, surfY - 6, 6, 4, pal.woodLight);
      px(ctx, baseX - 1, surfY - 4, 2, 2, pal.ember);
      for (let w = 0; w < 3; w++) {
        const frac = reducedMotion
          ? 0.18 + w * 0.28
          : (time * 0.22 + rIdx * 0.37 + w / 3) % 1;
        const sway = reducedMotion ? w * 2 : Math.round(Math.sin(time * 1.5 + w + rIdx) * 3 + frac * 6);
        const wx = baseX + sway - 2;
        const wy = surfY - 10 - i(frac * 26);
        const sz = w === 1 ? 5 : 4;
        ctx.globalAlpha = reducedMotion ? 0.38 - w * 0.06 : Math.max(0.12, 0.5 - frac * 0.32);
        px(ctx, wx, wy, sz, Math.max(2, sz - 1), w % 2 === 0 ? pal.parchment : pal.snow);
      }
    }
    ctx.restore();
  } else if (annualEventId === 'pneumatic_post_jam') {
    const ventXs = [layout.cells[0][1].cx, layout.cells[0][3].cx];
    const ventBaseY = layout.cells[0][0].y - 10;
    ctx.save();
    for (let vIdx = 0; vIdx < ventXs.length; vIdx++) {
      const vx0 = ventXs[vIdx];
      for (let p = 0; p < 3; p++) {
        const frac = reducedMotion
          ? 0.18 + p * 0.3
          : (time * 0.42 + vIdx * 0.33 + p / 3) % 1;
        const sway = reducedMotion ? p * 2 - 2 : Math.round(Math.sin(time * 2.1 + p * 1.8 + vIdx) * 3);
        const sx = vx0 + sway - (p === 1 ? 3 : 2);
        const sy = ventBaseY - i(frac * 20);
        const pw = p === 1 ? 6 : 4;
        const ph = p === 2 ? 3 : 4;
        ctx.globalAlpha = reducedMotion ? 0.48 - p * 0.08 : Math.max(0.14, 0.62 - frac * 0.44);
        px(ctx, sx, sy, pw, ph, p % 2 === 0 ? pal.snow : pal.coldGlow);
      }
    }
    ctx.restore();
  } else if (annualEventId === 'reindeer_warm_front') {
    const rimAlpha = reducedMotion ? 0.2 : 0.16 + 0.06 * Math.sin(time * 1.1);
    const skySpan = Math.max(40, surfY - ry);
    ctx.save();
    // Subtle warm twilight horizon rim band
    ctx.globalAlpha = rimAlpha;
    px(ctx, bgX, surfY - 12, bgW, 5, pal.ember);
    ctx.globalAlpha = rimAlpha * 0.78;
    px(ctx, bgX, surfY - 18, bgW, 6, pal.gold);
    // Gentle snow flurries
    for (let f = 0; f < 6; f++) {
      const fracY = reducedMotion
        ? 0.18 + (f % 3) * 0.28
        : (time * (0.18 + (f % 2) * 0.06) + f * 0.17) % 1;
      const swayX = reducedMotion ? 0 : Math.round(Math.sin(time * 1.3 + f * 1.9) * 5);
      const fx0 = rx + 26 + i((f / 5) * Math.max(120, rw - 52)) + swayX;
      const fy0 = ry + 6 + i(fracY * (skySpan - 10));
      ctx.globalAlpha = reducedMotion ? 0.42 : 0.48;
      px(ctx, fx0, fy0, f % 3 === 0 ? 3 : 2, 2, pal.snow);
    }
    ctx.restore();
  } else if (annualEventId === 'guild_apprentice_fair') {
    const startX = layout.cells[0][0].x + 2;
    const endX = layout.cells[0][4].x + layout.cells[0][4].w - 2;
    const eaveY = layout.cells[0][0].y - 10;
    const dotCols = [pal.gold, pal.crimsonBright, pal.pineLight];
    ctx.save();
    ctx.globalAlpha = 0.88;
    const step = 12;
    let idx = 0;
    for (let bx = startX; bx <= endX; bx += step) {
      const t = (bx - startX) / Math.max(1, endX - startX);
      const sag = Math.round(Math.sin(t * Math.PI * 4) * 3);
      const by = eaveY + Math.abs(sag);
      px(ctx, bx, by, Math.min(step, endX - bx + 1), 1, pal.woodDark);
      const twinkle = !reducedMotion && Math.floor(time * 2.2 + idx) % 3 === 0;
      const col = dotCols[idx % dotCols.length];
      px(ctx, bx + 2, by + 1, 3, 3, twinkle ? pal.parchment : col);
      idx += 1;
    }
    ctx.restore();
  } else if (annualEventId === 'copper_shortage') {
    const dimPulse = reducedMotion ? 0.36 : 0.24 + 0.14 * Math.sin(time * 1.4);
    const lanternXs = [
      rx + Math.max(18, i(rw * 0.06)),
      rx + Math.max(48, i(rw * 0.13)),
      rx + rw - Math.max(48, i(rw * 0.13)),
      rx + rw - Math.max(18, i(rw * 0.06)),
    ];
    ctx.save();
    for (let li = 0; li < lanternXs.length; li++) {
      const lx = lanternXs[li];
      const ly = surfY - 12 - (li % 2) * 3;
      // Soft dimmed copper foundry halo
      ctx.globalAlpha = dimPulse;
      px(ctx, lx - 6, ly - 4, 12, 11, pal.woodLight);
      px(ctx, lx - 4, ly - 2, 8, 7, pal.ember);
      ctx.globalAlpha = 1;
      // Timber post & copper lantern housing
      px(ctx, lx - 1, ly + 4, 2, Math.max(2, surfY - (ly + 4)), pal.woodDark);
      px(ctx, lx - 3, ly - 2, 6, 1, pal.woodLight);
      px(ctx, lx - 3, ly - 1, 6, 5, pal.woodDark);
      px(ctx, lx - 3, ly + 4, 6, 1, pal.woodLight);
      // Dimmed ember core
      ctx.globalAlpha = reducedMotion ? 0.65 : 0.55 + 0.25 * Math.sin(time * 2.1 + li);
      px(ctx, lx - 1, ly, 2, 3, pal.ember);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  } else if (annualEventId === 'toy_trend_craze') {
    const skyXs = [
      rx + i(rw * 0.06),
      rx + i(rw * 0.14),
      rx + i(rw * 0.22),
      rx + i(rw * 0.78),
      rx + i(rw * 0.86),
      rx + i(rw * 0.94),
    ];
    ctx.save();
    for (let s = 0; s < skyXs.length; s++) {
      const sx = skyXs[s];
      const sy = surfY - 10 - (s % 3) * 5;
      const pulse = reducedMotion ? 0.55 : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * 2.8 + s * 1.7));
      const col = s % 2 === 0 ? pal.crimsonBright : pal.gold;
      ctx.globalAlpha = pulse;
      if (pulse > 0.7) {
        px(ctx, sx, sy - 2, 1, 5, col);
        px(ctx, sx - 2, sy, 5, 1, col);
        px(ctx, sx, sy, 1, 1, pal.parchment);
      } else {
        px(ctx, sx - 1, sy, 3, 1, col);
        px(ctx, sx, sy - 1, 1, 3, col);
      }
    }
    ctx.restore();
  }

  // Era-specific flanking cutaway architecture & caveman wall torches with warm light cones
  const wb = layout.worldBounds;
  if (era === 1) {
    const torchTime = reducedMotion ? 0 : time;
    for (let r = 1; r <= 3; r++) {
      const cy0 = layout.cells[r][0].cy;
      // Left & right rough stone sconces + warm radial torchlight cones
      drawWarmLightPool(ctx, wb.x - 10, cy0 - 2, 26, pal, torchTime + r, 0.95);
      drawWarmLightPool(ctx, wb.x + wb.w + 10, cy0 - 2, 26, pal, torchTime + r + 1.5, 0.95);
      px(ctx, wb.x - 12, cy0 + 2, 4, 8, pal.woodMid);
      px(ctx, wb.x + wb.w + 8, cy0 + 2, 4, 8, pal.woodMid);
      drawPixelFlame(ctx, wb.x - 10, cy0 + 2, 1, pal, torchTime + r, 'warm');
      drawPixelFlame(ctx, wb.x + wb.w + 10, cy0 + 2, 1, pal, torchTime + r + 1.5, 'warm');
    }
  } else if (era === 2) {
    // Timber support beams with cross-bracing
    bevelBox(ctx, wb.x - 12, surfY, 8, wb.h, pal.woodMid, pal.woodLight, pal.woodDark, pal.outline, 1);
    bevelBox(ctx, wb.x + wb.w + 4, surfY, 8, wb.h, pal.woodMid, pal.woodLight, pal.woodDark, pal.outline, 1);
  } else if (era === 3) {
    // Victorian red-brick pilasters with brass caps
    bevelBox(ctx, wb.x - 13, surfY, 9, wb.h, pal.hearthBrick, pal.crimsonBright, pal.hearthBrickDark, pal.outline, 1);
    bevelBox(ctx, wb.x + wb.w + 4, surfY, 9, wb.h, pal.hearthBrick, pal.crimsonBright, pal.hearthBrickDark, pal.outline, 1);
  } else {
    // Starlight brass & aurora conduits flanking the deep vault
    px(ctx, wb.x - 11, surfY, 5, wb.h, pal.gold);
    px(ctx, wb.x + wb.w + 6, surfY, 5, wb.h, pal.gold);
    px(ctx, wb.x - 13, surfY, 2, wb.h, pal.coldGlow);
    px(ctx, wb.x + wb.w + 11, surfY, 2, wb.h, pal.coldGlow);
  }

  // Floor divider beams between underground levels (hewn rock ledges in Age 1 -> timber -> brass)
  for (let r = 1; r < 3; r++) {
    const beamY = layout.cells[r][0].y + layout.cells[r][0].h + 2;
    px(ctx, wb.x - 8, beamY, wb.w + 16, 5, pal.outline);
    px(
      ctx,
      wb.x - 6,
      beamY + 1,
      wb.w + 12,
      3,
      era === 1 ? pal.hearthBrick : era >= 4 ? pal.gold : pal.woodMid
    );
    px(
      ctx,
      wb.x - 6,
      beamY + 1,
      wb.w + 12,
      1,
      era === 1 ? pal.woodLight : era >= 4 ? pal.parchment : pal.woodLight
    );
  }

  // Thick Sculpted Snow Surface Crust (procedural fallback) or subtle ground contact line over hq_cutaway_bg.png
  if (hqBgImg) {
    ctx.fillStyle = 'rgba(232, 246, 255, 0.40)';
    ctx.fillRect(bgX, surfY - 2, bgW, 2);
    ctx.fillStyle = 'rgba(12, 10, 20, 0.55)';
    ctx.fillRect(bgX, surfY, bgW, 2);
  } else {
    px(ctx, bgX, surfY - 6, bgW, 8, pal.snow);
    px(ctx, bgX, surfY - 6, bgW, 2, pal.parchment);
    px(ctx, bgX, surfY + 2, bgW, 3, pal.coldBlue);
    px(ctx, bgX, surfY + 5, bgW, 2, pal.outline);
  }

  // 3. DRAW ALL 4x5 HQ CELLS
  const grid = state?.hq?.grid;
  const getCellData = (r, c) => {
    if (Array.isArray(grid) && Array.isArray(grid[r]) && grid[r][c]) return grid[r][c];
    if (r === 0) {
      if (c === 1) return { row: 0, col: 1, status: 'built', type: 'stables', level: 1, size: 'small', unlockEra: 1 };
      if (c === 2) return { row: 0, col: 2, status: 'built', type: 'lift', level: 1, unlockEra: 1 };
      if (c === 3) return { row: 0, col: 3, status: 'built', type: 'sleigh_bay', level: 1, size: 'small', unlockEra: 1 };
      return { row: 0, col: c, status: 'surface', type: null, level: 0, unlockEra: 1 };
    }
    if (c === 2) return { row: r, col: 2, status: r === 1 ? 'built' : 'locked', type: r === 1 ? 'lift' : null, level: 1, unlockEra: r };
    return { row: r, col: c, status: r === 1 ? 'excavatable' : 'locked', type: null, level: 0, unlockEra: r };
  };

  for (let r = 0; r < layout.rows; r++) {
    for (let c = 0; c < layout.cols; c++) {
      const cell = layout.cells[r][c];
      const data = getCellData(r, c);

      // ROW 0 SNOWY SURFACE SLOTS (Snow-laden SNES pines + warm hanging cave-lantern posts)
      if (r === 0 && data.status === 'surface') {
        drawPineTree(ctx, cell.x + i(cell.w * 0.24), surfY - 4, 2, pal, true);
        drawPineTree(ctx, cell.x + i(cell.w * 0.74), surfY - 4, 2, pal, true);
        // Warm hanging timber lantern post with radial glow
        const lx = cell.x + i(cell.w * 0.5);
        px(ctx, lx - 2, surfY - 26, 3, 22, pal.outline);
        px(ctx, lx - 1, surfY - 25, 2, 20, pal.woodMid);
        px(ctx, lx - 2, surfY - 26, 10, 3, pal.woodMid);
        drawWarmLightPool(ctx, lx + 6, surfY - 19, 18, pal, time + c, 0.9);
        box(ctx, lx + 3, surfY - 23, 7, 8, pal.gold, pal.outline, 1);
        px(ctx, lx + 5, surfY - 21, 3, 4, pal.parchment);
        continue;
      }

      // CENTRAL ACCESS SHAFT (Col 2): STAIRS in Age 1-2 -> BRASS ELEVATOR when hasElevator || era >= 3!
      if (data.status === 'built' && data.type === 'lift') {
        if (!hasElevator) {
          // CARVED STONE & TIMBER STAIRS (Age 1-2)
          if (r === 0) {
            // Surface Timber-and-Hide Cave Stairway Entrance
            bevelBox(ctx, cell.x + 4, cell.y + 10, cell.w - 8, cell.h - 8, pal.hearthBrickDark, pal.woodMid, pal.outline, pal.outline, 2);
            // Pitched timber/hide awning roof + thick snowdrift
            box(ctx, cell.x - 1, cell.y + 3, cell.w + 2, 9, era === 1 ? pal.woodMid : pal.crimson, pal.outline, 2);
            px(ctx, cell.x + 1, cell.y + 2, cell.w - 2, 4, pal.snow);
            px(ctx, cell.x + 4, cell.y + 1, cell.w - 8, 2, pal.parchment);
            // Warm flickering entrance torch
            drawWarmLightPool(ctx, cell.cx, cell.y + 22, 18, pal, time, 0.9);
            drawPixelFlame(ctx, cell.cx, cell.y + 22, 1, pal, time, 'warm');
            // Descending carved stone/timber steps
            const steps = 4;
            for (let s = 0; s < steps; s++) {
              const sy = cell.y + cell.h - 22 + s * 5;
              const sw = Math.max(12, cell.w - 16 - s * 2);
              box(ctx, cell.cx - i(sw * 0.5), sy, sw, 5, pal.woodLight, pal.outline, 1);
            }
          } else {
            // Underground Carved Stone & Wooden Switchback Stairwell
            box(ctx, cell.x + 2, cell.y, cell.w - 4, cell.h, pal.hearthBrickDark, pal.outline, 2);
            // Rough stone backing
            for (let by = cell.y + 4; by < cell.y + cell.h - 4; by += 10) {
              px(ctx, cell.x + 4, by, cell.w - 8, 1, pal.outline);
            }
            // Diagonal wooden staircase flight with handrail + stepped treads
            const stepCount = Math.max(5, Math.floor((cell.h - 10) / 7));
            const leftToRight = r % 2 === 1;
            const innerW = Math.max(18, cell.w - 14);
            for (let s = 0; s < stepCount; s++) {
              const frac = s / Math.max(1, stepCount - 1);
              const treadW = Math.max(10, i(innerW * 0.52));
              const sx = leftToRight
                ? cell.x + 6 + i(frac * (innerW - treadW))
                : cell.x + cell.w - 6 - treadW - i(frac * (innerW - treadW));
              const sy = cell.y + 6 + i(frac * (cell.h - 16));
              // Step tread + shadow
              px(ctx, sx, sy, treadW, 5, pal.outline);
              px(ctx, sx + 1, sy + 1, treadW - 2, 3, pal.woodLight);
              px(ctx, sx + 1, sy + 1, treadW - 2, 1, pal.parchmentShade);
              // Handrail post
              px(ctx, leftToRight ? sx + treadW - 2 : sx + 1, sy - 5, 2, 6, pal.woodMid);
            }
            // Landing torch sconce
            drawWarmLightPool(ctx, cell.cx, cell.y + 12, 16, pal, time + r, 0.8);
            drawPixelFlame(ctx, cell.cx, cell.y + 14, 1, pal, time + r, 'warm');
          }
        } else {
          // GLEAMING BRASS MECHANICAL ELEVATOR (state.hasElevator || era >= 3)
          if (r === 0) {
            bevelBox(ctx, cell.x + 4, cell.y + 8, cell.w - 8, cell.h - 6, pal.uiPanel, pal.gold, pal.outline, pal.outline, 2);
            // Riveted crimson-and-brass headframe cap + snow
            box(ctx, cell.x, cell.y + 2, cell.w, 8, pal.crimson, pal.outline, 2);
            px(ctx, cell.x + 2, cell.y + 1, cell.w - 4, 4, pal.snow);
            // Spinning brass gear-pulley wheel
            const spin = Math.floor(time * 5) % 2;
            box(ctx, cell.cx - 8, cell.y + 14, 16, 16, pal.gold, pal.outline, 2);
            px(ctx, cell.cx - 2, cell.y + 16 + spin, 4, 12, pal.outline);
            px(ctx, cell.cx - 6 + spin, cell.y + 21, 12, 2, pal.outline);
            px(ctx, cell.cx - 2, cell.y + 20, 4, 4, pal.parchment);
            // Twin steel hoist cables
            px(ctx, cell.cx - 4, cell.y + 30, 2, cell.h - 26, pal.coldGlow);
            px(ctx, cell.cx + 2, cell.y + 30, 2, cell.h - 26, pal.coldGlow);
          } else {
            box(ctx, cell.x + 2, cell.y, cell.w - 4, cell.h, pal.bg, pal.outline, 2);
            // Riveted brass guide rails
            px(ctx, cell.x + 7, cell.y + 2, 4, cell.h - 4, pal.gold);
            px(ctx, cell.x + 8, cell.y + 2, 1, cell.h - 4, pal.parchment);
            px(ctx, cell.x + cell.w - 11, cell.y + 2, 4, cell.h - 4, pal.gold);
            px(ctx, cell.x + cell.w - 10, cell.y + 2, 1, cell.h - 4, pal.parchment);
            // Center cables
            px(ctx, cell.cx - 3, cell.y + 2, 2, cell.h - 4, pal.parchmentShade);
            px(ctx, cell.cx + 1, cell.y + 2, 2, cell.h - 4, pal.parchmentShade);
            // Brass floor landing sill & indicator lamp
            px(ctx, cell.x + 4, cell.y + cell.h - 6, cell.w - 8, 4, pal.gold);
            px(ctx, cell.cx - 2, cell.y + 4, 4, 4, Math.floor(time * 3 + r) % 2 === 0 ? pal.coldGlow : pal.gold);
          }
        }
        continue;
      }

      // BUILT ROOMS (Surface Stables/Sleigh Bay or Underground Rooms)
      if (data.status === 'built' && data.type) {
        if (r === 0) {
          // Era-authentic surface roof: Caveman timber-and-hide lean-to (Age 1) vs pitched shingle roof (Age 2-4)
          if (era === 1) {
            box(ctx, cell.x - 3, cell.y - 6, cell.w + 6, 10, pal.woodMid, pal.outline, 2);
            px(ctx, cell.x - 1, cell.y - 4, cell.w + 2, 3, pal.woodLight);
            // Exposed timber roof poles
            px(ctx, cell.x - 5, cell.y - 4, 4, 4, pal.woodDark);
            px(ctx, cell.x + cell.w + 1, cell.y - 4, 4, 4, pal.woodDark);
          } else {
            box(ctx, cell.x - 3, cell.y - 6, cell.w + 6, 10, pal.crimson, pal.outline, 2);
            px(ctx, cell.x - 1, cell.y - 4, cell.w + 2, 3, pal.crimsonBright);
          }
          // Thick sculpted snowdrift piled on roof + dangling pixel icicles!
          px(ctx, cell.x - 2, cell.y - 8, cell.w + 4, 5, pal.snow);
          px(ctx, cell.x + 4, cell.y - 10, cell.w - 8, 3, pal.parchment);
          for (let ic = cell.x + 4; ic < cell.x + cell.w - 4; ic += 14) {
            const ih = 3 + ((ic + c * 5) % 4);
            px(ctx, ic, cell.y + 3, 2, ih, pal.coldGlow);
            px(ctx, ic, cell.y + 3, 1, Math.max(1, ih - 1), pal.snow);
          }
        }
        drawXcomRoomInterior(ctx, cell, data.type, data.level, era, pal, time, data.size || 'small');
        // Soft rising golden embers for built Hearth Core room
        if (data.type === 'hearth_core') {
          const emberCount = 5;
          const riseSpan = Math.max(24, cell.h - 30);
          ctx.save();
          for (let em = 0; em < emberCount; em++) {
            const frac = reducedMotion
              ? 0.2 + em * 0.15
              : (time * (0.38 + (em % 3) * 0.11) + em * 0.23) % 1;
            const sway = reducedMotion ? 0 : Math.round(Math.sin(time * 2.8 + em * 1.9) * 5);
            const ex = cell.cx + ((em - 2) * 5) + sway;
            const ey = cell.y + cell.h - 32 - i(frac * riseSpan);
            ctx.globalAlpha = reducedMotion ? 0.58 : Math.max(0.18, 0.88 - frac * 0.68);
            px(ctx, ex, ey, em % 2 === 0 ? 3 : 2, em % 2 === 0 ? 3 : 2, frac < 0.5 ? pal.gold : pal.ember);
          }
          ctx.restore();
        }
        // Subtle warm workshop spark puffs above built workshops when elves are crafting
        if (data.type === 'workshop' && hasCraftingElves) {
          const sparkCount = 4;
          ctx.save();
          for (let sp = 0; sp < sparkCount; sp++) {
            const frac = reducedMotion
              ? 0.22 + sp * 0.18
              : (time * (0.65 + (sp % 2) * 0.25) + sp * 0.29) % 1;
            const sx = cell.cx - 18 + sp * 12 + (reducedMotion ? 0 : Math.round(Math.sin(time * 3.4 + sp * 2.2) * 4));
            const sy = cell.y - 4 - i(frac * 18);
            ctx.globalAlpha = reducedMotion ? 0.5 : Math.max(0.16, 0.84 - frac * 0.64);
            px(ctx, sx, sy, 2, 2, sp % 2 === 0 ? pal.parchment : pal.gold);
          }
          ctx.restore();
        }
        continue;
      }

      // EMPTY EXCAVATED CAVERN (Ready to Build — timber mine-props, chilly drifting snow puffs, frost glints & top-center BUILD badge!)
      if (data.status === 'empty') {
        bevelBox(ctx, cell.x, cell.y, cell.w, cell.h, pal.hearthBrickDark, pal.woodMid, pal.outline, pal.outline, 2);
        // Cavern rough wall + timber support frame
        px(ctx, cell.x + 5, cell.y + 4, 4, cell.h - 8, pal.woodMid);
        px(ctx, cell.x + cell.w - 9, cell.y + 4, 4, cell.h - 8, pal.woodMid);
        px(ctx, cell.x + 5, cell.y + 4, cell.w - 10, 4, pal.woodLight);
        // Chilly frost dusting & delicate hanging icicles along the upper beam
        px(ctx, cell.x + 7, cell.y + 4, 16, 2, pal.coldGlow);
        px(ctx, cell.x + cell.w - 23, cell.y + 4, 14, 2, pal.snow);
        px(ctx, cell.x + 12, cell.y + 8, 2, 4, pal.coldGlow);
        px(ctx, cell.x + cell.w - 14, cell.y + 8, 2, 5, pal.coldGlow);
        px(ctx, cell.x + cell.w - 14, cell.y + 8, 1, 3, pal.snow);
        // Soft corner snow drifts settling on the unbuilt cavern floor
        px(ctx, cell.x + 6, cell.y + cell.h - 6, 18, 4, pal.coldGlow);
        px(ctx, cell.x + 6, cell.y + cell.h - 7, 11, 2, pal.snow);
        px(ctx, cell.x + cell.w - 24, cell.y + cell.h - 6, 18, 4, pal.coldGlow);
        px(ctx, cell.x + cell.w - 17, cell.y + cell.h - 7, 11, 2, pal.snow);
        // Gentle drifting snow puffs floating inside the cold unbuilt plot
        const plotSeed = r * 17 + c * 31;
        const innerW = Math.max(24, cell.w - 20);
        const innerH = Math.max(20, cell.h - 34);
        for (let sp = 0; sp < 6; sp++) {
          const fall = Math.floor((time * (10 + (sp % 3) * 4) + sp * 11 + plotSeed) % innerH);
          const sway = Math.round(Math.sin(time * 1.8 + sp * 2.1 + plotSeed) * 4);
          const sfx = cell.x + 10 + (((sp * 19 + plotSeed * 3 + sway) % innerW) + innerW) % innerW;
          const sfy = cell.y + 26 + fall;
          const sz = sp % 3 === 0 ? 3 : 2;
          px(ctx, sfx, sfy, sz, sz, sp % 2 === 0 ? pal.snow : pal.coldGlow);
        }
        // Periodic 4-point cold frost glint sparkle inside the chilly plot
        const frostPhase = Math.floor(time * 2.2 + plotSeed) % 5;
        if (frostPhase === 0 || frostPhase === 2) {
          const gx = cell.x + 24 + ((plotSeed * 7 + frostPhase * 17) % Math.max(16, cell.w - 48));
          const gy = cell.y + 32 + ((plotSeed * 5 + frostPhase * 11) % Math.max(12, cell.h - 46));
          px(ctx, gx - 2, gy, 5, 1, pal.coldGlow);
          px(ctx, gx, gy - 2, 1, 5, pal.coldGlow);
          px(ctx, gx, gy, 1, 1, pal.snow);
        }
        // Warm glow pool from left timber post lantern (off to side, clear of top-center badge & floor!)
        drawWarmLightPool(ctx, cell.x + 14, cell.y + 24, 20, pal, time + c, 0.75);
        box(ctx, cell.x + 10, cell.y + 20, 7, 6, pal.gold, pal.outline, 1);
        // Crisp >= 14px BUILD stone/timber badge anchored at TOP-CENTER (never overlapped by Santa!)
        const bW = 58;
        const bH = 20;
        const bX = cell.cx - i(bW * 0.5);
        const bY = cell.y + 6;
        bevelBox(ctx, bX, bY, bW, bH, pal.uiPanel, pal.woodLight, pal.outline, pal.outline, 2);
        ctx.font = 'bold 14px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = pal.outline;
        ctx.fillText('BUILD', cell.cx + 1, bY + 11);
        ctx.fillStyle = pal.gold;
        ctx.fillText('BUILD', cell.cx, bY + 10);
        continue;
      }

      // EXCAVATABLE CAVE ROCK (Semi-transparent framed overlay over hq_cutaway_bg.png, or procedural boulders fallback)
      if (data.status === 'excavatable') {
        if (hqBgImg) {
          ctx.fillStyle = 'rgba(18, 12, 24, 0.28)';
          ctx.fillRect(cell.x + 1, cell.y + 1, cell.w - 2, cell.h - 2);
          // Subtle crisp outer border + golden/timber corner brackets
          ctx.strokeStyle = 'rgba(228, 192, 128, 0.32)';
          ctx.lineWidth = 1;
          ctx.strokeRect(cell.x + 1.5, cell.y + 1.5, cell.w - 3, cell.h - 3);
          const arm = 8;
          const x0 = cell.x + 1, y0 = cell.y + 1, x1 = cell.x + cell.w - 1, y1 = cell.y + cell.h - 1;
          px(ctx, x0, y0, arm, 2, pal.woodLight); px(ctx, x0, y0, 2, arm, pal.woodLight);
          px(ctx, x1 - arm, y0, arm, 2, pal.woodLight); px(ctx, x1 - 2, y0, 2, arm, pal.woodLight);
          px(ctx, x0, y1 - 2, arm, 2, pal.woodLight); px(ctx, x0, y1 - arm, 2, arm, pal.woodLight);
          px(ctx, x1 - arm, y1 - 2, arm, 2, pal.woodLight); px(ctx, x1 - 2, y1 - arm, 2, arm, pal.woodLight);
        } else {
          bevelBox(ctx, cell.x, cell.y, cell.w, cell.h, pal.hearthBrickDark, pal.hearthBrick, pal.outline, pal.outline, 2);
          // Layered jagged rock boulders with top highlights and deep crevice shadows
          const b1w = i(cell.w * 0.44);
          const b1h = i(cell.h * 0.4);
          box(ctx, cell.x + 5, cell.y + 5, b1w, b1h, pal.woodDark, pal.outline, 2);
          px(ctx, cell.x + 7, cell.y + 7, b1w - 6, 3, pal.hearthBrick);
          box(ctx, cell.x + b1w + 6, cell.y + 7, cell.w - b1w - 11, b1h - 2, pal.hearthBrick, pal.outline, 2);
          px(ctx, cell.x + b1w + 8, cell.y + 9, Math.max(6, cell.w - b1w - 17), 3, pal.woodLight);
          box(ctx, cell.x + 8, cell.y + b1h + 6, i(cell.w * 0.42), cell.h - b1h - 11, pal.hearthBrick, pal.outline, 2);
          px(ctx, cell.x + 10, cell.y + b1h + 8, i(cell.w * 0.34), 3, pal.woodMid);
          box(ctx, cell.x + i(cell.w * 0.5), cell.y + b1h + 5, i(cell.w * 0.43), cell.h - b1h - 10, pal.woodDark, pal.outline, 2);
        }
        // Embedded amber/ice glint
        const glint = Math.floor(time * 3 + r + c) % 3 === 0;
        if (glint) {
          px(ctx, cell.x + 15, cell.y + 32, 5, 2, pal.gold);
          px(ctx, cell.x + 17, cell.y + 30, 2, 6, pal.parchment);
        }
        // Carved stone/timber DIG badge anchored at TOP-CENTER (clear of Santa's walking lane!)
        const dW = 48;
        const dH = 20;
        const dX = cell.cx - i(dW * 0.5);
        const dY = cell.y + 6;
        bevelBox(ctx, dX, dY, dW, dH, pal.uiPanel, pal.woodLight, pal.outline, pal.outline, 2);
        ctx.font = 'bold 14px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = pal.outline;
        ctx.fillText('DIG', cell.cx + 1, dY + 11);
        ctx.fillStyle = pal.ember;
        ctx.fillText('DIG', cell.cx, dY + 10);
        continue;
      }

      // LOCKED PERMAFROST STRATA (Semi-transparent framed overlay over hq_cutaway_bg.png, or procedural permafrost fallback)
      if (hqBgImg) {
        ctx.fillStyle = 'rgba(12, 10, 22, 0.48)';
        ctx.fillRect(cell.x + 1, cell.y + 1, cell.w - 2, cell.h - 2);
        ctx.strokeStyle = 'rgba(142, 197, 255, 0.24)';
        ctx.lineWidth = 1;
        ctx.strokeRect(cell.x + 1.5, cell.y + 1.5, cell.w - 3, cell.h - 3);
        const arm = 7;
        const x0 = cell.x + 1, y0 = cell.y + 1, x1 = cell.x + cell.w - 1, y1 = cell.y + cell.h - 1;
        px(ctx, x0, y0, arm, 2, pal.coldBlue); px(ctx, x0, y0, 2, arm, pal.coldBlue);
        px(ctx, x1 - arm, y0, arm, 2, pal.coldBlue); px(ctx, x1 - 2, y0, 2, arm, pal.coldBlue);
        px(ctx, x0, y1 - 2, arm, 2, pal.coldBlue); px(ctx, x0, y1 - arm, 2, arm, pal.coldBlue);
        px(ctx, x1 - arm, y1 - 2, arm, 2, pal.coldBlue); px(ctx, x1 - 2, y1 - arm, 2, arm, pal.coldBlue);
      } else {
        const rockSeed = r * 11 + c * 7;
        box(ctx, cell.x, cell.y, cell.w, cell.h, pal.bg, pal.outline, 2);
        // Deep jagged subterranean rock slabs with crevice shading
        const slabH = Math.max(12, i((cell.h - 6) / 3));
        for (let sr = 0; sr < 3; sr++) {
          const sy = cell.y + 3 + sr * slabH;
          const sh = Math.min(slabH, cell.y + cell.h - 3 - sy);
          const splitX = cell.x + i(cell.w * (sr % 2 === 0 ? 0.52 : 0.42));
          // Left rock block
          px(ctx, cell.x + 3, sy, splitX - cell.x - 4, sh - 2, sr % 2 === 0 ? pal.hearthBrickDark : pal.woodDark);
          px(ctx, cell.x + 4, sy + 1, Math.max(4, splitX - cell.x - 8), 2, pal.hearthBrick);
          // Right rock block
          px(ctx, splitX + 1, sy, cell.x + cell.w - splitX - 4, sh - 2, sr % 2 === 0 ? pal.woodDark : pal.hearthBrickDark);
          px(ctx, splitX + 2, sy + 1, Math.max(4, cell.x + cell.w - splitX - 8), 2, pal.woodMid);
          // Dark horizontal rock crevice
          px(ctx, cell.x + 3, sy + sh - 2, cell.w - 6, 2, pal.outline);
        }

        // Embedded Ice-Crystal Veins snaking diagonally through deep permafrost
        const veinX = cell.x + 10 + ((rockSeed * 9) % Math.max(12, cell.w - 36));
        const veinY = cell.y + 8 + ((rockSeed * 5) % Math.max(10, cell.h - 24));
        px(ctx, veinX, veinY, 14, 3, pal.coldBlue);
        px(ctx, veinX + 8, veinY + 3, 12, 2, pal.coldBlue);
        px(ctx, veinX + 3, veinY, 6, 2, pal.coldGlow);
        px(ctx, veinX + 12, veinY + 3, 4, 1, pal.snow);

        // Ancient Frozen Tree Roots creeping from top edge on Row 2
        if (r === 2) {
          const rootX = cell.x + i(cell.w * 0.25) + (c % 2) * 20;
          px(ctx, rootX, cell.y + 2, 3, 12, pal.woodMid);
          px(ctx, rootX - 4, cell.y + 10, 5, 2, pal.woodDark);
          px(ctx, rootX + 2, cell.y + 12, 6, 2, pal.woodMid);
        }
      }

      // Subtle Carved Stone Age-Marker Plaque (`AGE II` / `AGE III` etched softly into rock, >= 14px!)
      const unlockAge = data.unlockEra || (r >= 3 ? 3 : 2);
      const roman = unlockAge === 2 ? 'AGE II' : unlockAge === 3 ? 'AGE III' : `AGE ${unlockAge}`;
      const pqW = 70;
      const pqH = 22;
      bevelBox(ctx, cell.cx - i(pqW * 0.5), cell.cy - 11, pqW, pqH, pal.hearthBrickDark, pal.hearthBrick, pal.outline, pal.outline, 2);
      // Subtle chiselled stone corner cracks
      px(ctx, cell.cx - i(pqW * 0.5) + 4, cell.cy - 9, 4, 1, pal.outline);
      px(ctx, cell.cx + i(pqW * 0.5) - 8, cell.cy + 7, 4, 1, pal.outline);
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = pal.outline;
      ctx.fillText(roman, cell.cx + 1, cell.cy + 1);
      ctx.fillStyle = pal.parchmentShade;
      ctx.fillText(roman, cell.cx, cell.cy);
    }
  }

  // 4. ANIMATED BRASS ELEVATOR CAR (ONLY when hasElevator || era >= 3!)
  if (hasElevator) {
    const liftCol = 2;
    let carRow = 1;
    if (santaActor && Math.abs((santaActor.col ?? 1) - liftCol) < 0.45) {
      carRow = Math.max(0, Math.min(3, Number(santaActor.row) || 0));
    } else {
      const maxUnlockedRow = era >= 3 ? 3 : era >= 2 ? 2 : 1;
      carRow = 0.5 + (Math.sin(time * 0.9) * 0.5 + 0.5) * (maxUnlockedRow - 0.5);
    }
    const rLow = Math.max(0, Math.min(3, Math.floor(carRow)));
    const rHigh = Math.max(0, Math.min(3, Math.ceil(carRow)));
    const frac = carRow - rLow;
    const cLow = layout.cells[rLow][liftCol];
    const cHigh = layout.cells[rHigh][liftCol];
    const carY = i(cLow.y + (cHigh.y - cLow.y) * frac + cLow.h - 26);
    const carX = cLow.x + 6;
    const carW = cLow.w - 12;
    drawWarmLightPool(ctx, carX + i(carW * 0.5), carY + 10, 20, pal, time, 0.75);
    bevelBox(ctx, carX, carY, carW, 20, pal.woodMid, pal.gold, pal.outline, pal.outline, 2);
    px(ctx, carX + 4, carY + 4, carW - 8, 9, pal.gold);
    px(ctx, carX + 6, carY + 6, carW - 12, 5, pal.uiPanel);
    px(ctx, carX + i(carW * 0.5) - 2, carY + 3, 4, 2, pal.parchment); // warm ceiling lamp inside car
  }

  // 5. ASSIGNED ELVES INSIDE THEIR ROOMS
  const helpers = Array.isArray(state?.helpers) ? state.helpers : [];
  const roomBuckets = new Map();
  helpers.forEach((elf, idx) => {
    let coord = elf?.roomCoord;
    if (!coord || typeof coord.row !== 'number' || typeof coord.col !== 'number') {
      const role = String(elf?.role || 'craft').toLowerCase();
      coord = role === 'gather' ? { row: 0, col: 1 } : role === 'rest' ? { row: 1, col: 1 } : { row: 1, col: 3 };
    }
    const key = `${coord.row},${coord.col}`;
    if (!roomBuckets.has(key)) roomBuckets.set(key, []);
    roomBuckets.get(key).push({ elf, idx });
  });

  for (const [key, list] of roomBuckets.entries()) {
    const [rStr, cStr] = key.split(',');
    const r = Number(rStr);
    const c = Number(cStr);
    if (!layout.cells[r] || !layout.cells[r][c]) continue;
    const cell = layout.cells[r][c];
    const floorY = cell.y + cell.h - 28;
    const count = Math.min(4, list.length);
    if (c === 2) {
      // Central staircase / shaft: spread multiple unassigned elves cleanly across steps (-22, 0, +22px)
      const shaftXOffsets =
        count === 1 ? [0] : count === 2 ? [-22, 22] : count === 3 ? [-22, 0, 22] : [-22, 0, 22, -11];
      const shaftYOffsets =
        count === 1 ? [0] : count === 2 ? [-10, 6] : count === 3 ? [-14, -2, 10] : [-18, -6, 6, 14];
      for (let k = 0; k < count; k++) {
        drawMiniHqElf(
          ctx,
          cell.cx + shaftXOffsets[k],
          floorY + shaftYOffsets[k],
          pal,
          list[k].elf,
          time,
          list[k].idx
        );
      }
    } else {
      for (let k = 0; k < count; k++) {
        const spread = count === 1 ? 0 : (k - (count - 1) * 0.5) * Math.min(24, (cell.w - 30) / Math.max(1, count - 1));
        drawMiniHqElf(ctx, cell.cx + spread, floorY, pal, list[k].elf, time, list[k].idx);
      }
    }
  }

  // 5b. MRS. CLAUS BESIDE THE HEARTH / KITCHEN (when state.mrsClaus is true!)
  if (state?.mrsClaus) {
    let mrsCell = null;
    for (let r = 0; r < layout.rows && !mrsCell; r++) {
      for (let c = 0; c < layout.cols && !mrsCell; c++) {
        const d = getCellData(r, c);
        if (d.status === 'built' && (d.type === 'kitchen' || d.type === 'mess_hall')) {
          mrsCell = layout.cells[r][c];
        }
      }
    }
    if (!mrsCell) {
      for (let r = 0; r < layout.rows && !mrsCell; r++) {
        for (let c = 0; c < layout.cols && !mrsCell; c++) {
          const d = getCellData(r, c);
          if (d.status === 'built' && d.type === 'quarters') {
            mrsCell = layout.cells[r][c];
          }
        }
      }
    }
    if (!mrsCell) mrsCell = layout.cells[1][1];
    if (mrsCell) {
      drawMrsClausSprite(ctx, mrsCell.x + i(mrsCell.w * 0.3), mrsCell.y + mrsCell.h - 33, pal, time);
    }
  }

  // 5c. STACKED UNREAD MAILBAGS / ENVELOPES (when any wish-letter lacks a verdict)
  const unreadLetters = (Array.isArray(state?.letters) ? state.letters : []).filter((l) => !l?.verdict);
  if (unreadLetters.length > 0) {
    let mailCell = null;
    let mailXFrac = 0.22;
    for (let r = 0; r < layout.rows && !mailCell; r++) {
      for (let c = 0; c < layout.cols && !mailCell; c++) {
        const d = getCellData(r, c);
        if (d.status === 'built' && d.type === 'mailroom') {
          mailCell = layout.cells[r][c];
          mailXFrac = 0.22;
        }
      }
    }
    if (!mailCell) {
      for (let r = 0; r < layout.rows && !mailCell; r++) {
        for (let c = 0; c < layout.cols && !mailCell; c++) {
          const d = getCellData(r, c);
          if (d.status === 'built' && d.type === 'quarters') {
            mailCell = layout.cells[r][c];
            mailXFrac = 0.52;
          }
        }
      }
    }
    if (mailCell) {
      drawUnreadMailStack(
        ctx,
        mailCell.x + i(mailCell.w * mailXFrac),
        mailCell.y + mailCell.h - 24,
        unreadLetters.length,
        pal,
        time
      );
    }
  }

  // Resolve active hovered/selected coordinate for diegetic gold `+` adjacency glow & legend bar
  const validCoord = (coord) =>
    coord &&
    typeof coord.row === 'number' &&
    typeof coord.col === 'number' &&
    layout.cells[coord.row] &&
    layout.cells[coord.row][coord.col]
      ? { row: coord.row, col: coord.col }
      : null;
  const activeCoord = validCoord(hoveredCoord) || validCoord(cursorCoord);
  const activeData = activeCoord ? getCellData(activeCoord.row, activeCoord.col) : null;
  const activeIsBuilt = Boolean(activeData && activeData.status === 'built' && activeData.type && activeData.type !== 'lift');
  const activeNeighbors = [];
  if (activeCoord) {
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [dr, dc] of dirs) {
      const nr = activeCoord.row + dr;
      const nc = activeCoord.col + dc;
      if (nr >= 0 && nr < layout.rows && nc >= 0 && nc < layout.cols) {
        const nd = getCellData(nr, nc);
        if (nd && nd.status === 'built' && nd.type && nd.type !== 'lift') {
          activeNeighbors.push({ cell: layout.cells[nr][nc], data: nd });
        }
      }
    }
  }

  // 6. GLOWING XCOM `+` ADJACENCY CONNECTORS ON SHARED WALLS
  const links = Array.isArray(adjBonuses?.links) ? adjBonuses.links : [];
  const activeLinks = [];
  for (let li = 0; li < links.length; li++) {
    const lnk = links[li];
    const a = layout.cells[lnk?.from?.row]?.[lnk?.from?.col];
    const b = layout.cells[lnk?.to?.row]?.[lnk?.to?.col];
    if (!a || !b) continue;

    const touchesActive = Boolean(
      activeCoord &&
        ((lnk.from.row === activeCoord.row && lnk.from.col === activeCoord.col) ||
          (lnk.to.row === activeCoord.row && lnk.to.col === activeCoord.col))
    );
    if (touchesActive) activeLinks.push(lnk);

    const midX = i((a.cx + b.cx) * 0.5);
    const midY = i((a.cy + b.cy) * 0.5);
    const pulseOn = Math.floor(time * 4 + li) % 2 === 0;
    const badgeCol = touchesActive || pulseOn ? pal.gold : pal.pineLight;

    // Glowing seam highlight along the shared wall
    if (a.row === b.row) {
      px(ctx, midX - 2, Math.min(a.y, b.y) + 8, 4, a.h - 16, badgeCol);
    } else {
      px(ctx, Math.min(a.x, b.x) + 12, midY - 2, a.w - 24, 4, badgeCol);
    }

    // Extra diegetic gold glow halo on active hovered/selected link
    if (touchesActive) {
      ctx.save();
      ctx.fillStyle = pal.gold;
      ctx.globalAlpha = pulseOn ? 0.36 : 0.2;
      ctx.fillRect(midX - 14, midY - 14, 28, 28);
      ctx.restore();
      box(ctx, midX - 11, midY - 11, 22, 22, pal.gold, pal.outline, 2);
      px(ctx, midX - 6, midY - 1, 12, 3, pal.outline);
      px(ctx, midX - 1, midY - 6, 3, 12, pal.outline);
      px(ctx, midX - 5, midY - 1, 10, 2, pal.parchment);
      px(ctx, midX - 1, midY - 5, 2, 10, pal.parchment);
    } else {
      // Crisp 18x18 pulsing `+` badge
      box(ctx, midX - 9, midY - 9, 18, 18, badgeCol, pal.outline, 2);
      px(ctx, midX - 5, midY - 1, 10, 2, pal.outline);
      px(ctx, midX - 1, midY - 5, 2, 10, pal.outline);
      px(ctx, midX - 4, midY - 1, 8, 2, pal.parchment);
      px(ctx, midX - 1, midY - 4, 2, 8, pal.parchment);
    }
  }

  // Diegetic gold `+` adjacency hint pip on shared walls when hovering/selecting a slot next to a built room without an active link
  if (activeCoord && !activeIsBuilt && activeData && (activeData.status === 'empty' || activeData.status === 'excavatable') && activeNeighbors.length > 0) {
    const aCell = layout.cells[activeCoord.row][activeCoord.col];
    const pulseOn = Math.floor(time * 4) % 2 === 0;
    for (const nb of activeNeighbors) {
      const midX = i((aCell.cx + nb.cell.cx) * 0.5);
      const midY = i((aCell.cy + nb.cell.cy) * 0.5);
      ctx.save();
      ctx.fillStyle = pal.gold;
      ctx.globalAlpha = pulseOn ? 0.34 : 0.18;
      ctx.fillRect(midX - 12, midY - 12, 24, 24);
      ctx.restore();
      box(ctx, midX - 9, midY - 9, 18, 18, pulseOn ? pal.gold : pal.uiPanel, pal.outline, 2);
      px(ctx, midX - 4, midY - 1, 8, 2, pulseOn ? pal.outline : pal.gold);
      px(ctx, midX - 1, midY - 4, 2, 8, pulseOn ? pal.outline : pal.gold);
    }
  }

  // 7. WALKABLE SANTA SPRITE (+ Sickness Tell when state.santaSick is true!)
  if (santaActor) {
    const sRow = Math.max(0, Math.min(3, Number(santaActor.row ?? 1)));
    const sCol = Math.max(0, Math.min(4, Number(santaActor.col ?? 1)));
    const r0 = Math.floor(sRow);
    const r1 = Math.min(3, Math.ceil(sRow));
    const c0 = Math.floor(sCol);
    const c1 = Math.min(4, Math.ceil(sCol));
    const rf = sRow - r0;
    const cf = sCol - c0;

    const cell00 = layout.cells[r0][c0];
    const cell01 = layout.cells[r0][c1];
    const cell10 = layout.cells[r1][c0];
    const cell11 = layout.cells[r1][c1];

    const topX = cell00.cx + (cell01.cx - cell00.cx) * cf;
    const botX = cell10.cx + (cell11.cx - cell10.cx) * cf;
    const isSick = Boolean(state?.santaSick);
    const shiver = isSick ? Math.round(Math.sin(time * 28) * 1.5) : 0;
    const wx = i(topX + (botX - topX) * rf) + shiver;

    const floor0 = cell00.y + cell00.h - (r0 === 0 && c0 !== 2 ? 32 : 34);
    const floor1 = cell10.y + cell10.h - 34;
    const wy = i(floor0 + (floor1 - floor0) * rf);

    // Subtle golden lantern halo around Santa underground
    if (sRow >= 0.7) {
      drawWarmLightPool(ctx, wx, wy - 4, 24, pal, time, isSick ? 0.55 : 0.85);
    }

    drawSantaSprite(ctx, wx, wy, pal, era, time * (santaActor.walking ? 2.2 : 1.0));

    // Cute Santa Sickness visual tell: glowing red nose + pixel thermometer + pale shiver lines!
    if (isSick) {
      // Glowing red nose
      px(ctx, wx - 2, wy - 10, 4, 3, pal.crimsonBright);
      px(ctx, wx - 1, wy - 10, 2, 1, pal.parchment);
      // Classic pixel thermometer sticking out from beard
      px(ctx, wx + 4, wy - 7, 8, 2, pal.outline);
      px(ctx, wx + 5, wy - 7, 6, 1, pal.parchment);
      px(ctx, wx + 9, wy - 7, 2, 2, pal.crimsonBright);
      // Shiver arcs beside shoulders
      const shTick = Math.floor(time * 8) % 2;
      px(ctx, wx - 14 - shTick, wy - 10, 2, 6, pal.coldGlow);
      px(ctx, wx + 12 + shTick, wy - 10, 2, 6, pal.coldGlow);
    }
  }

  // 8. DRIFTING SURFACE SNOWFLAKES (Row 0 atmosphere — lean count when hq_cutaway_bg plate is active)
  const flakeCount = hqBgImg ? 20 : 32;
  for (let fl = 0; fl < flakeCount; fl++) {
    const fx = rx - 20 + ((fl * 53 + Math.floor(time * (18 + (fl % 3) * 5))) % (rw + 40));
    const fy = ry - 12 + ((fl * 31 + Math.floor(time * (16 + (fl % 2) * 6))) % Math.max(24, surfY - ry + 12));
    px(ctx, fx, fy, fl % 3 === 0 ? 3 : 2, fl % 3 === 0 ? 3 : 2, fl % 4 === 0 ? pal.parchment : pal.snow);
  }

  // 8b. FESTIVE HQ EXCAVATE / BUILD PIXEL PARTICLE BURSTS
  const hqParticles = Array.isArray(fx?.particles) ? fx.particles : [];
  for (const p of hqParticles) {
    const cell = layout.cells[p.row]?.[p.col];
    if (!cell) continue;
    const ppx = i(cell.cx + p.ox);
    const ppy = i(cell.cy + p.oy);
    const sz = Math.max(2, i(p.size || 4));
    const col = pal[p.colorKey] || pal.gold;
    if (p.star) {
      px(ctx, ppx - sz - 1, ppy - 1, sz * 2 + 2, 4, pal.outline);
      px(ctx, ppx - 1, ppy - sz - 1, 4, sz * 2 + 2, pal.outline);
      px(ctx, ppx - sz, ppy, sz * 2, 2, col);
      px(ctx, ppx, ppy - sz, 2, sz * 2, col);
      px(ctx, ppx, ppy, 2, 2, pal.parchment);
    } else {
      px(ctx, ppx - 1, ppy - 1, sz + 2, sz + 2, pal.outline);
      px(ctx, ppx, ppy, sz, sz, col);
    }
  }

  // 9. HOVER HIGHLIGHT & CRISP SNES SELECTION CURSOR
  if (
    hoveredCoord &&
    layout.cells[hoveredCoord.row] &&
    layout.cells[hoveredCoord.row][hoveredCoord.col] &&
    (!cursorCoord || hoveredCoord.row !== cursorCoord.row || hoveredCoord.col !== cursorCoord.col)
  ) {
    drawXcomSelectionBrackets(ctx, layout.cells[hoveredCoord.row][hoveredCoord.col], pal.parchment, null, time, false);
  }

  if (cursorCoord && layout.cells[cursorCoord.row] && layout.cells[cursorCoord.row][cursorCoord.col]) {
    drawXcomSelectionBrackets(ctx, layout.cells[cursorCoord.row][cursorCoord.col], pal.gold, pal.outline, time, true);
  }

  // Exit camera zoom/pan transform so footer legend bar renders razor-sharp in viewport pixels
  ctx.restore();

  // 10. DIEGETIC 1-LINE COMPACT GOLD `+` ADJACENCY LEGEND BAR (only when hovering/selecting a built or adjacent slot!)
  const showAdjLegend =
    activeCoord &&
    (activeLinks.length > 0 ||
      activeIsBuilt ||
      ((activeData?.status === 'empty' || activeData?.status === 'excavatable') && activeNeighbors.length > 0));
  if (showAdjLegend && rw >= 260 && rh >= 80) {
    const zoomClearLeft = rw >= 400 ? 190 : 12;
    const barRightPad = 12;
    const barH = 28;
    const availW = Math.max(120, rw - zoomClearLeft - barRightPad);
    const barW = Math.min(availW, 680);
    const barX = rx + Math.max(zoomClearLeft, rw - barRightPad - barW);
    const barY = ry + rh - barH - 8;

    let legendText = '';
    if (activeLinks.length > 0) {
      legendText = formatActiveLinkLegend(activeLinks[0], activeLinks.length - 1, barW - 40);
    } else {
      const targetType = activeIsBuilt ? activeData.type : activeNeighbors[0]?.data?.type;
      legendText = getAdjLegendForRoom(targetType, barW - 40);
    }

    bevelBox(ctx, barX, barY, barW, barH, pal.uiPanel, pal.gold, pal.outline, pal.outline, 2);

    // Glowing gold `+` icon badge on the left edge of the legend bar
    const iconX = barX + 8;
    const iconY = barY + 6;
    const iconGlow = Math.floor(time * 4) % 2 === 0;
    box(ctx, iconX, iconY, 16, 16, iconGlow ? pal.gold : pal.ember, pal.outline, 2);
    px(ctx, iconX + 4, iconY + 7, 8, 2, pal.outline);
    px(ctx, iconX + 7, iconY + 4, 2, 8, pal.outline);
    px(ctx, iconX + 5, iconY + 7, 6, 2, pal.parchment);
    px(ctx, iconX + 7, iconY + 5, 2, 6, pal.parchment);

    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const maxTextW = Math.max(80, barW - 38);
    if (typeof ctx.measureText === 'function' && ctx.measureText(legendText).width > maxTextW) {
      legendText =
        activeLinks.length > 0
          ? formatActiveLinkLegend(activeLinks[0], activeLinks.length - 1, 300)
          : getAdjLegendForRoom(activeIsBuilt ? activeData.type : activeNeighbors[0]?.data?.type, 300);
    }
    ctx.fillStyle = pal.outline;
    ctx.fillText(legendText, barX + 31, barY + i(barH * 0.5) + 1);
    ctx.fillStyle = pal.gold;
    ctx.fillText(legendText, barX + 30, barY + i(barH * 0.5));
  }

  ctx.restore();
}

/* ============================================================================
 * 12. 3 VISUAL DIFFICULTY CARD ILLUSTRATIONS ('cozy', 'classic', 'nightmare')
 * ========================================================================== */

/**
 * Draws a tall, atmospheric 16-bit SNES pixel illustration for one of the 3 Start Campaign
 * difficulty cards ('cozy', 'classic', 'nightmare') with optional golden SNES selection frame.
 */
export function drawDifficultyCardArt(ctx, w, h, palOrKey, diffId = 'classic', selected = false, time = 0) {
  const pal = getPalette(palOrKey);
  const cw = Math.max(96, i(w || 220));
  const ch = Math.max(96, i(h || 180));
  const mode = diffId === 'grinch' ? 'nightmare' : diffId === 'cozy' ? 'cozy' : diffId === 'nightmare' ? 'nightmare' : 'classic';

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Clip cleanly inside card art bounds
  ctx.beginPath();
  ctx.rect(0, 0, cw, ch);
  ctx.clip();

  const horizonY = i(ch * 0.66);
  const diffAssetKey =
    mode === 'cozy' ? 'diff_cozy' : mode === 'nightmare' ? 'diff_nightmare' : 'diff_challenging';
  const diffImg = getAsset(diffAssetKey);

  if (diffImg) {
    drawCoverImage(ctx, diffImg, 0, 0, cw, ch, 0.5);

    // Subtle live weather FX over the 16-bit difficulty plate so every card breathes!
    if (mode === 'cozy') {
      for (let fl = 0; fl < 18; fl++) {
        const fx = (fl * 37 + Math.floor(Math.sin(time + fl) * 6)) % cw;
        const fy = (fl * 23 + Math.floor(time * 14)) % ch;
        px(ctx, fx < 0 ? fx + cw : fx, fy, 2, 2, fl % 4 === 0 ? pal.parchment : pal.snow);
      }
    } else if (mode === 'classic') {
      for (let fl = 0; fl < 26; fl++) {
        const fx = (fl * 29 + Math.floor(time * 38)) % cw;
        const fy = (fl * 19 + Math.floor(time * 30)) % ch;
        px(ctx, fx, fy, 3, 2, fl % 5 === 0 ? pal.coldGlow : pal.snow);
      }
    } else {
      const flash = Math.floor(time * 1.6) % 5 === 0 && (time * 8) % 2 < 0.7;
      if (flash) {
        ctx.fillStyle = 'rgba(255, 224, 180, 0.10)';
        ctx.fillRect(0, 0, cw, ch);
      }
      for (let fl = 0; fl < 42; fl++) {
        const fx = (fl * 19 + Math.floor(time * (112 + (fl % 4) * 16))) % cw;
        const fy = (fl * 13 + Math.floor(time * (56 + (fl % 3) * 12))) % ch;
        const col = fl % 7 === 0 ? pal.crimsonBright : fl % 3 === 0 ? pal.coldGlow : pal.snow;
        px(ctx, fx, fy, 5, 2, col);
      }
    }
  } else if (mode === 'cozy') {
    // 1. Peaceful starry winter night sky
    px(ctx, 0, 0, cw, ch, pal.skyDeep);
    px(ctx, 0, i(ch * 0.42), cw, horizonY - i(ch * 0.42), pal.coldBlue);

    // Warm golden full moon
    const mx = i(cw * 0.78);
    const my = i(ch * 0.22);
    box(ctx, mx - 13, my - 13, 26, 26, pal.gold, pal.outline, 2);
    px(ctx, mx - 9, my - 9, 14, 14, pal.parchment);

    // Gentle stars
    for (let st = 0; st < 16; st++) {
      const sx = 10 + ((st * 41) % Math.max(16, cw - 20));
      const sy = 8 + ((st * 19) % Math.max(16, horizonY - 24));
      px(ctx, sx, sy, 2, 2, st % 3 === 0 ? pal.gold : pal.snow);
    }

    // Soft snow-blanketed hill
    px(ctx, 0, horizonY, cw, ch - horizonY, pal.snow);
    px(ctx, 0, horizonY, cw, 3, pal.parchment);
    px(ctx, 0, horizonY + 12, cw, ch - horizonY - 12, pal.coldGlow);

    // Flanking snow-laden pines
    drawPineTree(ctx, i(cw * 0.14), horizonY + 8, 2, pal, true);
    drawPineTree(ctx, i(cw * 0.88), horizonY + 10, 2, pal, true);

    // Cozy timber cabin
    const cabW = Math.min(92, i(cw * 0.48));
    const cabH = Math.min(54, i(ch * 0.34));
    const cabX = i(cw * 0.5 - cabW * 0.5);
    const cabY = horizonY - cabH + 14;

    // Chimney + curling smoke
    box(ctx, cabX + cabW - 18, cabY - 18, 12, 22, pal.hearthBrick, pal.outline, 2);
    drawSmokePlume(ctx, cabX + cabW - 12, cabY - 20, pal, time * 0.7, 1);

    // Cabin walls
    bevelBox(ctx, cabX, cabY, cabW, cabH, pal.woodMid, pal.woodLight, pal.woodDark, pal.outline, 2);
    // Thick snow-blanketed gable roof
    box(ctx, cabX - 8, cabY - 10, cabW + 16, 12, pal.crimson, pal.outline, 2);
    px(ctx, cabX - 6, cabY - 10, cabW + 12, 5, pal.snow);
    px(ctx, cabX - 4, cabY - 14, cabW + 8, 5, pal.snow);

    // Glowing golden hearth window + warm firelight spill on the snow!
    const winX = cabX + 10;
    const winY = cabY + 14;
    const winW = Math.max(20, i(cabW * 0.34));
    const winH = Math.max(18, i(cabH * 0.42));
    box(ctx, winX, winY, winW, winH, pal.gold, pal.outline, 2);
    px(ctx, winX + 3, winY + 3, winW - 6, winH - 6, Math.floor(time * 5) % 2 === 0 ? pal.warmGlow : pal.gold);
    px(ctx, winX + i(winW * 0.5) - 1, winY + 2, 2, winH - 4, pal.outline);
    px(ctx, winX + 2, winY + i(winH * 0.5) - 1, winW - 4, 2, pal.outline);
    // Warm stepped spill onto snow
    ctx.globalAlpha = 0.28;
    px(ctx, winX - 6, cabY + cabH, winW + 16, 14, pal.gold);
    ctx.globalAlpha = 0.16;
    px(ctx, winX - 12, cabY + cabH + 10, winW + 28, 10, pal.ember);
    ctx.globalAlpha = 1;

    // Cabin door with festive pine wreath & red bow
    const doorX = cabX + cabW - 26;
    const doorY = cabY + cabH - 28;
    box(ctx, doorX, doorY, 18, 28, pal.woodDark, pal.outline, 2);
    box(ctx, doorX + 4, doorY + 6, 10, 10, pal.pine, pal.outline, 1);
    px(ctx, doorX + 7, doorY + 9, 4, 4, pal.woodDark);
    px(ctx, doorX + 7, doorY + 5, 4, 3, pal.crimsonBright);

    // Gentle slow falling snow
    for (let fl = 0; fl < 18; fl++) {
      const fx = (fl * 37 + Math.floor(Math.sin(time + fl) * 6)) % cw;
      const fy = (fl * 23 + Math.floor(time * 14)) % ch;
      px(ctx, fx < 0 ? fx + cw : fx, fy, 2, 2, pal.snow);
    }
  } else if (mode === 'classic') {
    // 1. Crisp twilight sky + rising 16-bit Aurora
    px(ctx, 0, 0, cw, ch, pal.skyDeep);
    px(ctx, 0, i(ch * 0.36), cw, horizonY - i(ch * 0.36), pal.coldBlue);
    for (let ax = 8; ax < cw - 8; ax += 14) {
      const wave = Math.round(Math.sin(ax * 0.05 + time * 1.4) * 7);
      ctx.globalAlpha = 0.34;
      px(ctx, ax, i(ch * 0.14) + wave, 10, 14, pal.pineLight);
      ctx.globalAlpha = 0.24;
      px(ctx, ax, i(ch * 0.22) + wave, 10, 10, pal.coldGlow);
    }
    ctx.globalAlpha = 1;

    // Distant twilight pine ridge
    for (let rx0 = 0; rx0 < cw; rx0 += 28) {
      const rh0 = 16 + ((rx0 * 11) % 24);
      px(ctx, rx0, horizonY - rh0, 26, rh0, pal.bg);
      px(ctx, rx0 + 4, horizonY - rh0 - 4, 16, 6, pal.pine);
    }

    // Steep snowy mountain pass sweeping down left-to-right
    for (let sx = 0; sx < cw; sx += 8) {
      const slopeY = horizonY - 12 + i((sx / cw) * 26);
      px(ctx, sx, slopeY, 8, ch - slopeY, pal.snow);
      px(ctx, sx, slopeY, 8, 3, pal.parchment);
      px(ctx, sx, slopeY + 14, 8, ch - slopeY - 14, pal.coldGlow);
    }

    // Pine silhouettes framing the ridge
    drawPineTree(ctx, i(cw * 0.12), horizonY + 4, 2, pal, true);
    drawPineTree(ctx, i(cw * 0.9), horizonY + 20, 2, pal, true);

    // Loaded sleigh + two harnessed reindeer ready on the pass
    const slX = i(cw * 0.34);
    const slY = horizonY + 12;
    drawMiniParkedSleigh(ctx, slX, slY, pal, time);
    // Harness reins
    px(ctx, slX + 16, slY - 10, 38, 2, pal.gold);
    drawReindeer(ctx, slX + 44, slY - 4, pal, time, 0, false);
    drawReindeer(ctx, slX + 70, slY - 1, pal, time, 1, true);

    // Brisk diagonal snow
    for (let fl = 0; fl < 28; fl++) {
      const fx = (fl * 29 + Math.floor(time * 42)) % cw;
      const fy = (fl * 19 + Math.floor(time * 34)) % ch;
      px(ctx, fx, fy, 3, 2, pal.snow);
    }
  } else {
    // 'nightmare': Rich billowing multi-shade dark-violet/crimson storm clouds + crisp lightning + howling blizzard
    const flash = Math.floor(time * 1.6) % 5 === 0 && (time * 8) % 2 < 0.85;
    px(ctx, 0, 0, cw, ch, '#14081c');
    px(ctx, 0, i(ch * 0.34), cw, horizonY - i(ch * 0.34), '#210e2b');
    drawDitherBand(ctx, 0, i(ch * 0.32), cw, 6, '#210e2b', 4, 1);

    // Rich billowing multi-shade dark-violet/crimson storm clouds (ZERO flat brown band!)
    const cloudDrift = Math.round(Math.sin(time * 0.9) * 5);
    const puffs = [
      { cx0: 0.12, cy0: 0.16, rx0: 36, ry0: 18 },
      { cx0: 0.34, cy0: 0.12, rx0: 44, ry0: 21 },
      { cx0: 0.58, cy0: 0.15, rx0: 46, ry0: 22 },
      { cx0: 0.82, cy0: 0.13, rx0: 40, ry0: 19 },
      { cx0: 0.22, cy0: 0.25, rx: 38, ry0: 16 },
      { cx0: 0.50, cy0: 0.24, rx: 42, ry0: 17 },
      { cx0: 0.76, cy0: 0.26, rx: 36, ry0: 16 },
    ];
    for (let pi = 0; pi < puffs.length; pi++) {
      const p = puffs[pi];
      const pcx = i(cw * p.cx0) + (pi % 2 === 0 ? cloudDrift : -cloudDrift);
      const pcy = i(ch * p.cy0);
      // Stepped dark-violet cloud body
      for (let dy = -p.ry0; dy <= p.ry0; dy += 2) {
        const span = Math.floor(p.rx0 * Math.sqrt(Math.max(0, 1 - (dy * dy) / (p.ry0 * p.ry0))));
        if (span <= 0) continue;
        const col =
          dy > p.ry0 * 0.45
            ? (flash ? '#a62648' : '#6b1a3b') // crimson-violet storm underbelly
            : dy > 0
              ? '#431545' // mid plum-violet
              : '#290f33'; // deep storm violet
        px(ctx, pcx - span, pcy + dy, span * 2, 2, col);
      }
    }

    // Crisp jagged lightning bolt (always vivid, intensifies during storm flash!)
    const lx0 = i(cw * 0.67) + (flash ? 0 : 2);
    const boltVerts = [
      [lx0, i(ch * 0.14)],
      [lx0 - 10, i(ch * 0.28)],
      [lx0 - 2, i(ch * 0.31)],
      [lx0 - 15, i(ch * 0.47)],
      [lx0 - 7, i(ch * 0.49)],
      [lx0 - 20, i(ch * 0.64)],
    ];
    // Clean stepped pixel halo following ONLY the lightning bolt segments (zero rectangular box!)
    for (let seg = 0; seg < boltVerts.length - 1; seg++) {
      const [x1, y1] = boltVerts[seg];
      const [x2, y2] = boltVerts[seg + 1];
      const steps = Math.max(4, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 3));
      const wBolt = seg < 2 ? 4 : seg < 4 ? 3 : 2;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const bx = i(x1 + (x2 - x1) * t);
        const by = i(y1 + (y2 - y1) * t);
        ctx.globalAlpha = flash ? 0.32 : 0.16;
        px(ctx, bx - 4, by - 2, wBolt + 8, 6, pal.crimsonBright);
        ctx.globalAlpha = flash ? 0.42 : 0.22;
        px(ctx, bx - 2, by - 1, wBolt + 4, 5, pal.ember);
      }
    }
    // Halo along the secondary side fork
    ctx.globalAlpha = flash ? 0.28 : 0.14;
    px(ctx, lx0 - 12, i(ch * 0.34) - 2, 13, 6, pal.crimsonBright);
    px(ctx, lx0 - 5, i(ch * 0.36) - 2, 10, 6, pal.crimsonBright);
    px(ctx, lx0 - 1, i(ch * 0.38) - 1, 7, 9, pal.crimsonBright);
    ctx.globalAlpha = 1;
    // Draw stepped pixel lightning segments + fork branch
    for (let seg = 0; seg < boltVerts.length - 1; seg++) {
      const [x1, y1] = boltVerts[seg];
      const [x2, y2] = boltVerts[seg + 1];
      const steps = Math.max(4, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 3));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const bx = i(x1 + (x2 - x1) * t);
        const by = i(y1 + (y2 - y1) * t);
        const wBolt = seg < 2 ? 4 : seg < 4 ? 3 : 2;
        px(ctx, bx - 1, by - 1, wBolt + 2, 4, pal.gold);
        px(ctx, bx, by, wBolt, 3, flash ? pal.snow : pal.parchment);
      }
    }
    // Secondary crisp side fork
    px(ctx, lx0 - 10, i(ch * 0.34), 9, 2, pal.gold);
    px(ctx, lx0 - 3, i(ch * 0.36), 6, 2, pal.parchment);
    px(ctx, lx0 + 1, i(ch * 0.38), 3, 6, pal.gold);

    // Jagged frozen ice cliffs
    for (let cx0 = 0; cx0 < cw; cx0 += 22) {
      const ch0 = 26 + ((cx0 * 17) % 34);
      px(ctx, cx0, horizonY - ch0, 20, ch0, pal.outline);
      px(ctx, cx0 + 2, horizonY - ch0 + 2, 12, ch0 - 4, pal.skyDeep);
      px(ctx, cx0 + 2, horizonY - ch0 + 2, 4, 10, pal.coldGlow);
    }

    // Dark windswept snowdrift foreground
    px(ctx, 0, horizonY, cw, ch - horizonY, pal.coldBlue);
    px(ctx, 0, horizonY, cw, 3, pal.snow);
    px(ctx, 0, horizonY + 10, cw, ch - horizonY - 10, pal.skyDeep);

    // Wind-bent dark pine silhouettes
    for (const px0 of [i(cw * 0.16), i(cw * 0.82)]) {
      px(ctx, px0, horizonY - 12, 4, 22, pal.outline);
      px(ctx, px0 - 6, horizonY - 18, 18, 6, pal.outline);
      px(ctx, px0 - 2, horizonY - 26, 16, 6, pal.outline);
      px(ctx, px0 + 4, horizonY - 33, 12, 6, pal.outline);
    }

    // Lone swaying crimson-lit iron lantern on frost post
    const postX = i(cw * 0.5);
    const sway = Math.round(Math.sin(time * 7) * 3);
    px(ctx, postX - 2, horizonY - 40, 4, 52, pal.outline);
    px(ctx, postX - 2, horizonY - 40, 18, 4, pal.outline);
    // Lantern halo
    ctx.globalAlpha = Math.floor(time * 9) % 2 === 0 ? 0.34 : 0.2;
    px(ctx, postX + 4 + sway, horizonY - 40, 24, 24, pal.crimsonBright);
    ctx.globalAlpha = 1;
    // Lantern body
    box(ctx, postX + 11 + sway, horizonY - 34, 10, 13, pal.crimsonBright, pal.outline, 2);
    px(ctx, postX + 14 + sway, horizonY - 30, 4, 5, pal.gold);

    // Dense howling diagonal wind-driven snow streaks
    for (let fl = 0; fl < 58; fl++) {
      const fx = (fl * 19 + Math.floor(time * (128 + (fl % 4) * 18))) % cw;
      const fy = (fl * 13 + Math.floor(time * (62 + (fl % 3) * 14))) % ch;
      const col = fl % 7 === 0 ? pal.crimsonBright : fl % 3 === 0 ? pal.coldGlow : pal.snow;
      px(ctx, fx, fy, 6, 2, col);
      px(ctx, fx + 4, fy + 2, 4, 2, col);
    }
  }

  // Crisp outer 2px espresso border
  px(ctx, 0, 0, cw, 2, pal.outline);
  px(ctx, 0, ch - 2, cw, 2, pal.outline);
  px(ctx, 0, 0, 2, ch, pal.outline);
  px(ctx, cw - 2, 0, 2, ch, pal.outline);

  // Pulsing Golden SNES Selection Frame when selected === true
  if (selected) {
    const pulseCol = Math.floor(time * 5) % 2 === 0 ? pal.gold : pal.parchment;
    px(ctx, 2, 2, cw - 4, 3, pulseCol);
    px(ctx, 2, ch - 5, cw - 4, 3, pulseCol);
    px(ctx, 2, 2, 3, ch - 4, pulseCol);
    px(ctx, cw - 5, 2, 3, ch - 4, pulseCol);
    // Corner starlight blocks
    const cs = 8;
    box(ctx, 2, 2, cs, cs, pal.gold, pal.outline, 1);
    box(ctx, cw - 2 - cs, 2, cs, cs, pal.gold, pal.outline, 1);
    box(ctx, 2, ch - 2 - cs, cs, cs, pal.gold, pal.outline, 1);
    box(ctx, cw - 2 - cs, ch - 2 - cs, cs, cs, pal.gold, pal.outline, 1);
  }

  ctx.restore();
}

/* ============================================================================
 * 13. COMPACT HEARTH STRIP (Top Header Mini 3-Zone Arch + >=14px Readout)
 * ========================================================================== */

/**
 * Draws the compact horizontal Hearth Arch bar designed for the top header (~360x40px):
 * - Left: Mini stepped 3-zone Cold (<0.75) / Warm Gold Sweet Spot (0.75-1.25) / Overheated (>1.25) arch + needle
 *   driven strictly by projected Generosity Ratio (`midRatio`) — NEVER conflating high Belief with Overheated!
 * - Right: Crisp >= 14px `HEARTH: SWEET SPOT` / `HEARTH: COLD` / `HEARTH: OVERHEATED` readout
 */
export function drawCompactHearthStrip(ctx, rect = {}, palOrKey = null, belief = 50, forecastRange = null, time = 0) {
  const pal = getPalette(palOrKey);
  const rx = i(rect.x || 0);
  const ry = i(rect.y || 0);
  const rw = Math.max(200, i(rect.w || 360));
  const rh = Math.max(32, i(rect.h || 40));

  const clampedBelief = Math.max(0, Math.min(100, Number(belief) || 0));
  const bRound = Math.round(clampedBelief);

  // Derive projected Generosity Ratio from forecastRange (supports { minRatio, maxRatio } and legacy { min, max } pct)
  let minRatio = 0.85;
  let maxRatio = 1.15;
  let hasForecast = false;
  if (forecastRange && Number.isFinite(forecastRange.minRatio) && Number.isFinite(forecastRange.maxRatio)) {
    minRatio = Math.max(0, Math.min(2.5, Number(forecastRange.minRatio)));
    maxRatio = Math.max(minRatio, Math.min(2.5, Number(forecastRange.maxRatio)));
    hasForecast = true;
  } else if (forecastRange && Number.isFinite(forecastRange.min) && Number.isFinite(forecastRange.max)) {
    minRatio = Math.max(0, Math.min(2.5, Number(forecastRange.min) / 50));
    maxRatio = Math.max(minRatio, Math.min(2.5, Number(forecastRange.max) / 50));
    hasForecast = true;
  }
  const midRatio = (minRatio + maxRatio) / 2;

  let zoneLabel = 'SWEET SPOT';
  let zoneCol = pal.gold;
  let flameMode = 'warm';
  if (midRatio < 0.78) {
    zoneLabel = 'COLD';
    zoneCol = pal.coldGlow;
    flameMode = 'cold';
  } else if (midRatio > 1.22) {
    zoneLabel = 'OVERHEATED';
    zoneCol = pal.crimsonBright;
    flameMode = 'hot';
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Outer beveled wooden header badge
  bevelBox(ctx, rx, ry, rw, rh, pal.uiPanel, pal.woodLight, pal.outline, pal.outline, 2);

  // Left: Mini Stepped 3-Zone Hearth Arch Gauge (Generosity Ratio 0.0 -> 2.0)
  const gaugeX = rx + 10;
  const gaugeW = Math.min(104, Math.max(72, i(rw * 0.28)));
  const gaugeBaseY = ry + rh - 7;
  const archR = i(gaugeW * 0.42);
  const archCx = gaugeX + i(gaugeW * 0.5);

  // Draw stepped 16-bit semi-circular arch segments (Cold <0.78, Gold 0.78..1.22, Overheated >1.22)
  const segments = 18;
  for (let s = 0; s < segments; s++) {
    const t = (s + 0.5) / segments;
    const ratio = t * 2.0;
    const ang = Math.PI + t * Math.PI;
    const sx = archCx + i(Math.cos(ang) * archR);
    const sy = gaugeBaseY + i(Math.sin(ang) * (rh * 0.52));
    let segCol = pal.gold;
    if (ratio < 0.78) segCol = pal.coldBlue;
    else if (ratio > 1.22) segCol = pal.crimsonBright;

    px(ctx, sx - 3, sy - 3, 6, 6, pal.outline);
    px(ctx, sx - 2, sy - 2, 4, 4, segCol);
  }

  // Optional forecastRange golden bracket pips on the arch
  if (hasForecast) {
    for (const boundRatio of [minRatio, maxRatio]) {
      const t = Math.max(0, Math.min(1, boundRatio / 2.0));
      const ang = Math.PI + t * Math.PI;
      const fx = archCx + i(Math.cos(ang) * (archR + 4));
      const fy = gaugeBaseY + i(Math.sin(ang) * (rh * 0.52 + 3));
      px(ctx, fx - 2, fy - 2, 4, 4, pal.parchment);
    }
  }

  // Tiny flickering hearth flame at arch hub
  drawPixelFlame(ctx, archCx, gaugeBaseY + 1, 1, pal, time, flameMode);

  // Stepped pixel needle pointing to projected Generosity Ratio (with gentle flicker)
  const wobble = Math.sin(time * 8) * 0.015;
  const needleT = Math.max(0, Math.min(1, midRatio / 2.0 + wobble));
  const needleAng = Math.PI + needleT * Math.PI;
  for (let step = 4; step <= archR - 2; step += 3) {
    const nx = archCx + i(Math.cos(needleAng) * step);
    const ny = gaugeBaseY + i(Math.sin(needleAng) * (step * 0.62));
    px(ctx, nx - 1, ny - 1, 3, 3, pal.outline);
    px(ctx, nx, ny, 2, 2, pal.parchment);
  }
  box(ctx, archCx - 3, gaugeBaseY - 3, 6, 6, zoneCol, pal.outline, 1);

  // Vertical divider between arch and text readout
  const divX = gaugeX + gaugeW + 8;
  px(ctx, divX, ry + 6, 2, rh - 12, pal.outline);
  px(ctx, divX + 2, ry + 6, 1, rh - 12, pal.woodMid);

  // Right: Crisp >= 14px Readout (`Auto-deliver: about X of Y kids` when available)
  const textX = divX + 10;
  const maxTextW = rx + rw - textX - 8;
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const hasCounts =
    forecastRange &&
    Number.isFinite(Number(forecastRange.expectedLanded)) &&
    Number.isFinite(Number(forecastRange.estimatedDemand));
  const fullLabel = hasCounts
    ? `Auto-deliver: about ${forecastRange.expectedLanded} of ${forecastRange.estimatedDemand} kids`
    : `HEARTH: ${zoneLabel}`;
  const midLabel = hasCounts
    ? `Auto: ~${forecastRange.expectedLanded}/${forecastRange.estimatedDemand} kids`
    : zoneLabel;
  const finalLabel =
    ctx.measureText(fullLabel).width <= maxTextW
      ? fullLabel
      : ctx.measureText(midLabel).width <= maxTextW
        ? midLabel
        : zoneLabel;

  // 1px espresso drop shadow for crisp readability
  ctx.fillStyle = pal.outline;
  ctx.fillText(finalLabel, textX + 1, ry + i(rh * 0.5) + 1);
  ctx.fillStyle = zoneCol;
  ctx.fillText(finalLabel, textX, ry + i(rh * 0.5));

  ctx.restore();
}

/* ============================================================================
 * 14. EXPRESSIVE LATE-SNES CHARACTER PORTRAITS (Santa, Mrs. Claus & Every Elf!)
 * ========================================================================== */

/**
 * Draws a warm, multi-shaded Late-Era Super Nintendo (1994-1996) 16-bit character portrait
 * directly inspired by the Director's beloved scarf-and-glasses pixel kid reference.
 *
 * Scales cleanly to any square `size` (e.g. 64x64, 96x96, 128x128) on an integer 32x32 logical grid:
 * - Warm fireplace corner (left) vs. snowy winter window (right) mini-backdrop
 * - Multi-shaded face, expressive eyes with crisp white specular glint, blinking & breathing bob
 * - Santa (`isSanta === true`): Era-evolving Caveman fur hood -> Classic red cap -> Brass goggles -> Heirloom star cap
 * - Mrs. Claus (`profile.isMrsClaus || profile.id === 'mrs_claus'`): Cozy silver bun, holly pin & golden spectacles
 * - Every Elf (`profile.portrait || profile`): hairColor, skinTone, hatStyle (all 8), scarfColor, glasses, freckles
 */
export function drawCharacterPortrait(ctx, size = 64, palOrKey = null, profile = {}, isSanta = false, time = 0) {
  const pal = getPalette(palOrKey);
  const s = Math.max(32, i(size || 64));
  const traits = (profile && typeof profile.portrait === 'object' && profile.portrait) ? profile.portrait : (profile || {});
  const isMrsClaus = !isSanta && (Boolean(profile?.isMrsClaus) || profile?.id === 'mrs_claus' || profile?.name === 'Mrs. Claus');
  const era = Math.max(1, Math.min(4, Number(profile?.era ?? traits?.era ?? 1)));
  const generation = Math.max(1, Math.min(4, Number(profile?.generation ?? traits?.generation ?? era)));
  const isSick = Boolean(profile?.sick || profile?.santaSick);

  const seed = hashStr(profile?.id || profile?.name || (isSanta ? 'santa' : isMrsClaus ? 'mrs_claus' : 'elf'));
  const u = Math.max(1, Math.floor(s / 32));
  const ox = i((s - u * 32) * 0.5);
  const oy = i((s - u * 32) * 0.5);

  // Helper to paint on the 32x32 logical pixel grid
  const p = (gx, gy, gw, gh, col) => {
    if (!col || gw <= 0 || gh <= 0) return;
    ctx.fillStyle = col;
    ctx.fillRect(ox + i(gx) * u, oy + i(gy) * u, i(gw) * u, i(gh) * u);
  };

  // Subtle breathing bob & natural per-character blinking
  const breath = Math.floor(time * 2.2 + (seed % 5)) % 4 === 0 ? 1 : 0;
  const blinkPhase = (time + (seed % 17) * 0.27) % 4.2;
  const isBlinking = blinkPhase > 4.02;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Outer SNES beveled portrait frame
  const frameBorder = Math.max(2, u);
  bevelBox(ctx, 0, 0, s, s, pal.woodDark, pal.gold, pal.outline, pal.outline, frameBorder);

  // 16-Bit Pixel-Art Portrait Plates (2x2 Santa Heirs Sheet + Mrs. Claus + 2x2 Elf Sheet) with procedural fallback
  const innerPad = frameBorder + 2;
  const innerSize = Math.max(8, s - innerPad * 2);
  if (isSanta) {
    const santasSheet = getAsset('portrait_santas_sheet');
    if (santasSheet) {
      const quad = Math.max(0, Math.min(3, generation - 1));
      const qCol = quad % 2;
      const qRow = Math.floor(quad / 2);
      const qw = Math.floor(santasSheet.naturalWidth / 2);
      const qh = Math.floor(santasSheet.naturalHeight / 2);
      // Inset ~3.5% inside each quadrant to crop cleanly past outer border (16px) and center pine divider (±12px)
      const insetX = Math.max(4, Math.round(qw * 0.035));
      const insetY = Math.max(4, Math.round(qh * 0.035));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        santasSheet,
        qCol * qw + insetX,
        qRow * qh + insetY,
        Math.max(1, qw - insetX * 2),
        Math.max(1, qh - insetY * 2),
        innerPad,
        innerPad,
        innerSize,
        innerSize
      );

      // Clean frame-corner COLD pixel badge + soft cool-blue corner frost tint (face stays unobstructed)
      if (isSick) {
        const innerR = innerPad + innerSize;
        const cornerLen = Math.max(8, Math.round(innerSize * 0.28));
        ctx.save();
        // Soft cool-blue corner frost tint along frame edges only
        ctx.fillStyle = pal.coldGlow;
        ctx.globalAlpha = 0.26;
        px(ctx, innerPad, innerPad, cornerLen, Math.max(2, Math.round(cornerLen * 0.22)), pal.coldGlow);
        px(ctx, innerPad, innerPad, Math.max(2, Math.round(cornerLen * 0.22)), cornerLen, pal.coldGlow);
        px(ctx, innerR - cornerLen, innerPad, cornerLen, Math.max(2, Math.round(cornerLen * 0.22)), pal.coldGlow);
        px(ctx, innerR - Math.max(2, Math.round(cornerLen * 0.22)), innerPad, Math.max(2, Math.round(cornerLen * 0.22)), cornerLen, pal.coldGlow);
        px(ctx, innerPad, innerR - Math.max(2, Math.round(cornerLen * 0.22)), cornerLen, Math.max(2, Math.round(cornerLen * 0.22)), pal.coldGlow);
        px(ctx, innerPad, innerR - cornerLen, Math.max(2, Math.round(cornerLen * 0.22)), cornerLen, pal.coldGlow);
        px(ctx, innerR - cornerLen, innerR - Math.max(2, Math.round(cornerLen * 0.22)), cornerLen, Math.max(2, Math.round(cornerLen * 0.22)), pal.coldGlow);
        px(ctx, innerR - Math.max(2, Math.round(cornerLen * 0.22)), innerR - cornerLen, Math.max(2, Math.round(cornerLen * 0.22)), cornerLen, pal.coldGlow);
        // Subtle icy inner rim wash
        ctx.globalAlpha = 0.16;
        px(ctx, innerPad, innerPad, innerSize, 2, pal.coldBlue);
        px(ctx, innerPad, innerR - 2, innerSize, 2, pal.coldBlue);
        px(ctx, innerPad, innerPad, 2, innerSize, pal.coldBlue);
        px(ctx, innerR - 2, innerPad, 2, innerSize, pal.coldBlue);
        ctx.restore();

        // Crisp top-left corner COLD pixel badge (3x5 bitmap glyphs — zero ctx.font usage)
        const gp = Math.max(1, Math.floor(s / 48));
        const padX = Math.max(2, gp * 2);
        const padY = Math.max(2, gp);
        const glyphs = [
          ['111', '100', '100', '100', '111'], // C
          ['111', '101', '101', '101', '111'], // O
          ['100', '100', '100', '100', '111'], // L
          ['110', '101', '101', '101', '110'], // D
        ];
        const gw = (glyphs.length * 3 + (glyphs.length - 1)) * gp;
        const gh = 5 * gp;
        const cbw = gw + padX * 2;
        const cbh = gh + padY * 2;
        const cbx = innerPad + 2;
        const cby = innerPad + 2;
        box(ctx, cbx, cby, cbw, cbh, pal.skyDeep, pal.outline, 1);
        px(ctx, cbx + 1, cby + 1, cbw - 2, 1, pal.coldGlow);
        px(ctx, cbx + 1, cby + cbh - 2, cbw - 2, 1, pal.coldBlue);
        let gx = cbx + padX;
        const gy = cby + padY;
        for (const glyph of glyphs) {
          for (let ry = 0; ry < glyph.length; ry++) {
            const row = glyph[ry];
            for (let rx = 0; rx < row.length; rx++) {
              if (row[rx] === '1') {
                px(ctx, gx + rx * gp, gy + ry * gp, gp, gp, '#ffffff');
              }
            }
          }
          gx += 4 * gp;
        }
      }

      // Subtle generation badge pip in bottom-right corner inside the frame
      const bSz = Math.max(8, Math.round(s * 0.18));
      const bx = s - innerPad - bSz - 1;
      const by = s - innerPad - bSz - 1;
      const badgeFill =
        generation === 1 ? pal.ember : generation === 2 ? pal.crimson : generation === 3 ? pal.gold : pal.coldGlow;
      const badgeCore =
        generation === 1 ? pal.gold : generation === 2 ? pal.parchment : generation === 3 ? pal.parchment : '#ffffff';
      box(ctx, bx, by, bSz, bSz, badgeFill, pal.outline, 1);
      px(ctx, bx + Math.max(2, i(bSz * 0.3)), by + Math.max(2, i(bSz * 0.3)), Math.max(2, i(bSz * 0.4)), Math.max(2, i(bSz * 0.4)), badgeCore);

      ctx.restore();
      return;
    }
  } else if (isMrsClaus) {
    const mrsImg = getAsset('portrait_mrs_claus');
    if (mrsImg) {
      drawCoverImage(ctx, mrsImg, innerPad, innerPad, innerSize, innerSize, 0.35);
      // Subtle pixel starry-night indigo corner vignette + crisp golden pixel frame
      ctx.save();
      const vLen = Math.max(4, Math.round(innerSize * 0.14));
      const vStep = Math.max(2, Math.round(vLen * 0.5));
      ctx.globalAlpha = 0.62;
      px(ctx, innerPad, innerPad, vLen, vStep, pal.outline);
      px(ctx, innerPad, innerPad, vStep, vLen, pal.outline);
      px(ctx, innerPad + innerSize - vLen, innerPad, vLen, vStep, pal.outline);
      px(ctx, innerPad + innerSize - vStep, innerPad, vStep, vLen, pal.outline);
      px(ctx, innerPad, innerPad + innerSize - vStep, vLen, vStep, pal.outline);
      px(ctx, innerPad, innerPad + innerSize - vLen, vStep, vLen, pal.outline);
      px(ctx, innerPad + innerSize - vLen, innerPad + innerSize - vStep, vLen, vStep, pal.outline);
      px(ctx, innerPad + innerSize - vStep, innerPad + innerSize - vLen, vStep, vLen, pal.outline);
      ctx.globalAlpha = 0.92;
      px(ctx, innerPad, innerPad, innerSize, 2, pal.gold);
      px(ctx, innerPad, innerPad + innerSize - 2, innerSize, 2, pal.gold);
      px(ctx, innerPad, innerPad, 2, innerSize, pal.gold);
      px(ctx, innerPad + innerSize - 2, innerPad, 2, innerSize, pal.gold);
      const twinkle = isReducedMotionActive() ? 0 : Math.floor(time * 2.5) % 2;
      const stCol = twinkle === 0 ? pal.parchment : pal.gold;
      const stColAlt = twinkle === 0 ? pal.gold : pal.parchment;
      px(ctx, innerPad + 3, innerPad + 3, 2, 2, stCol);
      px(ctx, innerPad + innerSize - 5, innerPad + 3, 2, 2, stColAlt);
      px(ctx, innerPad + 4, innerPad + innerSize - 5, 1, 1, pal.parchment);
      px(ctx, innerPad + innerSize - 5, innerPad + innerSize - 5, 1, 1, pal.coldGlow);
      ctx.restore();
      ctx.restore();
      return;
    }
  } else {
    const elfSheet = getAsset('portrait_elves_sheet');
    if (elfSheet) {
      const quad = seed % 4;
      const qCol = quad % 2;
      const qRow = Math.floor(quad / 2);
      const qw = Math.floor(elfSheet.naturalWidth / 2);
      const qh = Math.floor(elfSheet.naturalHeight / 2);
      // Inset ~3.5% inside each 160x160 quadrant to crop cleanly past any #141e18 divider seams
      const insetX = Math.max(4, Math.round(qw * 0.035));
      const insetY = Math.max(4, Math.round(qh * 0.035));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        elfSheet,
        qCol * qw + insetX,
        qRow * qh + insetY,
        Math.max(1, qw - insetX * 2),
        Math.max(1, qh - insetY * 2),
        innerPad,
        innerPad,
        innerSize,
        innerSize
      );
      ctx.restore();
      return;
    }
  }

  // 1. COZY CABIN MINI-BACKDROP (Warm Fireplace Corner on Left + Snowy Window on Right!)
  // Warm cabin plank interior
  p(1, 1, 30, 30, pal.woodDark);
  for (let wy = 4; wy < 30; wy += 5) {
    p(1, wy, 30, 1, pal.outline);
    p(1, wy + 1, 30, 1, pal.woodMid);
  }

  // Left: Stone fireplace hearth corner + flickering warm fire glow
  p(1, 13, 8, 18, pal.hearthBrick);
  p(1, 12, 9, 2, pal.woodLight); // tiny mantel
  p(1, 19, 6, 12, pal.outline);
  const flick = Math.floor(time * 8 + (seed % 3)) % 2;
  p(2, 24 - flick, 4, 6 + flick, pal.ember);
  p(3, 26 - flick, 2, 4 + flick, pal.gold);
  // Warm firelight glow cast onto backdrop
  ctx.globalAlpha = 0.22;
  p(6, 12, 7, 16, pal.warmGlow || pal.gold);
  ctx.globalAlpha = 1;

  // Right: Frosty Winter Window with falling snow pixel & distant star
  p(21, 3, 10, 12, pal.woodMid);
  p(22, 4, 8, 10, pal.skyDeep);
  p(22, 9, 8, 5, pal.coldBlue);
  p(22, 12, 8, 2, pal.snow); // snow sill
  p(25, 4, 1, 10, pal.woodLight); // window muntin
  p(22, 8, 8, 1, pal.woodLight);
  // Tiny twinkling star & falling snowflake in window
  p(23, 5, 1, 1, pal.gold);
  const snowY = 5 + (Math.floor(time * 4 + (seed % 7)) % 7);
  p(27 + (snowY % 2), snowY, 1, 1, pal.snow);

  // 2. RESOLVE CHARACTER COLORS (3-step SNES shading)
  const skinMid = isSanta ? pal.skin : isMrsClaus ? pal.skin : (traits.skinTone || pal.skin);
  const skinHi = shadeHex(skinMid, 18);
  const skinSh = shadeHex(skinMid, -28);

  const hairMid = isSanta
    ? pal.parchment
    : isMrsClaus
      ? pal.snow
      : (traits.hairColor || pal.hair);
  const hairHi = isSanta ? '#ffffff' : isMrsClaus ? pal.parchment : shadeHex(hairMid, 24);
  const hairSh = isSanta ? pal.parchmentShade : isMrsClaus ? pal.coldGlow : shadeHex(hairMid, -28);

  const scarfMid = isSanta
    ? (era === 1 ? pal.woodLight : pal.crimson)
    : isMrsClaus
      ? pal.crimson
      : (traits.scarfColor || pal.pine);
  const scarfHi = shadeHex(scarfMid, 24);
  const scarfSh = shadeHex(scarfMid, -32);

  // 3. SHOULDERS, COAT & COZY RIBBED SCARF (Director's Scarf-and-Glasses Signature!)
  const by = breath;
  const coatCol = isSanta
    ? (era === 1 ? pal.woodMid : pal.crimson)
    : isMrsClaus
      ? pal.crimson
      : shadeHex(scarfMid, -42);
  const coatHi = shadeHex(coatCol, 20);

  // Shoulders silhouette
  p(6, 24 + by, 20, 7, pal.outline);
  p(7, 25 + by, 18, 6, coatCol);
  p(8, 25 + by, 5, 5, coatHi);
  if (isSanta) {
    // Vertical fur or gold coat trim
    p(14, 25 + by, 4, 6, era === 1 ? pal.parchmentShade : era >= 3 ? pal.gold : pal.parchment);
  } else if (isMrsClaus) {
    // Cozy cream lace collar & shawl
    p(10, 24 + by, 12, 3, pal.parchment);
    p(12, 26 + by, 8, 2, pal.parchmentShade);
  } else {
    // Chunky Ribbed Winter Scarf wrapped snugly around neck (just like the reference!)
    p(8, 22 + by, 16, 6, pal.outline);
    p(9, 23 + by, 14, 4, scarfMid);
    // Stepped vertical knit ribs & bright highlight
    for (let rx0 = 10; rx0 <= 20; rx0 += 3) {
      p(rx0, 23 + by, 1, 4, scarfHi);
      p(rx0 + 1, 24 + by, 1, 3, scarfSh);
    }
    // Draped scarf tail
    p(17, 26 + by, 5, 5, pal.outline);
    p(18, 26 + by, 3, 5, scarfMid);
    p(19, 27 + by, 1, 3, scarfHi);
  }

  // 4. HEAD, EARS & 3-STEP SHADED FACE
  const hy = 9 + by;
  // Back hair layer (for longer styles / Mrs. Claus)
  if (isMrsClaus || (!isSanta && (traits.hatStyle === 'shawl_hood' || traits.hatStyle === 'ribbon_cap'))) {
    p(8, hy + 2, 16, 12, pal.outline);
    p(9, hy + 3, 14, 10, hairSh);
  }

  // Elf pointed ears peeking out (for elves!)
  if (!isSanta && !isMrsClaus) {
    p(7, hy + 5, 2, 3, pal.outline);
    p(8, hy + 6, 1, 1, skinMid);
    p(23, hy + 5, 2, 3, pal.outline);
    p(23, hy + 6, 1, 1, skinSh);
  }

  // Head silhouette & 3-step shading (lit left from fireplace, shaded right!)
  p(9, hy, 14, 14, pal.outline);
  p(10, hy + 1, 12, 12, skinMid);
  p(10, hy + 1, 4, 10, skinHi); // warm firelight cheek highlight
  p(19, hy + 2, 3, 10, skinSh); // cool right-side shadow
  p(11, hy + 12, 10, 1, skinSh); // chin shadow

  // Rosy cheeks
  p(10, hy + 8, 2, 2, pal.crimsonBright);
  p(20, hy + 8, 2, 2, pal.crimsonBright);

  // Optional cute freckles
  if (traits.freckles && !isSanta) {
    p(11, hy + 8, 1, 1, skinSh);
    p(13, hy + 9, 1, 1, skinSh);
    p(19, hy + 8, 1, 1, skinSh);
    p(21, hy + 9, 1, 1, skinSh);
  }

  // 5. EXPRESSIVE EYES WITH CRISP WHITE SPECULAR GLINT (+ BLINKING!)
  if (isBlinking) {
    p(11, hy + 6, 3, 1, pal.outline);
    p(18, hy + 6, 3, 1, pal.outline);
  } else {
    // Left eye
    p(11, hy + 5, 3, 3, pal.outline);
    p(11, hy + 5, 1, 1, '#ffffff'); // crisp SNES specular glint!
    p(12, hy + 7, 1, 1, pal.coldBlue);
    // Right eye
    p(18, hy + 5, 3, 3, pal.outline);
    p(18, hy + 5, 1, 1, '#ffffff'); // crisp SNES specular glint!
    p(19, hy + 7, 1, 1, pal.coldBlue);
  }

  // Eyebrows
  const browCol = isSanta ? pal.parchment : isMrsClaus ? pal.snow : hairSh;
  p(11, hy + 3, 3, 1, browCol);
  p(18, hy + 3, 3, 1, browCol);

  // Round Pixel Spectacles (Mrs. Claus or `traits.glasses === true`!)
  if (isMrsClaus || (!isSanta && traits.glasses)) {
    const frameCol = isMrsClaus ? pal.gold : pal.outline;
    // Left lens frame
    p(10, hy + 4, 5, 1, frameCol);
    p(10, hy + 8, 5, 1, frameCol);
    p(10, hy + 4, 1, 5, frameCol);
    p(14, hy + 4, 1, 5, frameCol);
    // Bridge
    p(15, hy + 6, 2, 1, frameCol);
    // Right lens frame
    p(17, hy + 4, 5, 1, frameCol);
    p(17, hy + 8, 5, 1, frameCol);
    p(17, hy + 4, 1, 5, frameCol);
    p(21, hy + 4, 1, 5, frameCol);
    // Subtle cyan lens sheen
    p(11, hy + 5, 1, 1, '#ffffff');
    p(18, hy + 5, 1, 1, '#ffffff');
  }

  // Nose & Mouth / Santa's Fluffy Multi-Shaded Beard!
  if (isSanta) {
    // Fluffy Santa mustache & full 3-shade beard
    p(9, hy + 9, 14, 7, pal.outline);
    p(10, hy + 9, 12, 6, pal.parchment);
    p(11, hy + 10, 10, 3, '#ffffff');
    p(11, hy + 13, 10, 2, pal.parchmentShade);
    p(13, hy + 15, 6, 2, pal.parchment);
    // Jolly nose (glowing red if sick!)
    p(15, hy + 7, 2, 2, isSick ? pal.crimsonBright : pal.crimson);
    p(15, hy + 7, 1, 1, pal.parchment);
    // Cute pixel thermometer when Santa is sick
    if (isSick) {
      p(18, hy + 10, 7, 2, pal.outline);
      p(19, hy + 10, 5, 1, '#ffffff');
      p(22, hy + 10, 2, 1, pal.crimsonBright);
    }
  } else {
    // Warm cheerful smile
    p(15, hy + 8, 2, 1, skinSh);
    p(14, hy + 10, 4, 1, pal.outline);
    p(15, hy + 10, 2, 1, pal.crimsonBright);
  }

  // 6. HAIR BANGS & DISTINCTIVE HEADWEAR (Santa Eras 1-4 / Mrs. Claus Bun / All 8 Elf Hat Styles!)
  if (isSanta) {
    if (era === 1) {
      // Era 1 Caveman Heavy Fur Hood
      p(7, hy - 4, 18, 7, pal.outline);
      p(8, hy - 3, 16, 5, pal.woodMid);
      p(9, hy - 2, 10, 2, pal.woodLight);
      p(8, hy + 1, 16, 2, pal.parchmentShade); // shaggy fur rim
      p(8, hy + 2, 2, 8, pal.woodDark); // hood side flaps
      p(22, hy + 2, 2, 8, pal.woodDark);
    } else {
      // Classic Crimson Santa Cap with fluffy white fur trim & pom-pom
      p(8, hy - 5, 16, 7, pal.outline);
      p(9, hy - 4, 14, 5, pal.crimson);
      p(10, hy - 3, 8, 2, pal.crimsonBright);
      // Fluffy white trim band
      p(8, hy, 16, 3, pal.outline);
      p(9, hy + 1, 14, 2, '#ffffff');
      p(9, hy + 2, 14, 1, pal.parchmentShade);
      // Drooping pom-pom on right
      p(23, hy - 2, 4, 4, pal.outline);
      p(24, hy - 1, 2, 2, '#ffffff');

      if (era === 3) {
        // Era 3 Gleaming Brass Tinker Goggles on brow!
        p(9, hy - 1, 14, 3, pal.outline);
        p(10, hy - 1, 5, 3, pal.gold);
        p(17, hy - 1, 5, 3, pal.gold);
        p(11, hy, 3, 1, pal.coldGlow);
        p(18, hy, 3, 1, pal.coldGlow);
      } else if (era >= 4) {
        // Era 4 Heirloom North Star Emblem!
        const starCol = Math.floor(time * 4) % 2 === 0 ? pal.gold : pal.coldGlow;
        p(15, hy - 3, 2, 3, starCol);
        p(14, hy - 2, 4, 1, starCol);
        p(15, hy - 2, 2, 1, '#ffffff');
      }
    }
  } else if (isMrsClaus) {
    // Cozy silver hair swept into a top bun + holly berry pin
    p(8, hy - 1, 16, 4, pal.outline);
    p(9, hy, 14, 3, hairMid);
    p(10, hy, 8, 1, hairHi);
    // Top bun
    p(12, hy - 6, 8, 6, pal.outline);
    p(13, hy - 5, 6, 4, hairMid);
    p(14, hy - 4, 4, 2, hairHi);
    // Holly leaves & crimson berry pin
    p(19, hy - 3, 3, 2, pal.pineLight);
    p(20, hy - 2, 2, 2, pal.crimsonBright);
  } else {
    // Elf Hair Bangs under hat
    p(9, hy + 1, 14, 3, hairMid);
    p(10, hy + 1, 5, 2, hairHi);
    p(19, hy + 1, 3, 2, hairSh);

    const hatStyle = traits.hatStyle || 'pointy_knit';
    if (hatStyle === 'fur_cap') {
      // Caveman fur-lined trapper cap with ear flaps
      p(7, hy - 4, 18, 6, pal.outline);
      p(8, hy - 3, 16, 4, pal.woodMid);
      p(9, hy - 2, 10, 2, pal.woodLight);
      p(8, hy, 16, 2, pal.parchmentShade);
      p(8, hy + 2, 2, 6, pal.woodMid);
      p(22, hy + 2, 2, 6, pal.woodMid);
    } else if (hatStyle === 'pom_beanie') {
      // Chunky ribbed winter beanie + fluffy pom
      p(8, hy - 4, 16, 6, pal.outline);
      p(9, hy - 3, 14, 4, scarfMid);
      p(10, hy - 2, 6, 2, scarfHi);
      p(8, hy, 16, 2, scarfSh);
      p(14, hy - 7, 4, 3, pal.outline);
      p(15, hy - 6, 2, 2, pal.parchment);
    } else if (hatStyle === 'shawl_hood') {
      // Draped hearth-keeper shawl hood
      p(7, hy - 4, 18, 7, pal.outline);
      p(8, hy - 3, 16, 4, scarfMid);
      p(9, hy - 2, 10, 2, scarfHi);
      p(7, hy + 2, 3, 11, scarfSh);
      p(22, hy + 2, 3, 11, scarfSh);
    } else if (hatStyle === 'ribbon_cap') {
      // Festive cap with bright satin ribbon bow
      p(8, hy - 4, 16, 6, pal.outline);
      p(9, hy - 3, 14, 4, pal.crimson);
      p(10, hy - 2, 8, 2, pal.crimsonBright);
      p(8, hy, 16, 2, pal.gold);
      p(20, hy - 2, 4, 3, pal.crimsonBright);
      p(21, hy - 1, 2, 1, pal.gold);
    } else if (hatStyle === 'ranger_brim') {
      // Wide-brimmed winter scout hat + pine sprig
      p(6, hy, 20, 2, pal.outline);
      p(7, hy, 18, 1, pal.pine);
      p(9, hy - 5, 14, 5, pal.outline);
      p(10, hy - 4, 12, 4, pal.pine);
      p(11, hy - 3, 6, 2, pal.pineLight);
      p(19, hy - 3, 3, 2, pal.gold); // feather/sprig
    } else if (hatStyle === 'baker_toque') {
      // Puffy white hearth-baker chef toque!
      p(8, hy - 7, 16, 8, pal.outline);
      p(9, hy - 6, 14, 6, '#ffffff');
      p(10, hy - 5, 4, 4, pal.parchment);
      p(18, hy - 5, 4, 4, pal.parchmentShade);
      p(9, hy, 14, 2, pal.parchmentShade);
    } else if (hatStyle === 'tinker_goggles') {
      // Leather tinker cap + gleaming brass goggles!
      p(8, hy - 4, 16, 6, pal.outline);
      p(9, hy - 3, 14, 4, pal.woodMid);
      p(9, hy - 1, 14, 3, pal.outline);
      p(10, hy - 1, 5, 3, pal.gold);
      p(17, hy - 1, 5, 3, pal.gold);
      p(11, hy, 3, 1, pal.coldGlow);
      p(18, hy, 3, 1, pal.coldGlow);
    } else {
      // Default 'pointy_knit': Classic pointed elf knit hat with pom-pom
      p(8, hy - 3, 16, 5, pal.outline);
      p(10, hy - 6, 12, 4, pal.outline);
      p(9, hy - 2, 14, 3, pal.pine);
      p(11, hy - 5, 10, 3, pal.pineLight);
      p(9, hy, 14, 2, pal.crimsonBright);
      p(21, hy - 6, 4, 4, pal.outline);
      p(22, hy - 5, 2, 2, pal.parchment);
    }
  }

  ctx.restore();
}
