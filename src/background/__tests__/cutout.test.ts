/**
 * @jest-environment node
 */

import { parseStudioJson, serializeStudio, videoEffectsPayload } from '../../domain/studio';
import {
  backgroundRemovalPayload,
  blendMaskAlpha,
  chromaColorForPreset,
  DEFAULT_BACKGROUND_REMOVAL,
  featherMaskAlpha,
  maskFpsForQuality,
  temporalMaskBlend,
} from '../cutout';

describe('chroma key and segmentation effect config', () => {
  it('maps chroma presets and persists background removal on the clip payload', () => {
    expect(chromaColorForPreset('hijau')).toBe('#00FF00');
    expect(chromaColorForPreset('biru')).toBe('#0000FF');
    expect(chromaColorForPreset('kustom', '#112233')).toBe('#112233');
    const studio = parseStudioJson('{}');
    studio.chroma = { enabled: true, color: '#0000FF', similarity: 0.3, smoothness: 0.2, spill: 0.4 };
    studio.backgroundRemoval = { ...DEFAULT_BACKGROUND_REMOVAL, enabled: true, mode: 'blur', maskPath: '/tmp/mask.png' };
    const restored = parseStudioJson(serializeStudio(studio));
    expect(restored.backgroundRemoval.enabled).toBe(true);
    expect(restored.backgroundRemoval.mode).toBe('blur');
    const payload = JSON.parse(videoEffectsPayload(restored, 1)) as {
      chroma: { enabled: boolean; color: string };
      backgroundRemoval: { enabled: boolean; maskPath: string };
    };
    expect(payload.chroma.enabled).toBe(true);
    expect(payload.chroma.color).toBe('#0000FF');
    expect(payload.backgroundRemoval.enabled).toBe(true);
    expect(backgroundRemovalPayload(restored.backgroundRemoval).maskPath).toBe('/tmp/mask.png');
    expect(backgroundRemovalPayload(restored.backgroundRemoval).maskFps).toBe(15);
  });

  it('samples masks at 15/24 fps and blends adjacent masks by timestamp fraction', () => {
    expect(maskFpsForQuality('standar')).toBe(15);
    expect(maskFpsForQuality('halus')).toBe(24);
    const standar = temporalMaskBlend(100_000, 15);
    expect(standar.index0).toBe(1);
    expect(standar.fraction).toBeCloseTo(0.5);
    const halus = temporalMaskBlend(1_000_000 / 24, 24);
    expect(halus.index0).toBe(1);
    expect(halus.fraction).toBeCloseTo(0);
    expect(blendMaskAlpha(0.2, 0.8, 0.25)).toBeCloseTo(0.35);
    expect(featherMaskAlpha(0.5, 0.12)).toBeCloseTo(0.5);
    expect(featherMaskAlpha(0.1, 0.12)).toBe(0);
    expect(featherMaskAlpha(0.9, 0.12)).toBe(1);
  });
});
