import { KeyframeRecord } from '../studio/studioService';
import { BezierHandles, InterpolationMode, interpolateProgress } from './interpolation';

export const MOTION_PROPERTIES = [
  'posX',
  'posY',
  'scaleX',
  'scaleY',
  'rotation',
  'opacity',
  'volume',
  'speed',
] as const;

export type MotionProperty = (typeof MOTION_PROPERTIES)[number] | string;

export type ParsedKeyframe = {
  id: string;
  property: string;
  timeUs: number;
  value: number;
  interpolation: InterpolationMode;
  handles?: BezierHandles;
  clipId: string | null;
  effectId: string | null;
};

export type MotionSample = Record<string, number>;

export function parseKeyframeValue(raw: string): { value: number; handles?: BezierHandles } {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed === 'number') {
      return { value: parsed };
    }
    if (parsed && typeof parsed === 'object' && 'value' in parsed) {
      const record = parsed as { value: number; x1?: number; y1?: number; x2?: number; y2?: number };
      const handles =
        record.x1 !== undefined && record.y1 !== undefined && record.x2 !== undefined && record.y2 !== undefined
          ? { x1: record.x1, y1: record.y1, x2: record.x2, y2: record.y2 }
          : undefined;
      return { value: Number(record.value), handles };
    }
  } catch {
    const numeric = Number(raw);
    if (Number.isFinite(numeric)) {
      return { value: numeric };
    }
  }
  throw new Error(`Invalid keyframe value ${raw}`);
}

export function parseKeyframe(record: KeyframeRecord): ParsedKeyframe {
  const parsed = parseKeyframeValue(record.value_json);
  const interpolation = (record.interpolation || 'linear') as InterpolationMode;
  let handles = parsed.handles;
  if (!handles && record.curve_json) {
    try {
      const curve = JSON.parse(record.curve_json) as Partial<BezierHandles>;
      if (curve.x1 !== undefined && curve.y1 !== undefined && curve.x2 !== undefined && curve.y2 !== undefined) {
        handles = { x1: curve.x1, y1: curve.y1, x2: curve.x2, y2: curve.y2 };
      }
    } catch {
      handles = parsed.handles;
    }
  }
  return {
    id: record.id,
    property: record.property,
    timeUs: record.time_us,
    value: parsed.value,
    interpolation,
    handles,
    clipId: record.clip_id,
    effectId: record.effect_id,
  };
}

export function evaluateProperty(keyframes: KeyframeRecord[], property: string, timeUs: number, fallback: number): number {
  const points = keyframes
    .filter((keyframe) => keyframe.property === property)
    .map(parseKeyframe)
    .sort((a, b) => a.timeUs - b.timeUs);
  if (points.length === 0) {
    return fallback;
  }
  if (timeUs <= points[0].timeUs) {
    return points[0].value;
  }
  const last = points[points.length - 1];
  if (timeUs >= last.timeUs) {
    return last.value;
  }
  for (let index = 0; index < points.length - 1; index += 1) {
    const left = points[index];
    const right = points[index + 1];
    if (timeUs >= left.timeUs && timeUs <= right.timeUs) {
      const span = Math.max(1, right.timeUs - left.timeUs);
      const linear = (timeUs - left.timeUs) / span;
      const eased = interpolateProgress(right.interpolation === 'linear' ? left.interpolation : right.interpolation, linear, right.handles ?? left.handles);
      return left.value + (right.value - left.value) * eased;
    }
  }
  return fallback;
}

export function evaluateMotion(
  keyframes: KeyframeRecord[],
  timeUs: number,
  fallbacks: MotionSample
): MotionSample {
  const properties = new Set([...Object.keys(fallbacks), ...keyframes.map((keyframe) => keyframe.property)]);
  const sample: MotionSample = {};
  for (const property of properties) {
    sample[property] = evaluateProperty(keyframes, property, timeUs, fallbacks[property] ?? 0);
  }
  return sample;
}

export function copyKeyframes(keyframes: KeyframeRecord[], clipId: string): Array<Omit<KeyframeRecord, 'id'>> {
  return keyframes.map((keyframe) => ({
    project_id: keyframe.project_id,
    clip_id: clipId,
    effect_id: keyframe.effect_id,
    property: keyframe.property,
    time_us: keyframe.time_us,
    value_json: keyframe.value_json,
    interpolation: keyframe.interpolation,
  }));
}

export function moveKeyframeTime(keyframe: KeyframeRecord, timeUs: number): KeyframeRecord {
  return { ...keyframe, time_us: Math.max(0, Math.round(timeUs)) };
}

export function editKeyframeValue(keyframe: KeyframeRecord, value: number, handles?: BezierHandles): KeyframeRecord {
  return {
    ...keyframe,
    value_json: handles ? JSON.stringify({ value, ...handles }) : JSON.stringify(value),
  };
}
