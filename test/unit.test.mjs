import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseShadow, parseColor, toCss, paint, open, formats, format, encodePng, decodePng, readImage, KNOWN, snapBox, shadowMask } from '../src/node.js';
import { pngDpi } from '../src/dpi.js';
import { spreadRadius } from '../src/model.js';

const scene = (layers, { box = { x: 60, y: 50, w: 140, h: 90, r: 10 }, bg = [244, 245, 247], fill = [255, 255, 255], w = 260, h = 200 } = {}) =>
  paint({ width: w, height: h, bg: () => bg, box, layers, fill });
const layer = (x, y, blur, spread, color) => ({ x, y, blur, spread, color });

test('parses the ways people write shadows', () => {
  assert.deepEqual(parseShadow('0 4px 6px -1px rgb(0 0 0 / 0.1), inset 0 1px red, 0 .5rem 1rem #0000001a'), [
    layer(0, 4, 6, -1, [0, 0, 0, 0.1]),
    layer(0, 8, 16, 0, [0, 0, 0, 26 / 255]),
  ]);
  assert.deepEqual(parseShadow('none'), []);
  assert.deepEqual(parseColor('#abc'), [170, 187, 204, 1]);
  assert.deepEqual(parseColor('hsl(0 100% 50% / 50%)'), [255, 0, 0, 0.5]);
  assert.equal(parseColor('nonsense'), null);
});

test('writes tidy CSS', () => {
  assert.equal(toCss([layer(0, 4, 6, -1, [0, 0, 0, 0.1])]), '0 4px 6px -1px rgba(0, 0, 0, .1)');
  assert.equal(toCss([layer(6, 6, 0, 0, [0, 0, 0, 1])]), '6px 6px 0 #000000');
  assert.equal(toCss([]), 'none');
});

test('every known shadow survives a round trip', () => {
  assert.ok(KNOWN.length > 70);
  for (const [, name, css] of KNOWN) assert.equal(toCss(parseShadow(css)), css, name);
});

test('spread changes the corner radius the way CSS says', () => {
  assert.equal(spreadRadius(0, 10), 0);
  assert.equal(spreadRadius(10, 5), 15);
  assert.equal(spreadRadius(10, -12), 0);
  assert.ok(spreadRadius(2, 10) < 12);
});

test('a shadow mask is half strength at a straight edge and gone far away', () => {
  for (const engine of ['gauss', 'soft']) {
    const m = shadowMask({ x: 100, y: 100, w: 400, h: 400, r: 0 }, { x: 0, y: 0, blur: 20, spread: 0 }, engine);
    assert.ok(Math.abs(m(100, 300) - 0.5) < 0.01);
    assert.ok(m(300, 300) > 0.999);
    assert.equal(m(20, 300), 0);
  }
});

test('measures a painted shadow', () => {
  const shot = open(scene([layer(0, 8, 20, -2, [0, 0, 0, 0.2])]));
  const r = shot.measure(shot.at(130, 95));
  assert.equal(r.css, '0 8px 20px -2px rgba(0, 0, 0, .2)');
  assert.equal(r.radius, 10);
  assert.equal(r.confidence, 'high');
});

test('takes a shadow colour from the box when they match', () => {
  const blue = [37, 99, 235];
  const shot = open(scene([layer(0, 8, 24, 0, [...blue, 0.4])], { fill: blue }));
  const r = shot.measure(shot.at(130, 95));
  assert.deepEqual(r.layers[0].color, blue);
  assert.ok(Math.abs(r.layers[0].alpha - 0.4) < 0.02);
});

test('says none when there is none', () => {
  const shot = open(scene([]));
  const r = shot.measure(shot.at(130, 95));
  assert.equal(r.css, 'none');
  assert.equal(r.layers.length, 0);
});

test('accepts a rough hand-drawn box', () => {
  const img = scene([layer(0, 6, 16, 0, [0, 0, 0, 0.15])]);
  const b = snapBox(img, { x: 56, y: 54, w: 147, h: 83 });
  assert.deepEqual([b.x, b.y, b.w, b.h], [60, 50, 140, 90]);
});

test('transparent pictures are read on white', () => {
  const img = scene([], { bg: [255, 255, 255] });
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i - 3] === 255) img.data[i] = 0;
  assert.doesNotThrow(() => open(img));
});

test('every format writes something useful', () => {
  const shot = open(scene([layer(0, 8, 20, -2, [0, 0, 0, 0.2])]));
  const r = shot.measure(shot.at(130, 95));
  for (const name of Object.keys(formats)) assert.ok(format(r, name).length > 20, name);
  assert.equal(format(r, 'tailwind'), 'rounded-[10px] shadow-[0_8px_20px_-2px_rgba(0,0,0,.2)]');
  assert.match(format(r, 'swiftui'), /radius: 10, x: 0, y: 8/);
  assert.match(format(r, 'flutter'), /Color\(0x33000000\)/);
  assert.equal(JSON.parse(format(r, 'figma'))[0].radius, 20);
  assert.equal(JSON.parse(format(r, 'tokens')).shadow.$value[0].color, '#00000033');
  assert.throws(() => format(r, 'cobol'), /Unknown format/);
});

test('PNG files survive a round trip', () => {
  const img = scene([layer(0, 8, 20, 0, [0, 0, 0, 0.2])]);
  const back = decodePng(encodePng(img));
  assert.equal(back.width, img.width);
  assert.deepEqual(Buffer.from(back.data), Buffer.from(img.data));
});

test('explains files it cannot read', () => {
  assert.throws(() => readImage(Buffer.from('GIF89a not a picture')), /not a PNG or JPEG/);
  assert.equal(pngDpi(Buffer.from('nope')), 0);
});
