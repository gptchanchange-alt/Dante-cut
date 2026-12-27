export function estimateVideoBytes(durationSec: number, videoBps: number, audioBps: number): number {
  const seconds = Math.max(0, durationSec);
  return Math.ceil((seconds * (videoBps + audioBps)) / 8 * 1.02);
}

export function estimateGifHeuristicBytes(input: {
  durationSec: number;
  fps: number;
  width: number;
  height: number;
  colors: 128 | 256;
  dither: boolean;
}): number {
  const frameCount = Math.max(1, Math.ceil(input.durationSec * input.fps));
  const factor = input.dither ? (input.colors === 256 ? 0.35 : 0.28) : input.colors === 256 ? 0.25 : 0.2;
  return Math.ceil(frameCount * input.width * input.height * factor + 800 + 3 * input.colors);
}

export function estimateGifFromSamples(averageBytesPerFrame: number, frameCount: number, colors: number): number {
  return Math.ceil(averageBytesPerFrame * Math.max(1, frameCount) + 800 + 3 * colors);
}

export function formatEstimateSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 1000) {
    return `${Math.max(1, Math.round(mb))} MB`;
  }
  return `${(mb / 1024).toFixed(1)} GB`;
}
