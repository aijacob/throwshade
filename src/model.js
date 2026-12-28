// The forward model: what a browser paints for a box with a CSS box-shadow.
import { edge, cdf, gaussPdf, splineCdf, splinePdf, GL8 } from './math.js';

/** Corner radius of the shadow shape after spread, following the CSS spec. */
export function spreadRadius(r, spread) {
  if (r <= 0) return 0;
  if (spread <= 0) return Math.max(0, r + spread);
  if (r >= spread) return r + spread;
  return r + spread * (1 + (r / spread - 1) ** 3);
}

/**
 * Browsers draw blurs in one of two ways. On a graphics card ("gauss") the curve is a true
 * Gaussian. In software ("soft": CI, Playwright, virtual machines) Chrome uses three box
 * blurs for rounded boxes, whose whole-pixel width makes them a little tighter.
 */
export function softDeviation(s, exact = true) {
  if (s < 2) return s;
  const w = exact ? Math.floor(s * 1.8799712 + 0.5) : s * 1.8799712;
  const v = (n) => (n * n - 1) / 12;
  return Math.sqrt(exact && w % 2 === 0 ? 2 * v(w) + v(w + 1) : 3 * v(w));
}

/**
 * Returns a function giving the shadow mask (0 to 1) at a pixel centre.
 * box is {x, y, w, h, r} in image pixels. layer is {x, y, blur, spread}.
 */
export function shadowMask(box, layer, engine = 'gauss') {
  const L = box.x + layer.x - layer.spread;
  const T = box.y + layer.y - layer.spread;
  const R = L + box.w + 2 * layer.spread;
  const B = T + box.h + 2 * layer.spread;
  if (R <= L || B <= T) return () => 0;
  const r = Math.min(spreadRadius(box.r || 0, layer.spread), (R - L) / 2, (B - T) / 2);
  let s = layer.blur / 2;
  let spline = false;
  if (engine !== 'gauss' && s > 0) {
    if (r > 0.01 || 6 * s > Math.min(R - L, B - T)) {
      spline = s >= 2;
      s = softDeviation(s, engine === 'soft');
    } else spline = true;
  }
  // The square-cornered software path rounds its table up, by half a step on average.
  const lift = spline && r <= 0.01 && s === layer.blur / 2 ? 0.5 / 255 : 0;
  const lifted = (d, k) => {
    const v = splineCdf(d, k);
    return v > 0 && v < 1 ? Math.min(1, v + lift) : v;
  };
  const round = r > 0.01;
  const side = spline ? (lift ? lifted : splineCdf) : (d, k) => edge(d, k, round, engine !== 'gauss');
  const area = spline ? splineCdf : cdf;
  const density = spline ? splinePdf : gaussPdf;
  const reach = 3.2 * s + 1;
  // Each rounded corner removes a small region from the plain rectangle.
  // Integrate that region away, row by row, with the x part in closed form.
  const rows = [];
  if (r > 0.01) {
    const parts = r > 4 * Math.max(s, 1) ? Math.ceil(r / (4 * Math.max(s, 1))) : 1;
    for (let k = 0; k < parts; k++) {
      for (const [t, w] of GL8) {
        const v = ((k + t) / parts) * r;
        rows.push([v, r - Math.sqrt(Math.max(0, r * r - (r - v) * (r - v))), (w * r) / parts]);
      }
    }
  }
  const sb = Math.max(s, 0.29);
  return (px, py) => {
    if (px < L - reach || px > R + reach || py < T - reach || py > B + reach) return 0;
    const xl = side(px - L, s);
    const xr = side(R - px, s);
    const yt = side(py - T, s);
    const yb = side(B - py, s);
    let m = (xl + xr - 1) * (yt + yb - 1);
    if (m <= 0) return 0;
    if (rows.length) {
      const nearL = px - L < r + reach;
      const nearR = R - px < r + reach;
      const nearT = py - T < r + reach;
      const nearB = B - py < r + reach;
      if ((nearL || nearR) && (nearT || nearB)) {
        for (let i = 0; i < rows.length; i++) {
          const [v, cut, w] = rows[i];
          let gy = 0;
          if (nearT) gy += density(py - T - v, sb);
          if (nearB) gy += density(B - v - py, sb);
          if (gy < 1e-6) continue;
          let gx = 0;
          if (nearL) gx += area(px - L, sb) - area(px - L - cut, sb);
          if (nearR) gx += area(R - px, sb) - area(R - px - cut, sb);
          m -= w * gy * gx;
        }
      }
    }
    return m < 0 ? 0 : m > 1 ? 1 : m;
  };
}

/** Antialiased coverage of a rounded box at a pixel centre. */
export function boxCoverage(box) {
  const { x, y, w, h } = box;
  const r = Math.min(box.r || 0, w / 2, h / 2);
  const cx = x + w / 2;
  const cy = y + h / 2;
  return (px, py) => {
    const qx = Math.abs(px - cx) - w / 2 + r;
    const qy = Math.abs(py - cy) - h / 2 + r;
    if (qx > 0 && qy > 0) {
      const d = r - Math.hypot(qx, qy);
      return d <= -0.5 ? 0 : d >= 0.5 ? 1 : d + 0.5;
    }
    const d = r - Math.max(qx, qy);
    return d <= -0.5 ? 0 : d >= 0.5 ? 1 : d + 0.5;
  };
}

/**
 * Paint a page: background, shadows, then the box. Used for previews and tests.
 * bg(px, py) returns [r, g, b]. The first layer in a CSS list is painted on top.
 */
export function paint({ width, height, bg, box, layers, fill }) {
  const out = new Uint8ClampedArray(width * height * 4);
  const masks = layers.map((l) => shadowMask(box, l));
  const cover = fill ? boxCoverage(box) : null;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = bg(x + 0.5, y + 0.5).slice();
      for (let i = layers.length - 1; i >= 0; i--) {
        const a = layers[i].color[3] * masks[i](x + 0.5, y + 0.5);
        for (let k = 0; k < 3; k++) c[k] += (layers[i].color[k] - c[k]) * a;
      }
      if (cover) {
        const a = cover(x + 0.5, y + 0.5);
        for (let k = 0; k < 3; k++) c[k] += (fill[k] - c[k]) * a;
      }
      const o = (y * width + x) * 4;
      out[o] = c[0];
      out[o + 1] = c[1];
      out[o + 2] = c[2];
      out[o + 3] = 255;
    }
  }
  return { width, height, data: out };
}
