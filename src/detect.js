// Finding boxes (cards, buttons, dialogs) in a flat picture.

const QUARTER = 1 - Math.PI / 4;

/** Corner radii and fit quality from the left and right outline of a region. */
function outline(left, right, h) {
  const corner = (side, from, dir) => {
    let miss = 0;
    const max = Math.floor(h / 2);
    for (let k = 0; k < max; k++) {
      const v = side[from + dir * k];
      if (v <= 0) break;
      miss += v;
    }
    return Math.sqrt(miss / QUARTER);
  };
  const tl = corner(left, 0, 1);
  const bl = corner(left, h - 1, -1);
  const tr = corner(right, 0, 1);
  const br = corner(right, h - 1, -1);
  let good = 0;
  let straight = 0;
  let plain = 0;
  const ideal = (r, k) => (k + 0.5 >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - k - 0.5) ** 2)));
  for (let y = 0; y < h; y++) {
    const top = y < h / 2;
    const k = top ? y : h - 1 - y;
    const rl = top ? tl : bl;
    const rr = top ? tr : br;
    if (Math.abs(left[y] - ideal(rl, k)) <= 1.2 + 0.08 * rl) good++;
    if (Math.abs(right[y] - ideal(rr, k)) <= 1.2 + 0.08 * rr) good++;
    if (k > Math.max(rl, rr)) {
      plain += 2;
      if (left[y] <= 1) straight++;
      if (right[y] <= 1) straight++;
    }
  }
  return { radii: [tl, tr, br, bl], quality: good / (2 * h), straight: plain ? straight / plain : 1 };
}

function boxFromMask(at, b, source) {
  const w = b.x1 - b.x0 + 1;
  const h = b.y1 - b.y0 + 1;
  const left = new Float32Array(h);
  const right = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let a = 0;
    while (a < w && !at(b.x0 + a, b.y0 + y)) a++;
    let c = 0;
    while (c < w && !at(b.x1 - c, b.y0 + y)) c++;
    left[y] = a;
    right[y] = c;
  }
  const o = outline(left, right, h);
  const lim = Math.min(w, h) / 2;
  if (o.quality < 0.8 || o.radii.some((r) => r > lim * 1.25 + 2)) return null;
  // Half-covered pixels along the curve do not match the fill, which makes a flat region look
  // rounder than it is.
  const real = (r) => (source === 'flat' ? Math.max(0, Math.sqrt(2.1 + r * r) - 1.45) : r);
  return { x: b.x0, y: b.y0, w, h, radii: o.radii.map((r) => Math.min(real(r), lim)), quality: o.quality, source, unsure: null };
}

