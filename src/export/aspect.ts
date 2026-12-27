export type ProjectAspectId = '16:9' | '9:16' | '1:1' | '4:5' | '21:9';

export function detectAspectRatio(width: number, height: number): ProjectAspectId {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const ratio = w / h;
  const candidates: Array<{ id: ProjectAspectId; ratio: number }> = [
    { id: '16:9', ratio: 16 / 9 },
    { id: '9:16', ratio: 9 / 16 },
    { id: '1:1', ratio: 1 },
    { id: '4:5', ratio: 4 / 5 },
    { id: '21:9', ratio: 21 / 9 },
  ];
  return candidates.reduce((best, item) => (Math.abs(item.ratio - ratio) < Math.abs(best.ratio - ratio) ? item : best)).id;
}

export function projectSizeForAspect(aspect: ProjectAspectId): { width: number; height: number } {
  if (aspect === '9:16') return { width: 1080, height: 1920 };
  if (aspect === '1:1') return { width: 1080, height: 1080 };
  if (aspect === '4:5') return { width: 1080, height: 1350 };
  if (aspect === '21:9') return { width: 1920, height: 823 };
  return { width: 1920, height: 1080 };
}

export function exportSizeForProject(
  projectWidth: number,
  projectHeight: number,
  longSide: number
): { width: number; height: number } {
  const aspect = detectAspectRatio(projectWidth, projectHeight);
  if (aspect === '9:16') return { width: Math.round((longSide * 9) / 16), height: longSide };
  if (aspect === '1:1') return { width: longSide, height: longSide };
  if (aspect === '4:5') return { width: Math.round((longSide * 4) / 5), height: longSide };
  if (aspect === '21:9') return { width: longSide, height: Math.round((longSide * 9) / 21) };
  return { width: longSide, height: Math.round((longSide * 9) / 16) };
}
