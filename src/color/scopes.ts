export type Histogram = { r: number[]; g: number[]; b: number[]; luma: number[] };
export type Waveform = { width: number; height: number; luma: Float32Array };
export type Vectorscope = { size: number; bins: Float32Array };

export function computeHistogram(pixels: Uint8Array, bins = 256): Histogram {
  if (pixels.length % 4 !== 0) {
    throw new Error('Pixel buffer must be RGBA');
  }
  const histogram: Histogram = {
    r: Array(bins).fill(0),
    g: Array(bins).fill(0),
    b: Array(bins).fill(0),
    luma: Array(bins).fill(0),
  };
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    histogram.r[r] += 1;
    histogram.g[g] += 1;
    histogram.b[b] += 1;
    const y = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    histogram.luma[Math.min(bins - 1, y)] += 1;
  }
  return histogram;
}

export function computeWaveform(pixels: Uint8Array, width: number, height: number, columns = 64, rows = 64): Waveform {
  if (pixels.length !== width * height * 4) {
    throw new Error('Waveform pixel buffer size does not match width/height');
  }
  const luma = new Float32Array(columns * rows);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const value = (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255;
      const col = Math.min(columns - 1, Math.floor((x / width) * columns));
      const row = Math.min(rows - 1, Math.floor((1 - value) * (rows - 1)));
      luma[row * columns + col] += 1;
    }
  }
  return { width: columns, height: rows, luma };
}

export function computeRgbParade(pixels: Uint8Array, width: number, height: number, columns = 32, rows = 64): {
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
} {
  const r = new Float32Array(columns * rows);
  const g = new Float32Array(columns * rows);
  const b = new Float32Array(columns * rows);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const col = Math.min(columns - 1, Math.floor((x / width) * columns));
      r[Math.min(rows - 1, Math.floor((1 - pixels[i] / 255) * (rows - 1))) * columns + col] += 1;
      g[Math.min(rows - 1, Math.floor((1 - pixels[i + 1] / 255) * (rows - 1))) * columns + col] += 1;
      b[Math.min(rows - 1, Math.floor((1 - pixels[i + 2] / 255) * (rows - 1))) * columns + col] += 1;
    }
  }
  return { r, g, b };
}

export function computeVectorscope(pixels: Uint8Array, size = 64): Vectorscope {
  const bins = new Float32Array(size * size);
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i] / 255;
    const g = pixels[i + 1] / 255;
    const b = pixels[i + 2] / 255;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const u = (b - y) * 0.5 + 0.5;
    const v = (r - y) * 0.5 + 0.5;
    const x = Math.min(size - 1, Math.max(0, Math.floor(u * (size - 1))));
    const yy = Math.min(size - 1, Math.max(0, Math.floor((1 - v) * (size - 1))));
    bins[yy * size + x] += 1;
  }
  return { size, bins };
}
