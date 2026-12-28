// Draws known shadows in real Chrome, measures them back, and reports how close it got.
//   node bench/run.mjs [--count 20] [--scale 1,2,3] [--engine software,gpu] [--kind single,double] [--jpeg 90] [--verbose]
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { decodePng } from '../src/png.js';
import { open, parseShadow, shadowMask, parseColor } from '../src/index.js';
import { makeCases, pageFor, target } from './cases.mjs';
import { ENGINES } from './browser.mjs';

const { values: o } = parseArgs({
  options: {
    count: { type: 'string', default: '20' }, scale: { type: 'string', default: '1,2' }, engine: { type: 'string', default: 'gpu,software' },
    kind: { type: 'string', default: 'known,single,double,colour,dark,white,none,bordered,photo,gradient,grid' },
    jpeg: { type: 'string' }, seed: { type: 'string', default: '7' }, verbose: { type: 'boolean' }, out: { type: 'string' }, hint: { type: 'boolean' },
  },
});
const executablePath = process.env.CHROME || '/usr/bin/google-chrome';
const sharp = o.jpeg ? (await import(process.env.SHARP || 'sharp')).default : null;
const rows = [];

/** Biggest and typical difference between two shadows once painted, in colour levels of 255. */
function visual(want, got, box, radius, bg, s) {
  const list = (ls, r) => ls.map((l) => [shadowMask({ x: box.x * s, y: box.y * s, w: box.w * s, h: box.h * s, r: r * s }, { x: l.x * s, y: l.y * s, blur: l.blur * s, spread: l.spread * s }), l.color.length > 3 ? l.color : [...l.color, l.alpha]]);
  const A = list(want, radius);
  const B = list(got.layers, typeof got.radius === 'number' ? got.radius : got.radius[0]);
  const paint = (m, x, y) => {
    const c = bg.slice();
    for (let i = m.length - 1; i >= 0; i--) for (let k = 0, a = m[i][1][3] * m[i][0](x, y); k < 3; k++) c[k] += (m[i][1][k] - c[k]) * a;
    return c;
  };
  let max = 0;
  let sum = 0;
  let n = 0;
  const reach = 90;
  for (let y = box.y - reach; y < box.y + box.h + reach; y += 2.5) {
    for (let x = box.x - reach; x < box.x + box.w + reach; x += 2.5) {
      if (x > box.x - 1 && x < box.x + box.w + 1 && y > box.y - 1 && y < box.y + box.h + 1) continue;
      const a = paint(A, x * s, y * s);
      const b = paint(B, x * s, y * s);
      const e = Math.max(...a.map((v, k) => Math.abs(v - b[k])));
      max = Math.max(max, e);
      sum += e;
      n++;
    }
  }
  return { max, mean: sum / n };
}

