/** Classical non-AI optical flow: 16×16 block matching with scene-cut fallback to frame blend. */

export type FlowField = {
  width: number;
  height: number;
  block: number;
  vectors: Array<{ x: number; y: number; dx: number; dy: number; sad: number }>;
  residual: number;
};

export function toGray(rgba: Uint8Array, width: number, height: number): Float32Array {
  const gray = new Float32Array(width * height);
  for (let i = 0; i < width * height; i += 1) {
    const o = i * 4;
    gray[i] = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
  }
  return gray;
}

export function estimateOpticalFlow(
  prev: Float32Array,
  next: Float32Array,
  width: number,
  height: number,
  block = 16,
  search = 8
): FlowField {
  const vectors: FlowField['vectors'] = [];
  let residual = 0;
  let count = 0;
  for (let y = 0; y + block <= height; y += block) {
    for (let x = 0; x + block <= width; x += block) {
      let best = Number.POSITIVE_INFINITY;
      let bestDx = 0;
      let bestDy = 0;
      for (let dy = -search; dy <= search; dy += 2) {
        for (let dx = -search; dx <= search; dx += 2) {
          const sad = blockSad(prev, next, width, height, x, y, dx, dy, block);
          if (sad < best) {
            best = sad;
            bestDx = dx;
            bestDy = dy;
          }
        }
      }
      vectors.push({ x, y, dx: bestDx, dy: bestDy, sad: best });
      residual += best / (block * block);
      count += 1;
    }
  }
  return { width, height, block, vectors, residual: count ? residual / count : 0 };
}

export function interpolateWithFlow(
  prevRgba: Uint8Array,
  nextRgba: Uint8Array,
  width: number,
  height: number,
  t: number,
  flow: FlowField
): Uint8Array {
  if (flow.residual > 28) {
    return blendFrames(prevRgba, nextRgba, t);
  }
  const out = new Uint8Array(prevRgba.length);
  const mix = Math.min(1, Math.max(0, t));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const vector = vectorAt(flow, x, y);
      const ax = clamp(Math.round(x - vector.dx * mix), 0, width - 1);
      const ay = clamp(Math.round(y - vector.dy * mix), 0, height - 1);
      const bx = clamp(Math.round(x + vector.dx * (1 - mix)), 0, width - 1);
      const by = clamp(Math.round(y + vector.dy * (1 - mix)), 0, height - 1);
      const ia = (ay * width + ax) * 4;
      const ib = (by * width + bx) * 4;
      const o = (y * width + x) * 4;
      for (let c = 0; c < 4; c += 1) {
        out[o + c] = Math.round(prevRgba[ia + c] * (1 - mix) + nextRgba[ib + c] * mix);
      }
    }
  }
  return out;
}

export function blendFrames(a: Uint8Array, b: Uint8Array, t: number): Uint8Array {
  const out = new Uint8Array(a.length);
  const mix = Math.min(1, Math.max(0, t));
  for (let i = 0; i < a.length; i += 1) {
    out[i] = Math.round(a[i] * (1 - mix) + b[i] * mix);
  }
  return out;
}

function blockSad(
  prev: Float32Array,
  next: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  dx: number,
  dy: number,
  block: number
): number {
  let sad = 0;
  for (let j = 0; j < block; j += 1) {
    for (let i = 0; i < block; i += 1) {
      const px = x + i;
      const py = y + j;
      const nx = clamp(px + dx, 0, width - 1);
      const ny = clamp(py + dy, 0, height - 1);
      sad += Math.abs(prev[py * width + px] - next[ny * width + nx]);
    }
  }
  return sad;
}

function vectorAt(flow: FlowField, x: number, y: number) {
  const bx = Math.floor(x / flow.block) * flow.block;
  const by = Math.floor(y / flow.block) * flow.block;
  return flow.vectors.find((item) => item.x === bx && item.y === by) ?? { x: bx, y: by, dx: 0, dy: 0, sad: 0 };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
