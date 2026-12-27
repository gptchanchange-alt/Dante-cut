import { SpeedCurvePoint } from './curve';

export function clipNeedsSlowMotion(speed: number, curve: SpeedCurvePoint[] | null | undefined): boolean {
  if (speed < 0.999) return true;
  return Boolean(curve?.some((point) => point.speed < 0.999));
}

export function frameBlendAmount(speed: number, enabled: boolean): number {
  if (!enabled || speed >= 0.999) return 0;
  return Math.min(0.65, Math.max(0.2, 1 - speed));
}
