// Working backwards from pixels to CSS: given a box, find the shadow that painted it.
import { minimise, solve } from './math.js';
import { shadowMask, boxCoverage } from './model.js';
import { KNOWN } from './known.js';
import { parseShadow, toCss, hex } from './css.js';

const ROOT3 = Math.sqrt(3);
// Preference for the tidy numbers people type, in squared colour levels.
const TIDY = 0.0012;

const COLORS = [
  [[0, 0, 0], 'black'],
  [[255, 255, 255], 'white'],
  [[15, 23, 42], 'slate 900'],
  [[17, 24, 39], 'gray 900'],
  [[24, 24, 27], 'zinc 900'],
  [[50, 50, 93], 'Stripe navy'],
  [[31, 38, 135], 'glass blue'],
];

const KNOWN_LAYERS = KNOWN.map(([system, name, css]) => ({ system, name, css, layers: parseShadow(css) }));

const mid = (list) => {
  const s = [...list].sort((a, b) => a - b);
  return s[s.length >> 1];
};

/** Signed distance from a pixel centre to a rounded box. Negative inside. */
export function boxDistance(b, r, px, py) {
  const qx = Math.abs(px - b.x - b.w / 2) - b.w / 2 + r;
  const qy = Math.abs(py - b.y - b.h / 2) - b.h / 2 + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

const grow = (b, k) => ({ ...b, x: b.x - k, y: b.y - k, w: b.w + 2 * k, h: b.h + 2 * k });

/** Median colour along the middle of each side, k pixels out from the box edge. */
function sideColors(img, b, k) {
  const { width: W, height: H, data: d } = img;
  const out = [];
  const take = (n, at) => {
    const c = [[], [], []];
    const m = Math.min(48, Math.max(6, Math.floor(n * 0.6)));
    for (let i = 0; i < m; i++) {
      const [x, y] = at(Math.floor(n * 0.2 + (n * 0.6 * (i + 0.5)) / m));
      if (x < 0 || y < 0 || x >= W || y >= H) return null;
      const o = (y * W + x) * 4;
      for (let j = 0; j < 3; j++) c[j].push(d[o + j]);
    }
    const med = c.map(mid);
    let off = 0;
    for (let i = 0; i < c[0].length; i++) if (Math.max(...med.map((v, j) => Math.abs(c[j][i] - v))) > 2) off++;
    med.steady = 1 - off / c[0].length;
    return med;
  };
  out.push(take(b.w, (i) => [b.x + i, b.y - k]));
  out.push(take(b.h, (i) => [b.x + b.w - 1 + k, b.y + i]));
  out.push(take(b.w, (i) => [b.x + i, b.y + b.h - 1 + k]));
  out.push(take(b.h, (i) => [b.x - k, b.y + i]));
  return out;
}

const gap = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

/** Look for a solid line of 1 to 4 pixels just outside or just inside the box. */
function findBorder(img, box, tol) {
  const ring = (k) => sideColors(img, box, k);
  const even = (r) => r.every((c) => c && c.steady > 0.85) && gap(r[0], r[1]) <= tol && gap(r[0], r[2]) <= tol && gap(r[0], r[3]) <= tol;
  for (let w = 1; w <= 4; w++) {
    const last = ring(w);
    if (!even(last)) break;
    const next = ring(w + 1);
    const after = ring(w + 2);
    if (next.some((c) => !c) || after.some((c) => !c)) break;
    const inner = ring(0);
    const sharp = last.filter((c, i) => gap(c, next[i]) > 1.7 * gap(next[i], after[i]) + 2.5).length;
    // An offset shadow shows a different colour on each side, so an identical line on all four
    // sides is a border even where it blends into what is behind it.
    const uneven = Math.max(gap(next[0], next[2]), gap(next[0], next[1])) > 2;
    if ((sharp === 4 || (sharp >= 2 && uneven)) && gap(last[0], inner[0]) > 2) return { width: w, color: last[0], box: grow(box, w) };
  }
  for (let w = 1; w <= 4; w++) {
    const line = ring(1 - w);
    if (!even(line)) break;
    const next = ring(-w);
    if (next.every((c) => c && gap(c, line[0]) > 2) && gap(next[1], next[3]) <= 6) return { width: w, color: line[0], box: { ...box } };
  }
  return null;
}

function fillColor(img, b, inset) {
  const { width: W, data: d } = img;
  const count = new Map();
  const x0 = b.x + inset;
  const x1 = b.x + b.w - 1 - inset;
  const y0 = b.y + inset;
  const y1 = b.y + b.h - 1 - inset;
  const step = Math.max(1, Math.floor(Math.max(b.w, b.h) / 200));
  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      const edge = Math.min(x - x0, x1 - x, y - y0, y1 - y);
      if (edge > 12) continue;
      const o = (y * W + x) * 4;
      const key = (d[o] << 16) | (d[o + 1] << 8) | d[o + 2];
      count.set(key, (count.get(key) || 0) + 1);
    }
  }
  let best = 0;
  let n = -1;
  for (const [k, v] of count) if (v > n) [best, n] = [k, v];
  return [best >> 16, (best >> 8) & 255, best & 255];
}

