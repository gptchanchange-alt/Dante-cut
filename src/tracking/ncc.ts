export type TrackBox = { x: number; y: number; w: number; h: number };

export type TrackSample = {
  timeUs: number;
  x: number;
  y: number;
  confidence: number;
};

export function nccScore(template: number[], patch: number[]): number {
  if (template.length === 0 || template.length !== patch.length) return 0;
  const n = template.length;
  let meanT = 0;
  let meanP = 0;
  for (let i = 0; i < n; i += 1) {
    meanT += template[i];
    meanP += patch[i];
  }
  meanT /= n;
  meanP /= n;
  let num = 0;
  let denT = 0;
  let denP = 0;
  for (let i = 0; i < n; i += 1) {
    const dt = template[i] - meanT;
    const dp = patch[i] - meanP;
    num += dt * dp;
    denT += dt * dt;
    denP += dp * dp;
  }
  const den = Math.sqrt(denT * denP);
  return den <= 1e-9 ? 0 : num / den;
}

export function sadScore(template: number[], patch: number[]): number {
  if (template.length === 0 || template.length !== patch.length) return Number.POSITIVE_INFINITY;
  let sum = 0;
  for (let i = 0; i < template.length; i += 1) {
    sum += Math.abs(template[i] - patch[i]);
  }
  return sum / template.length;
}

export function searchPatch(input: {
  frame: number[];
  frameWidth: number;
  frameHeight: number;
  template: number[];
  templateWidth: number;
  templateHeight: number;
  originX: number;
  originY: number;
  window: number;
}): { x: number; y: number; confidence: number } {
  let best = { x: input.originX, y: input.originY, confidence: -1 };
  const maxX = input.frameWidth - input.templateWidth;
  const maxY = input.frameHeight - input.templateHeight;
  for (let dy = -input.window; dy <= input.window; dy += 1) {
    for (let dx = -input.window; dx <= input.window; dx += 1) {
      const x = Math.min(maxX, Math.max(0, input.originX + dx));
      const y = Math.min(maxY, Math.max(0, input.originY + dy));
      const patch: number[] = [];
      for (let row = 0; row < input.templateHeight; row += 1) {
        for (let col = 0; col < input.templateWidth; col += 1) {
          patch.push(input.frame[(y + row) * input.frameWidth + (x + col)] ?? 0);
        }
      }
      const confidence = nccScore(input.template, patch);
      if (confidence > best.confidence) {
        best = { x, y, confidence };
      }
    }
  }
  return best;
}

export function trackingKeyframesFromPath(
  samples: TrackSample[],
  clipStartUs: number,
  confidenceThreshold = 0.45
): Array<{ property: 'posX' | 'posY'; timeUs: number; value: number }> {
  const keys: Array<{ property: 'posX' | 'posY'; timeUs: number; value: number }> = [];
  for (const sample of samples) {
    if (sample.confidence < confidenceThreshold) continue;
    const timeUs = Math.max(0, sample.timeUs - clipStartUs);
    keys.push({ property: 'posX', timeUs, value: sample.x });
    keys.push({ property: 'posY', timeUs, value: sample.y });
  }
  return keys;
}
