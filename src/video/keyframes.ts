import { KeyframeRecord } from '../studio/studioService';
import { evaluateProperty } from '../motion/keyframeEngine';

export function interpolateKeyframes(
  keyframes: KeyframeRecord[],
  property: string,
  timeUs: number,
  fallback: number
): number {
  return evaluateProperty(keyframes, property, timeUs, fallback);
}
