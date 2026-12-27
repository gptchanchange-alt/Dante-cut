/**
 * @jest-environment node
 */

import { ASR_HONESTY, detectSpeechFromPeaks, vadCuesFromNative } from '../vad';

describe('offline PCM VAD and ASR honesty', () => {
  it('cuts voiced peaks into timed subtitle segments without inventing text', () => {
    const peaks = [0.02, 0.05, 0.4, 0.5, 0.45, 0.04, 0.03, 0.6, 0.55, 0.02];
    const segments = detectSpeechFromPeaks(peaks, 2_000_000, 0.18, 200_000);
    expect(segments.length).toBeGreaterThanOrEqual(2);
    expect(segments[0].content).toBe('');
    expect(segments[0].endUs).toBeGreaterThan(segments[0].startUs);
    const native = vadCuesFromNative(JSON.stringify({ segments: [{ startUs: 0, endUs: 500_000, content: '' }] }));
    expect(native).toHaveLength(1);
    expect(ASR_HONESTY.bundledIndonesianModel).toBe(false);
    expect(ASR_HONESTY.vadAvailable).toBe(true);
    expect(ASR_HONESTY.message).toContain('Vosk');
    expect(ASR_HONESTY.bundledIndonesianModel).toBe(false);
    expect(ASR_HONESTY.recommendedEnglishZip).toBe('vosk-model-small-en-us-0.15.zip');
    expect(ASR_HONESTY.guide.join(' ')).toContain('vosk-model-small-en-us-0.15.zip');
  });
});
