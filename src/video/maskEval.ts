import { MaskState } from '../domain/studio';
import { evaluateMotion } from '../motion/keyframeEngine';
import { KeyframeRecord } from '../studio/studioService';

export function rotatePoint(x: number, y: number, cx: number, cy: number, degrees: number): { x: number; y: number } {
  const radians = (degrees * Math.PI) / 180;
  const dx = x - cx;
  const dy = y - cy;
  return {
    x: cx + dx * Math.cos(radians) - dy * Math.sin(radians),
    y: cy + dx * Math.sin(radians) + dy * Math.cos(radians),
  };
}

export function maskAlphaAt(mask: MaskState, x: number, y: number): number {
  if (mask.kind === 'none') return 1;
  const cx = mask.x + mask.w / 2;
  const cy = mask.y + mask.h / 2;
  const local = rotatePoint(x, y, cx, cy, -(mask.rotation ?? 0));
  let inside = 0;
  if (mask.kind === 'rectangle') {
    const dx = Math.min(local.x - mask.x, mask.x + mask.w - local.x);
    const dy = Math.min(local.y - mask.y, mask.y + mask.h - local.y);
    const edge = Math.min(dx, dy);
    inside = mask.feather > 0 ? Math.max(0, Math.min(1, edge / mask.feather)) : edge >= 0 ? 1 : 0;
  } else if (mask.kind === 'circle') {
    const nx = (local.x - cx) / Math.max(mask.w / 2, 1e-6);
    const ny = (local.y - cy) / Math.max(mask.h / 2, 1e-6);
    const n = Math.hypot(nx, ny);
    inside = mask.feather > 0 ? Math.max(0, Math.min(1, (1 - n) / Math.max(mask.feather, 1e-6))) : n <= 1 ? 1 : 0;
  } else if (mask.kind === 'linear') {
    const t = (local.x - mask.x) / Math.max(mask.w, 1e-6);
    inside = Math.max(0, Math.min(1, t));
    if (mask.feather > 0) {
      inside = Math.max(0, Math.min(1, inside));
    }
  } else if (mask.kind === 'mirror') {
    const dist = Math.abs(local.x - cx) / Math.max(mask.w / 2, 1e-6);
    inside = mask.feather > 0 ? Math.max(0, Math.min(1, (1 - dist) / Math.max(mask.feather, 1e-6))) : dist <= 1 ? 1 : 0;
  }
  return mask.invert ? 1 - inside : inside;
}

export function evaluateMaskAt(mask: MaskState, keyframes: KeyframeRecord[], localUs: number): MaskState {
  const motion = evaluateMotion(keyframes, localUs, {
    maskX: mask.x,
    maskY: mask.y,
    maskW: mask.w,
    maskH: mask.h,
    maskRotation: mask.rotation ?? 0,
    maskFeather: mask.feather,
  });
  return {
    ...mask,
    x: motion.maskX,
    y: motion.maskY,
    w: motion.maskW,
    h: motion.maskH,
    rotation: motion.maskRotation,
    feather: motion.maskFeather,
  };
}
