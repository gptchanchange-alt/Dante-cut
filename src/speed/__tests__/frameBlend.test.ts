/**
 * @jest-environment node
 */

import { clipNeedsSlowMotion, frameBlendAmount } from '../frameBlend';
import { parseStudioJson, videoEffectsPayload } from '../../domain/studio';

describe('slow-motion frame blending', () => {
  it('enables GLSL frame blending for slow clips and slow speed-curve segments', () => {
    expect(clipNeedsSlowMotion(0.5, null)).toBe(true);
    expect(clipNeedsSlowMotion(1, [{ t: 0, speed: 1 }, { t: 1, speed: 0.4 }])).toBe(true);
    expect(clipNeedsSlowMotion(1.5, null)).toBe(false);
    expect(frameBlendAmount(0.5, true)).toBeGreaterThan(0.2);
    expect(frameBlendAmount(0.5, false)).toBe(0);
    const studio = parseStudioJson(JSON.stringify({ frameBlend: true, speedCurve: [{ t: 0, speed: 0.4 }, { t: 1, speed: 0.4 }] }));
    const payload = JSON.parse(videoEffectsPayload(studio, 1, { speed: 0.4 })) as {
      frameBlendEnabled: boolean;
      frameBlendAmount: number;
    };
    expect(payload.frameBlendEnabled).toBe(true);
    expect(payload.frameBlendAmount).toBeGreaterThan(0);
  });
});
