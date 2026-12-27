export type BackgroundRemovalMode = 'transparent' | 'solid' | 'blur';
export type MaskQuality = 'standar' | 'halus';

export type BackgroundRemovalState = {
  enabled: boolean;
  mode: BackgroundRemovalMode;
  fillColor: string;
  maskPath: string | null;
  maskDir: string | null;
  maskFps: number;
  maskQuality: MaskQuality;
  feather: number;
};

export const DEFAULT_BACKGROUND_REMOVAL: BackgroundRemovalState = {
  enabled: false,
  mode: 'blur',
  fillColor: '#101418',
  maskPath: null,
  maskDir: null,
  maskFps: 15,
  maskQuality: 'standar',
  feather: 0.12,
};

export type ChromaKeyPreset = 'hijau' | 'biru' | 'kustom';

export function chromaColorForPreset(preset: ChromaKeyPreset, custom = '#00FF00'): string {
  if (preset === 'biru') return '#0000FF';
  if (preset === 'kustom') return custom;
  return '#00FF00';
}

export function maskFpsForQuality(quality: MaskQuality | string | null | undefined): 15 | 24 {
  return quality === 'halus' ? 24 : 15;
}

export function temporalMaskBlend(timeUs: number, fps: number): { index0: number; index1: number; fraction: number } {
  const safeFps = Math.max(1, fps);
  const exact = (Math.max(0, timeUs) / 1_000_000) * safeFps;
  const index0 = Math.floor(exact);
  const fraction = exact - index0;
  return { index0, index1: index0 + 1, fraction };
}

export function blendMaskAlpha(a: number, b: number, fraction: number): number {
  const t = Math.min(1, Math.max(0, fraction));
  return a * (1 - t) + b * t;
}

export function featherMaskAlpha(alpha: number, feather: number): number {
  const width = Math.max(0.001, feather);
  const edge0 = 0.5 - width;
  const edge1 = 0.5 + width;
  if (alpha <= edge0) return 0;
  if (alpha >= edge1) return 1;
  const t = (alpha - edge0) / (edge1 - edge0);
  return t * t * (3 - 2 * t);
}

export function backgroundRemovalPayload(state: BackgroundRemovalState): BackgroundRemovalState {
  const quality = state.maskQuality === 'halus' ? 'halus' : 'standar';
  return {
    enabled: Boolean(state.enabled),
    mode: state.mode,
    fillColor: state.fillColor,
    maskPath: state.maskPath,
    maskDir: state.maskDir,
    maskFps: maskFpsForQuality(quality),
    maskQuality: quality,
    feather: Math.min(0.45, Math.max(0.02, state.feather ?? 0.12)),
  };
}
