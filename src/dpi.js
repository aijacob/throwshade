/** Read the pixel density a PNG says it has, in dots per inch. macOS writes 144 for Retina. */
export function pngDpi(b) {
  if (b[0] !== 137 || b[1] !== 80) return 0;
  const u32 = (p) => ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
  for (let p = 8; p + 12 < b.length; p += 12 + u32(p)) {
    const type = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    if (type === 'pHYs') return b[p + 16] === 1 ? u32(p + 8) * 0.0254 : 0;
    if (type === 'IDAT' || type === 'IEND') return 0;
  }
  return 0;
}
