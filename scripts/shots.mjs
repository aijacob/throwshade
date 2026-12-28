// Renders the demo page and the small test pictures in real Chrome, on the graphics-card path.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ENGINES } from '../bench/browser.mjs';

const executablePath = process.env.CHROME || '/usr/bin/google-chrome';
const here = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const launch = (engine = 'gpu') => chromium.launch({ args: ENGINES[engine], executablePath });
mkdirSync(here('test/fixtures'), { recursive: true });

for (const [name, scale] of [['demo', 1], ['demo@2x', 2]]) {
  const b = await launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 760 }, deviceScaleFactor: scale });
  await p.goto('file://' + here('examples/demo.html'));
  await p.screenshot({ path: here(`examples/${name}.png`) });
  await b.close();
}

const cases = [
  ['single', '0 8px 24px rgba(0,0,0,.12)', { r: 12 }],
  ['tailwind-lg', '0 10px 15px -3px rgb(0 0 0/.1),0 4px 6px -4px rgb(0 0 0/.1)', { r: 8 }],
  ['material-8', '0 5px 5px -3px rgba(0,0,0,.2),0 8px 10px 1px rgba(0,0,0,.14),0 3px 14px 2px rgba(0,0,0,.12)', { r: 4 }],
  ['white-on-white', '0 20px 25px -5px rgb(0 0 0/.1),0 8px 10px -6px rgb(0 0 0/.1)', { r: 12, page: '#fff' }],
  ['hard-edge', '6px 6px 0 #000', { r: 0 }],
  ['blue-glow', '0 10px 30px rgba(59,130,246,.35)', { r: 14, fill: '#3b82f6' }],
  ['dark-glow', '0 0 32px rgba(16,185,129,.4)', { r: 16, page: '#0b1020', fill: '#1f2937' }],
  ['bordered', '0 4px 12px rgba(0,0,0,.15)', { r: 10, border: '1px solid #d0d7de' }],
  ['none', 'none', { r: 10 }],
  ['software', '0 10px 15px -3px rgb(0 0 0/.1),0 4px 6px -4px rgb(0 0 0/.1)', { r: 8, engine: 'software' }],
  ['retina', '0 4px 6px -1px rgb(0 0 0/.1),0 2px 4px -2px rgb(0 0 0/.1)', { r: 10, scale: 2 }],
];
const list = [];
for (const [name, css, o] of cases) {
  const b = await launch(o.engine);
  const p = await b.newPage({ viewport: { width: 320, height: 260 }, deviceScaleFactor: o.scale || 1 });
  await p.setContent(`<body style="margin:0;background:${o.page || '#f1f5f9'};font:14px Inter,sans-serif"><div style="position:absolute;box-sizing:border-box;left:70px;top:60px;width:180px;height:120px;padding:18px;background:${o.fill || '#fff'};color:${o.fill ? '#fff' : '#17212b'};border-radius:${o.r}px;${o.border ? 'border:' + o.border + ';' : ''}box-shadow:${css}">Old Port</div>`);
  writeFileSync(here(`test/fixtures/${name}.png`), await p.screenshot());
  list.push({ name, css, radius: o.r, scale: o.scale || 1, border: o.border || null });
  await b.close();
}
writeFileSync(here('test/fixtures/fixtures.json'), JSON.stringify(list, null, 2) + '\n');
console.log(list.length + ' fixtures written');
