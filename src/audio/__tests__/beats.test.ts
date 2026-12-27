/**
 * @jest-environment node
 */

import { detectBeatPeaks } from '../beats';

describe('offline beat-peak detection', () => {
  it('finds energy onsets from local waveform peaks', () => {
    const peaks = Array.from({ length: 40 }, () => 0.08);
    peaks[6] = 0.92;
    peaks[18] = 0.88;
    peaks[31] = 0.95;
    const beats = detectBeatPeaks(peaks, 4_000_000, 'sedang');
    expect(beats.length).toBeGreaterThanOrEqual(3);
    expect(beats[0]).toBeGreaterThan(0);
    expect(beats[beats.length - 1]).toBeLessThanOrEqual(4_000_000);
  });

  it('returns more markers at higher sensitivity', () => {
    const peaks = Array.from({ length: 48 }, (_, index) => (index % 6 === 0 ? 0.55 : 0.12));
    const low = detectBeatPeaks(peaks, 6_000_000, 'rendah');
    const high = detectBeatPeaks(peaks, 6_000_000, 'tinggi');
    expect(high.length).toBeGreaterThanOrEqual(low.length);
  });

  it('ignores empty or silent peak buffers', () => {
    expect(detectBeatPeaks([], 1_000_000, 'tinggi')).toEqual([]);
    expect(detectBeatPeaks([0.01, 0.01, 0.01, 0.01], 1_000_000, 'tinggi')).toEqual([]);
  });
});
