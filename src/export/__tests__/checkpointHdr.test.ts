/**
 * @jest-environment node
 */

import { createCheckpoint, markSegmentComplete, recoveryStatusMessage, remainingSegmentIndexes } from '../checkpoint';
import { hdrToSdrConfig, nextHdrMode, HDR_TONE_MAP_MEDIACODEC, HDR_TONE_MAP_OPENGL } from '../hdr';
import { recoveryMessage, classifyExportError } from '../recovery';
import { canExportHdr10, resolveColorProfile } from '../hdr10';
import { gateExportSelection } from '../capabilities';

describe('export checkpoint recovery and HDR-to-SDR config', () => {
  it('tracks completed segments and reports Indonesian recovery status', () => {
    let state = createCheckpoint('/tmp/out.mp4', 3);
    expect(remainingSegmentIndexes(state)).toEqual([0, 1, 2]);
    state = markSegmentComplete(state, 0, '/tmp/segment_000.mp4');
    state = markSegmentComplete(state, 1, '/tmp/segment_001.mp4');
    expect(remainingSegmentIndexes(state)).toEqual([2]);
    expect(state.message).toContain('Segmen 2 dari 3');
    state = markSegmentComplete(state, 2, '/tmp/segment_002.mp4');
    expect(state.status).toBe('segments-complete');
    expect(recoveryStatusMessage(state)).toContain('3 segmen selesai');
  });

  it('prefers MediaCodec HDR tone mapping and falls back to OpenGL', () => {
    const config = hdrToSdrConfig();
    expect(config.preferred).toBe(HDR_TONE_MAP_MEDIACODEC);
    expect(config.fallback).toBe(HDR_TONE_MAP_OPENGL);
    expect(nextHdrMode(HDR_TONE_MAP_MEDIACODEC)).toBe(HDR_TONE_MAP_OPENGL);
    expect(recoveryMessage(classifyExportError(new Error('encoder failed')))).toContain('segmen');
  });

  it('gates HDR 10-bit HEVC on real device capability and falls back to SDR tone-mapping', () => {
    expect(canExportHdr10({ h265: true, hdr10Hevc: true, hdr10Hardware: true })).toBe(true);
    expect(canExportHdr10({ h265: true, hdr10Hevc: true, hdr10Hardware: false })).toBe(false);
    expect(resolveColorProfile('hdr10', { h265: true, hdr10Hevc: true, hdr10Hardware: true }).videoCodec).toBe('video/hevc');
    expect(resolveColorProfile('hdr10', { h265: true, hdr10Hevc: false, hdr10Hardware: false }).hdrMode).toBe('tone-map-sdr');
    expect(resolveColorProfile('sdr', { h265: true, hdr10Hevc: true, hdr10Hardware: true }).profile).toBe('sdr');
    expect(() =>
      gateExportSelection(
        { width: 1920, height: 1080, fps: 30, videoCodec: 'video/hevc', container: 'mp4', colorProfile: 'hdr10' },
        {
          h264: true,
          h265: true,
          aac: true,
          mov: false,
          maxWidth: 1920,
          maxHeight: 1080,
          frameRates: [30],
          hardwareEncode: true,
          cpuFallback: true,
          hdr10Hevc: false,
          hdr10Hardware: false,
        }
      )
    ).toThrow(/HDR 10-bit/);
  });
});