/** The page colour around the box: one flat colour, or a plane if the page is a gradient. */
function pageColor(pixels, noisy) {
  const far = pixels.filter((p) => p.d > pixels.reach * 0.55);
  const pool = far.length > 60 ? far : pixels;
  const count = new Map();
  for (const p of pool) {
    const key = (p.c[0] << 16) | (p.c[1] << 8) | p.c[2];
    count.set(key, (count.get(key) || 0) + 1);
  }
  let key = 0;
  let n = 0;
  for (const [k, v] of count) if (v > n) [key, n] = [k, v];
  const flat = [key >> 16, (key >> 8) & 255, key & 255];
  if (noisy) {
    const s = [0, 0, 0];
    let m = 0;
    for (const p of pool) {
      if (gap(p.c, flat) > 6) continue;
      m++;
      for (let k = 0; k < 3; k++) s[k] += p.c[k];
    }
    const c = s.map((v) => v / m);
    return { at: () => c, color: c, flat: true };
  }
  const share = (at) => pool.filter((p) => gap(p.c, at(p.x, p.y)) <= 1.2).length / pool.length;
  const plain = { at: () => flat, color: flat, flat: true };
  const flatShare = share(plain.at);
  if (flatShare > 0.6) return plain;
  // Gradient page: fit a plane to each channel, trimming outliers twice.
  const cx = pixels.box.x + pixels.box.w / 2;
  const cy = pixels.box.y + pixels.box.h / 2;
  const size = Math.max(pixels.box.w, pixels.box.h);
  let use = pool;
  let coef = null;
  for (let pass = 0; pass < 3; pass++) {
    coef = [0, 1, 2].map((k) => {
      const A = Array.from({ length: 3 }, () => [0, 0, 0]);
      const b = [0, 0, 0];
      for (const p of use) {
        const v = [1, (p.x - cx) / size, (p.y - cy) / size];
        for (let i = 0; i < 3; i++) {
          b[i] += v[i] * p.c[k];
          for (let j = 0; j < 3; j++) A[i][j] += v[i] * v[j];
        }
      }
      return solve(A, b) || [flat[k], 0, 0];
    });
    const err = (p) => Math.max(...coef.map((q, k) => Math.abs(q[0] + (q[1] * (p.x - cx)) / size + (q[2] * (p.y - cy)) / size - p.c[k])));
    const cut = Math.max(1, 2.5 * mid(use.map(err)));
    const next = use.filter((p) => err(p) <= cut);
    if (next.length < 40) break;
    use = next;
  }
  const at = (x, y) => coef.map((q) => q[0] + (q[1] * (x - cx)) / size + (q[2] * (y - cy)) / size);
  const planeShare = share(at);
  if (n / pool.length > 0.05 && planeShare < Math.max(0.6, flatShare + 0.25)) return plain;
  return { at, color: at(cx, cy).map(Math.round), flat: false };
}

/** Collect the pixels around a box that only its own shadow should have touched. */
function collect(img, box, radius, reach, others, parent, want) {
  const { width: W, height: H, data: d } = img;
  const lim = parent
    ? { x0: parent.x + 2, y0: parent.y + 2, x1: parent.x + parent.w - 3, y1: parent.y + parent.h - 3 }
    : { x0: 0, y0: 0, x1: W - 1, y1: H - 1 };
  const x0 = Math.max(lim.x0, Math.floor(box.x - reach));
  const x1 = Math.min(lim.x1, Math.ceil(box.x + box.w - 1 + reach));
  const y0 = Math.max(lim.y0, Math.floor(box.y - reach));
  const y1 = Math.min(lim.y1, Math.ceil(box.y + box.h - 1 + reach));
  const near = others.filter((o) => o.x < x1 + 4 && o.x + o.w > x0 - 4 && o.y < y1 + 4 && o.y + o.h > y0 - 4);
  const all = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h) {
        // Only the cut corners are outside. They are too contaminated to use here.
        x = box.x + box.w - 1;
        continue;
      }
      const dist = boxDistance(box, radius, x + 0.5, y + 0.5);
      if (dist > reach) continue;
      let blocked = false;
      for (const o of near) {
        const od = boxDistance(o, 0, x + 0.5, y + 0.5);
        if (od < 2 || od < dist) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      all.push([x, y, dist]);
    }
  }
  // Even spread, with extra weight close to the box where the detail is.
  const inner = all.filter((p) => p[2] < reach * 0.35);
  const outer = all.filter((p) => p[2] >= reach * 0.35);
  const pick = (list, n) => {
    if (list.length <= n) return list;
    const out = [];
    const step = list.length / n;
    for (let i = 0; i < n; i++) out.push(list[Math.floor((i + ((i * 0.618034) % 1)) * step) % list.length]);
    return out;
  };
  const chosen = [...pick(inner, want * 0.6), ...pick(outer, want * 0.4)];
  const out = chosen.map(([x, y, dist]) => {
    const o = (y * W + x) * 4;
    return { x: x + 0.5, y: y + 0.5, d: dist, c: [d[o], d[o + 1], d[o + 2]] };
  });
  out.reach = reach;
  out.box = box;
  return out;
}

/** How far out the shadow can be seen, from the median colour along each side. */
function findReach(img, box, others, parent, page, max, tol) {
  let far = 2;
  for (let side = 0; side < 4; side++) {
    let quiet = 0;
    for (let k = 1; k <= max; k++) {
      const c = sideColors(img, box, k)[side];
      if (!c) break;
      const mx = side === 1 ? box.x + box.w - 1 + k : side === 3 ? box.x - k : box.x + box.w / 2;
      const my = side === 0 ? box.y - k : side === 2 ? box.y + box.h - 1 + k : box.y + box.h / 2;
      if (others.some((o) => boxDistance(o, 0, mx, my) < 2)) break;
      if (parent && boxDistance(parent, 0, mx, my) > -3) break;
      const g = page.at(mx, my);
      if (gap(c, g) > tol) {
        quiet = 0;
        far = Math.max(far, k);
      } else if (++quiet > 14) break;
    }
  }
  return far;
}

const tidy = (v) => {
  const a = Math.abs(v);
  if (a < 0.01) return 0;
  if (Math.abs(a - Math.round(a)) > 0.01) return Math.abs(a * 2 - Math.round(a * 2)) < 0.01 ? 3 : 6;
  const r = Math.round(a);
  if (r % 10 === 0 || r % 8 === 0) return 1;
  if (r % 4 === 0 || r % 5 === 0) return 1.1;
  return r % 2 === 0 || r <= 3 ? 1.3 : 1.7;
};
const tidyLayer = (l) => tidy(l.x) * 1.5 + tidy(l.y) + tidy(l.blur) + tidy(l.spread) * 1.5;
const tidyAlpha = (a) => {
  const near = (step) => Math.abs(a / step - Math.round(a / step)) < 0.02;
  return near(0.05) ? 0 : near(0.01) ? 1 : near(0.005) ? 3 : 6;
};

/** Pick the shadow colour that explains the tint, preferring colours people use. */
function pickColor(dir, peak, page, fill, solid, noisy) {
  const test = (c) => {
    const v = page.map((p, k) => p - c[k]);
    const len = Math.hypot(...v);
    if (len < 1 || peak > len * 1.03) return Infinity;
    return peak * Math.hypot(...dir.map((u, k) => u - v[k] / len));
  };
  // JPEG smears colour, so ask for a much clearer tint before believing in one.
  const limit = noisy ? Math.max(4, 0.12 * peak) : Math.max(1.1, 0.03 * peak);
  if (solid) return { color: solid, exact: true, from: 'solid' };
  const black = test([0, 0, 0]);
  if (black < limit) return { color: [0, 0, 0], exact: false };
  const white = test([255, 255, 255]);
  if (white < limit) return { color: [255, 255, 255], exact: false };
  const own = test(fill);
  if (own < limit * 1.5) return { color: fill, exact: false, from: 'fill' };
  let best = null;
  for (const [c, name] of COLORS) {
    const e = test(c);
    if (e < limit && (!best || e < best.e)) best = { e, color: c, exact: false, from: name };
  }
  if (best) return best;
  // Otherwise take the strongest version of the tint, which needs the least opacity.
  let s = Infinity;
  for (let k = 0; k < 3; k++) {
    if (dir[k] > 1e-3) s = Math.min(s, page[k] / dir[k]);
    else if (dir[k] < -1e-3) s = Math.min(s, (page[k] - 255) / dir[k]);
  }
  return { color: page.map((p, k) => Math.min(255, Math.max(0, Math.round(p - dir[k] * s)))), exact: false, from: 'tint' };
}

