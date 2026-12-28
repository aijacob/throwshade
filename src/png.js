// PNG reading and writing for Node. Handles every colour type, bit depth and interlacing.
import { inflateSync, deflateSync } from 'node:zlib';

const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
export const isPng = (b) => SIG.every((v, i) => b[i] === v);

export function decodePng(buf) {
  if (!isPng(buf)) throw new Error('Not a PNG file');
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let p = 8;
  let head = null;
  let palette = null;
  let trns = null;
  let ppm = 0;
  const idat = [];
  while (p + 8 <= buf.length) {
    const len = dv.getUint32(p);
    const type = String.fromCharCode(...buf.subarray(p + 4, p + 8));
    const d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      head = {
        width: dv.getUint32(p + 8),
        height: dv.getUint32(p + 12),
        depth: d[8],
        type: d[9],
        interlace: d[12],
      };
    } else if (type === 'PLTE') palette = d;
    else if (type === 'tRNS') trns = d;
    else if (type === 'pHYs' && d[8] === 1) ppm = dv.getUint32(p + 8);
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (!head || !idat.length) throw new Error('The PNG is damaged: no picture data found');
  const { width, height, depth, type, interlace } = head;
  if (width * height > 120e6) throw new Error('The picture is too large (over 120 megapixels)');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!channels) throw new Error('Unknown PNG colour type ' + type);
  const raw = inflateSync(Buffer.concat(idat));
  const out = new Uint8ClampedArray(width * height * 4);
  const bpp = Math.max(1, (channels * depth) >> 3);
  let q = 0;

  const pass = (w, h, put) => {
    if (!w || !h) return;
    const stride = Math.ceil((w * channels * depth) / 8);
    let prev = new Uint8Array(stride);
    for (let y = 0; y < h; y++) {
      const f = raw[q++];
      const line = Uint8Array.from(raw.subarray(q, q + stride));
      q += stride;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? line[i - bpp] : 0;
        const b = prev[i];
        const c = i >= bpp ? prev[i - bpp] : 0;
        let v = 0;
        if (f === 1) v = a;
        else if (f === 2) v = b;
        else if (f === 3) v = (a + b) >> 1;
        else if (f === 4) {
          const e = a + b - c;
          const pa = Math.abs(e - a);
          const pb = Math.abs(e - b);
          const pc = Math.abs(e - c);
          v = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        }
        line[i] = (line[i] + v) & 255;
      }
      const sample = (i) => {
        if (depth === 8) return line[i];
        if (depth === 16) return line[i * 2];
        const bit = i * depth;
        return (line[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
      };
      const up = depth < 8 && type === 0 ? 255 / ((1 << depth) - 1) : 1;
      for (let x = 0; x < w; x++) {
        let r;
        let g;
        let b;
        let a = 255;
        if (type === 3) {
          const i = sample(x);
          r = palette[i * 3];
          g = palette[i * 3 + 1];
          b = palette[i * 3 + 2];
          if (trns && i < trns.length) a = trns[i];
        } else if (channels < 3) {
          r = g = b = sample(x * channels) * up;
          if (channels === 2) a = sample(x * 2 + 1);
        } else {
          r = sample(x * channels);
          g = sample(x * channels + 1);
          b = sample(x * channels + 2);
          if (channels === 4) a = sample(x * 4 + 3);
        }
        put(x, y, r, g, b, a);
      }
      prev = line;
    }
  };
  const set = (x, y, r, g, b, a) => {
    const o = (y * width + x) * 4;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = a;
  };
  if (!interlace) pass(width, height, set);
  else {
    const S = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
    for (const [x0, y0, dx, dy] of S) {
      pass(Math.ceil((width - x0) / dx), Math.ceil((height - y0) / dy), (x, y, ...c) => set(x0 + x * dx, y0 + y * dy, ...c));
    }
  }
  return { width, height, data: out, dpi: ppm ? ppm * 0.0254 : 0 };
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function encodePng({ width, height, data }) {
  const chunk = (type, body) => {
    const b = Buffer.alloc(12 + body.length);
    b.writeUInt32BE(body.length, 0);
    b.write(type, 4, 'latin1');
    Buffer.from(body).copy(b, 8);
    let c = 0xffffffff;
    for (let i = 4; i < 8 + body.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
    b.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + body.length);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  return Buffer.concat([Buffer.from(SIG), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
