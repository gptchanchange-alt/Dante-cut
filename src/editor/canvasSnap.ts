export type SnapGuide = {
  vertical: boolean;
  horizontal: boolean;
  x: number;
  y: number;
};

export function snapToCanvasCenter(
  x: number,
  y: number,
  threshold = 0.035
): { x: number; y: number; guide: SnapGuide } {
  const nextX = Math.abs(x - 0.5) <= threshold ? 0.5 : x;
  const nextY = Math.abs(y - 0.5) <= threshold ? 0.5 : y;
  return {
    x: nextX,
    y: nextY,
    guide: {
      vertical: nextX === 0.5,
      horizontal: nextY === 0.5,
      x: nextX,
      y: nextY,
    },
  };
}
