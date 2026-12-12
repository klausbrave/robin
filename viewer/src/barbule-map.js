import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from 'three';

const WIDTH = 2048;
const HEIGHT = 1024;

/** Lay thin, crest-to-trough barbule marks along the three-dimensional groom paths. */
export function makeBarbuleMap() {
  const data = new Float32Array(WIDTH * HEIGHT).fill(128);
  function mark(u, v, shade) {
    const x = (u - Math.floor(u)) * WIDTH;
    const y = v * HEIGHT;
    const i = Math.floor(x), j = Math.floor(y);
    if (j < 0 || j >= HEIGHT - 1) return;
    const fx = x - i, fy = y - j;
    const a = j * WIDTH + i, b = j * WIDTH + ((i + 1) % WIDTH);
    data[a] += shade * (1 - fx) * (1 - fy);
    data[b] += shade * fx * (1 - fy);
    data[a + WIDTH] += shade * (1 - fx) * fy;
    data[b + WIDTH] += shade * fx * fy;
  }
  return {
    trail(u, v, runU, runV, driftU, driftV, bendU, bendV, strength) {
      const steps = Math.max(3, Math.ceil(Math.hypot(runU * WIDTH, runV * HEIGHT) * 1.12));
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const fade = Math.sin(Math.PI * t) ** 0.49;
        const x = u + t * runU + t * t * bendU;
        const y = v + t * runV + t * t * bendV;
        mark(x, y, strength * fade);
        mark(x + driftU, y + driftV, -strength * 0.71 * fade);
      }
    },
    finish() {
      // Avoid creating an intermediate array of two million boxed values.
      const pixels = new Uint8Array(data.length);
      for(let i=0;i<data.length;i++)pixels[i]=Math.min(239,Math.max(17,Math.round(data[i])));
      const texture = new DataTexture(pixels, WIDTH, HEIGHT, RedFormat);
      texture.name = 'Anatomical barbule grain';
      texture.wrapS = RepeatWrapping;
      texture.minFilter = LinearMipmapLinearFilter;
      texture.magFilter = LinearFilter;
      texture.generateMipmaps = true;
      texture.needsUpdate = true;
      return texture;
    },
  };
}
