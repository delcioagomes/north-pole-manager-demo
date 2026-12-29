/**
 * North Pole Manager — 16-Bit Pixel-Art Plate Asset Preloader & Cover Renderer
 * Pure ES module. Safely preloads all 8 Chrono Trigger / Metal Slug pixel-art plates
 * in browser environments while degrading to `null` in headless Node (`tests/soak.mjs`).
 */

const ASSET_MANIFEST = {
  title_keyart: './assets/title_keyart.png',
  title_cabin: './assets/title_cabin.png',
  diff_cozy: './assets/diff_cozy.png',
  diff_challenging: './assets/diff_challenging.png',
  diff_nightmare: './assets/diff_nightmare.png',
  hq_cutaway_bg: './assets/hq_cutaway_bg.png',
  rooftop_skyline: './assets/rooftop_skyline.png',
  world_map: './assets/world_map.png',
  portrait_santa: './assets/portrait_santa.png',
  portrait_santas_sheet: './assets/portrait_santas_sheet.png',
  portrait_mrs_claus: './assets/portrait_mrs_claus.png',
  portrait_elves_sheet: './assets/portrait_elves_sheet.png',
  portrait_kids_sheet: './assets/portrait_kids_sheet.png',
};

const cache = new Map();
let preloaded = false;

function isBrowserImageAvailable() {
  return typeof Image !== 'undefined';
}

function loadOne(key) {
  if (!isBrowserImageAvailable()) return null;
  if (cache.has(key)) return cache.get(key);
  const src = ASSET_MANIFEST[key];
  if (!src) return null;
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  cache.set(key, img);
  return img;
}

/**
 * Kicks off preloading for all 8 pixel-art plates in browser environments.
 * Safe no-op in headless Node.
 */
export function preloadAllAssets() {
  if (!isBrowserImageAvailable()) return false;
  if (!preloaded) {
    preloaded = true;
    for (const key of Object.keys(ASSET_MANIFEST)) {
      loadOne(key);
    }
  }
  return true;
}

/**
 * Returns the loaded HTMLImageElement for `key` ONLY when `img.complete && img.naturalWidth > 0`.
 * Otherwise triggers preload (in browser) and returns `null` so procedural fallback renders seamlessly.
 */
export function getAsset(key) {
  if (!isBrowserImageAvailable()) return null;
  const img = cache.get(key) || loadOne(key);
  if (!img) return null;
  if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
    return img;
  }
  return null;
}

/**
 * Draws `img` into destination rectangle `(x, y, w, h)` using CSS `object-fit: cover`
 * math with horizontal centering and configurable vertical alignment `alignY` (0 = top, 0.5 = center, 1 = bottom).
 */
export function drawCoverImage(ctx, img, x, y, w, h, alignY = 0.5) {
  if (!ctx || !img || !img.complete || !(img.naturalWidth > 0) || !(img.naturalHeight > 0)) {
    return false;
  }
  if (w <= 0 || h <= 0) return false;

  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const destAspect = w / h;
  const imgAspect = iw / ih;

  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;

  if (imgAspect > destAspect) {
    // Source is wider than destination — crop left/right equally
    sw = ih * destAspect;
    sx = (iw - sw) * 0.5;
  } else {
    // Source is taller than destination — crop top/bottom using alignY
    sh = iw / destAspect;
    const clampedAlign = Math.max(0, Math.min(1, Number(alignY)));
    sy = (ih - sh) * clampedAlign;
  }

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    img,
    Math.round(sx),
    Math.round(sy),
    Math.max(1, Math.round(sw)),
    Math.max(1, Math.round(sh)),
    Math.round(x),
    Math.round(y),
    Math.max(1, Math.round(w)),
    Math.max(1, Math.round(h))
  );
  return true;
}

// Kick off background preload immediately upon browser module import
preloadAllAssets();
