export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = hex.replace('#', '');
  return {
    r: parseInt(normalized.slice(0, 2), 16) / 255,
    g: parseInt(normalized.slice(2, 4), 16) / 255,
    b: parseInt(normalized.slice(4, 6), 16) / 255,
  };
}

export function rgbToCbCr(pixel: { r: number; g: number; b: number }): { cb: number; cr: number } {
  return {
    cb: -0.168736 * pixel.r - 0.331264 * pixel.g + 0.5 * pixel.b,
    cr: 0.5 * pixel.r - 0.418688 * pixel.g - 0.081312 * pixel.b,
  };
}

export function chromaDistance(
  pixel: { r: number; g: number; b: number },
  key: { r: number; g: number; b: number }
): number {
  const a = rgbToCbCr(pixel);
  const b = rgbToCbCr(key);
  return Math.hypot(a.cb - b.cb, a.cr - b.cr);
}

export function chromaAlpha(
  pixel: { r: number; g: number; b: number },
  key: { r: number; g: number; b: number },
  similarity: number,
  smoothness: number
): number {
  const distance = chromaDistance(pixel, key);
  if (distance < similarity) {
    return 0;
  }
  if (distance < similarity + smoothness) {
    return (distance - similarity) / Math.max(smoothness, 1e-6);
  }
  return 1;
}

export function suppressSpill(
  pixel: { r: number; g: number; b: number },
  key: { r: number; g: number; b: number },
  spill: number
) {
  const amount = Math.min(1, Math.max(0, spill));
  const keyIsGreen = key.g >= key.r && key.g >= key.b;
  const keyIsBlue = key.b > key.g && key.b >= key.r;
  if (keyIsGreen) {
    const limit = (pixel.r + pixel.b) * 0.5;
    return { r: pixel.r, g: pixel.g + (Math.min(pixel.g, limit) - pixel.g) * amount, b: pixel.b };
  }
  if (keyIsBlue) {
    const limit = (pixel.r + pixel.g) * 0.5;
    return { r: pixel.r, g: pixel.g, b: pixel.b + (Math.min(pixel.b, limit) - pixel.b) * amount };
  }
  return {
    r: pixel.r - (pixel.r - (pixel.g + pixel.b) / 2) * amount * key.r,
    g: pixel.g - (pixel.g - (pixel.r + pixel.b) / 2) * amount * key.g,
    b: pixel.b - (pixel.b - (pixel.r + pixel.g) / 2) * amount * key.b,
  };
}

export function chokeAlpha(alpha: number, choke: number): number {
  const amount = Math.min(1, Math.max(-1, choke));
  if (amount > 0) {
    return Math.min(1, Math.max(0, (alpha - amount) / Math.max(1e-6, 1 - amount)));
  }
  if (amount < 0) {
    return Math.min(1, Math.max(0, alpha / Math.max(1e-6, 1 + amount)));
  }
  return alpha;
}

export function featherAlpha(alpha: number, neighborAverage: number, feather: number): number {
  const t = Math.min(1, Math.max(0, feather));
  return alpha * (1 - t) + neighborAverage * t;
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
