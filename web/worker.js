import { open, snapBox, paint, parseColor } from '../src/index.js';

let shot = null;

const strip = ({ engine, ...r }) => r;

/** Paint the measured shadow over the same crop as the original, for the side by side view. */
function rebuild(r, crop) {
  const s = r.scale;
  const radius = (typeof r.radius === 'number' ? r.radius : Math.max(...r.radius)) * s;
  const layers = r.layers.map((l) => ({ x: l.x * s, y: l.y * s, blur: l.blur * s, spread: l.spread * s, color: [...l.color, l.alpha] }));
  const page = parseColor(r.page).slice(0, 3);
  const box = { x: r.box.x - crop.x, y: r.box.y - crop.y, w: r.box.width, h: r.box.height, r: radius };
  const edge = r.border && r.border.width * s;
  const img = paint({ width: crop.w, height: crop.h, bg: () => page, box, layers, fill: parseColor(r.border ? r.border.color : r.fill).slice(0, 3) });
  if (edge) {
    const inner = paint({ width: crop.w, height: crop.h, bg: () => [0, 0, 0], box: { x: box.x + edge, y: box.y + edge, w: box.w - 2 * edge, h: box.h - 2 * edge, r: Math.max(0, radius - edge) }, layers: [], fill: [255, 255, 255] });
    const fill = parseColor(r.fill);
    for (let i = 0; i < img.data.length; i += 4) {
      const a = inner.data[i] / 255;
      for (let k = 0; k < 3; k++) img.data[i + k] += (fill[k] - img.data[i + k]) * a;
    }
  }
  return img;
}

self.onmessage = ({ data: m }) => {
  try {
    if (m.type === 'open') {
      shot = open({ width: m.width, height: m.height, data: new Uint8ClampedArray(m.buffer), dpi: m.dpi, lossy: m.lossy }, { scale: m.scale });
      const small = 14 * (shot.scale || 1);
      self.postMessage({ id: m.id, scale: shot.scale, boxes: shot.boxes.filter((b) => b.w >= small && b.h >= small).map(({ x, y, w, h }) => ({ x, y, w, h })) });
    } else {
      const known = shot.boxes.find((b) => b.x === m.box.x && b.y === m.box.y && b.w === m.box.w && b.h === m.box.h);
      const r = shot.measure(known || snapBox(shot.img, m.box), { scale: m.scale });
      if (r.error) return self.postMessage({ id: m.id, error: r.error });
      const s = r.scale;
      const reach = Math.max(28 * s, ...r.layers.map((l) => (Math.max(Math.abs(l.x), Math.abs(l.y)) + l.blur * 0.85 + Math.max(0, l.spread)) * s + 10));
      const x = Math.max(0, Math.round(r.box.x - reach));
      const y = Math.max(0, Math.round(r.box.y - reach));
      const crop = { x, y, w: Math.min(shot.img.width, Math.round(r.box.x + r.box.width + reach)) - x, h: Math.min(shot.img.height, Math.round(r.box.y + r.box.height + reach)) - y };
      const img = rebuild(r, crop);
      self.postMessage({ id: m.id, result: strip(r), crop, rebuilt: img.data.buffer }, [img.data.buffer]);
    }
  } catch (e) {
    self.postMessage({ id: m.id, error: 'Something went wrong while measuring: ' + e.message });
  }
};
