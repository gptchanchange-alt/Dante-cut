/** Font sizes are authored against a 360px preview so preview and export share one visual scale. */
export const PREVIEW_REFERENCE_WIDTH = 360;

export function scaledTextSize(
  fontSize: number,
  canvasWidth: number,
  referenceWidth = PREVIEW_REFERENCE_WIDTH,
  scale = 1
): number {
  const reference = Math.max(1, referenceWidth);
  const canvas = Math.max(1, canvasWidth);
  const size = Number.isFinite(fontSize) ? fontSize : 28;
  const factor = Number.isFinite(scale) ? scale : 1;
  return Math.max(8, size * factor * (canvas / reference));
}

export function visualTextFraction(fontSize: number, canvasWidth: number): number {
  return fontSize / Math.max(1, canvasWidth);
}
