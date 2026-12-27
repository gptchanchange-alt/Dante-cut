export type DevicePerformanceProfile = {
  maxDecoderInstances: number;
  maxConcurrentVideoLayers: number;
  maxWidth: number;
  maxHeight: number;
  memoryClassMb: number;
  glesVersion: number;
};

export function decoderBudget(maxSupportedInstances: number): number {
  return Math.max(1, maxSupportedInstances - 1);
}

export function previewScaleForLoad(input: {
  setting: 'auto' | 'full' | 'half' | 'quarter';
  videoLayers: number;
  has4kWithoutProxy: boolean;
  droppedFrameRatio: number;
}): 1 | 0.5 | 0.25 {
  if (input.setting === 'full') return 1;
  if (input.setting === 'half') return 0.5;
  if (input.setting === 'quarter') return 0.25;
  if (input.droppedFrameRatio > 0.2) return 0.25;
  if (input.videoLayers >= 3 || input.has4kWithoutProxy) return 0.5;
  return 1;
}

export function shouldDropLateFrame(frameTimeUs: number, clockUs: number, frameDurationUs: number): boolean {
  return frameTimeUs < clockUs - frameDurationUs / 2;
}
