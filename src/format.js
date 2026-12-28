// Turning a measured shadow into code for the place you need it.
import { toCss, layerToCss, hex, trim } from './css.js';

const layers = (r) => r.layers.map((l) => ({ ...l, color: [...l.color, l.alpha] }));
const argb = (l) => '0x' + [l.color[3] * 255, ...l.color.slice(0, 3)].map((v) => Math.round(v).toString(16).padStart(2, '0').toUpperCase()).join('');
const uniform = (r) => (typeof r.radius === 'number' ? r.radius : null);
const unit = (v) => trim(v / 255, 3);

function css(r) {
  const out = [];
  if (r.radiusCss !== '0') out.push(`border-radius: ${r.radiusCss};`);
  if (r.border) out.push(`border: ${trim(r.border.width)}px solid ${r.border.color};`);
  const ls = layers(r);
  if (ls.length < 2) out.push(`box-shadow: ${toCss(ls)};`);
  else out.push('box-shadow:\n  ' + ls.map(layerToCss).join(',\n  ') + ';');
  return out.join('\n');
}

function tailwind(r) {
  const cls = [];
  const known = { 0: 'rounded-none', 2: 'rounded-xs', 4: 'rounded-sm', 6: 'rounded-md', 8: 'rounded-lg', 12: 'rounded-xl', 16: 'rounded-2xl', 24: 'rounded-3xl' };
  const rad = uniform(r);
  if (r.radiusCss === '999px' || r.radiusCss === '50%') cls.push('rounded-full');
  else if (rad !== null) rad && cls.push(known[rad] || `rounded-[${trim(rad)}px]`);
  else cls.push(...['tl', 'tr', 'br', 'bl'].map((c, i) => `rounded-${c}-[${trim(r.radius[i])}px]`));
  if (r.border) cls.push(r.border.width === 1 ? 'border' : `border-[${trim(r.border.width)}px]`, `border-[${r.border.color}]`);
  const tw = [r.match, ...(r.alsoMatches || [])].find((m) => m && m.system === 'Tailwind CSS');
  if (tw) cls.push(tw.name.split(' ')[0]);
  else if (r.layers.length) cls.push(`shadow-[${layers(r).map((l) => layerToCss(l).replace(/, /g, ',').replace(/ /g, '_')).join(',')}]`);
  else cls.push('shadow-none');
  return cls.join(' ');
}

const figma = (r) =>
  JSON.stringify(
    layers(r).map((l) => ({
      type: 'DROP_SHADOW',
      visible: true,
      blendMode: 'NORMAL',
      color: { r: +unit(l.color[0]), g: +unit(l.color[1]), b: +unit(l.color[2]), a: +trim(l.color[3], 3) },
      offset: { x: l.x, y: l.y },
      radius: l.blur,
      spread: l.spread,
    })),
    null,
    2,
  );

function swiftui(r) {
  const rows = [];
  const rad = uniform(r);
  if (rad) rows.push(`.clipShape(RoundedRectangle(cornerRadius: ${trim(rad)}))`);
  let lost = false;
  for (const l of layers(r)) {
    if (l.spread) lost = true;
    const [a, b, c] = l.color;
    const color = a + b + c === 0 ? `.black.opacity(${trim(l.color[3], 3)})` : `Color(red: ${unit(a)}, green: ${unit(b)}, blue: ${unit(c)}).opacity(${trim(l.color[3], 3)})`;
    rows.push(`.shadow(color: ${color}, radius: ${trim(l.blur / 2)}, x: ${trim(l.x)}, y: ${trim(l.y)})`);
  }
  if (lost) rows.push('// SwiftUI has no spread, so layers that used one will look slightly larger or smaller.');
  return rows.join('\n');
}

function flutter(r) {
  const rad = uniform(r);
  const box = layers(r).map((l) => `    BoxShadow(\n      color: Color(${argb(l)}),\n      offset: Offset(${trim(l.x)}, ${trim(l.y)}),\n      blurRadius: ${trim(l.blur)},\n      spreadRadius: ${trim(l.spread)},\n    ),`);
  return `BoxDecoration(\n${rad ? `  borderRadius: BorderRadius.circular(${trim(rad)}),\n` : ''}  boxShadow: [\n${box.join('\n')}\n  ],\n)`;
}

function reactNative(r) {
  const rad = uniform(r);
  return `{\n${rad ? `  borderRadius: ${trim(rad)},\n` : ''}  boxShadow: '${toCss(layers(r))}',\n}`;
}

const tokens = (r) =>
  JSON.stringify(
    {
      shadow: {
        $type: 'shadow',
        $value: layers(r).map((l) => ({
          color: hex(l.color) + Math.round(l.color[3] * 255).toString(16).padStart(2, '0'),
          offsetX: { value: l.x, unit: 'px' },
          offsetY: { value: l.y, unit: 'px' },
          blur: { value: l.blur, unit: 'px' },
          spread: { value: l.spread, unit: 'px' },
        })),
      },
    },
    null,
    2,
  );

export const formats = {
  css: { label: 'CSS', write: css },
  tailwind: { label: 'Tailwind', write: tailwind },
  figma: { label: 'Figma', write: figma },
  swiftui: { label: 'SwiftUI', write: swiftui },
  flutter: { label: 'Flutter', write: flutter },
  'react-native': { label: 'React Native', write: reactNative },
  tokens: { label: 'Design tokens', write: tokens },
};

export function format(result, name = 'css') {
  const f = formats[name];
  if (!f) throw new Error(`Unknown format "${name}". Choose from ${Object.keys(formats).join(', ')}.`);
  return f.write(result);
}
