import { previewAudioPayload } from '../audio/mixer';
import { parseStudioJson, videoEffectsPayload } from '../domain/studio';
import { ClipRecord, MediaAssetRecord, TimelineState, TrackRecord } from '../domain/types';
import { buildEffectShaderProgram } from '../effects/catalog';
import { recordsToStack } from '../effects/stack';
import { evaluateMotion } from '../motion/keyframeEngine';
import { applyStabilizeCrop } from '../video/stabilize';
import { evaluateMaskAt } from '../video/maskEval';
import { hasSpeedCurve, sampleSpeedCurveForExport } from '../speed/curve';
import {
  AudioSettingsRecord,
  EffectRecord,
  KeyframeRecord,
  SubtitleRecord,
  TextLayerRecord,
  TransitionRecord,
} from '../studio/studioService';
import { evaluateTransition, isTransitionKind, TransitionParams, TransitionSpec } from '../transitions/engine';
import { ExportSelection } from './capabilities';

export type ExportClipPayload = {
  id: string;
  uri: string;
  kind: string;
  timelineStartUs: number;
  durationUs: number;
  inUs: number;
  outUs: number;
  speed: number;
  volume: number;
  effectsJson: string;
  audioJson: string;
  removeAudio: boolean;
  speedCurve: Array<{ t: number; speed: number }>;
  speedSamples: Array<{ sourceUs: number; speed: number }>;
};

export type ExportTrackPayload = {
  id: string;
  kind: string;
  clips: ExportClipPayload[];
};

export type ExportOverlayPayload = {
  kind?: 'text' | 'subtitle' | 'sticker';
  text: string;
  startUs: number;
  endUs: number;
  x: number;
  y: number;
  color: string;
  fontSize: number;
  fontFamily?: string | null;
  animationIn?: string;
  animationOut?: string;
  stickerId?: string;
  scale?: number;
  rotation?: number;
  clipId?: string | null;
  keyframes?: Array<{ timeUs: number; x: number; y: number }>;
};

export type Media3ExportRequest = {
  outputPath: string;
  width: number;
  height: number;
  fps: number;
  videoMime: string;
  audioMime: string;
  videoBitrate: number;
  audioBitrate: number;
  container: string;
  videoClips: ExportClipPayload[];
  audioClips: ExportClipPayload[];
  videoTracks: ExportTrackPayload[];
  audioTracks: ExportTrackPayload[];
  overlays: ExportOverlayPayload[];
  drawingJson?: string;
  transitions: Array<{
    fromClipId: string;
    toClipId: string;
    kind: string;
    durationUs: number;
    cutUs: number;
  }>;
  restartPolicy: 'restart-from-beginning';
  keyframeSampling: 'per-frame';
  colorProfile: 'sdr' | 'hdr10';
  opticalFlow?: boolean;
  watermark?: { kind: 'none' } | { kind: 'image'; uri: string; x: number; y: number; scale: number; opacity: number } | { kind: 'text'; text: string; x: number; y: number; opacity: number };
  mode?: 'video' | 'gif';
  gifColors?: 128 | 256;
  gifDither?: boolean;
};

