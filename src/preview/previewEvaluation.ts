import { buildCurveLut } from '../color/curves';
import { ColorManagementState, DEFAULT_COLOR_MANAGEMENT } from '../color/management';
import { parseStudioJson, videoEffectsPayload } from '../domain/studio';
import { ClipRecord, TimelineState } from '../domain/types';
import { buildEffectShaderProgram } from '../effects/catalog';
import { recordsToStack } from '../effects/stack';
import { evaluateMotion } from '../motion/keyframeEngine';
import { applyStabilizeCrop } from '../video/stabilize';
import { evaluateMaskAt } from '../video/maskEval';
import { hasSpeedCurve, interpolateSpeedCurve } from '../speed/curve';
import { EffectRecord, KeyframeRecord, TransitionRecord } from '../studio/studioService';
import { evaluateTransition, isTransitionKind, TransitionParams, TransitionSpec } from '../transitions/engine';

export function clipRelativeTimeUs(clip: ClipRecord, playheadUs: number): number {
  return Math.max(0, playheadUs - clip.start_us);
}

export function evaluateClipPreview(input: {
  clip: ClipRecord;
  timeline: TimelineState;
  keyframes: KeyframeRecord[];
  effects: EffectRecord[];
  transitions: TransitionRecord[];
  colorManagement?: ColorManagementState;
}): {
  opacity: number;
  volume: number;
  speed: number;
  posX: number;
  posY: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  videoEffectsJson: string;
} {
  const studio = parseStudioJson(input.clip.studio_json);
  const localUs = clipRelativeTimeUs(input.clip, input.timeline.playheadUs);
  const motion = evaluateMotion(input.keyframes, localUs, {
    posX: studio.posX,
    posY: studio.posY,
    scaleX: studio.scaleX,
    scaleY: studio.scaleY,
    rotation: studio.rotation + studio.fineAngle,
    opacity: input.clip.opacity,
    volume: input.clip.volume,
    speed: input.clip.speed,
  });
  const stack = recordsToStack(input.effects.filter((effect) => effect.kind !== 'studio' && effect.kind !== 'chroma'));
  const evaluatedStack = stack.map((effect) => {
    const intensityKeys = input.keyframes.filter((keyframe) => keyframe.effect_id === effect.id && keyframe.property === 'intensity');
    if (intensityKeys.length === 0) return effect;
    const intensity = evaluateMotion(intensityKeys, localUs, { intensity: effect.intensity }).intensity;
    return { ...effect, intensity };
  });
  const transition = input.transitions
    .map((row) => toTransitionSpec(row, input.timeline))
    .filter((spec): spec is TransitionSpec => spec !== null)
    .map((spec) => ({ spec, evaluation: evaluateTransition(spec, input.timeline.playheadUs) }))
    .find((item) => item.evaluation.active);
  const liveStudio = {
    ...studio,
    posX: motion.posX,
    posY: motion.posY,
    scaleX: motion.scaleX,
    scaleY: motion.scaleY,
    rotation: motion.rotation,
    fineAngle: 0,
    crop: applyStabilizeCrop(studio.crop, studio.stabilize),
    mask: evaluateMaskAt(studio.mask, input.keyframes, localUs),
  };
  const curveSpeed = hasSpeedCurve(studio.speedCurve)
    ? interpolateSpeedCurve(studio.speedCurve ?? [], localUs / Math.max(1, input.clip.duration_us))
    : motion.speed;
  return {
    opacity: motion.opacity,
    volume: motion.volume,
    speed: curveSpeed,
    posX: motion.posX,
    posY: motion.posY,
    scaleX: motion.scaleX,
    scaleY: motion.scaleY,
    rotation: motion.rotation,
    videoEffectsJson: videoEffectsPayload(liveStudio, motion.opacity, {
      effects: buildEffectShaderProgram(evaluatedStack, localUs),
      transition: transition
        ? { ...transition.evaluation, kind: transition.spec.kind, params: transition.spec.params }
        : null,
      colorManagement: input.colorManagement ?? DEFAULT_COLOR_MANAGEMENT,
      curveLut: Array.from(buildCurveLut(studio.curves)),
      speed: curveSpeed,
    }),
  };
}

export function toTransitionSpec(row: TransitionRecord, timeline: TimelineState): TransitionSpec | null {
  if (!row.from_clip_id || !row.to_clip_id || !isTransitionKind(row.kind)) {
    return null;
  }
  const from = timeline.clips.find((clip) => clip.id === row.from_clip_id);
  const to = timeline.clips.find((clip) => clip.id === row.to_clip_id);
  if (!from || !to) {
    return null;
  }
  return {
    id: row.id,
    kind: row.kind,
    durationUs: row.duration_us,
    fromClipId: row.from_clip_id,
    toClipId: row.to_clip_id,
    cutUs: to.start_us,
    params: JSON.parse(row.params_json || '{}') as TransitionParams,
  };
}
