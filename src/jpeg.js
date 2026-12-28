// JPEG reading for Node, using jpeg-js.
import jpeg from 'jpeg-js';

export const isJpeg = (b) => b[0] === 0xff && b[1] === 0xd8;

export function decodeJpeg(buf) {
  const { width, height, data } = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 1024, maxResolutionInMP: 120 });
  return { width, height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), dpi: 0, lossy: true };
}
