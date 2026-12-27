export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = hex.replace('#', '');
  return {
    r: parseInt(normalized.slice(0, 2), 16) / 255,
    g: parseInt(normalized.slice(2, 4), 16) / 255,
    b: parseInt(normalized.slice(4, 6), 16) / 255,
  };
}

export function chromaAlpha(
  pixel: { r: number; g: number; b: number },
  key: { r: number; g: number; b: number },
  similarity: number,
  smoothness: number
): number {
  const distance = Math.sqrt((pixel.r - key.r) ** 2 + (pixel.g - key.g) ** 2 + (pixel.b - key.b) ** 2) / Math.sqrt(3);
  if (distance < similarity) {
    return 0;
  }
  if (distance < similarity + smoothness) {
    return (distance - similarity) / Math.max(smoothness, 1e-6);
  }
  return 1;
}

export function suppressSpill(pixel: { r: number; g: number; b: number }, key: { r: number; g: number; b: number }, spill: number) {
  const amount = Math.min(1, Math.max(0, spill));
  return {
    r: pixel.r - (pixel.r - (pixel.g + pixel.b) / 2) * amount * key.r,
    g: pixel.g - (pixel.g - (pixel.r + pixel.b) / 2) * amount * key.g,
    b: pixel.b - (pixel.b - (pixel.r + pixel.g) / 2) * amount * key.b,
  };
}

export function maskContains(
  kind: string,
  x: number,
  y: number,
  mask: { x: number; y: number; w: number; h: number; invert: boolean }
): boolean {
  let inside = false;
  if (kind === 'rectangle' || kind === 'linear') {
    inside = x >= mask.x && x <= mask.x + mask.w && y >= mask.y && y <= mask.y + mask.h;
  } else if (kind === 'mirror') {
    const cx = mask.x + mask.w / 2;
    inside = Math.abs(x - cx) <= mask.w / 2 && y >= mask.y && y <= mask.y + mask.h;
  } else if (kind === 'circle') {
    const cx = mask.x + mask.w / 2;
    const cy = mask.y + mask.h / 2;
    const nx = (x - cx) / Math.max(mask.w / 2, 1e-6);
    const ny = (y - cy) / Math.max(mask.h / 2, 1e-6);
    inside = nx * nx + ny * ny <= 1;
  } else {
    inside = true;
  }
  return mask.invert ? !inside : inside;
}
