export type StabilizeStrength = 'off' | 'standar' | 'maksimal';

export type StabilizeTransform = {
  strength: StabilizeStrength;
  cropInset: number;
  scale: number;
  smooth: number;
};

export function stabilizeTransform(strength: StabilizeStrength | string | null | undefined): StabilizeTransform {
  if (strength === 'maksimal') {
    return { strength: 'maksimal', cropInset: 0.08, scale: 1.16, smooth: 0.82 };
  }
  if (strength === 'standar') {
    return { strength: 'standar', cropInset: 0.04, scale: 1.08, smooth: 0.55 };
  }
  return { strength: 'off', cropInset: 0, scale: 1, smooth: 0 };
}

export function applyStabilizeCrop(
  crop: { x: number; y: number; w: number; h: number },
  strength: StabilizeStrength | string | null | undefined
): { x: number; y: number; w: number; h: number } {
  const transform = stabilizeTransform(strength);
  if (transform.cropInset <= 0) return crop;
  const inset = transform.cropInset;
  return {
    x: Math.min(0.45, crop.x + inset),
    y: Math.min(0.45, crop.y + inset),
    w: Math.max(0.1, crop.w - inset * 2),
    h: Math.max(0.1, crop.h - inset * 2),
  };
}

export function smoothMotion(previous: number, next: number, strength: StabilizeStrength | string | null | undefined): number {
  const transform = stabilizeTransform(strength);
  if (transform.smooth <= 0) return next;
  return previous * transform.smooth + next * (1 - transform.smooth);
}
