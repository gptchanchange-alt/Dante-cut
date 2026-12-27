export type SilenceRange = {
  startUs: number;
  endUs: number;
};

export function detectSilenceFromPeaks(
  peaks: number[],
  durationUs: number,
  threshold = 0.08,
  minSilenceUs = 400_000
): SilenceRange[] {
  if (peaks.length === 0 || durationUs <= 0) return [];
  const bucketUs = durationUs / peaks.length;
  const ranges: SilenceRange[] = [];
  let start = -1;
  peaks.forEach((peak, index) => {
    const silent = peak < threshold;
    if (silent && start < 0) start = index;
    if ((!silent || index === peaks.length - 1) && start >= 0) {
      const endIndex = silent && index === peaks.length - 1 ? index + 1 : index;
      const startUs = Math.round(start * bucketUs);
      const endUs = Math.round(endIndex * bucketUs);
      if (endUs - startUs >= minSilenceUs) {
        ranges.push({ startUs, endUs });
      }
      start = -1;
    }
  });
  return ranges;
}

export function silenceRangesInsideClip(
  ranges: SilenceRange[],
  clipStartUs: number,
  clipDurationUs: number,
  clipInUs: number
): SilenceRange[] {
  const clipEndUs = clipStartUs + clipDurationUs;
  return ranges
    .map((range) => {
      const startUs = clipStartUs + Math.max(0, range.startUs - clipInUs);
      const endUs = clipStartUs + Math.max(0, range.endUs - clipInUs);
      return {
        startUs: Math.max(clipStartUs, startUs),
        endUs: Math.min(clipEndUs, endUs),
      };
    })
    .filter((range) => range.endUs - range.startUs >= 40_000);
}