/** Regions of one flat colour whose outline is a rounded rectangle. */
function flatBoxes(img, tol, minSide, minArea) {
  const { width: W, height: H, data: d } = img;
  const label = new Int32Array(W * H);
  const stack = new Int32Array(W * H);
  const out = [];
  let id = 0;
  for (let s = 0; s < W * H; s++) {
    if (label[s]) continue;
    id++;
    const r = d[s * 4];
    const g = d[s * 4 + 1];
    const bl = d[s * 4 + 2];
    let n = 0;
    let area = 0;
    let x0 = W;
    let x1 = 0;
    let y0 = H;
    let y1 = 0;
    stack[n++] = s;
    label[s] = id;
    while (n) {
      const p = stack[--n];
      const x = p % W;
      const y = (p / W) | 0;
      area++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const visit = (q) => {
        if (label[q]) return;
        const o = q * 4;
        if (Math.abs(d[o] - r) <= tol && Math.abs(d[o + 1] - g) <= tol && Math.abs(d[o + 2] - bl) <= tol) {
          label[q] = id;
          stack[n++] = q;
        }
      };
      if (x > 0) visit(p - 1);
      if (x < W - 1) visit(p + 1);
      if (y > 0) visit(p - W);
      if (y < H - 1) visit(p + W);
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    if (area < minArea || w < minSide || h < minSide) continue;
    if (area < w * h * 0.25) continue;
    if ((x0 === 0 && x1 === W - 1) || (y0 === 0 && y1 === H - 1)) continue;
    const me = id;
    const box = boxFromMask((x, y) => label[y * W + x] === me, { x0, x1, y0, y1 }, 'flat');
    if (box) out.push(box);
  }
  return out;
}

/**
 * Walk in from the picture's edge across anything that changes smoothly.
 * Shadows are smooth, box edges are not, so whatever is left over is a box,
 * even when it is covered in photos or text.
 */
function islandBoxes(img, limit, follow, minSide, minArea) {
  const { width: W, height: H, data: d } = img;
  const seen = new Uint8Array(W * H);
  const stack = new Int32Array(W * H);
  let n = 0;
  const start = (p) => {
    if (!seen[p]) {
      seen[p] = 1;
      stack[n++] = p;
    }
  };
  for (let x = 0; x < W; x++) {
    start(x);
    start((H - 1) * W + x);
  }
  for (let y = 0; y < H; y++) {
    start(y * W);
    start(y * W + W - 1);
  }
  while (n) {
    const p = stack[--n];
    const x = p % W;
    const y = (p / W) | 0;
    const visit = (q, back, ok) => {
      if (seen[q]) return;
      for (let k = 0; k < 3; k++) {
        const a = d[p * 4 + k];
        const slope = follow && ok && seen[back] ? a - d[back * 4 + k] : 0;
        const jump = d[q * 4 + k] - a;
        if (Math.abs(jump) > limit && Math.abs(jump - slope) > limit) return;
      }
      seen[q] = 1;
      stack[n++] = q;
    };
    if (x > 0) visit(p - 1, p + 1, x < W - 1);
    if (x < W - 1) visit(p + 1, p - 1, x > 0);
    if (y > 0) visit(p - W, p + W, y < H - 1);
    if (y < H - 1) visit(p + W, p - W, y > 0);
  }
  const out = [];
  let id = 1;
  const label = new Int32Array(W * H);
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || label[s]) continue;
    const me = id++;
    let area = 0;
    let x0 = W;
    let x1 = 0;
    let y0 = H;
    let y1 = 0;
    n = 0;
    stack[n++] = s;
    label[s] = me;
    while (n) {
      const p = stack[--n];
      const x = p % W;
      const y = (p / W) | 0;
      area++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const visit = (q) => {
        if (!seen[q] && !label[q]) {
          label[q] = me;
          stack[n++] = q;
        }
      };
      if (x > 0) visit(p - 1);
      if (x < W - 1) visit(p + 1);
      if (y > 0) visit(p - W);
      if (y < H - 1) visit(p + W);
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    if (area < minArea || w < minSide || h < minSide) continue;
    const box = boxFromMask((x, y) => label[y * W + x] === me, { x0, x1, y0, y1 }, 'island');
    if (box) out.push(box);
  }
  return out;
}

/**
 * A white card on a white page leaks into the page where its shadow is too faint
 * to see, usually along the top. Pair up the sides that can be seen.
 */
function leakyBoxes(img, minSide) {
  const { width: W, height: H, data: d } = img;
  const G = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) G[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
  const jump = (p, s) => {
    // Edge between p-s and p. Positive when p is lighter, p side flat.
    const step = G[p] - G[p - s];
    // A slope that carries on through the edge is just more shadow. One that turns back is not.
    const before = G[p - s] - G[p - 2 * s];
    const out = before * step > 0 ? Math.abs(before) : 0;
    const inn = Math.abs(G[p + s] - G[p]);
    return Math.abs(step) - 1.6 * out - 1.6 * inn >= 1.2 && inn <= 0.7 ? Math.sign(step) : 0;
  };
  const runs = (dir) => {
    const list = [];
    for (let x = 3; x < W - 3; x++) {
      let from = -1;
      let gap = 0;
      let sign = 0;
      for (let y = 0; y <= H; y++) {
        const j = y < H ? jump(y * W + x, dir) : 0;
        if (j && (!sign || j === sign)) {
          if (from < 0) {
            from = y;
            sign = j;
          }
          gap = 0;
        } else if (from >= 0 && ++gap > 3) {
          if (y - gap - from + 1 >= minSide) list.push({ x, y0: from, y1: y - gap, sign });
          from = -1;
          sign = 0;
          gap = 0;
        }
      }
    }
    return list;
  };
  // Long sides first, and only so many: a page of small text has thousands of short strokes.
  const longest = (list) => list.sort((a, b) => b.y1 - b.y0 - (a.y1 - a.y0)).slice(0, 250);
  const L = longest(runs(1));
  const R = longest(runs(-1));
  const row = (y, dir, x0, x1) => {
    if (y < 3 || y >= H - 3) return 0;
    let n = 0;
    const a = Math.round(x0 + (x1 - x0) * 0.2);
    const b = Math.round(x1 - (x1 - x0) * 0.2);
    for (let x = a; x <= b; x++) if (jump(y * W + x, dir * W)) n++;
    return n / (b - a + 1);
  };
  const out = [];
  for (const l of L) {
    for (const r of R) {
      if (r.x - l.x < minSide || r.sign !== l.sign) continue;
      const a = Math.max(l.y0, r.y0);
      const b = Math.min(l.y1, r.y1);
      const span = Math.max(l.y1, r.y1) - Math.min(l.y0, r.y0) + 1;
      if (b - a + 1 < span * 0.7) continue;
      // Another side in between means these two belong to different boxes.
      const between = (e) => e.x > l.x + 2 && e.x < r.x - 2 && Math.min(b, e.y1) - Math.max(a, e.y0) > (b - a) * 0.6;
      if (L.some(between) || R.some(between)) continue;
      let top = null;
      let bottom = null;
      for (let k = -3; k < 48 && bottom === null; k++) if (row(b + k, -1, l.x, r.x) > 0.6) bottom = b + k;
      for (let k = -3; k < 48 && top === null; k++) if (row(a - k, 1, l.x, r.x) > 0.6) top = a - k;
      if (top === null && bottom === null) continue;
      const unsure = top === null ? 'top' : bottom === null ? 'bottom' : null;
      const y0 = top ?? a;
      const y1 = bottom ?? b;
      if (y1 - y0 + 1 < minSide) continue;
      const guess = unsure === 'top' ? Math.max(0, bottom - b) : Math.max(0, a - top);
      out.push({ x: l.x, y: y0, w: r.x - l.x + 1, h: y1 - y0 + 1, radii: [guess, guess, guess, guess], quality: unsure ? 0.6 : 0.8, source: 'edges', unsure });
    }
  }
  return out;
}