export function buildMedia3ExportRequest(input: {
  timeline: TimelineState;
  mediaById: Map<string, MediaAssetRecord>;
  effects: EffectRecord[];
  audioSettings: AudioSettingsRecord[];
  textLayers: TextLayerRecord[];
  subtitles: SubtitleRecord[];
  keyframes?: KeyframeRecord[];
  transitions?: TransitionRecord[];
  drawingJson?: string;
  selection: ExportSelection & { videoBitrate: number; audioBitrate: number };
  outputPath: string;
  colorProfile?: 'sdr' | 'hdr10';
  opticalFlow?: boolean;
  watermark?: Media3ExportRequest['watermark'];
  mode?: 'video' | 'gif';
  gifColors?: 128 | 256;
  gifDither?: boolean;
}): Media3ExportRequest {
  const videoTracks = input.timeline.tracks.filter(
    (track) => (track.kind === 'video' || track.kind === 'image' || track.kind === 'overlay') && track.hidden === 0
  );
  const audioTracks = input.timeline.tracks.filter((track) => track.kind === 'audio' && track.muted === 0);
  const videoTrackPayloads = videoTracks.map((track) => ({
    id: track.id,
    kind: track.kind,
    clips: clipsForTrack(input, track),
  }));
  const audioTrackPayloads = audioTracks.map((track) => ({
    id: track.id,
    kind: track.kind,
    clips: clipsForTrack(input, track),
  }));
  return {
    outputPath: input.outputPath,
    width: input.selection.width,
    height: input.selection.height,
    fps: input.selection.fps,
    videoMime: input.selection.videoCodec,
    audioMime: 'audio/mp4a-latm',
    videoBitrate: input.selection.videoBitrate,
    audioBitrate: input.selection.audioBitrate,
    container: input.selection.container,
    drawingJson: input.drawingJson,
    videoClips: videoTrackPayloads.flatMap((track) => track.clips),
    audioClips: audioTrackPayloads.flatMap((track) => track.clips),
    videoTracks: videoTrackPayloads,
    audioTracks: audioTrackPayloads,
    overlays: [
      ...input.textLayers.map((layer) => {
        const host = layer.clip_id ? input.timeline.clips.find((clip) => clip.id === layer.clip_id) : null;
        return {
          kind: 'text' as const,
          text: layer.content,
          startUs: host?.start_us ?? 0,
          endUs: host ? host.start_us + host.duration_us : Number.MAX_SAFE_INTEGER,
          x: layer.x,
          y: layer.y,
          color: layer.color,
          fontSize: layer.font_size,
          scale: layer.scale,
          fontFamily: layer.font_family,
          animationIn: layer.animation_in,
          animationOut: layer.animation_out,
          clipId: layer.clip_id,
          keyframes: overlayKeyframes(host, input.keyframes ?? [], layer.x, layer.y),
        };
      }),
      ...input.subtitles.map((cue) => ({
        kind: 'subtitle' as const,
        text: cue.content,
        startUs: cue.start_us,
        endUs: cue.end_us,
        x: 0.5,
        y: 0.9,
        color: '#FFFFFF',
        fontSize: 28,
      })),
      ...stickerOverlays(input.timeline, input.keyframes ?? []),
    ],
    transitions: (input.transitions ?? [])
      .map((row) => toTransitionSpec(row, input.timeline))
      .filter((spec): spec is TransitionSpec => spec !== null)
      .map((spec) => ({
        fromClipId: spec.fromClipId,
        toClipId: spec.toClipId,
        kind: spec.kind,
        durationUs: spec.durationUs,
        cutUs: spec.cutUs,
      })),
    restartPolicy: 'restart-from-beginning',
    keyframeSampling: 'per-frame',
    colorProfile: input.colorProfile ?? input.selection.colorProfile ?? 'sdr',
    opticalFlow: Boolean(input.opticalFlow),
    watermark: input.watermark ?? { kind: 'none' },
    mode: input.mode ?? 'video',
    gifColors: input.gifColors ?? 256,
    gifDither: input.gifDither ?? true,
  };
}

function clipsForTrack(
  input: {
    timeline: TimelineState;
    mediaById: Map<string, MediaAssetRecord>;
    effects: EffectRecord[];
    audioSettings: AudioSettingsRecord[];
    keyframes?: KeyframeRecord[];
    transitions?: TransitionRecord[];
  },
  track: TrackRecord
): ExportClipPayload[] {
  return input.timeline.clips
    .filter((clip) => clip.track_id === track.id)
    .sort((a, b) => a.start_us - b.start_us)
    .map((clip) => toClipPayload(clip, track, input));
}

