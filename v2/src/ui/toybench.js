// North Pole Manager v2 — Hand-Finish Toybench Skill Overlay Controller
// Modularized out of game.js (Sprint 11B). Uses crisp drawToySilhouette() & >= 14px labels.

import { getPalette } from '../art/palette.js';
import { drawToySilhouette } from '../art/sprites.js';
import {
  unlockAudio,
  playClick,
  playStamp,
  playDeliveryChime,
} from '../audio/sfx.js';

const TOYBENCH_TOYS = [
  { name: 'TIN TRAIN', type: 'train' },
  { name: 'PLUSH BEAR', type: 'bear' },
  { name: 'CLOCK ROBOT', type: 'robot' },
  { name: 'SNOW GLOBE', type: 'globe' },
  { name: 'WOODEN SLED', type: 'sled' },
];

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

  function updateHud() {
    if (!tb) return;
    const activeIdx = Math.min(tb.toys.length, tb.resolvedCount + 1);
    const bonusPct = Math.round((tb.stars / tb.toys.length) * 12);
    if (countLabelEl) countLabelEl.textContent = `${activeIdx} / ${tb.toys.length}`;
    if (starsLabelEl) starsLabelEl.textContent = `${tb.stars} / ${tb.toys.length}`;
    if (bonusLabelEl) bonusLabelEl.textContent = `+${bonusPct}%`;
    if (btnStampEl) btnStampEl.disabled = tb.finishedAt !== null;
  }

  function draw(time) {
    if (!tb || !canvasEl) return;
    const ctx = canvasEl.getContext('2d');
    const palKey = getPaletteKey();
    const pal = getPalette(palKey);
    const w = canvasEl.width;
    const h = canvasEl.height;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Cozy workshop backdrop
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);

    // Wooden bench top & conveyor track
    ctx.fillStyle = pal.woodDark;
    ctx.fillRect(0, 148, w, h - 148);
    ctx.fillStyle = pal.woodMid;
    ctx.fillRect(0, 72, w, 76);
    ctx.fillStyle = pal.woodLight;
    ctx.fillRect(0, 72, w, 4);
    ctx.fillRect(0, 144, w, 4);

    // Scrolling plank notches on conveyor
    ctx.fillStyle = pal.woodDark;
    const plankOff = Math.floor((time * 180) % 48);
    for (let px = -48 + plankOff; px < w + 48; px += 48) {
      ctx.fillRect(px, 76, 4, 68);
    }

    // Golden Polish Zone
    const zx1 = Math.round(tb.zoneMin * w);
    const zx2 = Math.round(tb.zoneMax * w);
    const zw = zx2 - zx1;
    const pulse = 0.25 + 0.12 * Math.sin(time * 8);
    ctx.fillStyle = pal.gold;
    ctx.globalAlpha = pulse;
    ctx.fillRect(zx1, 52, zw, 108);
    ctx.globalAlpha = 1;

    ctx.strokeStyle = pal.gold;
    ctx.lineWidth = 3;
    ctx.strokeRect(zx1 + 1, 53, zw - 2, 106);

    ctx.font = 'bold 14px monospace';
    ctx.fillStyle = pal.gold;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('GOLDEN POLISH ZONE', Math.round((zx1 + zx2) / 2), 40);

    // Draw gliding pixel-art toys using drawToySilhouette()
    for (const t of tb.toys) {
      const cx = Math.round(t.x * w);
      if (cx < -70 || cx > w + 70) continue;
      const cy = 108;

      ctx.save();
      if (t.status === 'missed') {
        ctx.globalAlpha = 0.42;
      }

      // Subtle wooden coaster beneath toy silhouette
      ctx.fillStyle = pal.outline;
      ctx.fillRect(cx - 26, cy + 16, 52, 8);
      ctx.fillStyle = t.status === 'starred' ? pal.gold : pal.woodLight;
      ctx.fillRect(cx - 24, cy + 18, 48, 4);

      drawToySilhouette(ctx, cx, cy, t.type, palKey, t.status === 'starred');
      ctx.restore();

      ctx.font = 'bold 14px monospace';
      ctx.fillStyle = t.status === 'starred' ? pal.gold : pal.parchment;
      ctx.textAlign = 'center';
      ctx.fillText(t.name, cx, cy + 44);
    }

    // Sparkle particles
    for (const p of tb.particles) {
      ctx.fillStyle = pal.gold;
      ctx.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 2, 5, 5);
    }

    // Feedback banner (>= 14px)
    if (tb.banner) {
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = tb.banner.kind === 'hit' ? pal.gold : pal.crimsonBright;
      ctx.fillText(tb.banner.text, Math.round(w / 2), 204);
    } else {
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = pal.snow;
      ctx.fillText(
        'PRESS [SPACE] OR CLICK WHEN A TOY ENTERS THE GOLDEN ZONE',
        Math.round(w / 2),
        204
      );
    }

    ctx.restore();
  }

  function open() {
    const st = getState();
    if (!st || st.year < 2) return false;

    openFlag = true;
    tb = {
      toys: TOYBENCH_TOYS.map((item, idx) => ({
        name: item.name,
        type: item.type,
        idx,
        // Spaced cleanly along the workbench conveyor (~1.15s apart, ~6s total)
        x: -0.12 - idx * 0.62,
        status: 'pending', // 'pending' | 'starred' | 'missed'
        flash: 0,
      })),
      speed: 0.54, // normalized width per second
      zoneMin: 0.41,
      zoneMax: 0.59,
      stars: 0,
      resolvedCount: 0,
      particles: [],
      banner: null,
      finishedAt: null,
    };

    if (modalEl) modalEl.classList.remove('hidden');
    updateHud();
    draw(getElapsedSec());
    return true;
  }

  function close(commit = false) {
    const current = tb;
    openFlag = false;
    tb = null;
    if (modalEl) modalEl.classList.add('hidden');

    if (commit && current) {
      const st = getState();
      const bonus = Math.round((current.stars / current.toys.length) * 12) / 100;
      if (typeof onCommit === 'function' && st) {
        onCommit({
          bonus,
          stars: current.stars,
          total: current.toys.length,
          year: st.year,
        });
      }
    }
  }

  function stamp() {
    if (!tb || !openFlag || tb.finishedAt !== null) return;

    // Find the pending toy closest to the golden polish zone center (0.50)
    let best = null;
    let bestDist = Infinity;
    for (const t of tb.toys) {
      if (t.status !== 'pending') continue;
      const d = Math.abs(t.x - 0.5);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    if (!best) return;
    if (best.x < 0.08) {
      playClick();
      tb.banner = { text: 'TOO EARLY!', kind: 'miss', life: 0.65 };
      return;
    }

    if (best.x >= tb.zoneMin && best.x <= tb.zoneMax) {
      best.status = 'starred';
      best.flash = 0.5;
      tb.stars += 1;
      tb.resolvedCount += 1;
      playStamp(true);
      tb.banner = { text: `STAR STAMPED! (${best.name})`, kind: 'hit', life: 0.75 };
      const cw = canvasEl ? canvasEl.width : 780;
      for (let k = 0; k < 12; k++) {
        const a = (Math.PI * 2 * k) / 12;
        tb.particles.push({
          x: best.x * cw,
          y: 108,
          vx: Math.cos(a) * (65 + (k % 3) * 35),
          vy: Math.sin(a) * (65 + (k % 3) * 35) - 35,
          life: 0.5,
        });
      }
    } else {
      best.status = 'missed';
      best.flash = 0.35;
      tb.resolvedCount += 1;
      playClick();
      tb.banner = {
        text: best.x < tb.zoneMin ? 'TOO EARLY!' : 'TOO LATE!',
        kind: 'miss',
        life: 0.65,
      };
    }

    if (tb.resolvedCount >= tb.toys.length) {
      tb.finishedAt = getElapsedSec();
      playDeliveryChime(tb.stars >= 3);
    }
    updateHud();
  }

  function step(dt, elapsedSec) {
    if (!tb || !openFlag) return;

    for (const t of tb.toys) {
      t.x += tb.speed * dt;
      if (t.flash > 0) t.flash = Math.max(0, t.flash - dt);
      if (t.status === 'pending' && t.x > tb.zoneMax + 0.06) {
        t.status = 'missed';
        tb.resolvedCount += 1;
        tb.banner = { text: 'SLIPPED BY!', kind: 'miss', life: 0.55 };
        updateHud();
        if (tb.resolvedCount >= tb.toys.length && tb.finishedAt === null) {
          tb.finishedAt = elapsedSec;
          playDeliveryChime(tb.stars >= 3);
        }
      }
    }

    tb.particles = tb.particles.filter((p) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 180 * dt;
      return p.life > 0;
    });

    if (tb.banner) {
      tb.banner.life -= dt;
      if (tb.banner.life <= 0) tb.banner = null;
    }

    if (tb.finishedAt !== null && elapsedSec - tb.finishedAt >= 0.7) {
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
  };
}
