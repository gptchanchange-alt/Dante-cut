export type FrameRate = {
  fpsNum: number;
  fpsDen: number;
};

export function fpsValue(rate: FrameRate): number {
  return rate.fpsNum / rate.fpsDen;
}

export function usToFrames(timeUs: number, rate: FrameRate): number {
  return Math.round((timeUs * rate.fpsNum) / (rate.fpsDen * 1_000_000));
}

export function framesToUs(frames: number, rate: FrameRate): number {
  return Math.round((frames * rate.fpsDen * 1_000_000) / rate.fpsNum);
}

export function snapUsToFrame(timeUs: number, rate: FrameRate): number {
  const safeTime = Number.isFinite(timeUs) ? Math.max(0, timeUs) : 0;
  const safeRate = {
    fpsNum: Number.isFinite(rate.fpsNum) && rate.fpsNum > 0 ? rate.fpsNum : 30,
    fpsDen: Number.isFinite(rate.fpsDen) && rate.fpsDen > 0 ? rate.fpsDen : 1,
  };
  return framesToUs(usToFrames(safeTime, safeRate), safeRate);
}

export function formatTimecode(timeUs: number, rate: FrameRate): string {
  const safeTime = Number.isFinite(timeUs) ? timeUs : 0;
  const totalFrames = Math.max(0, usToFrames(safeTime, rate));
  const fps = Math.max(1, Math.round(fpsValue(rate)));
  const frames = totalFrames % fps;
  const totalSeconds = Math.floor(totalFrames / fps);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}:${pad(frames)}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
