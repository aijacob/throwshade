// Real Chrome screenshots, checked in. If these move, accuracy moved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { open, readImage, parseShadow, measureAll } from '../src/node.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const list = JSON.parse(readFileSync(here('./fixtures/fixtures.json'), 'utf8'));
const get = (name, opts) => {
  const shot = open(readImage(here(`./fixtures/${name}.png`)), opts);
  const k = shot.img.width / 320;
  return shot.measure(shot.at(160 * k, 150 * k));
};
const NAMES = { 'tailwind-lg': 'shadow-lg', 'material-8': 'elevation 8', 'white-on-white': 'shadow-xl', software: 'shadow-lg', retina: 'shadow-md' };

for (const f of list) {
  test(`reads the ${f.name} screenshot`, () => {
    const r = get(f.name);
    const want = parseShadow(f.css);
    assert.equal(r.layers.length, want.length, r.css);
    assert.equal(r.scale, f.scale);
    want.forEach((w, i) => {
      const g = r.layers[i];
      for (const k of ['x', 'y', 'spread']) assert.ok(Math.abs(g[k] - w[k]) <= 1, `${k}: wanted ${w[k]}, got ${g[k]}`);
      assert.ok(Math.abs(g.blur - w.blur) <= 1 + w.blur * 0.05, `blur: wanted ${w.blur}, got ${g.blur}`);
    });
    assert.ok(Math.abs(r.radius - f.radius) <= 1, `radius: wanted ${f.radius}, got ${r.radius}`);
    assert.equal(r.match?.name, NAMES[f.name]);
    if (f.border) assert.deepEqual(r.border, { width: 1, color: '#d0d7de' });
  });
}

test('finds a top edge that cannot be seen', () => {
  const r = get('white-on-white');
  assert.equal(r.unsure, 'top');
  assert.ok(Math.abs(r.box.y - 60) <= 2, `top edge at ${r.box.y}`);
});

test('measures a whole page and keeps next-door shadows apart', () => {
  const all = measureAll(readImage(here('../examples/demo.png')));
  const css = Object.fromEntries(all.map((r) => [`${r.box.x},${r.box.y}`, r]));
  assert.equal(all.length, 6);
  assert.equal(css['72,84'].match.name, 'shadow-2xl');
  assert.equal(css['484,392'].match.name, 'elevation 8');
  assert.equal(css['72,580'].match.name, 'shadow-sm (v3: shadow)');
  assert.equal(css['940,96'].css, '8px 8px 0 #17212b');
  assert.equal(css['484,96'].css, '0 2px 4px rgba(0, 0, 0, .08), 0 12px 32px rgba(0, 0, 0, .14)');
  assert.equal(css['484,260'].radiusCss, '999px');
  assert.deepEqual(css['484,260'].layers[0].color, [15, 111, 222]);
});
