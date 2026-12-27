export type CubeLut = {
  title: string;
  size: number;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  data: Float32Array;
};

export function parseCubeLut(text: string): CubeLut {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  let title = 'Untitled LUT';
  let size = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const values: number[] = [];
  for (const line of lines) {
    if (line.startsWith('TITLE')) {
      title = line.replace(/^TITLE\s+"?/, '').replace(/"$/, '');
      continue;
    }
    if (line.startsWith('LUT_3D_SIZE')) {
      size = Number(line.split(/\s+/)[1]);
      continue;
    }
    if (line.startsWith('DOMAIN_MIN')) {
      domainMin = parseTriple(line);
      continue;
    }
    if (line.startsWith('DOMAIN_MAX')) {
      domainMax = parseTriple(line);
      continue;
    }
    if (/^[-+0-9.]/.test(line)) {
      const parts = line.split(/\s+/).map(Number);
      if (parts.length < 3 || parts.some((value) => !Number.isFinite(value))) {
        throw new Error(`Invalid LUT sample: ${line}`);
      }
      values.push(parts[0], parts[1], parts[2]);
    }
  }
  if (!Number.isInteger(size) || size < 2 || size > 64) {
    throw new Error('LUT_3D_SIZE must be an integer between 2 and 64');
  }
  const expected = size * size * size * 3;
  if (values.length !== expected) {
    throw new Error(`LUT lattice is incomplete: expected ${expected / 3} samples, found ${values.length / 3}`);
  }
  return { title, size, domainMin, domainMax, data: Float32Array.from(values) };
}

export function validateCubeLut(lut: CubeLut): void {
  if (lut.data.length !== lut.size ** 3 * 3) {
    throw new Error('LUT data length does not match size');
  }
  for (let i = 0; i < lut.data.length; i += 1) {
    if (!Number.isFinite(lut.data[i])) {
      throw new Error('LUT contains a non-finite sample');
    }
  }
}

export function sampleCubeLut(lut: CubeLut, r: number, g: number, b: number): [number, number, number] {
  validateCubeLut(lut);
  const size = lut.size;
  const map = (value: number, min: number, max: number) => {
    const n = (value - min) / Math.max(1e-6, max - min);
    return Math.min(size - 1, Math.max(0, n * (size - 1)));
  };
  const x = map(r, lut.domainMin[0], lut.domainMax[0]);
  const y = map(g, lut.domainMin[1], lut.domainMax[1]);
  const z = map(b, lut.domainMin[2], lut.domainMax[2]);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const x1 = Math.min(size - 1, x0 + 1);
  const y1 = Math.min(size - 1, y0 + 1);
  const z1 = Math.min(size - 1, z0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const tz = z - z0;
  const c000 = lattice(lut, x0, y0, z0);
  const c100 = lattice(lut, x1, y0, z0);
  const c010 = lattice(lut, x0, y1, z0);
  const c110 = lattice(lut, x1, y1, z0);
  const c001 = lattice(lut, x0, y0, z1);
  const c101 = lattice(lut, x1, y0, z1);
  const c011 = lattice(lut, x0, y1, z1);
  const c111 = lattice(lut, x1, y1, z1);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const lerp3 = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [
    mix(a[0], b[0], t),
    mix(a[1], b[1], t),
    mix(a[2], b[2], t),
  ];
  const c00 = lerp3(c000, c100, tx);
  const c10 = lerp3(c010, c110, tx);
  const c01 = lerp3(c001, c101, tx);
  const c11 = lerp3(c011, c111, tx);
  const c0 = lerp3(c00, c10, ty);
  const c1 = lerp3(c01, c11, ty);
  return lerp3(c0, c1, tz);
}

export function applyLutIntensity(
  source: [number, number, number],
  graded: [number, number, number],
  intensity: number
): [number, number, number] {
  const t = Math.min(1, Math.max(0, intensity > 1 ? intensity / 100 : intensity));
  return [
    source[0] + (graded[0] - source[0]) * t,
    source[1] + (graded[1] - source[1]) * t,
    source[2] + (graded[2] - source[2]) * t,
  ];
}

function parseTriple(line: string): [number, number, number] {
  const parts = line.split(/\s+/).slice(1).map(Number);
  if (parts.length < 3 || parts.some((value) => !Number.isFinite(value))) {
    throw new Error(`Invalid LUT domain: ${line}`);
  }
  return [parts[0], parts[1], parts[2]];
}

function lattice(lut: CubeLut, r: number, g: number, b: number): [number, number, number] {
  const index = ((b * lut.size + g) * lut.size + r) * 3;
  return [lut.data[index], lut.data[index + 1], lut.data[index + 2]];
}