class Fitter {
  constructor({ pixels, page, boxes, scale, engine }) {
    this.px = pixels;
    this.engine = engine;
    this.page = page;
    this.boxes = boxes;
    this.scale = scale;
    this.cache = new Map();
    this.bg = pixels.map((p) => page.at(p.x, p.y));
  }

  /** The same problem on fewer pixels, for quick screening. */
  thinner(n) {
    const every = Math.max(1, Math.floor(this.px.length / n));
    if (every === 1) return this;
    return new Fitter({ pixels: this.px.filter((_, i) => i % every === 0), page: this.page, boxes: this.boxes, scale: this.scale, engine: this.engine });
  }

  /** Mask of one layer, given in image pixels, over every sample. */
  mask(l) {
    const key = `${l.x.toFixed(3)},${l.y.toFixed(3)},${l.blur.toFixed(3)},${l.spread.toFixed(3)}`;
    let m = this.cache.get(key);
    if (m) return m;
    m = new Float32Array(this.px.length);
    for (const b of this.boxes) {
      const f = shadowMask(b, l, this.engine);
      for (let i = 0; i < m.length; i++) {
        const v = f(this.px[i].x, this.px[i].y);
        m[i] = m[i] + v - m[i] * v * 0.1;
      }
    }
    if (this.cache.size > 6000) this.cache.clear();
    this.cache.set(key, m);
    return m;
  }

  toImage(l) {
    const s = this.scale;
    return { x: l.x * s, y: l.y * s, blur: l.blur * s, spread: l.spread * s };
  }

  /** Mean squared error over all three channels, in colour levels. Layers in CSS px. */
  cost(layers, limit = 0) {
    const masks = layers.map((l) => this.mask(this.toImage(l)));
    let sum = 0;
    let n = 0;
    for (let i = 0; i < this.px.length; i++) {
      const b = this.bg[i];
      const c = this.px[i].c;
      let e = 0;
      for (let k = 0; k < 3; k++) {
        let v = b[k];
        for (let j = layers.length - 1; j >= 0; j--) v += (layers[j].color[k] - v) * layers[j].color[3] * masks[j][i];
        e += (v - c[k]) ** 2;
      }
      e /= 3;
      if (limit && e > limit) e = limit;
      sum += e;
      n++;
    }
    return sum / n;
  }

  setColor(color) {
    this.color = color;
    const v = this.page.color.map((p, k) => p - color[k]);
    this.V = Math.hypot(...v);
    this.dir = v.map((u) => u / this.V);
    this.obs = Float64Array.from(this.px, (p, i) => {
      let s = 0;
      for (let k = 0; k < 3; k++) s += (this.bg[i][k] - p.c[k]) * this.dir[k];
      return s / ROOT3;
    });
    this.amp = this.V / ROOT3;
  }

  /** Continuous fit of n layers in image pixels. */
  solveFree(starts, iterations, reach = 160) {
    // The continuous search runs on a thinner set of pixels and a smooth blur model.
    const thin = [];
    const every = Math.max(1, Math.floor(this.px.length / 800));
    for (let i = 0; i < this.px.length; i += every) thin.push(i);
    const obs = thin.map((i) => this.obs[i]);
    const soft = this.engine === 'soft' ? 'soft-smooth' : this.engine;
    const layerMask = (l) => {
      const m = new Float64Array(thin.length);
      for (const b of this.boxes) {
        const f = shadowMask(b, l, soft);
        for (let i = 0; i < thin.length; i++) {
          const v = f(this.px[thin[i]].x, this.px[thin[i]].y);
          m[i] = m[i] + v - m[i] * v * 0.1;
        }
      }
      return m;
    };
    let lastP = [];
    let lastM = [];
    // A shadow cannot be shifted further than it can be seen.
    const far = Math.min(200, reach + 2);
    const lo = [-far, -far, 0, -80, 0];
    const hi = [far, far, 320, 80, 1];
    const step = [0.05, 0.05, 0.08, 0.05, 0.004];
    let best = null;
    for (const s of starts) {
      const n = s.length;
      const flat = s.flatMap((l) => [l.x, l.y, l.blur, l.spread, l.a]);
      const f = (p) => {
        const out = new Float64Array(thin.length).fill(1);
        for (let j = 0; j < n; j++) {
          const q = j * 5;
          const l = { x: p[q], y: p[q + 1], blur: p[q + 2], spread: p[q + 3] };
          const key = `${l.x},${l.y},${l.blur},${l.spread}`;
          let m;
          const hit = lastP.indexOf(key);
          if (hit >= 0) m = lastM[hit];
          else {
            m = layerMask(l);
            lastP.push(key);
            lastM.push(m);
            if (lastP.length > 8) {
              lastP.shift();
              lastM.shift();
            }
          }
          for (let i = 0; i < out.length; i++) out[i] *= 1 - p[q + 4] * m[i];
        }
        for (let i = 0; i < out.length; i++) out[i] = this.amp * (1 - out[i]) - obs[i];
        return out;
      };
      const rep = (a) => Array.from({ length: n }, () => a).flat();
      const r = minimise(f, flat, { lo: rep(lo), hi: rep(hi), step: rep(step), iterations, robust: 1.5 });
      if (!best || r.cost < best.cost) best = r;
    }
    const layers = [];
    for (let j = 0; j < best.p.length; j += 5) {
      const [x, y, blur, spread, a] = best.p.slice(j, j + 5);
      layers.push({ x, y, blur, spread, a });
    }
    return { layers, cost: best.cost };
  }