for (const engine of o.engine.split(',')) {
  // Chrome keeps blurred corners in a cache on the graphics card and reuses them for shadows of
  // a similar size, so each case there needs a browser that has not drawn anything yet.
  const fresh = engine === 'gpu';
  let browser = null;
  let page = null;
  const renew = async (s) => {
    if (browser) await browser.close();
    browser = await chromium.launch({ args: ENGINES[engine], executablePath });
    page = await browser.newPage({ viewport: { width: 720, height: 560 }, deviceScaleFactor: s });
  };
  for (const s of o.scale.split(',').map(Number)) {
    await renew(s);
    for (const kind of o.kind.split(',')) {
      for (const c of makeCases(kind, kind === 'known' ? Math.min(76, +o.count * 2) : +o.count, +o.seed)) {
        if (fresh) await renew(s);
        await page.setContent(pageFor(c));
        let img = decodePng(await page.screenshot());
        if (sharp) {
          const j = await sharp(Buffer.from(img.data), { raw: { width: img.width, height: img.height, channels: 4 } }).flatten({ background: '#fff' }).jpeg({ quality: +o.jpeg }).toBuffer();
          const r = await sharp(j).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
          img = { width: r.info.width, height: r.info.height, data: new Uint8ClampedArray(r.data), lossy: true };
        }
        const t0 = performance.now();
        const shot = open(img);
        const t = target(c);
        const box = shot.at(t.x * s, t.y * s);
        const row = { engine, scale: s, kind, want: c.shadow, radius: c.radius, page: c.page };
        rows.push(row);
        const m = box && shot.measure(box, { scale: o.hint === false || s > 1 ? s : 0 });
        const b = m && m.box;
        const boxOk = b && Math.abs(b.x - t.box.x * s) <= 3 * s && Math.abs(b.y - t.box.y * s) <= 3 * s && Math.abs(b.width - t.box.w * s) <= 5 * s && Math.abs(b.height - t.box.h * s) <= 5 * s;
        if (!boxOk) {
          row.found = false;
          if (o.verbose) console.log('NO BOX', engine, s, kind, c.shadow, c.page, 'r', c.radius, b);
          continue;
        }
        row.found = true;
        row.ms = performance.now() - t0;
        if (m.error) { row.error = m.error; continue; }
        const want = parseShadow(c.shadow);
        const bg = (c.page.startsWith('#') ? parseColor(c.page) : [236, 236, 245]).slice(0, 3);
        const v = visual(want, m, t.box, c.radius, bg, s);
        row.got = m.css;
        row.match = m.match && `${m.match.system} ${m.match.name}`;
        row.max = +v.max.toFixed(2);
        row.mean = +v.mean.toFixed(3);
        const same = (a, b) => a.length === b.length && a.every((l) => b.some((k) => l.x === k.x && l.y === k.y && l.blur === k.blur && l.spread === k.spread && Math.abs(l.color[3] - k.alpha) < 0.011));
        row.exact = same(want, m.layers);
        if (kind === 'known') row.named = !!m.match && [m.match, ...m.alsoMatches].some((k) => k.css === c.known);
        row.falseName = !!m.match && kind !== 'known' && v.max > 1.5;
        row.r = typeof m.radius === 'number' ? m.radius : Math.max(...m.radius);
        row.rOk = Math.abs(row.r - c.radius) <= 1;
        row.conf = m.confidence;
        row.border = m.border ? `${m.border.width}px ${m.border.color}` : null;
        if (o.verbose && (v.max > 2.5 || !row.rOk || row.named === false || row.falseName)) console.log(engine, s, kind, `max ${v.max.toFixed(1)}`, `r ${c.radius}->${row.r}`, m.confidence, '\n   want', c.shadow, c.page, c.border || '', '\n   got ', m.css, row.match || '', row.border || '');
      }
    }
  }
  await browser.close();
}
const pct = (list, f) => (list.length ? Math.round((100 * list.filter(f).length) / list.length) + '%' : '-');
const q = (list, p) => { const a = list.filter((v) => v !== undefined).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1) : '-'; };
const table = (key) => {
  const out = {};
  for (const k of [...new Set(rows.map((r) => r[key]))]) {
    const l = rows.filter((r) => r[key] === k);
    const g = l.filter((r) => r.max !== undefined);
    out[k] = { cases: l.length, 'box found': pct(l, (r) => r.found), 'looks same (≤2)': pct(l, (r) => r.max <= 2), 'median max': q(g.map((r) => r.max), 0.5), 'p95 max': q(g.map((r) => r.max), 0.95), 'same CSS': pct(l, (r) => r.exact), 'radius ±1': pct(l, (r) => r.rOk), named: pct(l.filter((r) => r.kind === 'known'), (r) => r.named), 'wrong name': l.filter((r) => r.falseName || (r.kind === 'known' && r.match && !r.named)).length, ms: q(g.map((r) => r.ms), 0.5) };
  }
  console.table(out);
};
table('kind');
table('engine');
table('scale');
if (o.out) writeFileSync(o.out, JSON.stringify(rows, null, 1));
