// Renders the README and social pictures.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const font = readFileSync(at('web/gabarito.woff2')).toString('base64');
const extrude = (n) => Array.from({ length: n * 2 }, (_, i) => `${(i + 1) / 2}px ${(i + 1) / 2}px 0 #3d1f78`).join(',');
const base = `<style>@font-face{font-family:G;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:400 900}
*{box-sizing:border-box;margin:0}body{font-family:G;color:#221340;width:100vw;height:100vh;overflow:hidden;position:relative}
pre{font-family:"JetBrains Mono","DejaVu Sans Mono",monospace}</style>`;
const mini = (shadow, extra = '') => `<div style="width:250px;height:182px;border-radius:20px;background:#fff;padding:24px;box-shadow:${shadow};${extra}"><div style="font:750 25px/1.1 G">Berth 14</div><div style="font:400 16px/1.45 G;color:#645a78;margin-top:9px">Sheltered, 12 metres, free until Thursday.</div><div style="font:700 19px G;margin-top:15px">AED 180 a night</div></div>`;
const pointer = (x, y, s) => `<svg style="position:absolute;left:${x}px;top:${y}px;width:${s}px;height:${s}px" viewBox="0 0 26 26"><path d="M3 2v18l5-4.6 3.2 7.2 3.4-1.5-3.2-7 6.8-.5z" fill="#221340" stroke="#fff" stroke-width="1.6"/></svg>`;

// Left: name and promise. Right: a screenshot with one card picked, and the CSS that made it.
const banner = (w, h, { title, sub, top }) => `${base}<body style="background:#ffc738">
<div style="position:absolute;left:64px;top:${top}px">
  <div style="font:900 ${title}px/.95 G;letter-spacing:-.045em;color:#fff;text-shadow:${extrude(15)}">throwshade</div>
  <div style="font:650 ${sub}px/1.22 G;margin-top:${Math.round(sub * 0.95)}px;letter-spacing:-.01em">Get the real CSS box&#8209;shadow<br>from a screenshot</div>
</div>
<div style="position:absolute;right:64px;top:${(h - 392) / 2}px;width:430px;height:392px;border-radius:20px;overflow:hidden;box-shadow:14px 14px 0 #3d1f78;background:#eef1f4">
  <div style="position:absolute;left:58px;top:40px;width:314px;height:138px;border-radius:20px;background:#fff;box-shadow:0 25px 50px -12px rgb(0 0 0/.25);padding:28px 30px">
    <div style="font:750 30px/1 G">Berth 14</div><div style="font:400 20px/1.3 G;color:#645a78;margin-top:11px">Free until Thursday</div></div>
  <div style="position:absolute;left:52px;top:34px;width:326px;height:150px;border-radius:25px;border:3px solid #3d1f78"></div>
  ${pointer(338, 146, 46)}
  <pre style="position:absolute;left:0;right:0;bottom:0;height:142px;background:#221340;color:#fff;font-size:20px;line-height:1.6;font-weight:500;padding:23px 30px"><span style="color:#ffc738">box-shadow:</span>
  0 25px 50px -12px
  rgba(0, 0, 0, .25);</pre>
</div>`;

const compare = `${base}<body style="background:#eef1f4;display:grid;grid-template-columns:repeat(3,1fr);place-items:center;padding:34px 40px 0">
${[
  ['The screenshot', '0 25px 50px -12px rgb(0 0 0/.25)', 'border-radius: ?\nbox-shadow: ?'],
  ['The usual guess', '0 4px 6px rgba(0,0,0,.1)', 'border-radius: 12px;\nbox-shadow: 0 4px 6px\n  rgba(0,0,0,.1);', 'border-radius:12px;'],
  ['What throwshade measured', '0 25px 50px -12px rgba(0,0,0,.25)', 'border-radius: 20px;\nbox-shadow: 0 25px 50px\n  -12px rgba(0,0,0,.25);'],
].map(([t, s, c, x = '']) => `<div style="height:430px"><div style="font:700 23px G;margin-bottom:22px">${t}</div>${mini(s, x)}<pre style="font-size:15.5px;line-height:1.6;margin-top:62px;color:#221340">${c}</pre></div>`).join('')}`;

const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
for (const [file, w, h, s, html] of [
  ['assets/banner.png', 1280, 480, 2, banner(1280, 480, { title: 132, sub: 42, top: 104 })],
  ['assets/social.png', 1280, 640, 1, banner(1280, 640, { title: 132, sub: 44, top: 180 })],
  ['assets/compare.png', 1200, 480, 2, compare],
]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: s });
  await p.setContent(html);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(200);
  await p.screenshot({ path: at(file) });
  await p.close();
}
await b.close();
