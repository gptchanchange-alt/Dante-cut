export type QualityToolId =
  | 'auto'
  | 'enhance'
  | 'denoise'
  | 'stabilize'
  | 'optical'
  | 'superres'
  | 'deflicker';

export type QualityState = {
  enhance: number;
  denoise: number;
  superRes: boolean;
  deflicker: number;
  opticalFlow: boolean;
};

export const DEFAULT_QUALITY: QualityState = {
  enhance: 0,
  denoise: 0,
  superRes: false,
  deflicker: 0,
  opticalFlow: false,
};

export function applyQualityPatch(current: QualityState, tool: QualityToolId): QualityState {
  if (tool === 'auto' || tool === 'enhance') return { ...current, enhance: 0.45 };
  if (tool === 'denoise') return { ...current, denoise: 0.4 };
  if (tool === 'optical') return { ...current, opticalFlow: true };
  if (tool === 'superres') return { ...current, superRes: true, enhance: Math.max(current.enhance, 0.35) };
  if (tool === 'deflicker') return { ...current, deflicker: 0.5 };
  return current;
}

export function qualityPreviewFilter(quality: QualityState): { brightness: number; contrast: number; saturate: number } {
  return {
    brightness: 1 + quality.enhance * 0.08,
    contrast: 1 + quality.enhance * 0.12 + (quality.superRes ? 0.06 : 0),
    saturate: 1 + quality.enhance * 0.05,
  };
}
