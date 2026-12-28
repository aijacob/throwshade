// Records the web page in use, for the README.
import { chromium } from 'playwright';
import { mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'shade-'));
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('file://' + at('docs/index.html'));
await p.addStyleTag({ content: '#ptr{position:fixed;z-index:99;width:26px;height:26px;margin:-2px 0 0 -3px;pointer-events:none}' });
await p.evaluate(() => {
  const d = document.createElement('div');
  d.id = 'ptr';
  d.innerHTML = '<svg viewBox="0 0 26 26"><path d="M3 2v18l5-4.6 3.2 7.2 3.4-1.5-3.2-7 6.8-.5z" fill="#221340" stroke="#fff" stroke-width="1.6"/></svg>';
  document.body.append(d);
  addEventListener('mousemove', (e) => { d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px'; });
});
await p.waitForFunction(() => document.querySelector('#code').textContent.includes('shadow'));
await p.evaluate(() => scrollTo(0, document.querySelector('.tool').getBoundingClientRect().top + scrollY - 30));
let n = 0;
const frames = [];
const shot = async (ms) => {
  const f = join(dir, `${String(n++).padStart(4, '0')}.png`);
  await p.screenshot({ path: f });
  frames.push([f, ms]);
};
let at0 = { x: 640, y: 660 };
const glide = async (x, y) => {
  for (let i = 1; i <= 9; i++) {
    const t = i / 9;
    const e = t * t * (3 - 2 * t);
    await p.mouse.move(at0.x + (x - at0.x) * e, at0.y + (y - at0.y) * e);
    await shot(45);
  }
  at0 = { x, y };
};
await p.mouse.move(at0.x, at0.y);
await shot(1300);
const pic = await p.locator('#shot').boundingBox();
const point = (x, y) => [pic.x + (x / 1200) * pic.width, pic.y + (y / 760) * pic.height];
for (const [x, y, size] of [[1034, 210, '188 by 188'], [590, 289, '214 by 58'], [800, 560, '644 by 276']]) {
  await glide(...point(x, y));
  await shot(260);
  await p.mouse.down();
  await p.mouse.up();
  await p.waitForFunction((s) => document.querySelector('#status').textContent.includes(s) && !document.querySelector('#result').hasAttribute('aria-busy'), size, { timeout: 60000 });
  await p.waitForTimeout(200);
  await shot(1900);
}
const tw = await p.locator('label:has([value=tailwind])').boundingBox();
await glide(tw.x + tw.width / 2, tw.y + tw.height / 2);
await p.mouse.down();
await p.mouse.up();
await shot(1900);
await b.close();
const list = frames.map(([f, ms]) => `file '${f}'\nduration ${ms / 1000}`).join('\n') + `\nfile '${frames.at(-1)[0]}'\n`;
const { writeFileSync } = await import('node:fs');
writeFileSync(join(dir, 'list.txt'), list);
const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', 'fps=20,scale=1000:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', at('assets/demo.gif')], { stdio: 'inherit' });
rmSync(dir, { recursive: true });
process.exit(r.status);
