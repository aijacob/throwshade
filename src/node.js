// Everything in the main module, plus reading pictures from disk.
import { readFileSync } from 'node:fs';
import { decodePng, isPng } from './png.js';
import { decodeJpeg, isJpeg } from './jpeg.js';

export * from './index.js';
export { decodePng, encodePng } from './png.js';
export { decodeJpeg } from './jpeg.js';

/** Read a PNG or JPEG file (or its bytes) into {width, height, data, dpi, lossy}. */
export function readImage(source) {
  const bytes = typeof source === 'string' ? readFileSync(source) : source;
  if (isPng(bytes)) return decodePng(bytes);
  if (isJpeg(bytes)) return decodeJpeg(bytes);
  throw new Error('That is not a PNG or JPEG. Take a new screenshot, or save the picture as PNG first.');
}
