/**
 * @jest-environment node
 */

import {
  evaluateTransition,
  interpolateTransitionParam,
  validateTransition,
  validateTransitionOverlap,
} from '../engine';

describe('Transition timing, overlap, and interpolation', () => {
  const spec = {
    id: 'trn1',
    kind: 'wipe' as const,
    durationUs: 1_000_000,
    fromClipId: 'a',
    toClipId: 'b',
    cutUs: 2_000_000,
    params: { direction: 'left' as const, softness: 0.08 },
  };

  it('rejects invalid transitions and overlapping windows that miss the clips', () => {
    expect(() => validateTransition({ ...spec, durationUs: 0 })).toThrow(/duration/);
    expect(() => validateTransition({ ...spec, toClipId: 'a' })).toThrow(/two different clips/);
    expect(() =>
      validateTransitionOverlap(spec, { start_us: 0, duration_us: 2_000_000 }, { start_us: 2_000_000, duration_us: 2_000_000 })
    ).not.toThrow();
    expect(() =>
      validateTransitionOverlap(spec, { start_us: 1_800_000, duration_us: 200_000 }, { start_us: 2_000_000, duration_us: 2_000_000 })
    ).toThrow(/outgoing/);
  });

  it('evaluates playhead progress and interpolates parameters', () => {
    expect(evaluateTransition(spec, 1_000_000).active).toBe(false);
    const mid = evaluateTransition(spec, 2_000_000);
    expect(mid.active).toBe(true);
    expect(mid.progress).toBeCloseTo(0.5);
    expect(mid.wipe).toBeCloseTo(0.5);
    expect(mid.shader).toBe('dante_transition_wipe');
    expect(interpolateTransitionParam(0, 10, 0.25)).toBeCloseTo(2.5);
    const fade = evaluateTransition({ ...spec, kind: 'fade' }, 1_500_000);
    expect(fade.outgoingOpacity).toBeCloseTo(1);
    expect(evaluateTransition({ ...spec, kind: 'cross-dissolve' }, 2_500_000).progress).toBeCloseTo(1);
  });
});
