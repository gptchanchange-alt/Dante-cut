export type FitMode = 'contain' | 'cover';

export type FittedRect = {
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  scale: number;
};

export type PixelSize = {
  width: number;
  height: number;
};

export function sourcePixelSize(source: {
  videoWidth?: number;
  videoHeight?: number;
  naturalWidth?: number;
  naturalHeight?: number;
  width?: number;
  height?: number;
}): PixelSize {
  const width = source.videoWidth || source.naturalWidth || source.width || 0;
  const height = source.videoHeight || source.naturalHeight || source.height || 0;
  return {
    width: Math.max(1, width),
    height: Math.max(1, height),
  };
}

export function fitMediaRect(
  sourceWidth: number,
  sourceHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  mode: FitMode = 'contain'
): FittedRect {
  const srcW = Math.max(1, sourceWidth);
  const srcH = Math.max(1, sourceHeight);
  const dstW = Math.max(1, canvasWidth);
  const dstH = Math.max(1, canvasHeight);
  const scale = mode === 'cover' ? Math.max(dstW / srcW, dstH / srcH) : Math.min(dstW / srcW, dstH / srcH);
  const dw = srcW * scale;
  const dh = srcH * scale;
  return {
    dx: (dstW - dw) / 2,
    dy: (dstH - dh) / 2,
    dw,
    dh,
    scale,
  };
}

export function previewFrameSize(
  viewportWidth: number,
  viewportHeight: number,
  projectWidth: number,
  projectHeight: number
): PixelSize & { ratio: number } {
  const maxW = Math.max(1, viewportWidth);
  const maxH = Math.max(1, viewportHeight);
  const ratio = Math.max(1, projectWidth) / Math.max(1, projectHeight);
  let width = maxW;
  let height = width / ratio;
  if (height > maxH) {
    height = maxH;
    width = height * ratio;
  }
  return {
    width: Math.max(1, Math.floor(width)),
    height: Math.max(1, Math.floor(height)),
    ratio,
  };
}

export function clampCenteredTextX(
  canvasWidth: number,
  textWidth: number,
  preferredCenterX: number,
  padding = 12
): number {
  const width = Math.max(1, canvasWidth);
  const half = Math.max(0, textWidth) / 2;
  const pad = Math.max(0, padding);
  const minX = pad + half;
  const maxX = width - pad - half;
  if (minX > maxX) return width / 2;
  return Math.min(maxX, Math.max(minX, preferredCenterX));
}

export function textBoundsInsideFrame(
  canvasWidth: number,
  textWidth: number,
  centerX: number,
  padding = 12
): { left: number; right: number; inside: boolean } {
  const half = Math.max(0, textWidth) / 2;
  const left = centerX - half;
  const right = centerX + half;
  return {
    left,
    right,
    inside: left >= padding - 0.01 && right <= canvasWidth - padding + 0.01,
  };
}

export function exportFrameTimes(durationUs: number, fps: number): number[] {
  const safeDuration = Math.max(1, durationUs);
  const safeFps = Math.max(1, fps);
  const stepUs = 1_000_000 / safeFps;
  const times: number[] = [];
  for (let frame = 0; frame < 1_000_000; frame += 1) {
    const timeUs = Math.round(frame * stepUs);
    if (timeUs >= safeDuration) break;
    times.push(timeUs);
  }
  return times.length > 0 ? times : [0];
}

export function exportShouldStop(timeUs: number, durationUs: number): boolean {
  return timeUs >= durationUs;
}

export function trimTimeFromHandleDrag(input: {
  edge: 'in' | 'out';
  startUs: number;
  durationUs: number;
  deltaPx: number;
  pxPerUs: number;
}): number {
  if (!Number.isFinite(input.deltaPx) || !Number.isFinite(input.pxPerUs) || input.pxPerUs <= 0) {
    return input.edge === 'in' ? input.startUs : input.startUs + input.durationUs;
  }
  const deltaUs = input.deltaPx / input.pxPerUs;
  const next = input.edge === 'in' ? input.startUs + deltaUs : input.startUs + input.durationUs + deltaUs;
  return Math.round(next);
}

export function webExportFormatLabel(mimeType: string): 'WebM' | 'MP4' {
  return mimeType.toLowerCase().includes('mp4') ? 'MP4' : 'WebM';
}

export function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
