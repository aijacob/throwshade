// Repeatable test cases: shadows people really write, on pages people really build.
import { KNOWN } from '../src/known.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, list) => list[Math.floor(r() * list.length)];
const LIGHT = ['#ffffff', '#f4f5f7', '#fafafa', '#f1f5f9', '#eef2ff', '#e5e7eb', '#fdf6ec'];
const BRAND = [[59, 130, 246], [16, 185, 129], [236, 72, 153], [124, 58, 237], [245, 158, 11]];

function one(r) {
  const size = pick(r, [0, 1, 2, 3]);
  const y = [pick(r, [1, 2]), pick(r, [2, 4, 6]), pick(r, [8, 10, 12, 16]), pick(r, [20, 24, 32])][size];
  const blur = [pick(r, [2, 3, 4]), pick(r, [6, 8, 12, 16]), pick(r, [20, 24, 30, 32, 40]), pick(r, [48, 60, 64, 80])][size];
  const spread = r() < 0.65 ? 0 : -pick(r, [1, 2, 4, 6].slice(0, size + 1));
  const x = r() < 0.85 ? 0 : pick(r, [-4, 2, 4, 8]);
  return { x, y, blur, spread, alpha: pick(r, [0.06, 0.08, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.4]), color: [0, 0, 0] };
}
const css = (l) => `${l.x}px ${l.y}px ${l.blur}px ${l.spread}px rgba(${l.color.join(', ')}, ${l.alpha})`;

export function makeCases(kind, count, seed = 7) {
  const r = rng(seed);
  const out = [];
  if (kind === 'known') {
    for (const [system, name, value] of KNOWN) {
      out.push({ kind, name: `${system} ${name}`, shadow: value, known: value, radius: pick(r, [0, 4, 8, 12, 16]), page: pick(r, LIGHT.slice(1)), fill: '#ffffff' });
    }
    return count ? out.filter((_, i) => i % Math.ceil(out.length / count) === 0) : out;
  }
  for (let i = 0; i < count; i++) {
    const c = { kind, radius: pick(r, [0, 4, 6, 8, 12, 16, 20, 24]), page: pick(r, LIGHT.slice(1)), fill: '#ffffff' };
    const l = one(r);
    if (kind === 'single') c.shadow = css(l);
    if (kind === 'double') {
      const m = one(r);
      l.y = pick(r, [1, 2, 3]);
      l.blur = pick(r, [2, 3, 4, 6]);
      l.spread = 0;
      m.y = pick(r, [8, 12, 16, 24]);
      m.blur = pick(r, [24, 32, 40, 48]);
      m.x = l.x = 0;
      c.shadow = `${css(l)}, ${css(m)}`;
    }
    if (kind === 'colour') {
      l.color = pick(r, BRAND);
      l.alpha = pick(r, [0.25, 0.3, 0.35, 0.4, 0.5]);
      l.blur = Math.max(l.blur, 8);
      c.fill = r() < 0.7 ? `rgb(${l.color.join(',')})` : '#ffffff';
      c.shadow = css(l);
    }
    if (kind === 'dark') {
      c.page = pick(r, ['#0b1020', '#111827', '#18181b', '#1e293b']);
      c.fill = pick(r, ['#1f2937', '#27272a', '#334155']);
      if (r() < 0.5) {
        l.color = pick(r, BRAND);
        l.x = l.y = 0;
        l.blur = pick(r, [24, 32, 40, 60]);
      } else l.alpha = pick(r, [0.4, 0.5, 0.6]);
      c.shadow = css(l);
    }
    if (kind === 'white') {
      c.page = '#ffffff';
      c.shadow = r() < 0.5 ? css(l) : pick(r, KNOWN.slice(1, 10))[2];
    }
    if (kind === 'none') {
      c.shadow = 'none';
      if (r() < 0.5) c.border = '1px solid #d1d5db';
    }
    if (kind === 'bordered') {
      c.border = pick(r, ['1px solid #e5e7eb', '1px solid #d0d7de', '2px solid #111827']);
      c.shadow = css(l);
    }
    if (kind === 'photo') {
      c.photo = true;
      c.shadow = css(l);
    }
    if (kind === 'gradient') {
      c.page = pick(r, ['linear-gradient(135deg,#e0e7ff,#fce7f3)', 'linear-gradient(180deg,#f8fafc,#dbeafe)']);
      c.shadow = css({ ...l, alpha: Math.max(l.alpha, 0.12) });
    }
    if (kind === 'grid') {
      c.grid = pick(r, [16, 24, 32]);
      c.shadow = css(l);
    }
    out.push(c);
  }
  return out;
}

const PHOTO = `<svg xmlns='http://www.w3.org/2000/svg' width='300' height='120'><defs><linearGradient id='a' x2='1' y2='1'><stop stop-color='%23134e4a'/><stop offset='.5' stop-color='%23f59e0b'/><stop offset='1' stop-color='%23312e81'/></linearGradient></defs><rect width='300' height='120' fill='url(%23a)'/><circle cx='80' cy='70' r='45' fill='%23fde68a'/><path d='M0 120 90 40 160 100 220 30 300 120z' fill='%230f172a'/></svg>`;

export function pageFor(c, w = 720, h = 560) {
  const card = (x, y, cw, ch) => `<div style="position:absolute;left:${x}px;top:${y}px;width:${cw}px;height:${ch}px;box-sizing:border-box;overflow:hidden;background:${c.fill};border-radius:${c.radius}px;box-shadow:${c.shadow};${c.border ? `border:${c.border};` : ''}color:${c.fill === '#ffffff' ? '#1f2937' : '#fff'}">
${c.photo ? `<div style="height:90px;background:url(&quot;data:image/svg+xml,${PHOTO}&quot;) center/cover"></div>` : ''}
<div style="padding:18px"><b style="font-size:16px">Old Port</b><p style="margin:6px 0 0;font-size:13px;line-height:1.5">Harbour plan for the new quarter, ready to read.</p></div></div>`;
  let body;
  if (c.grid) {
    const cw = 190;
    const x0 = Math.round((w - cw * 3 - c.grid * 2) / 2);
    body = [0, 1, 2].map((i) => card(x0 + i * (cw + c.grid), 170, cw, 180)).join('');
  } else body = card(210, 180, 300, 190);
  return `<body style="margin:0;height:${h}px;background:${c.page};font-family:Inter,sans-serif">${body}</body>`;
}
export const target = (c, w = 720) => (c.grid ? { x: Math.round(w / 2), y: 330, box: { x: Math.round((w - 190 * 3 - c.grid * 2) / 2) + 190 + c.grid, y: 170, w: 190, h: 180 } } : { x: 360, y: 355, box: { x: 210, y: 180, w: 300, h: 190 } });
