import { ColorGrade, clampGrade, DEFAULT_COLOR_GRADE } from './grade';

export function autoLevelGrade(lumaSamples: number[]): ColorGrade {
  if (lumaSamples.length === 0) return { ...DEFAULT_COLOR_GRADE };
  const sorted = [...lumaSamples].sort((a, b) => a - b);
  const low = sorted[Math.floor(sorted.length * 0.05)] ?? 0;
  const high = sorted[Math.floor(sorted.length * 0.95)] ?? 1;
  const mid = sorted[Math.floor(sorted.length * 0.5)] ?? 0.5;
  const contrast = high - low < 0.35 ? 0.18 : 0.06;
  const brightness = 0.5 - mid;
  return clampGrade({
    brightness: brightness * 0.6,
    contrast,
    shadows: low > 0.12 ? -0.08 : 0.04,
    highlights: high < 0.88 ? 0.06 : -0.04,
  });
}

export function grayWorldGrade(avgR: number, avgG: number, avgB: number): ColorGrade {
  const gray = (avgR + avgG + avgB) / 3 || 0.5;
  return clampGrade({
    temperature: (avgB - avgR) * 0.8,
    tint: (gray - avgG) * 0.9,
  });
}

export function matchColorGrade(source: { r: number; g: number; b: number }, target: { r: number; g: number; b: number }): ColorGrade {
  const srcLuma = 0.2126 * source.r + 0.7152 * source.g + 0.0722 * source.b;
  const dstLuma = 0.2126 * target.r + 0.7152 * target.g + 0.0722 * target.b;
  return clampGrade({
    brightness: dstLuma - srcLuma,
    temperature: (target.r - target.b) - (source.r - source.b),
    saturation: dstLuma > 0 ? (Math.abs(target.r - target.b) - Math.abs(source.r - source.b)) * 0.5 : 0,
  });
}