  /** Best opacities for fixed geometry in CSS px, plus the error they give. */
  opacities(layers) {
    const masks = layers.map((l) => this.mask(this.toImage(l)));
    const n = layers.length;
    let a = layers.map((l) => l.a);
    let cost = 0;
    for (let it = 0; it < 4; it++) {
      const A = Array.from({ length: n }, () => new Array(n).fill(0));
      const g = new Array(n).fill(0);
      cost = 0;
      for (let i = 0; i < this.obs.length; i++) {
        let keep = 1;
        for (let j = 0; j < n; j++) keep *= 1 - a[j] * masks[j][i];
        const r = this.obs[i] - this.amp * (1 - keep);
        const w = Math.abs(r) > 1.5 ? 1.5 / Math.abs(r) : 1;
        cost += w * r * r;
        for (let j = 0; j < n; j++) {
          const f = 1 - a[j] * masks[j][i];
          const J = f > 1e-6 ? (this.amp * masks[j][i] * keep) / f : 0;
          g[j] += w * J * r;
          for (let k = 0; k <= j; k++) {
            const fk = 1 - a[k] * masks[k][i];
            A[j][k] += w * J * (fk > 1e-6 ? (this.amp * masks[k][i] * keep) / fk : 0);
          }
        }
      }
      if (it === 3) break;
      for (let j = 0; j < n; j++) {
        A[j][j] += 1e-6;
        for (let k = 0; k < j; k++) A[k][j] = A[j][k];
      }
      const d = solve(A, g);
      if (!d) break;
      const next = a.map((v, j) => Math.min(1, Math.max(0, v + d[j])));
      const moved = Math.max(...next.map((v, j) => Math.abs(v - a[j])));
      a = next;
      if (moved < 1e-5 && it > 0) it = 2;
    }
    return { a, cost: cost / this.obs.length };
  }

  /** Walk to the best whole-number shadow near a continuous one. */
  tidyUp(free) {
    const quick = this.thinner(900);
    if (quick !== this) {
      quick.setColor(this.color);
      const near = quick.tidyUp(free);
      // Settle the last details on every pixel.
      return this.settle(near.map((l) => ({ ...l, a: Math.max(0.004, l.a) })));
    }
    const s = this.scale;
    const n = free.length;
    let cur = free.map((l) => ({
      x: Math.round(l.x / s),
      y: Math.round(l.y / s),
      blur: Math.max(0, Math.round(l.blur / s)),
      spread: Math.round(l.spread / s),
      a: l.a,
    }));
    const score = (ls) => {
      const o = this.opacities(ls);
      if (o.a.some((v) => v < 0.004)) return { v: Infinity, o };
      return { v: o.cost + TIDY * ls.reduce((t, l) => t + tidyLayer(l), 0), o };
    };
    let best = score(cur);
    const seen = new Set();
    const id = (ls) => ls.map((l) => `${l.x},${l.y},${l.blur},${l.spread}`).join('|');
    const moves = [];
    for (const k of ['x', 'y', 'blur', 'spread']) for (const d of k === 'blur' ? [1, -1, 2, -2, 4, -4] : [1, -1, 2, -2]) moves.push({ [k]: d });
    moves.push({ blur: 2, spread: 1 }, { blur: -2, spread: -1 }, { blur: 2, spread: -1 }, { blur: -2, spread: 1 }, { blur: 1, spread: 1 }, { blur: -1, spread: -1 });
    moves.push({ y: 1, spread: 1 }, { y: -1, spread: -1 }, { y: 1, spread: -1 }, { y: -1, spread: 1 }, { y: 1, blur: 2 }, { y: -1, blur: -2 }, { zero: 'spread' }, { zero: 'x' });
    for (let round = 0; round < 40; round++) {
      let found = null;
      for (let j = 0; j < n; j++) {
        for (const m of moves) {
          const l = { ...cur[j] };
          if (m.zero) l[m.zero] = 0;
          else for (const k in m) l[k] += m[k];
          if (l.blur < 0) continue;
          const next = cur.slice();
          next[j] = l;
          const key = id(next);
          if (seen.has(key)) continue;
          seen.add(key);
          const r = score(next);
          if (r.v < (found ? found.r.v : best.v) - 1e-6) found = { next, r };
        }
      }
      if (!found) break;
      cur = found.next.map((l, j) => ({ ...l, a: found.r.o.a[j] }));
      best = found.r;
    }
    return this.settle(cur.map((l, j) => ({ ...l, a: best.o.a[j] })));
  }

  /** Tidy the opacities of a shadow whose geometry is decided, all layers together. */
  settle(cur) {
    const n = cur.length;
    const base = this.opacities(cur).a;
    const options = base.map((a) => [...new Set([a, Math.round(a * 20) / 20, Math.round(a * 100) / 100, Math.floor(a * 100) / 100, Math.ceil(a * 100) / 100, Math.round(a * 200) / 200].map((v) => +Math.max(0.004, v).toFixed(4)))]);
    let pick = null;
    const walk = (j, a) => {
      if (j === n) {
        const c = this.scalarCost(cur, a) + TIDY * 1.2 * a.reduce((t, v) => t + tidyAlpha(v), 0);
        if (!pick || c < pick.c) pick = { c, a: a.slice() };
        return;
      }
      for (const v of options[j]) walk(j + 1, [...a, v]);
    };
    walk(0, []);
    return cur.map((l, j) => ({ ...l, a: pick.a[j] }));
  }

  scalarCost(layers, a) {
    const masks = layers.map((l) => this.mask(this.toImage(l)));
    let sum = 0;
    for (let i = 0; i < this.obs.length; i++) {
      let keep = 1;
      for (let j = 0; j < a.length; j++) keep *= 1 - a[j] * masks[j][i];
      const r = Math.abs(this.obs[i] - this.amp * (1 - keep));
      sum += r > 1.5 ? 1.5 * r : r * r;
    }
    return sum / this.obs.length;
  }
}

const finish = (layers, color) => layers.map(({ x, y, blur, spread, a }) => ({ x, y, blur, spread, color: [...color, a] }));

/**
 * People do not write shadows that float far away from their box. A layer like that is
 * something else in the picture, usually the shadow of the box next door.
 */
export const plausible = (l) => Math.max(Math.abs(l.x), Math.abs(l.y)) <= l.blur * 1.2 + 24;

/** Compare against published design-system shadows. */
function matchKnown(fit, limit, minLayers = 1) {
  const quick = fit.thinner(400);
  const first = KNOWN_LAYERS.filter((k) => k.layers.length >= minLayers).map((k) => ({ k, cost: quick.cost(k.layers, limit) })).sort((a, b) => a.cost - b.cost);
  const hits = first.slice(0, 8).map(({ k }) => ({ ...k, cost: fit.cost(k.layers, limit) }));
  return hits.sort((a, b) => a.cost - b.cost);
}