/**
 * A photo header hides the top of a card. If the sides of a flat region carry on upwards
 * past its top edge, follow them to find the real top.
 */
function extendUp(img, b, noisy) {
  const { width: W, data: d } = img;
  const diff = (p, q) => Math.max(Math.abs(d[p * 4] - d[q * 4]), Math.abs(d[p * 4 + 1] - d[q * 4 + 1]), Math.abs(d[p * 4 + 2] - d[q * 4 + 2]));
  if (b.radii[0] > (noisy ? 5 : 2) || b.radii[1] > (noisy ? 5 : 2) || b.x < 2 || b.x + b.w > W - 2) return null;
  let y = b.y - 1;
  let miss = 0;
  let last = b.y;
  for (; y >= 1 && miss < 4; y--) {
    const l = y * W + b.x;
    const r = y * W + b.x + b.w - 1;
    if (diff(l, l - 1) > 6 || diff(r, r + 1) > 6) {
      last = y;
      miss = 0;
    } else miss++;
  }
  if (b.y - last < 10) return null;
  // Above the straight sides come the rounded corners, then the top edge itself.
  const smooth = (row) => {
    let rough = 0;
    const a = Math.round(b.x + b.w * 0.25);
    const c = Math.round(b.x + b.w * 0.75);
    for (let x = a; x < c; x++) if (diff(row * W + x, row * W + x + 1) > (noisy ? 6 : 1)) rough++;
    return rough / (c - a) < 0.02;
  };
  const edgeAt = (row) => {
    let n = 0;
    const a = Math.round(b.x + b.w * 0.25);
    const c = Math.round(b.x + b.w * 0.75);
    for (let x = a; x < c; x++) if (diff(row * W + x, (row - 1) * W + x) > 6) n++;
    return n / (c - a);
  };
  let top = 0;
  for (let k = last + 2; k >= Math.max(1, last - 60); k--) {
    if (edgeAt(k) > 0.8 && smooth(k - 1)) {
      top = k;
      break;
    }
  }
  if (!top) return null;
  const r = Math.max(0, last - top) * 1.2;
  return { ...b, y: top, h: b.y + b.h - top, radii: [r, r, b.radii[2], b.radii[3]], source: 'photo', quality: 0.9 };
}

const overlapArea = (a, b) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

export const overlap = (a, b) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (a.w * a.h + b.w * b.h - w * h);
};

