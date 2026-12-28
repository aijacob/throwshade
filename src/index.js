import { findBoxes, snapBox } from './detect.js';
import { measure, guessScale, plausible } from './fit.js';

export { findBoxes, snapBox, measure, guessScale };
export { paint, shadowMask, boxCoverage } from './model.js';
export { parseShadow, parseColor, toCss, layerToCss, hex } from './css.js';
export { KNOWN } from './known.js';
export { formats, format } from './format.js';

const onWhite = (img) => {
  // Transparent screenshots: paint them on white, as a viewer would.
  const d = img.data;
  let clear = false;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { clear = true; break; }
  if (!clear) return img;
  const out = new Uint8ClampedArray(d.length);
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255;
    for (let k = 0; k < 3; k++) out[i + k] = 255 + (d[i + k] - 255) * a;
    out[i + 3] = 255;
  }
  return { ...img, data: out };
};

/**
 * Prepare a picture once, then measure as many boxes as you like.
 * image is {width, height, data, dpi?, lossy?}. Set lossy for JPEG and WebP.
 */
export function open(image, { scale = 0 } = {}) {
  const img = onWhite(image);
  const noisy = !!image.lossy;
  const guess = scale || guessScale(img);
  // Compression breaks letters and lines into specks, so be pickier about size there.
  const boxes = findBoxes(img, { noisy, minSide: (noisy ? 26 : 14) * (guess || 1) });
  const cache = new Map();
  let engine = null;
  let locked = 0;

  const once = (box, s, neighbours) => {
    s ||= locked;
    const r = measure(img, box, { boxes, noisy, scale: s, engine, neighbours });
    if (noisy) r.lossy = true;
    // Every shadow in one screenshot was drawn the same way, so settle that question early.
    if (!engine && r.engine && r.confidence === 'high' && r.strength > 12 && (r.match || r.fit.rms < 0.4)) engine = r.engine;
    // A design-system match with several layers also gives away the screen's pixel density.
    if (!s && r.match && r.layers.length > 1 && r.confidence === 'high') locked = r.scale;
    return r;
  };
  const near = (a, b) => {
    const dx = Math.max(a.x - b.x - b.w, b.x - a.x - a.w, 0);
    const dy = Math.max(a.y - b.y - b.h, b.y - a.y - a.h, 0);
    const inside = a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;
    return !inside && Math.hypot(dx, dy) < 130 * (guess || 1);
  };
  const asNeighbour = (r) => {
    const s = r.scale;
    const radius = (typeof r.radius === 'number' ? r.radius : Math.max(...r.radius)) * s;
    return {
      box: { x: r.box.x, y: r.box.y, w: r.box.width, h: r.box.height, r: radius },
      engine: r.engine,
      layers: r.layers.map((l) => ({ x: l.x * s, y: l.y * s, blur: l.blur * s, spread: l.spread * s, color: [...l.color, l.alpha] })),
    };
  };
  const good = (r) => r && !r.error && r.layers.length && r.confidence === 'high' && r.strength > 3 && r.layers.every(plausible);

  return {
    img,
    noisy,
    boxes,
    scale: guess,
    /** The smallest box under a point, in image pixels. */
    at(x, y) {
      const hit = boxes.filter((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
      return hit.sort((a, b) => a.w * a.h - b.w * b.h)[0] || null;
    },
    /** Measure one box, allowing for shadows that nearby boxes cast into its space. */
    measure(box, opts = {}) {
      const s = opts.scale || scale || 0;
      const key = (b) => `${b.x},${b.y},${b.w},${b.h},${s}`;
      const first = (b) => {
        if (!cache.has(key(b))) cache.set(key(b), once(b, s, []));
        return cache.get(key(b));
      };
      const done = 'done:' + key(box);
      if (cache.has(done)) return cache.get(done);
      let r = first(box);
      const settled = r.match || (r.layers?.every(plausible) && r.fit.rms < (noisy ? 2.2 : 0.36));
      if (!r.error && !settled) {
        const around = boxes.filter((b) => b !== box && near(b, box) && near(box, b) && Math.min(b.w, b.h) >= 24 * (guess || 1));
        // Alike neighbours were already handled together. Look for ones that differ.
        const alike = (b) => Math.abs(b.w - box.w) < box.w * 0.35 && Math.abs(b.h - box.h) < box.h * 0.35;
        const big = (b) => b.w * b.h > box.w * box.h * 0.1;
        const strangers = around.filter((b) => !alike(b) && big(b)).slice(0, 4).map(first).filter(good);
        if (strangers.length) {
          const again = once(box, s, strangers.map(asNeighbour));
          if (!again.error && again.fit.rms < r.fit.rms * 1.5 + 0.12) r = again;
        }
      }
      cache.set(done, r);
      return r;
    },
  };
}

/** Is this a real shadow on a real box, or a letter, an icon, a compression smudge? */
export const convincing = (r) =>
  !r.error && r.layers.length > 0 && r.strength >= 2 && r.fit.rms < 6 && r.fit.within2 >= (r.lossy ? 0.6 : 0.9) && Math.min(r.size.width, r.size.height) >= 20;

/** Measure every box that casts a shadow. */
export function measureAll(image, opts = {}) {
  const shot = open(image, opts);
  const small = 20 * (shot.scale || 1);
  return shot.boxes.filter((b) => Math.min(b.w, b.h) >= small).map((b) => shot.measure(b, opts)).filter(convincing);
}
