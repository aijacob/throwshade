#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { open, readImage, formats, format, paint, parseColor, encodePng, convincing, snapBox } from '../src/node.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const HELP = `throwshade ${version}
Get the real box-shadow out of a screenshot.

  throwshade shot.png                     every box in the picture that casts a shadow
  throwshade shot.png --at 420,300        the box under one point, in picture pixels
  throwshade shot.png --box 210,180,300,190   a box you point out yourself: x,y,width,height

Options
  -f, --format <name>   ${Object.keys(formats).join(', ')} (default css)
  -s, --scale <n>       picture pixels per CSS pixel: 1, 2, 3 (default: worked out from the file)
      --preview <file>  save a PNG of the measured shadow, to put next to the original
      --json            everything measured, for scripts and agents
      --no-color        plain text
  -v, --version
  -h, --help

Exit codes: 0 shadow found, 1 no shadow found, 2 something went wrong.
`;

const fail = (message) => {
  console.error('throwshade: ' + message);
  process.exit(2);
};

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      at: { type: 'string' }, box: { type: 'string' }, format: { type: 'string', short: 'f', default: 'css' },
      scale: { type: 'string', short: 's' }, preview: { type: 'string' }, json: { type: 'boolean' },
      'no-color': { type: 'boolean' }, version: { type: 'boolean', short: 'v' }, help: { type: 'boolean', short: 'h' },
    },
  });
} catch (e) {
  fail(e.message.split('\n')[0] + '\nRun throwshade --help to see what it accepts.');
}
const { values: o, positionals } = args;
if (o.version) {
  console.log(version);
  process.exit(0);
}
if (o.help || !positionals.length) {
  console.log(HELP);
  process.exit(o.help ? 0 : 2);
}

const numbers = (text, n, name, example) => {
  const v = text.split(/[,x\s]+/).filter(Boolean).map(Number);
  if (v.length !== n || v.some((x) => !Number.isFinite(x) || x < 0)) fail(`--${name} needs ${n} numbers, like --${name} ${example}`);
  return v;
};
const file = positionals[0];
if (!existsSync(file)) fail(`there is no file called ${file}`);
if (statSync(file).isDirectory()) fail(`${file} is a folder. Point me at one screenshot.`);
if (!formats[o.format]) fail(`unknown format "${o.format}". Choose from ${Object.keys(formats).join(', ')}.`);
const scale = o.scale ? Number(o.scale) : 0;
if (o.scale && !(scale >= 0.5 && scale <= 6)) fail('--scale should be a number such as 1, 2 or 3');

let shot;
try {
  shot = open(readImage(file), { scale });
} catch (e) {
  fail(e.message);
}
const { width: W, height: H } = shot.img;

let picks;
if (o.box) {
  const [x, y, w, h] = numbers(o.box, 4, 'box', '210,180,300,190').map(Math.round);
  if (w < 4 || h < 4 || x + w > W || y + h > H) fail(`that box does not fit inside the picture (${W} by ${H})`);
  const near = shot.boxes.find((b) => Math.abs(b.x - x) < 4 && Math.abs(b.y - y) < 4 && Math.abs(b.w - w) < 7 && Math.abs(b.h - h) < 7);
  picks = [near || snapBox(shot.img, { x, y, w, h }, 4)];
} else if (o.at) {
  const [x, y] = numbers(o.at, 2, 'at', '420,300');
  if (x >= W || y >= H) fail(`that point is outside the picture (${W} by ${H})`);
  const b = shot.at(x, y);
  if (!b) fail(`no box found at ${x},${y}. Point it out with --box x,y,width,height.`);
  picks = [b];
} else picks = shot.boxes.filter((b) => Math.min(b.w, b.h) >= 20 * (shot.scale || 1));

const all = picks.map((b) => shot.measure(b, { scale })).filter((r) => o.at || o.box || convincing(r));
if (all.length === 1 && all[0].error) fail(all[0].error);

if (o.preview && all[0]) {
  const r = all[0];
  const s = r.scale;
  const layers = r.layers.map((l) => ({ x: l.x * s, y: l.y * s, blur: l.blur * s, spread: l.spread * s, color: [...l.color, l.alpha] }));
  const radius = typeof r.radius === 'number' ? r.radius : Math.max(...r.radius);
  const page = parseColor(r.page).slice(0, 3);
  const box = { x: r.box.x, y: r.box.y, w: r.box.width, h: r.box.height, r: radius * s };
  writeFileSync(o.preview, encodePng(paint({ width: W, height: H, bg: () => page, box, layers, fill: parseColor(r.fill).slice(0, 3) })));
}

if (o.json) {
  console.log(JSON.stringify({ file, width: W, height: H, boxes: all.map(({ engine, ...r }) => ({ ...r, code: format(r, o.format) })) }, null, 2));
  process.exit(all.some((r) => r.layers.length) ? 0 : 1);
}

const color = !o['no-color'] && process.stdout.isTTY && !process.env.NO_COLOR;
const paintText = (code) => (s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = paintText(1);
const dim = paintText(2);
if (!all.length) {
  console.log('No shadows found.' + (shot.boxes.length ? '' : ' I could not see any boxes either: try --box x,y,width,height.'));
  process.exit(1);
}
for (const r of all) {
  const { box } = r;
  console.log(bold(`${r.size.width} × ${r.size.height}px box`) + dim(` at ${box.x},${box.y}`) + (r.match ? '  ' + bold(`That's ${r.match.system} ${r.match.name}.`) : ''));
  if (r.alsoMatches.length) console.log(dim('  also the same as ' + r.alsoMatches.map((m) => `${m.system} ${m.name}`).join(', ')));
  console.log(format(r, o.format).replace(/^/gm, '  '));
  if (r.layers.length) console.log(dim(`  ${(r.fit.within1 * 100).toFixed(1)}% of the pixels around it are within 1 colour level of 255` + (r.confidence === 'high' ? '' : `. Confidence: ${r.confidence}`)));
  if (r.unsure) console.log(dim(`  The ${r.unsure} edge blends into the page, so its position was worked out from the shadow.`));
  if (r.notes.includes('tint')) console.log(dim('  Tinted shadow: a lighter colour at a higher opacity would paint the same pixels.'));
  console.log('');
}
const guessed = all.find((r) => !r.scaleKnown);
if (guessed && !scale) console.log(dim(`Assumed 1 picture pixel is ${guessed.scale === 1 ? '1 CSS pixel. If this came from a Retina or phone screen, add --scale 2.' : `1/${guessed.scale} of a CSS pixel. If not, add --scale 1.`}`));
process.exit(all.some((r) => r.layers.length) ? 0 : 1);
