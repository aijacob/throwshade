// Reading and writing CSS shadow values.

const split = (s, sep) => {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (depth === 0 && (sep === ',' ? ch === ',' : /\s/.test(ch))) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};

const hslToRgb = (h, s, l) => {
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
};

/** Parse a CSS colour into [r, g, b, a]. Supports hex, rgb(), hsl(), black and white. */
export function parseColor(text) {
  const t = text.trim().toLowerCase();
  if (t === 'black') return [0, 0, 0, 1];
  if (t === 'white') return [255, 255, 255, 1];
  if (t === 'transparent') return [0, 0, 0, 0];
  if (t[0] === '#') {
    let h = t.slice(1);
    if (h.length < 6) h = [...h].map((c) => c + c).join('');
    const n = [0, 2, 4, 6].map((i) => parseInt(h.slice(i, i + 2), 16));
    return [n[0], n[1], n[2], Number.isNaN(n[3]) ? 1 : n[3] / 255];
  }
  const m = /^(rgb|hsl)a?\((.*)\)$/.exec(t);
  if (!m) return null;
  const p = m[2].split(/[\s,/]+/).filter(Boolean);
  const num = (v, full) => (v.endsWith('%') ? (parseFloat(v) / 100) * full : parseFloat(v));
  const a = p[3] === undefined ? 1 : num(p[3], 1);
  if (m[1] === 'rgb') return [num(p[0], 255), num(p[1], 255), num(p[2], 255), a];
  return [...hslToRgb(parseFloat(p[0]), num(p[1], 1), num(p[2], 1)), a];
}

/** Parse a CSS box-shadow value into outer layers. Inset layers are dropped. */
export function parseShadow(css) {
  if (!css || css.trim() === 'none') return [];
  const layers = [];
  for (const part of split(css, ',')) {
    const words = split(part, ' ');
    if (words.includes('inset')) continue;
    const len = [];
    let color = [0, 0, 0, 1];
    for (const w of words) {
      const m = /^(-?[\d.]+)(px|rem)?$/.exec(w);
      if (m) len.push(parseFloat(m[1]) * (m[2] === 'rem' ? 16 : 1));
      else color = parseColor(w) || color;
    }
    if (len.length < 2 || color[3] === 0) continue;
    layers.push({ x: len[0], y: len[1], blur: len[2] || 0, spread: len[3] || 0, color });
  }
  return layers;
}

export const trim = (v, places = 2) => String(+(+v).toFixed(places)).replace(/^-0$/, '0');
const px = (v) => (Math.abs(v) < 0.005 ? '0' : trim(v) + 'px');
const alpha = (a) => trim(a, 3).replace(/^0\./, '.');

export const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

export function layerToCss(l) {
  const c = l.color.slice(0, 3).map(Math.round);
  const color = l.color[3] >= 0.995 ? hex(l.color) : `rgba(${c.join(', ')}, ${alpha(l.color[3])})`;
  return `${px(l.x)} ${px(l.y)} ${px(l.blur)}${l.spread ? ' ' + px(l.spread) : ''} ${color}`;
}

export const toCss = (layers) => (layers.length ? layers.map(layerToCss).join(', ') : 'none');
