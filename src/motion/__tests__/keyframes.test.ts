/**
 * @jest-environment node
 */

import { KeyframeRecord } from '../../studio/studioService';
import { interpolateProgress, solveCubicBezier } from '../interpolation';
import { copyKeyframes, evaluateMotion, evaluateProperty } from '../keyframeEngine';

function kf(partial: Partial<KeyframeRecord> & Pick<KeyframeRecord, 'property' | 'time_us' | 'value_json'>): KeyframeRecord {
  return {
    id: partial.id ?? `${partial.property}-${partial.time_us}`,
    project_id: 'prj',
    clip_id: 'clp',
    effect_id: null,
    interpolation: 'linear',
    curve_json: '{}',
    ...partial,
  };
}

describe('Motion and keyframe engine', () => {
  it('solves linear, ease, and cubic Bézier curves accurately', () => {
    expect(interpolateProgress('linear', 0.25)).toBeCloseTo(0.25);
    expect(interpolateProgress('ease-in', 0)).toBeCloseTo(0);
    expect(interpolateProgress('ease-out', 1)).toBeCloseTo(1);
    expect(interpolateProgress('ease-in-out', 0.5)).toBeCloseTo(0.5, 2);
    expect(solveCubicBezier(0, { x1: 0.42, y1: 0, x2: 0.58, y2: 1 })).toBeCloseTo(0);
    expect(solveCubicBezier(1, { x1: 0.42, y1: 0, x2: 0.58, y2: 1 })).toBeCloseTo(1);
    const eased = solveCubicBezier(0.25, { x1: 0.42, y1: 0, x2: 1, y2: 1 });
    expect(eased).toBeLessThan(0.25);
  });

  it('evaluates multiple properties at the playhead and copies keyframes', () => {
    const keyframes = [
      kf({ property: 'opacity', time_us: 0, value_json: '0', interpolation: 'linear' }),
      kf({ property: 'opacity', time_us: 1_000_000, value_json: '1', interpolation: 'linear' }),
      kf({ property: 'volume', time_us: 0, value_json: '1' }),
      kf({ property: 'volume', time_us: 1_000_000, value_json: '0.2' }),
      kf({
        property: 'posX',
        time_us: 0,
        value_json: '0.2',
        interpolation: 'cubic-bezier',
        curve_json: JSON.stringify({ x1: 0.42, y1: 0, x2: 0.58, y2: 1 }),
      }),
      kf({
        property: 'posX',
        time_us: 1_000_000,
        value_json: '0.8',
        interpolation: 'cubic-bezier',
        curve_json: JSON.stringify({ x1: 0.42, y1: 0, x2: 0.58, y2: 1 }),
      }),
    ];
    expect(evaluateProperty(keyframes, 'opacity', 500_000, 1)).toBeCloseTo(0.5);
    const sample = evaluateMotion(keyframes, 500_000, { opacity: 1, volume: 1, posX: 0.5, speed: 1 });
    expect(sample.volume).toBeCloseTo(0.6);
    expect(sample.posX).toBeGreaterThan(0.2);
    expect(sample.posX).toBeLessThan(0.8);
    expect(sample.speed).toBe(1);
    const copied = copyKeyframes(keyframes, 'other');
    expect(copied.every((item) => item.clip_id === 'other')).toBe(true);
  });
});
