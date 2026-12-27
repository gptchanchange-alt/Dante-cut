export type CurvePoint = { x: number; y: number };
export type RgbCurves = { r: CurvePoint[]; g: CurvePoint[]; b: CurvePoint[]; master: CurvePoint[] };

export const IDENTITY_CURVE: CurvePoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
];

export const DEFAULT_CURVES: RgbCurves = {
  r: IDENTITY_CURVE,
  g: IDENTITY_CURVE,
  b: IDENTITY_CURVE,
  master: IDENTITY_CURVE,
};

export function evaluateCurve(points: CurvePoint[], x: number): number {
  const sorted = [...points].sort((a, b) => a.x - b.x);
  if (sorted.length === 0) {
    return x;
  }
  if (x <= sorted[0].x) return sorted[0].y;
  if (x >= sorted[sorted.length - 1].x) return sorted[sorted.length - 1].y;
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const left = sorted[i];
    const right = sorted[i + 1];
    if (x >= left.x && x <= right.x) {
      const t = (x - left.x) / Math.max(1e-6, right.x - left.x);
      return left.y + (right.y - left.y) * t;
    }
  }
  return x;
}

export function buildCurveLut(curves: RgbCurves, size = 256): Float32Array {
  const lut = new Float32Array(size * 3);
  for (let i = 0; i < size; i += 1) {
    const x = i / (size - 1);
    const master = evaluateCurve(curves.master, x);
    lut[i * 3] = evaluateCurve(curves.r, master);
    lut[i * 3 + 1] = evaluateCurve(curves.g, master);
    lut[i * 3 + 2] = evaluateCurve(curves.b, master);
  }
  return lut;
}

export function sampleCurveLut(lut: Float32Array, channel: 0 | 1 | 2, value: number): number {
  const size = lut.length / 3;
  const x = Math.min(1, Math.max(0, value)) * (size - 1);
  const i0 = Math.floor(x);
  const i1 = Math.min(size - 1, i0 + 1);
  const t = x - i0;
  return lut[i0 * 3 + channel] * (1 - t) + lut[i1 * 3 + channel] * t;
}
