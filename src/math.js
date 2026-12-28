// Small numeric toolkit. No dependencies.

const SQRT2 = Math.SQRT2;
const INV_SQRT_2PI = 1 / Math.sqrt(2 * Math.PI);

/** Error function, Abramowitz and Stegun 7.1.26. Error below 1.5e-7. */
export function erf(x) {
  const s = x < 0 ? -1 : 1;
  const a = Math.abs(x);
  if (a > 5) return s;
  const t = 1 / (1 + 0.3275911 * a);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-a * a);
  return s * y;
}

/** Share of a Gaussian (deviation s) lying below d. */
export const cdf = (d, s) => 0.5 + 0.5 * erf(d / (s * SQRT2));

/**
 * The curve software renderers use instead of a Gaussian: three box blurs in a row,
 * which make a quadratic spline that reaches exactly 3 deviations out.
 */
export function splineCdf(d, s) {
  const x = d / (2 * s);
  if (x >= 1.5) return 1;
  if (x <= -1.5) return 0;
  const a = Math.abs(x);
  const v = a > 0.5 ? 0.4375 + a * (1.125 + a * (a / 6 - 0.75)) : 0.5 + a * (0.75 - (a * a) / 3);
  return x < 0 ? 1 - v : v;
}

export function splinePdf(d, s) {
  const a = Math.abs(d / (2 * s));
  if (a >= 1.5) return 0;
  return (a > 0.5 ? 0.5 * (1.5 - a) * (1.5 - a) : 0.75 - a * a) / (2 * s);
}

export const gaussPdf = (d, s) => (INV_SQRT_2PI / s) * Math.exp((-d * d) / (2 * s * s));

const KERNELS = new Map();

/** e^-t times the modified Bessel function I_n(t): the discrete cousin of a Gaussian. */
function bessel(n, t) {
  let term = 1;
  for (let i = 1; i <= n; i++) term *= t / 2 / i;
  let sum = term;
  for (let k = 1; k < 30; k++) {
    term *= (t * t) / 4 / (k * (k + n));
    sum += term;
  }
  return Math.exp(-t) * sum;
}

/**
 * The whole-pixel weights a browser uses for very small blurs. On a graphics card they are
 * samples of a Gaussian. In software they are Bessel weights, cut off below one percent.
 */
function kernel(s, soft) {
  const key = Math.round(s * 1000) + (soft ? 1e6 : 0);
  let k = KERNELS.get(key);
  if (!k) {
    k = [];
    let sum = 0;
    for (let i = 0; i <= Math.ceil(3 * s); i++) {
      const w = soft ? bessel(i, s * s) : Math.exp((-i * i) / (2 * s * s));
      if (soft && i > 0 && w < 0.01) break;
      k[i] = w;
      sum += i ? 2 * w : w;
    }
    k = k.map((v) => v / sum);
    KERNELS.set(key, k);
  }
  return k;
}

const step = (d) => (d <= -0.5 ? 0 : d >= 0.5 ? 1 : d + 0.5);

/**
 * Coverage of one pixel by a blurred edge that is d pixels past its centre.
 * Small blurs on rounded boxes are done with whole-pixel weights, which keeps them crisper
 * than the textbook curve. A blur of 0 gives a clean antialiased edge.
 */
export function edge(d, s, rounded = true, soft = false) {
  if (s < 0.05) return step(d);
  if (!rounded || (!soft && s > 1.3)) return cdf(d, s);
  const k = kernel(s, soft);
  let v = k[0] * step(d);
  for (let i = 1; i < k.length; i++) v += k[i] * (step(d - i) + step(d + i));
  return v;
}

// Gauss-Legendre nodes on [0, 1].
export const GL8 = (() => {
  const x = [0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363];
  const w = [0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];
  const out = [];
  for (let i = 0; i < 4; i++) {
    out.push([0.5 - x[i] / 2, w[i] / 2], [0.5 + x[i] / 2, w[i] / 2]);
  }
  return out;
})();

/** Solve A x = b for small dense systems. Returns null if singular. */
export function solve(A, b) {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

/**
 * Levenberg-Marquardt with a numeric Jacobian and box limits.
 * residual(p) returns a Float64Array; weight(r) turns residuals into weights.
 */
export function minimise(residual, start, { lo, hi, step, iterations = 30, robust = 0 }) {
  const n = start.length;
  const clamp = (p) => p.map((v, i) => Math.min(hi[i], Math.max(lo[i], v)));
  const cost = (r) => {
    let s = 0;
    if (!robust) for (let i = 0; i < r.length; i++) s += r[i] * r[i];
    else
      for (let i = 0; i < r.length; i++) {
        const a = Math.abs(r[i]);
        s += a <= robust ? a * a : 2 * robust * a - robust * robust;
      }
    return s / r.length;
  };
  let p = clamp(start);
  let r = residual(p);
  let c = cost(r);
  let lambda = 1e-2;
  for (let it = 0; it < iterations; it++) {
    const J = [];
    for (let j = 0; j < n; j++) {
      const h = p[j] + step[j] > hi[j] ? -step[j] : step[j];
      const q = p.slice();
      q[j] += h;
      const rq = residual(q);
      const col = new Float64Array(r.length);
      for (let i = 0; i < r.length; i++) col[i] = (rq[i] - r[i]) / h;
      J.push(col);
    }
    const A = Array.from({ length: n }, () => new Array(n).fill(0));
    const g = new Array(n).fill(0);
    for (let i = 0; i < r.length; i++) {
      const a = Math.abs(r[i]);
      const w = robust && a > robust ? robust / a : 1;
      for (let j = 0; j < n; j++) {
        const wj = w * J[j][i];
        g[j] -= wj * r[i];
        for (let k = j; k < n; k++) A[j][k] += wj * J[k][i];
      }
    }
    for (let j = 0; j < n; j++) for (let k = 0; k < j; k++) A[j][k] = A[k][j];
    let improved = false;
    for (let tries = 0; tries < 6; tries++) {
      const B = A.map((row, j) => row.map((v, k) => (j === k ? v * (1 + lambda) + 1e-9 : v)));
      const d = solve(B, g);
      if (!d) {
        lambda *= 10;
        continue;
      }
      const q = clamp(p.map((v, j) => v + d[j]));
      const rq = residual(q);
      const cq = cost(rq);
      if (cq < c) {
        const gain = (c - cq) / (c + 1e-12);
        p = q;
        r = rq;
        c = cq;
        lambda = Math.max(1e-7, lambda / 6);
        improved = gain > 1e-5;
        break;
      }
      lambda *= 5;
    }
    if (!improved) break;
  }
  return { p, cost: c, residual: r };
}

export const median = (a) => {
  const s = Float64Array.from(a).sort();
  return s.length ? s[s.length >> 1] : 0;
};
