// Turns raw benchmark runs into bench/results.json and BENCHMARKS.md.
//   node bench/summary.mjs gpu1.json gpu2.json software.json jpeg.json
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const rows = process.argv.slice(2).flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).map((r) => ({ ...r, jpeg: /jpe?g/.test(f) })));
const pct = (l, f) => (l.length ? Math.round((1000 * l.filter(f).length) / l.length) / 10 + '%' : '-');
const LABEL = {
  known: 'Shadows from 11 design systems', single: 'One black shadow', double: 'Two stacked shadows', colour: 'Coloured shadows', dark: 'Dark pages, with glows',
  white: 'White card on a white page', bordered: 'Cards with a border', photo: 'Cards with a photo on top', gradient: 'Gradient pages', grid: 'Cards packed in a row', none: 'Boxes with no shadow',
};
const same = (r) => r.found && !r.error && r.max <= 2;
const line = (label, l) => ({ label, cases: l.length, same: pct(l, same), exact: pct(l, (r) => r.exact), radius: pct(l, (r) => r.rOk), found: pct(l, (r) => r.found) });
const gpu = rows.filter((r) => r.engine === 'gpu' && !r.jpeg);
const soft = rows.filter((r) => r.engine === 'software' && !r.jpeg);
const jpeg = rows.filter((r) => r.jpeg);
const kinds = Object.keys(LABEL).filter((k) => gpu.some((r) => r.kind === k)).map((k) => line(LABEL[k], gpu.filter((r) => r.kind === k)));
const known = gpu.filter((r) => r.kind === 'known');
const all = line('All of them', gpu);
const named = pct(known, (r) => r.named);
const wrong = gpu.filter((r) => r.falseName || (r.kind === 'known' && r.match && !r.named)).length;
const extra = [soft.length && line('Software rendering (CI, Playwright)', soft), jpeg.length && line('JPEG at quality 92', jpeg)].filter(Boolean);

writeFileSync(at('bench/results.json'), JSON.stringify({
  intro: `I drew ${gpu.length} boxes with known shadows in real Chrome, took screenshots, and measured them back. “Looks the same” means no sampled pixel was more than 2 levels out of 255 off. When the shadow came from a design system, it got the right name ${named} of the time.`,
  total: gpu.length, same: all.same, exact: all.exact, radius: all.radius, found: all.found, named, wrong, knownCases: known.length,
  rows: [...kinds, all, ...extra], }, null, 2) + '\n');

const md = (l) => `| ${l.label} | ${l.cases} | ${l.same} | ${l.exact} | ${l.radius} |`;
const sure = pct([...gpu, ...soft].filter((r) => r.conf === 'high'), same);
const sureJpeg = pct(jpeg.filter((r) => r.conf === 'high'), same);
const kind = (k) => pct(jpeg.filter((r) => k.includes(r.kind)), same);

writeFileSync(at('BENCHMARKS.md'), `# How accurate is throwshade?

Every number here comes from real Chrome screenshots of boxes whose CSS is known. The script draws a page, takes a screenshot, hands throwshade the picture and one point inside the box, and compares the answer with the CSS. For 2x screenshots it is also told the density, as you would with \`--scale 2\`.

The cases are random but repeatable. These numbers come from a set (seed 2026) that was not used while building the engine.

| Chrome screenshots of | Tests | Looks the same | Same CSS | Radius within 1px |
| --- | ---: | ---: | ---: | ---: |
${[...kinds, all].map(md).join('\n')}

These were drawn on Chrome's graphics-card path, which is what a normal laptop or phone uses, at 1x and 2x.

| Other sources | Tests | Looks the same | Same CSS | Radius within 1px |
| --- | ---: | ---: | ---: | ---: |
${extra.map(md).join('\n')}

- **Looks the same:** the measured shadow and the real one never differ by more than 2 colour levels out of 255, checked across the area around the box.
- **Same CSS:** every offset, blur and spread is identical and every opacity is within 0.01. This is lower than the first number because different CSS can paint the same pixels.
- **Names:** design-system shadows were named correctly ${named} of the time (${known.length} tests). Across all ${gpu.length} tests, ${wrong} got a name they should not have.

## Can you trust the confidence rating?

throwshade marks every answer high, medium or low. On PNG screenshots, answers marked high looked the same ${sure} of the time. On JPEG it was ${sureJpeg}.

## JPEG

JPEG is hit and miss. Compression blurs edges and adds colour speckle right where the shadow is. Plain cards on a plain page did best, and even there only ${kind(['known', 'single', 'double'])} looked the same. Cards on white or gradient pages, and cards with photos, often failed. Use a PNG when you can, and check the confidence rating when you cannot.

## What this does not cover

- Safari and Firefox screenshots. Both blur in their own way. The curve is close to a Gaussian in all browsers, so expect good answers, but these numbers are for Chrome.
- Screenshots that were resized, filtered or photographed.
- Inset shadows, text shadows, and shadows that fall on a photo.

## Run it yourself

\`\`\`bash
npm install
node bench/run.mjs --engine gpu --scale 1 --seed 2026 --out gpu1.json
node bench/run.mjs --engine gpu --scale 2 --seed 2026 --out gpu2.json
node bench/run.mjs --engine software --scale 1,2 --count 10 --seed 2026 --out software.json
node bench/run.mjs --engine gpu --scale 1,2 --count 8 --jpeg 92 --seed 2026 --out jpeg.json
node bench/summary.mjs gpu1.json gpu2.json software.json jpeg.json
\`\`\`

Set \`CHROME\` to your Chrome if it is not at \`/usr/bin/google-chrome\`. Add \`--verbose\` to see every miss.
`);
const readme = readFileSync(at('README.md'), 'utf8');
const short = `I drew **${gpu.length} boxes** with known shadows in real Chrome, took screenshots, and measured them back.

- **${all.same}** looked the same: no pixel I checked was more than 2 colour levels out of 255 off.
- **${named}** of the design-system shadows got the right name.
- **${all.radius}** had the corner radius right to within 1px.
- JPEG is much weaker, at ${extra.find((e) => /JPEG/.test(e.label))?.same}. Use PNG screenshots.

Every answer comes with a confidence rating. On PNG screenshots, the ones marked high looked the same ${sure} of the time.`;
writeFileSync(at('README.md'), readme.replace(/<!-- bench -->[\s\S]*<!-- \/bench -->/, `<!-- bench -->\n${short}\n<!-- /bench -->`));
console.log(JSON.stringify(all), named, wrong, sure, sureJpeg);