function freeFit(fit, reach) {
  // Rough size of the shadow from its reach and strength, then several starts.
  const peak = Math.min(1, Math.max(...fit.obs) / fit.amp || 0.1);
  const a0 = Math.min(0.9, Math.max(0.03, peak * 1.3));
  let up = 0;
  let down = 0;
  const b = fit.boxes[0];
  for (let i = 0; i < fit.obs.length; i++) {
    const p = fit.px[i];
    if (p.x < b.x || p.x > b.x + b.w) continue;
    if (p.y < b.y) up += fit.obs[i];
    else if (p.y > b.y + b.h) down += fit.obs[i];
  }
  const lean = down + up > 0 ? (down - up) / (down + up) : 0;
  const starts = [];
  for (const f of [0.5, 0.9, 1.4]) {
    for (const s of [0, -0.12]) starts.push([{ x: 0, y: lean * reach * 0.35, blur: Math.max(0.5, reach * f), spread: s * reach, a: a0 }]);
  }
  if (reach < 6 * fit.scale) starts.push([{ x: 0, y: lean * reach, blur: 0.2, spread: 0, a: a0 }]);
  const one = fit.solveFree(starts, 25, reach);
  const results = [{ n: 1, ...one }];
  const enough = 0.14;
  if (one.cost > enough) {
    const l = one.layers[0];
    const two = fit.solveFree(
      [
        [{ ...l, blur: l.blur * 0.35, y: l.y * 0.4, a: l.a * 0.5 }, { ...l, blur: l.blur * 1.5, y: l.y * 1.2, a: l.a * 0.6 }],
        [{ ...l, blur: Math.max(1, l.blur * 0.2), y: l.y * 0.3, spread: 0, a: l.a * 0.6 }, { ...l, a: l.a * 0.7 }],
        [{ ...l, blur: l.blur * 0.6, a: l.a * 0.6 }, { ...l, blur: l.blur * 2.5, spread: l.spread - l.blur * 0.2, y: l.y * 2 + 1, a: l.a * 0.5 }],
        [{ x: 0, y: 0, blur: fit.scale, spread: 0, a: 0.2 }, l],
      ],
      30,
      reach,
    );
    if (two.cost < one.cost * 0.72) {
      results.push({ n: 2, ...two });
      if (two.cost > enough * 1.4) {
        const [p, q] = two.layers;
        const three = fit.solveFree(
          [
            [p, { ...q, blur: q.blur * 0.6, a: q.a * 0.5 }, { ...q, blur: q.blur * 1.6, a: q.a * 0.5 }],
            [{ ...p, blur: p.blur * 0.4, a: p.a * 0.5 }, { ...p, a: p.a * 0.6 }, q],
          ],
          25,
          reach,
        );
        if (three.cost < two.cost * 0.75) results.push({ n: 3, ...three });
      }
    }
  }
  return results;
}

/** Corner radius from the pixels in the corners, given what the outside looks like. */
function measureRadius(img, box, guess, outside, fill, border) {
  const { width: W, height: H, data: d } = img;
  const max = Math.min(box.w, box.h) / 2;
  const unknown = box.source === 'you';
  const top = Math.min(max, unknown ? 80 : Math.max(...guess) + 5);
  const n = Math.ceil(top) + 1;
  const bw = border ? border.width : 0;
  const edgeColor = border ? border.color : fill;
  const corner = (i) => {
    const sx = i === 1 || i === 2 ? 1 : 0;
    const sy = i >= 2 ? 1 : 0;
    const list = [];
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        const x = sx ? box.x + box.w - 1 - a : box.x + a;
        const y = sy ? box.y + box.h - 1 - b : box.y + b;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const o = (y * W + x) * 4;
        list.push({ x: x + 0.5, y: y + 0.5, c: [d[o], d[o + 1], d[o + 2]], o: outside(x + 0.5, y + 0.5) });
      }
    }
    return list;
  };
  const corners = [0, 1, 2, 3].map(corner);
  const error = (list, r) => {
    const cover = boxCoverage({ ...box, r });
    const inner = bw ? boxCoverage({ ...grow(box, -bw), r: Math.max(0, r - bw) }) : null;
    let s = 0;
    for (const p of list) {
      const a = cover(p.x, p.y);
      const i = inner ? inner(p.x, p.y) : 1;
      for (let k = 0; k < 3; k++) {
        const paint = edgeColor[k] + (fill[k] - edgeColor[k]) * i;
        const e = p.o[k] + (paint - p.o[k]) * a - p.c[k];
        s += Math.min(e * e, 400);
      }
    }
    return s / (list.length * 3 || 1);
  };
  const best = (list, near) => {
    let r0 = 0;
    let e0 = Infinity;
    const span = unknown ? 80 : 6;
    for (let r = Math.max(0, near - span); r <= Math.min(max, near + span); r += 0.5) {
      const e = error(list, r);
      if (e < e0 - 1e-9) [r0, e0] = [r, e];
    }
    for (const f of [0.25, 0.1]) {
      for (const r of [r0 - f, r0 + f]) {
        if (r < 0 || r > max) continue;
        const e = error(list, r);
        if (e < e0) [r0, e0] = [r, e];
      }
    }
    return [r0, e0];
  };
  const spread = Math.max(...guess) - Math.min(...guess);
  const all = corners.flat();
  const typical = mid(guess);
  const [r, e] = best(all, typical);
  if (spread < 2.5) return { r: [r, r, r, r], error: e };
  const each = corners.map((c, i) => best(c, guess[i]));
  const sum = each.reduce((t, v) => t + v[1], 0) / 4;
  if (sum < e * 0.6) return { r: each.map((v) => v[0]), error: sum };
  return { r: [r, r, r, r], error: e };
}

/** A sensible guess at how many image pixels make one CSS pixel. */
export function guessScale(img) {
  if (img.dpi >= 130) return Math.round(img.dpi / 72);
  const w = Math.min(img.width, img.height);
  const h = Math.max(img.width, img.height);
  // Phone screenshots carry no density, but their widths are well known.
  if (img.height > img.width * 1.6 && [1125, 1170, 1179, 1206, 1242, 1260, 1284, 1290, 1320].includes(w)) return 3;
  if (img.height > img.width && ['640x1136', '750x1334', '828x1792'].includes(`${w}x${h}`)) return 2;
  return 0;
}

/**
 * Measure one box.
 * box: {x, y, w, h, radii?} in image pixels. boxes: every box found in the picture.
 */
