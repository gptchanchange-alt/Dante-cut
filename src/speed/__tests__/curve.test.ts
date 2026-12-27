/**
 * @jest-environment node
 */

import {
  interpolateSpeedCurve,
  meanCurveSpeed,
  normalizeSpeedCurve,
  presetById,
  sampleSpeedCurveForExport,
  sourceOffsetUs,
  speedCurveDurationUs,
  SPEED_CURVE_PRESETS,
} from '../curve';

describe('speed ramp curve interpolation', () => {
  it('exposes the six original curve presets', () => {
    expect(SPEED_CURVE_PRESETS.map((preset) => preset.name)).toEqual([
      'Montase',
      'Hero',
      'Bullet',
      'Jump Cut',
      'Flash In',
      'Flash Out',
    ]);
  });

  it('interpolates control points and clamps speed between 0.25x and 4x', () => {
    const curve = normalizeSpeedCurve([
      { t: 0, speed: 0.1 },
      { t: 0.5, speed: 2 },
      { t: 1, speed: 9 },
    ]);
    expect(curve[0].speed).toBe(0.25);
    expect(curve[curve.length - 1].speed).toBe(4);
    expect(interpolateSpeedCurve(curve, 0.25)).toBeCloseTo(1.125);
    expect(interpolateSpeedCurve(presetById('hero'), 0.35)).toBeCloseTo(0.45);
  });

  it('integrates timeline duration and source offset from the curve', () => {
    const flat = [
      { t: 0, speed: 2 },
      { t: 1, speed: 2 },
    ];
    expect(meanCurveSpeed(flat)).toBeCloseTo(2);
    expect(speedCurveDurationUs(4_000_000, flat)).toBe(2_000_000);
    expect(sourceOffsetUs(1_000_000, 2_000_000, flat)).toBeCloseTo(2_000_000, -3);
    const samples = sampleSpeedCurveForExport(4_000_000, 2_000_000, presetById('flash-in'));
    expect(samples.length).toBeGreaterThan(8);
    expect(samples[0].sourceUs).toBe(0);
    expect(samples[0].speed).toBeGreaterThan(samples[samples.length - 1].speed);
  });
});