function toClipPayload(
  clip: ClipRecord,
  track: TrackRecord,
  input: {
    timeline: TimelineState;
    mediaById: Map<string, MediaAssetRecord>;
    effects: EffectRecord[];
    audioSettings: AudioSettingsRecord[];
    keyframes?: KeyframeRecord[];
    transitions?: TransitionRecord[];
  }
): ExportClipPayload {
  const asset = clip.media_asset_id ? input.mediaById.get(clip.media_asset_id) : undefined;
  const studio = parseStudioJson(clip.studio_json);
  const localUs = 0;
  const clipKeyframes = (input.keyframes ?? []).filter((keyframe) => keyframe.clip_id === clip.id);
  const motion = evaluateMotion(clipKeyframes, localUs, {
    posX: studio.posX,
    posY: studio.posY,
    scaleX: studio.scaleX,
    scaleY: studio.scaleY,
    rotation: studio.rotation + studio.fineAngle,
    opacity: clip.opacity,
    volume: clip.volume,
    speed: clip.speed,
  });
  const stack = recordsToStack(
    input.effects.filter((effect) => effect.clip_id === clip.id && effect.kind !== 'studio' && effect.kind !== 'chroma')
  );
  const transition = (input.transitions ?? [])
    .map((row) => toTransitionSpec(row, input.timeline))
    .filter((spec): spec is TransitionSpec => spec !== null)
    .map((spec) => ({ spec, evaluation: evaluateTransition(spec, clip.start_us) }))
    .find((item) => item.evaluation.active && (item.spec.fromClipId === clip.id || item.spec.toClipId === clip.id));
  const liveStudio = {
    ...studio,
    posX: motion.posX,
    posY: motion.posY,
    scaleX: motion.scaleX,
    scaleY: motion.scaleY,
    rotation: motion.rotation,
    fineAngle: 0,
    crop: applyStabilizeCrop(studio.crop, studio.stabilize),
    mask: evaluateMaskAt(studio.mask, clipKeyframes, localUs),
  };
  const settings = input.audioSettings.find((row) => row.clip_id === clip.id);
  const audioJson = settings
    ? previewAudioPayload(settings, motion.volume, clip.duration_us)
    : JSON.stringify({
        gainDb: 0,
        volume: motion.volume,
        pan: 0,
        mono: false,
        eq: [0, 0, 0, 0, 0],
        thresholdDb: -18,
        ratio: 3,
        ceilingDb: -1,
        gateDb: -48,
        fadeInUs: 0,
        fadeOutUs: 0,
        durationUs: clip.duration_us,
      });
  const parsedAudio = JSON.parse(audioJson) as Record<string, unknown>;
  parsedAudio.pitch = settings?.pitch ?? 0;
  parsedAudio.speed = clip.speed;
  return {
    id: clip.id,
    uri: asset?.uri ?? '',
    kind: asset?.kind ?? (track.kind === 'image' ? 'image' : 'video'),
    timelineStartUs: clip.start_us,
    durationUs: clip.duration_us,
    inUs: clip.in_us,
    outUs: clip.out_us,
    speed: clip.speed,
    volume: motion.volume,
    effectsJson: videoEffectsPayload(liveStudio, motion.opacity, {
      effects: buildEffectShaderProgram(stack, 0),
      transition: transition
        ? { ...transition.evaluation, kind: transition.spec.kind, params: transition.spec.params }
        : null,
      speed: hasSpeedCurve(studio.speedCurve)
        ? Math.min(...(studio.speedCurve ?? []).map((point) => point.speed), clip.speed)
        : clip.speed,
      positionKeyframes: overlayKeyframes(clip, input.keyframes ?? [], liveStudio.posX, liveStudio.posY).map((key) => ({
        timeUs: key.timeUs - clip.start_us,
        x: key.x,
        y: key.y,
      })),
    }),
    audioJson: JSON.stringify(parsedAudio),
    removeAudio: track.muted === 1 || settings?.muted === 1 || clip.volume <= 0 || studio.audioDetached,
    speedCurve: studio.speedCurve ?? [],
    speedSamples: hasSpeedCurve(studio.speedCurve)
      ? sampleSpeedCurveForExport(Math.max(1, clip.out_us - clip.in_us), clip.duration_us, studio.speedCurve ?? [])
      : [],
  };
}

function stickerOverlays(
  timeline: TimelineState,
  keyframes: KeyframeRecord[] = []
): ExportOverlayPayload[] {
  return timeline.clips.flatMap((clip) => {
    const track = timeline.tracks.find((item) => item.id === clip.track_id);
    if (!track || track.hidden === 1) return [];
    const sticker = parseStudioJson(clip.studio_json).sticker;
    if (!sticker) return [];
    return [
      {
        kind: 'sticker' as const,
        text: '',
        stickerId: sticker.id,
        startUs: clip.start_us,
        endUs: clip.start_us + clip.duration_us,
        x: sticker.x,
        y: sticker.y,
        color: '#FFFFFF',
        fontSize: 48,
        scale: sticker.scale,
        rotation: sticker.rotation,
        clipId: clip.id,
        keyframes: overlayKeyframes(clip, keyframes, sticker.x, sticker.y),
      },
    ];
  });
}

function overlayKeyframes(
  clip: ClipRecord | null | undefined,
  keyframes: KeyframeRecord[],
  fallbackX: number,
  fallbackY: number
): Array<{ timeUs: number; x: number; y: number }> {
  if (!clip) return [];
  const clipKeys = keyframes.filter((keyframe) => keyframe.clip_id === clip.id);
  const times = Array.from(new Set(clipKeys.map((keyframe) => keyframe.time_us))).sort((a, b) => a - b);
  if (times.length === 0) return [];
  return times.map((timeUs) => ({
    timeUs: clip.start_us + timeUs,
    x: evaluateMotion(clipKeys, timeUs, { posX: fallbackX, posY: fallbackY }).posX,
    y: evaluateMotion(clipKeys, timeUs, { posX: fallbackX, posY: fallbackY }).posY,
  }));
}

function toTransitionSpec(row: TransitionRecord, timeline: TimelineState): TransitionSpec | null {
  if (!row.from_clip_id || !row.to_clip_id || !isTransitionKind(row.kind)) {
    return null;
  }
  const fromClip = timeline.clips.find((clip) => clip.id === row.from_clip_id);
  if (!fromClip) {
    return null;
  }
  const params = JSON.parse(row.params_json || '{}') as TransitionParams;
  return {
    id: row.id,
    kind: row.kind,
    durationUs: row.duration_us,
    fromClipId: row.from_clip_id,
    toClipId: row.to_clip_id,
    cutUs: fromClip.start_us + fromClip.duration_us,
    params,
  };
}