export function measure(img, box, opts = {}) {
  const first = fitBox(img, box, opts);
  // The corners change how the shadow bends. If they were misjudged, go again with better ones.
  const again = first.again;
  delete first.again;
  if (!again) return first;
  const second = fitBox(img, { ...box, radii: again.radii }, { ...opts, engine: again.engine });
  delete second.again;
  return second.fit.rms <= first.fit.rms ? second : first;
}

function fitBox(img, box, { scale = 0, boxes = [], noisy = false, engine = null, neighbours = [] } = {}) {
  const hint = scale || guessScale(img);
  const tol = noisy ? 5 : 1.5;
  const border = findBorder(img, box, noisy ? 3 : tol);
  const outer = border ? border.box : { ...box };
  const guess = (box.radii || [0, 0, 0, 0]).map((r) => (border && r > 0.5 ? r + (border.box.w - box.w) / 2 : r));
  const fill = fillColor(img, outer, border ? border.width : 0);

  const contains = (a, b) => a.x <= b.x + 1 && a.y <= b.y + 1 && a.x + a.w >= b.x + b.w - 1 && a.y + a.h >= b.y + b.h - 1;
  const rest = boxes.filter((b) => b !== box && !(Math.abs(b.x - outer.x) < 6 && Math.abs(b.y - outer.y) < 6 && Math.abs(b.w - outer.w) < 12 && Math.abs(b.h - outer.h) < 12));
  const parents = rest.filter((b) => contains(b, outer)).sort((a, b) => a.w * a.h - b.w * b.h);
  const parent = parents[0] || null;
  const others = rest.filter((b) => !contains(b, outer) && !contains(outer, b) && (!parent || contains(parent, b)));
  const same = neighbours.length ? [] : others.filter((b) => Math.abs(b.w - box.w) < box.w * 0.35 && Math.abs(b.h - box.h) < box.h * 0.35);

  const r0 = mid(guess);
  const room = 200 * (hint || 2);
  const max = Math.min(room, 260, Math.max(outer.x, outer.y, img.width - outer.x - outer.w, img.height - outer.y - outer.h));
  let pixels = collect(img, outer, r0, max, others, parent, 6000);
  if (pixels.length < 40) return { error: 'There is not enough space around this box to measure a shadow.' };
  const page = pageColor(pixels, noisy);
  // Shadows already measured on nearby boxes are part of the background here.
  const cast = neighbours.flatMap((n) => n.layers.map((l) => [shadowMask(n.box, l, n.engine), l.color])).reverse();
  if (cast.length) {
    const plain = page.at;
    page.at = (x, y) => {
      let c = plain(x, y);
      for (const [m, col] of cast) {
        const a = col[3] * m(x, y);
        if (a > 0.0005) c = c.map((v, k) => v + (col[k] - v) * a);
      }
      return c;
    };
  }
  const seen = findReach(img, outer, others, parent, page, max, noisy ? 3 : 1);
  const reach = Math.min(max, seen * 1.15 + 5);
  pixels = collect(img, outer, r0, reach, others, parent, 2400);
  // Text and pictures near the box are not shadow. Drop pixels that stand out from their distance.
  pixels = dropStrays(pixels, page, noisy);

  if (box.unsure && !box.settled) {
    const y = settleEdge(pixels, page, outer, r0, box.unsure);
    const next = { ...box, settled: true };
    if (box.unsure === 'top') Object.assign(next, { y, h: box.y + box.h - y });
    else next.h = y - box.y;
    return fitBox(img, next, { scale, boxes, noisy, engine, neighbours });
  }

  const peakOf = (px) => {
    const v = px.map((p) => gap(p.c, page.at(p.x, p.y))).sort((a, b) => a - b);
    return v[Math.floor(v.length * 0.985)] || 0;
  };
  const peak = peakOf(pixels);
  const base = { box: outer, border, fill, page };
  const outsidePlain = (x, y) => page.at(x, y);
  if (peak < (noisy ? 5 : 1)) {
    const rad = measureRadius(img, outer, guess, outsidePlain, fill, border);
    return report(img, { ...base, layers: [], radius: rad, scale: hint || 1, scaleKnown: !!hint, notes: [] });
  }

  // Tint direction: the line in colour space along which the shadow darkens (or lights up) the page.
  const shift = pixels.map((p) => {
    const g = page.at(p.x, p.y);
    return [g[0] - p.c[0], g[1] - p.c[1], g[2] - p.c[2]];
  });
  const total = [0, 1, 2].map((k) => shift.reduce((t, v) => t + v[k], 0));
  let dir = total.map((v) => v + (v < 0 ? -1e-6 : 1e-6));
  for (let it = 0; it < 12; it++) {
    const next = [0, 0, 0];
    for (const v of shift) {
      const s = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2];
      for (let k = 0; k < 3; k++) next[k] += v[k] * s;
    }
    const len = Math.hypot(...next) || 1;
    dir = next.map((v) => v / len);
  }
  if (dir[0] * total[0] + dir[1] * total[1] + dir[2] * total[2] < 0) dir = dir.map((v) => -v);
  const strong = Math.max(...pixels.map((p) => { const b = page.at(p.x, p.y); return Math.abs(b.reduce((t, v, k) => t + (v - p.c[k]) * dir[k], 0)); }));
  // A flat patch at full strength is a solid shadow: read its colour straight off.
  const power = pixels.map((p, i) => [shift[i][0] * dir[0] + shift[i][1] * dir[1] + shift[i][2] * dir[2], p.c]).sort((a, b) => b[0] - a[0]);
  const deep = power[Math.floor(power.length * 0.01)][1];
  const patch = power.filter((v) => gap(v[1], deep) <= 1).length / power.length;
  const next = power.filter((v) => gap(v[1], deep) > 1 && v[0] > strong * 0.6).length / power.length;
  const solid = strong > 60 && patch > 0.04 && next < patch * 0.6 ? deep : null;
  const tint = pickColor(dir, strong * 0.97, page.color, fill, solid, noisy);

  const shaped = { ...outer, r: r0 };
  const peers = same.map((b) => ({ ...b, r: r0 }));
  const groups = peers.length ? [[shaped], [shaped, ...peers]] : [[shaped]];
  const cap = noisy ? 60 : 9;
  const scales = hint ? [hint] : [1, 2, 3];
  // Rounding after every layer adds a little error to the true answer that a free fit can absorb.
  // On dark pages there is little to see, so a name needs an outright win.
  const faint = strong < 27;
  const slack = (c, engine) => (faint ? c * 1.02 : c * 1.35 + (noisy ? 0.3 : engine === 'soft' ? 0.2 : 0.1));
  const same004 = (hits) => hits.filter((h) => h.cost <= hits[0].cost + 0.004);
  const notes = [];

  const attempt = (engine) => {
    const make = (s, list, px = pixels) => {
      const f = new Fitter({ pixels: px, page, boxes: list, scale: s, engine });
      f.setColor(tint.color);
      return f;
    };
    // 1. Does a published shadow explain it?
    let known = null;
    for (const s of scales) {
      for (const list of groups) {
        // Without a hint, "0 16px 32px" could be Bootstrap's "0 8px 16px" on a 2x screen.
        // Only trust a larger scale when the match is too detailed to be a coincidence.
        const hits = matchKnown(make(s, list), cap, s > 1 && !hint ? 2 : 1);
        if (!known || hits[0].cost < known.hits[0].cost - 0.01) known = { hits, scale: s, list };
      }
    }
    // Rings such as "0 0 0 1px" look like borders. Try design-system shadows that include one.
    let ringed = null;
    if (border && border.box.w > box.w) {
      const inner = { ...box, r: Math.max(0, r0 - border.width) };
      const px = dropStrays(collect(img, inner, inner.r, reach + border.width, others, parent, 2400), page, noisy);
      for (const s of scales) {
        const hits = matchKnown(make(s, [inner], px), cap);
        if (!ringed || hits[0].cost < ringed.hits[0].cost) ringed = { hits, scale: s, inner };
      }
      if (ringed.hits[0].layers.some((l) => l.blur <= 2) && ringed.hits[0].cost < (noisy ? 8 : 0.4)) {
        const top = ringed.hits[0];
        return { engine, layers: top.layers, cost: top.cost, list: [ringed.inner], scale: ringed.scale, border: null, box: ringed.inner, match: same004(ringed.hits) };
      }
    }
    if (!faint && known.hits[0].cost < 0.13) {
      return { engine, layers: known.hits[0].layers, cost: known.hits[0].cost, list: known.list, scale: known.scale, border, box: outer, match: same004(known.hits) };
    }

    // 2. Work it out from scratch.
    const s = hint || 1;
    let free = null;
    for (const list of groups) {
      const f = make(s, list);
      const results = freeFit(f, reach);
      const last = results[results.length - 1];
      const better = !free || last.cost < free.last.cost * 0.92;
      const simpler = free && last.layers.length < free.last.layers.length && last.cost < free.last.cost * 1.5 + 0.08;
      if (better || simpler) free = { f, results, last, list };
    }
    const f = free.f;
    let layers = finish(f.tidyUp(free.last.layers), tint.color);
    let cost = f.cost(layers, cap);
    // Fewer layers are better when they explain the pixels just as well.
    for (const r of free.results.slice(0, -1).reverse()) {
      const l = finish(f.tidyUp(r.layers), tint.color);
      const c = f.cost(l, cap);
      if (c < cost * 1.25 + 0.03 || (!layers.every(plausible) && l.every(plausible) && c < cost * 3 + 0.3)) [layers, cost] = [l, c];
    }
    // A one-layer match has to agree with the measured numbers. Several layers lining up by
    // chance is so unlikely that those get more leeway.
    const top = known.hits[0];
    const k = known.scale / s;
    const agrees =
      top.layers.length > 1
        ? top.cost <= slack(cost, engine) + (faint ? 0 : 0.12)
        : layers.length === 1 &&
          ['x', 'y', 'blur', 'spread'].every((n) => Math.abs(top.layers[0][n] * k - layers[0][n]) <= (n === 'blur' ? 1 + layers[0].blur * 0.06 : 1.01));
    if (agrees && top.cost <= slack(cost, engine) + 0.12 && top.cost < (noisy ? 12 : 1.2)) {
      return { engine, layers: known.hits[0].layers, cost: known.hits[0].cost, list: known.list, scale: known.scale, border, box: outer, match: same004(known.hits) };
    }
    return { engine, layers, cost, list: free.list, scale: s, border, box: outer, match: null };
  };

  const solveAll = (list) => {
    let best = null;
    for (const e of list) {
      const r = attempt(e);
      if (!best || r.cost < best.cost) best = r;
    }
    return best;
  };
  const surroundings = (u) => {
    const k = u.scale;
    const masks = u.list.flatMap((b, i) =>
      u.layers.map((l) => [shadowMask({ ...b, ...(i ? {} : u.box) }, { x: l.x * k, y: l.y * k, blur: l.blur * k, spread: l.spread * k }, u.engine), l.color]),
    );
    return (x, y) => {
      const c = page.at(x, y).slice();
      for (let i = masks.length - 1; i >= 0; i--) {
        const [m, col] = masks[i];
        const a = col[3] * m(x, y);
        for (let k = 0; k < 3; k++) c[k] += (col[k] - c[k]) * a;
      }
      return c;
    };
  };
  let used = solveAll(engine ? [engine] : ['gauss', 'soft']);
  let outside = surroundings(used);
  // Text or icons close to the box are not part of its shadow. Whatever the first answer
  // cannot explain at all gets set aside, and the rest is measured again.
  let ignored = 0;
  for (let pass = 0; pass < 2 && !noisy; pass++) {
    const total = pixels.length;
    const keep = pixels.filter((p) => gap(outside(p.x, p.y), p.c) <= 4);
    const lost = total - keep.length;
    if (lost < 3 || keep.length < total * 0.5) break;
    keep.reach = pixels.reach;
    keep.box = pixels.box;
    const before = { pixels, used };
    pixels = keep;
    const next = solveAll([used.engine]);
    if (next.cost > before.used.cost) {
      pixels = before.pixels;
      break;
    }
    used = next;
    outside = surroundings(used);
    ignored = 1 - (1 - ignored) * (keep.length / total);
  }
  const match = used.match;

  // Radius, now that we know what surrounds the corners.
  const radius = measureRadius(img, used.box, guess, outside, fill, used.border);
  if (tint.from === 'tint' && !match) notes.push('tint');
  const off = Math.max(...radius.r.map((r) => Math.abs(r - r0)));
  const trim = used.box === outer && border ? (border.box.w - box.w) / 2 : 0;
  const again = off > 0.7 ? { radii: radius.r.map((r) => Math.max(0, r - trim)), engine: used.engine } : null;
  return report(img, {
    again,
    ignored,
    strength: +Math.max(...pixels.map((p) => gap(outside(p.x, p.y), page.at(p.x, p.y)))).toFixed(1),
    box: used.box, border: used.border, fill, page, layers: used.layers, radius, scale: used.scale,
    scaleKnown: !!hint, match, notes, outside, pixels, unsure: box.unsure, engine: used.engine,
  });
}

