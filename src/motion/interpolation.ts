export type InterpolationMode = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'cubic-bezier';

export type BezierHandles = { x1: number; y1: number; x2: number; y2: number };

export const EASE_HANDLES: Record<Exclude<InterpolationMode, 'linear' | 'cubic-bezier'>, BezierHandles> = {
  'ease-in': { x1: 0.42, y1: 0, x2: 1, y2: 1 },
  'ease-out': { x1: 0, y1: 0, x2: 0.58, y2: 1 },
  'ease-in-out': { x1: 0.42, y1: 0, x2: 0.58, y2: 1 },
};

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function cubicBezier(t: number, p1: number, p2: number): number {
  const u = 1 - t;
  return 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t;
}

export function solveCubicBezier(progress: number, handles: BezierHandles, iterations = 8): number {
  const x = clamp01(progress);
  let t = x;
  for (let i = 0; i < iterations; i += 1) {
    const currentX = cubicBezier(t, handles.x1, handles.x2);
    const dx = cubicBezierDerivative(t, handles.x1, handles.x2);
    if (Math.abs(dx) < 1e-6) {
      break;
    }
    t = clamp01(t - (currentX - x) / dx);
  }
  let low = 0;
  let high = 1;
  t = clamp01(t);
  for (let i = 0; i < 12; i += 1) {
    const currentX = cubicBezier(t, handles.x1, handles.x2);
    if (Math.abs(currentX - x) < 1e-5) {
      break;
    }
    if (currentX < x) {
      low = t;
    } else {
      high = t;
    }
    t = (low + high) / 2;
  }
  return cubicBezier(t, handles.y1, handles.y2);
}

export function interpolateProgress(mode: InterpolationMode, progress: number, handles?: BezierHandles): number {
  const t = clamp01(progress);
  if (mode === 'linear') {
    return t;
  }
  if (mode === 'cubic-bezier') {
    return solveCubicBezier(t, handles ?? EASE_HANDLES['ease-in-out']);
  }
  return solveCubicBezier(t, EASE_HANDLES[mode]);
}

function cubicBezierDerivative(t: number, p1: number, p2: number): number {
  const u = 1 - t;
  return 3 * u * u * p1 + 6 * u * t * (p2 - p1) + 3 * t * t * (1 - p2);
}
