export type SpeedCurvePoint = {
  t: number;
  speed: number;
};

export type SpeedCurvePresetId = 'montase' | 'hero' | 'bullet' | 'jump-cut' | 'flash-in' | 'flash-out';

export type SpeedCurveSample = {
  sourceUs: number;
  speed: number;
};

export const SPEED_CURVE_PRESETS: Array<{ id: SpeedCurvePresetId; name: string; points: SpeedCurvePoint[] }> = [
  {
    id: 'montase',
    name: 'Montase',
    points: [
      { t: 0, speed: 1 },
      { t: 0.25, speed: 2.4 },
      { t: 0.5, speed: 0.7 },
      { t: 0.75, speed: 2.2 },
      { t: 1, speed: 1 },
    ],
  },
  {
    id: 'hero',
    name: 'Hero',
    points: [
      { t: 0, speed: 1.6 },
      { t: 0.35, speed: 0.45 },
      { t: 0.7, speed: 0.55 },
      { t: 1, speed: 1.2 },
    ],
  },
  {
    id: 'bullet',
    name: 'Bullet',
    points: [
      { t: 0, speed: 2.8 },
      { t: 0.4, speed: 0.3 },
      { t: 0.62, speed: 0.28 },
      { t: 1, speed: 2.4 },
    ],
  },
  {
    id: 'jump-cut',
    name: 'Jump Cut',
    points: [
      { t: 0, speed: 1 },
      { t: 0.2, speed: 3.2 },
      { t: 0.28, speed: 1 },
      { t: 0.55, speed: 3.4 },
      { t: 0.64, speed: 1 },
      { t: 1, speed: 1.2 },
    ],
  },
  {
    id: 'flash-in',
    name: 'Flash In',
    points: [
      { t: 0, speed: 3.6 },
      { t: 0.18, speed: 1.4 },
      { t: 1, speed: 1 },
    ],
  },
  {
    id: 'flash-out',
    name: 'Flash Out',
    points: [
      { t: 0, speed: 1 },
      { t: 0.78, speed: 1.3 },
      { t: 1, speed: 3.8 },
    ],
  },
];

export function clampCurveSpeed(speed: number): number {
  return Math.min(4, Math.max(0.25, speed));
}

export function normalizeSpeedCurve(points: SpeedCurvePoint[] | null | undefined): SpeedCurvePoint[] {
  const cleaned = (points ?? [])
    .map((point) => ({ t: Math.min(1, Math.max(0, point.t)), speed: clampCurveSpeed(point.speed) }))
    .sort((a, b) => a.t - b.t);
  if (cleaned.length === 0) {
    return [
      { t: 0, speed: 1 },
      { t: 1, speed: 1 },
    ];
  }
  if (cleaned[0].t > 0) cleaned.unshift({ t: 0, speed: cleaned[0].speed });
  if (cleaned[cleaned.length - 1].t < 1) cleaned.push({ t: 1, speed: cleaned[cleaned.length - 1].speed });
  return cleaned;
}

export function interpolateSpeedCurve(points: SpeedCurvePoint[], t: number): number {
  const curve = normalizeSpeedCurve(points);
  const time = Math.min(1, Math.max(0, t));
  for (let index = 0; index < curve.length - 1; index += 1) {
    const left = curve[index];
    const right = curve[index + 1];
    if (time >= left.t && time <= right.t) {
      const span = Math.max(0.0001, right.t - left.t);
      const mix = (time - left.t) / span;
      return clampCurveSpeed(left.speed + (right.speed - left.speed) * mix);
    }
  }
  return curve[curve.length - 1].speed;
}

export function meanCurveSpeed(points: SpeedCurvePoint[], samples = 48): number {
  let sum = 0;
  for (let index = 0; index < samples; index += 1) {
    sum += interpolateSpeedCurve(points, (index + 0.5) / samples);
  }
  return Math.max(0.25, sum / samples);
}

export function speedCurveDurationUs(sourceDurationUs: number, points: SpeedCurvePoint[], samples = 48): number {
  return Math.max(1, Math.round(Math.max(1, sourceDurationUs) / meanCurveSpeed(points, samples)));
}

export function sourceOffsetUs(
  localTimelineUs: number,
  timelineDurationUs: number,
  points: SpeedCurvePoint[],
  samples = 48
): number {
  const duration = Math.max(1, timelineDurationUs);
  const tEnd = Math.min(1, Math.max(0, localTimelineUs / duration));
  if (tEnd <= 0) return 0;
  const steps = Math.max(1, Math.round(samples * tEnd));
  const dt = (tEnd / steps) * duration;
  let source = 0;
  for (let index = 0; index < steps; index += 1) {
    const t = ((index + 0.5) / steps) * tEnd;
    source += interpolateSpeedCurve(points, t) * dt;
  }
  return source;
}

export function timelineOffsetUs(
  sourceOffset: number,
  sourceDurationUs: number,
  timelineDurationUs: number,
  points: SpeedCurvePoint[]
): number {
  const target = Math.max(0, sourceOffset);
  let low = 0;
  let high = Math.max(1, timelineDurationUs);
  for (let step = 0; step < 24; step += 1) {
    const mid = (low + high) / 2;
    if (sourceOffsetUs(mid, timelineDurationUs, points) < target) {
      low = mid;
    } else {
      high = mid;
    }
  }
  const resolved = (low + high) / 2;
  if (sourceDurationUs <= 0) return 0;
  return Math.min(timelineDurationUs, Math.max(0, resolved));
}

export function sampleSpeedCurveForExport(
  sourceDurationUs: number,
  timelineDurationUs: number,
  points: SpeedCurvePoint[],
  count = 32
): SpeedCurveSample[] {
  const samples: SpeedCurveSample[] = [];
  const last = Math.max(1, count - 1);
  for (let index = 0; index <= last; index += 1) {
    const t = index / last;
    samples.push({
      sourceUs: Math.round(sourceOffsetUs(t * timelineDurationUs, timelineDurationUs, points)),
      speed: interpolateSpeedCurve(points, t),
    });
  }
  if (samples[samples.length - 1].sourceUs < sourceDurationUs) {
    samples[samples.length - 1].sourceUs = Math.round(sourceDurationUs);
  }
  return samples;
}

export function presetById(id: SpeedCurvePresetId): SpeedCurvePoint[] {
  return normalizeSpeedCurve(SPEED_CURVE_PRESETS.find((preset) => preset.id === id)?.points ?? []);
}

export function hasSpeedCurve(points: SpeedCurvePoint[] | null | undefined): boolean {
  return Array.isArray(points) && points.length >= 2;
}