/**
 * A white card on a white page can hide its top edge completely. The shadow still gives it
 * away: its sides fade out at a height that depends on where the box really starts.
 */
function settleEdge(pixels, page, box, r, side) {
  const px = pixels.filter((p) => !(p.x > box.x - 1 && p.x < box.x + box.w + 1 && (side === 'top' ? p.y < box.y : p.y > box.y + box.h)));
  const every = Math.max(1, Math.floor(px.length / 1200));
  const use = px.filter((_, i) => i % every === 0);
  const obs = use.map((p) => {
    const g = page.at(p.x, p.y);
    return (g[0] + g[1] + g[2] - p.c[0] - p.c[1] - p.c[2]) / 3;
  });
  const dark = (page.color[0] + page.color[1] + page.color[2]) / 3;
  const peak = Math.max(...obs) / dark;
  const f = (p) => {
    const b = side === 'top' ? { ...box, y: box.y - p[5], h: box.h + p[5], r } : { ...box, h: box.h + p[5], r };
    const m = shadowMask(b, { x: p[0], y: p[1], blur: p[2], spread: p[3] });
    return Float64Array.from(use, (q, i) => dark * p[4] * m(q.x, q.y) - obs[i]);
  };
  let best = null;
  for (const lift of [2, 10, 22]) {
    for (const blur of [6, 18, 36]) {
      const run = minimise(f, [0, (side === 'top' ? 1 : -1) * blur * 0.4, blur, 0, Math.min(0.9, peak * 1.5), lift], {
        lo: [-60, -80, 0, -40, 0.005, -2], hi: [60, 80, 200, 40, 1, 60], step: [0.05, 0.05, 0.1, 0.05, 0.004, 0.1], iterations: 25, robust: 1.5,
      });
      if (!best || run.cost < best.cost) best = run;
    }
  }
  const k = Math.round(best.p[5]);
  return side === 'top' ? Math.max(0, box.y - k) : box.y + box.h + k;
}

