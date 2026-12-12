import { FloatType } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

export function halfSizeRadiance(bytes) {
  const input = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const source = new HDRLoader().setDataType(FloatType).parse(input);
  const width = source.width / 2;
  const height = source.height / 2;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 8 || width > 32767) {
    throw new Error('Radiance source must have even dimensions and an RLE-compatible scanline width.');
  }

  const row = new Uint8Array(width * 4);
  const header = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`);
  const output = Buffer.alloc(height * (4 + 4 * (width + Math.ceil(width / 127))));
  let write = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const left = (2 * y * source.width + 2 * x) * 4;
      const next = left + source.width * 4;
      const average = (channel) => (
        source.data[left + channel] + source.data[left + 4 + channel]
        + source.data[next + channel] + source.data[next + 4 + channel]
      ) / 4;
      const red = average(0);
      const green = average(1);
      const blue = average(2);
      const peak = Math.max(red, green, blue);
      const exponent = peak > 0 ? Math.floor(Math.log2(peak)) + 1 : 0;
      const scale = 255 * 2 ** -exponent;
      row[x] = Math.round(red * scale);
      row[width + x] = Math.round(green * scale);
      row[2 * width + x] = Math.round(blue * scale);
      row[3 * width + x] = exponent + 128;
    }

    // Radiance scanlines store four planar channels in literal or repeated runs.
    output.set([2, 2, width >>> 8, width & 255], write);
    write += 4;
    for (let channel = 0; channel < 4; channel++) {
      for (let start = 0; start < width; start += 127) {
        const count = Math.min(width - start, 127);
        const offset = channel * width + start;
        output[write++] = count;
        output.set(row.subarray(offset, offset + count), write);
        write += count;
      }
    }
  }
  return Buffer.concat([header, output]);
}
