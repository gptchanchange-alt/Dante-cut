export type ExportMode = 'video' | 'gif';
export const RESOLUTION_STEPS = ['480p', '720p', '1080p', '2K', '4K'] as const;
export const FPS_STEPS = [24, 25, 30, 50, 60] as const;
export const BITRATE_STEPS_MBPS = [5, 10, 20, 50, 100] as const;
export type ResolutionStep = (typeof RESOLUTION_STEPS)[number];
export type WatermarkSetting =
  | { kind: 'none' }
  | { kind: 'image'; uri: string; x: number; y: number; scale: number; opacity: number }
  | { kind: 'text'; text: string; x: number; y: number; opacity: number };

export type ExportSettings = {
  mode: ExportMode;
  resolution: ResolutionStep;
  fps: number;
  opticalFlow: boolean;
  bitrateMbps: number;
  watermark: WatermarkSetting;
  gifColors: 128 | 256;
  gifDither: boolean;
  codec: 'video/avc' | 'video/hevc';
};

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  mode: 'video',
  resolution: '1080p',
  fps: 30,
  opticalFlow: false,
  bitrateMbps: 12,
  watermark: { kind: 'none' },
  gifColors: 256,
  gifDither: true,
  codec: 'video/avc',
};

export const RESOLUTION_HELPERS: Record<ResolutionStep, string> = {
  '480p': 'Ukuran kecil, cocok untuk kirim cepat',
  '720p': 'Hemat penyimpanan',
  '1080p': 'Direkomendasikan untuk dibagikan',
  '2K': 'Lebih tajam',
  '4K': 'Kualitas tertinggi, file besar',
};

export function shortSideForResolution(resolution: ResolutionStep): number {
  if (resolution === '480p') return 480;
  if (resolution === '720p') return 720;
  if (resolution === '1080p') return 1080;
  if (resolution === '2K') return 1440;
  return 2160;
}

export function dimensionsForResolution(
  resolution: ResolutionStep,
  projectWidth: number,
  projectHeight: number
): { width: number; height: number } {
  const shortSide = shortSideForResolution(resolution);
  const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);
  if (projectWidth === projectHeight) {
    return { width: even(shortSide), height: even(shortSide) };
  }
  if (projectWidth > projectHeight) {
    return { width: even((shortSide * projectWidth) / projectHeight), height: even(shortSide) };
  }
  return { width: even(shortSide), height: even((shortSide * projectHeight) / projectWidth) };
}

export function recommendedBitrateMbps(width: number, height: number, fps: number, codec: 'video/avc' | 'video/hevc' = 'video/avc'): number {
  const base = 12 * ((width * height) / (1920 * 1080)) * Math.pow(fps / 30, 0.75);
  const hevc = codec === 'video/hevc' ? base * 0.65 : base;
  return Math.max(1, Math.round(hevc));
}

export function snapBitrateStep(mbps: number): number {
  return BITRATE_STEPS_MBPS.reduce((best, step) => (Math.abs(step - mbps) < Math.abs(best - mbps) ? step : best), BITRATE_STEPS_MBPS[0]);
}

export function gifFpsFromSlider(fps: number): { fps: number; note: string | null } {
  if (fps >= 50) return { fps: 24, note: 'GIF memakai 24 fps agar ukuran tetap wajar' };
  if (fps >= 30) return { fps: 15, note: null };
  if (fps >= 25) return { fps: 15, note: null };
  return { fps: 10, note: null };
}

export function watermarkIsForced(settings: ExportSettings): boolean {
  return settings.watermark.kind !== 'none' && settings.watermark.kind !== 'image' && settings.watermark.kind !== 'text';
}