/** Remove pixels that disagree with their neighbours at the same distance and side. */
function dropStrays(pixels, page, noisy) {
  const b = pixels.box;
  const bins = new Map();
  const sig = pixels.map((p) => {
    const g = page.at(p.x, p.y);
    return g[0] + g[1] + g[2] - p.c[0] - p.c[1] - p.c[2];
  });
  const key = (p) => {
    const inX = p.x > b.x + b.w * 0.12 && p.x < b.x + b.w * 0.88;
    const inY = p.y > b.y + b.h * 0.12 && p.y < b.y + b.h * 0.88;
    const side = inX ? (p.y < b.y ? 't' : 'b') : inY ? (p.x < b.x ? 'l' : 'r') : null;
    return side && side + Math.round(p.d < 12 ? p.d : 12 + (p.d - 12) / 3);
  };
  pixels.forEach((p, i) => {
    const k = key(p);
    if (!k) return;
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(sig[i]);
  });
  const med = new Map([...bins].map(([k, v]) => [k, mid(v)]));
  const limit = noisy ? 30 : 9;
  const out = pixels.filter((p, i) => {
    const k = key(p);
    return !k || bins.get(k).length < 5 || Math.abs(sig[i] - med.get(k)) <= limit + Math.abs(med.get(k)) * 0.35;
  });
  out.reach = pixels.reach;
  out.box = b;
  return out.length > 60 ? out : pixels;
}

const near = (v) => {
  const r = Math.round(v);
  return Math.abs(v - r) < 0.45 ? r : Math.round(v * 2) / 2;
};

function report(img, r) {
  const s = r.scale;
  const { box } = r;
  const full = Math.min(box.w, box.h) / 2;
  let radii = r.radius.r.map((v) => near(v / s));
  const pill = r.radius.r.every((v) => v > full - 1.2);
  const px = (v) => `${+(+v).toFixed(2)}px`;
  const radiusCss = pill ? (Math.abs(box.w - box.h) <= 1 ? '50%' : '999px') : radii.every((v) => v === radii[0]) ? px(radii[0]).replace(/^0px$/, '0') : radii.map((v) => px(v).replace(/^0px$/, '0')).join(' ');
  const css = toCss(r.layers);
  const quality = r.outside && r.pixels ? check(r.pixels, r.outside) : { rms: 0, within1: 1, within2: 1 };
  const unique = [];
  for (const m of r.match || []) if (!unique.some((u) => u.system === m.system && u.name === m.name)) unique.push({ system: m.system, name: m.name, css: m.css });
  return {
    box: { x: box.x, y: box.y, width: box.w, height: box.h },
    size: { width: +(box.w / s).toFixed(2), height: +(box.h / s).toFixed(2) },
    scale: s,
    scaleKnown: r.scaleKnown,
    css,
    layers: r.layers.map((l) => ({ x: l.x, y: l.y, blur: l.blur, spread: l.spread, color: l.color.slice(0, 3).map(Math.round), alpha: +l.color[3].toFixed(3) })),
    radius: pill ? full / s : radii.every((v) => v === radii[0]) ? radii[0] : radii,
    radiusCss,
    border: r.border ? { width: +(r.border.width / s).toFixed(2), color: hex(r.border.color) } : null,
    fill: hex(r.fill),
    page: hex(r.page.color),
    match: unique[0] || null,
    alsoMatches: unique.slice(1),
    fit: quality,
    confidence: confidence(r, quality),
    notes: r.notes,
    unsure: r.unsure || null,
    engine: r.engine || null,
    again: r.again || null,
    strength: r.strength || 0,
    ignored: +(r.ignored || 0).toFixed(3),
  };
}

function check(pixels, outside) {
  let s = 0;
  let one = 0;
  let two = 0;
  for (const p of pixels) {
    const c = outside(p.x, p.y);
    const e = Math.max(...c.map((v, k) => Math.abs(Math.round(v) - p.c[k])));
    s += c.reduce((t, v, k) => t + (v - p.c[k]) ** 2, 0) / 3;
    if (e <= 1) one++;
    if (e <= 2) two++;
  }
  const n = pixels.length || 1;
  return { rms: +Math.sqrt(s / n).toFixed(2), within1: +(one / n).toFixed(4), within2: +(two / n).toFixed(4) };
}

function confidence(r, q) {
  if (!r.layers.length) return 'high';
  if (q.within2 > 0.985 && !r.unsure && !(r.ignored > 0.3)) return 'high';
  return q.within2 > 0.9 ? 'medium' : 'low';
}