/** Every plausible box in the picture, largest first. Coordinates are image pixels. */
export function findBoxes(img, { minSide = 14, noisy = false } = {}) {
  const minArea = minSide * minSide * 0.7;
  const plain = flatBoxes(img, noisy ? 7 : 1, minSide, minArea);
  const flat = [...plain, ...plain.map((b) => extendUp(img, b, noisy)).filter(Boolean)];
  const holds = (a, b) => a.x <= b.x + 3 && a.y <= b.y + 3 && a.x + a.w >= b.x + b.w - 3 && a.y + a.h >= b.y + b.h - 3;
  const leaky = noisy ? [] : leakyBoxes(img, minSide);
  // A tight, dark shadow has edges sharp enough to be walked into. Such an island is the
  // card plus its shadow: the colour keeps changing between its rim and the real box.
  const rimmed = (i, all) =>
    [...flat, ...leaky, ...all].some((b) => {
      if (b === i) return false;
      const m = [b.y - i.y, i.x + i.w - b.x - b.w, i.y + i.h - b.y - b.h, b.x - i.x];
      const slip = (side) => (b.unsure && side % 2 === 0 ? -24 : -1);
      if (m.some((v, side) => v < slip(side) || v > 40) || Math.max(...m) < 1) return false;
      if (Math.max(...m) < 3) return true;
      const { width: W, data: d } = img;
      const at = (side, k) => {
        const x = side === 1 ? i.x + i.w - 1 - k : side === 3 ? i.x + k : b.x + (b.w >> 1);
        const y = side === 0 ? i.y + k : side === 2 ? i.y + i.h - 1 - k : b.y + (b.h >> 1);
        return (y * W + x) * 4;
      };
      return m.some((v, side) => {
        if (v < 3) return false;
        const p = at(side, 0);
        const q = at(side, v - 1);
        return Math.abs(d[p] - d[q]) + Math.abs(d[p + 1] - d[q + 1]) + Math.abs(d[p + 2] - d[q + 2]) > 9;
      });
    });
  const crosses = (a, b) => overlapArea(a, b) > 0.2 * Math.min(a.w * a.h, b.w * b.h) && !holds(a, b) && !holds(b, a);
  const found = [...islandBoxes(img, noisy ? 6 : 2, true, minSide, minArea), ...(noisy ? [] : islandBoxes(img, 1, false, minSide, minArea))];
  const island = found.filter((i) => !rimmed(i, found) && !flat.some((b) => crosses(i, b)));
  const out = [];
  const solid = [...flat, ...island];
  const shares = (a, b) =>
    (Math.abs(a.x - b.x) <= 2) + (Math.abs(a.y - b.y) <= 2) + (Math.abs(a.x + a.w - b.x - b.w) <= 2) + (Math.abs(a.y + a.h - b.y - b.h) <= 2);
  const extra = leaky.filter((l) => !solid.some((b) => overlapArea(l, b) > 0 && (!holds(l, b) || shares(l, b) > 1)));
  for (const b of [...solid, ...extra]) {
    const twin = out.findIndex((o) => overlap(o, b) > 0.88 && Math.abs(o.x - b.x) < 6 && Math.abs(o.y - b.y) < 6);
    if (twin < 0) out.push(b);
  }
  // A photo at the top of a card leaves the rest of the card looking like a box of its own.
  // Drop anything that shares three sides with something bigger.
  return out
    .filter((b) => !out.some((a) => a !== b && a.w * a.h > b.w * b.h && shares(a, b) === 3))
    .sort((a, b) => b.w * b.h - a.w * a.h);
}

/** Nudge a hand-drawn box so each side sits on the sharpest edge nearby. */
export function snapBox(img, box, reach = 8) {
  const { width: W, height: H, data: d } = img;
  const row = (y, x0, x1) => {
    let s = 0;
    for (let x = x0; x <= x1; x++) for (let k = 0; k < 3; k++) s += Math.min(60, Math.abs(d[(y * W + x) * 4 + k] - d[((y - 1) * W + x) * 4 + k]));
    return s / (x1 - x0 + 1);
  };
  const col = (x, y0, y1) => {
    let s = 0;
    for (let y = y0; y <= y1; y++) for (let k = 0; k < 3; k++) s += Math.min(60, Math.abs(d[(y * W + x) * 4 + k] - d[(y * W + x - 1) * 4 + k]));
    return s / (y1 - y0 + 1);
  };
  const best = (from, max, f) => {
    let at = from;
    let top = -1;
    for (let v = Math.max(1, from - reach); v <= Math.min(max, from + reach); v++) {
      const e = f(v) - Math.abs(v - from) * 0.05;
      if (e > top) [at, top] = [v, e];
    }
    return at;
  };
  const mx = Math.round(box.w * 0.2);
  const my = Math.round(box.h * 0.2);
  const x0 = Math.max(0, box.x + mx);
  const x1 = Math.min(W - 1, box.x + box.w - mx);
  const y0 = Math.max(0, box.y + my);
  const y1 = Math.min(H - 1, box.y + box.h - my);
  const left = best(box.x, W - 1, (x) => col(x, y0, y1));
  const right = best(box.x + box.w, W - 1, (x) => col(x, y0, y1));
  const top = best(box.y, H - 1, (y) => row(y, x0, x1));
  const bottom = best(box.y + box.h, H - 1, (y) => row(y, x0, x1));
  if (right - left < 4 || bottom - top < 4) return { ...box, radii: [0, 0, 0, 0], source: 'you' };
  return { x: left, y: top, w: right - left, h: bottom - top, radii: [0, 0, 0, 0], source: 'you' };
}
