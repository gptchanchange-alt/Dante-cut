export type BeatSensitivity = 'rendah' | 'sedang' | 'tinggi';

const SENSITIVITY: Record<BeatSensitivity, { rise: number; floor: number; gap: number }> = {
  rendah: { rise: 1.55, floor: 0.42, gap: 8 },
  sedang: { rise: 1.28, floor: 0.28, gap: 5 },
  tinggi: { rise: 1.12, floor: 0.16, gap: 3 },
};

export function detectBeatPeaks(
  peaks: number[],
  durationUs: number,
  sensitivity: BeatSensitivity = 'sedang'
): number[] {
  if (peaks.length < 3 || durationUs <= 0) {
    return [];
  }
  const config = SENSITIVITY[sensitivity];
  const mean = peaks.reduce((sum, value) => sum + value, 0) / peaks.length;
  const beats: number[] = [];
  let lastIndex = -config.gap;
  for (let index = 1; index < peaks.length - 1; index += 1) {
    const previous = peaks[index - 1];
    const current = peaks[index];
    const next = peaks[index + 1];
    const onset = current >= previous * config.rise && current >= next && current >= Math.max(config.floor, mean * config.rise);
    if (!onset || index - lastIndex < config.gap) {
      continue;
    }
    beats.push(Math.round((index / (peaks.length - 1)) * durationUs));
    lastIndex = index;
  }
  return beats;
}
