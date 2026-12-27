import { ClipRecord, TimelineState } from '../domain/types';
import { KeyframeRecord } from '../studio/studioService';
import { moveClip, sequenceDurationUs } from './engine';

export const KEYFRAME_DIAMOND_PROPERTIES = [
  'posX',
  'posY',
  'scaleX',
  'scaleY',
  'opacity',
  'volume',
  'maskX',
  'maskY',
  'maskW',
  'maskH',
  'maskRotation',
  'maskFeather',
] as const;

export type SnapGuide = {
  timeUs: number;
  kind: 'edge' | 'playhead' | 'beat' | 'start';
};

export function formatTrimBadge(timeUs: number): string {
  const safe = Number.isFinite(timeUs) ? Math.max(0, timeUs) : 0;
  const totalTenths = Math.round(safe / 100_000);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(minutes)}:${pad(seconds)}.${tenths}`;
}

export function collectSnapTargets(timeline: TimelineState, ignoreClipId?: string): SnapGuide[] {
  const targets: SnapGuide[] = [
    { timeUs: 0, kind: 'start' },
    { timeUs: timeline.playheadUs, kind: 'playhead' },
  ];
  for (const clip of timeline.clips) {
    if (clip.id === ignoreClipId) continue;
    targets.push({ timeUs: clip.start_us, kind: 'edge' });
    targets.push({ timeUs: clip.start_us + clip.duration_us, kind: 'edge' });
  }
  for (const marker of timeline.markers) {
    targets.push({ timeUs: marker.timeUs, kind: 'beat' });
  }
  return targets;
}

export function magneticSnap(
  timeline: TimelineState,
  timeUs: number,
  thresholdUs: number,
  ignoreClipId?: string
): { timeUs: number; guide: SnapGuide | null } {
  if (!timeline.snapping || !Number.isFinite(timeUs)) {
    return { timeUs: Number.isFinite(timeUs) ? timeUs : 0, guide: null };
  }
  let best: SnapGuide | null = null;
  let bestDelta = thresholdUs;
  for (const target of collectSnapTargets(timeline, ignoreClipId)) {
    const delta = Math.abs(target.timeUs - timeUs);
    if (delta <= bestDelta) {
      best = target;
      bestDelta = delta;
    }
  }
  return best ? { timeUs: best.timeUs, guide: best } : { timeUs, guide: null };
}

export function clipKeyframeDiamonds(clip: ClipRecord, keyframes: KeyframeRecord[]): Array<{ id: string; timeUs: number; localUs: number }> {
  const allowed = new Set<string>(KEYFRAME_DIAMOND_PROPERTIES);
  const seen = new Set<number>();
  const diamonds: Array<{ id: string; timeUs: number; localUs: number }> = [];
  for (const keyframe of keyframes) {
    if (keyframe.clip_id !== clip.id || !allowed.has(keyframe.property)) continue;
    if (seen.has(keyframe.time_us)) continue;
    seen.add(keyframe.time_us);
    diamonds.push({
      id: keyframe.id,
      timeUs: clip.start_us + keyframe.time_us,
      localUs: keyframe.time_us,
    });
  }
  return diamonds.sort((a, b) => a.localUs - b.localUs);
}

export function retimeKeyframeLocalUs(clip: ClipRecord, localUs: number, deltaUs: number): number {
  const next = localUs + deltaUs;
  return Math.max(0, Math.min(clip.duration_us, Math.round(next)));
}

export function reorderClipOnTrack(timeline: TimelineState, clipId: string, dropStartUs: number): TimelineState {
  const clip = timeline.clips.find((item) => item.id === clipId);
  if (!clip) return timeline;
  const siblings = timeline.clips
    .filter((item) => item.track_id === clip.track_id)
    .sort((a, b) => a.start_us - b.start_us);
  if (siblings.length < 2) {
    return moveClip(timeline, clipId, Math.max(0, dropStartUs));
  }
  const others = siblings.filter((item) => item.id !== clipId);
  let insertAt = others.findIndex((item) => dropStartUs < item.start_us + item.duration_us / 2);
  if (insertAt < 0) insertAt = others.length;
  const ordered = [...others];
  ordered.splice(insertAt, 0, clip);
  let cursor = Math.min(...siblings.map((item) => item.start_us));
  let next = timeline;
  for (const item of ordered) {
    next = moveClip(next, item.id, cursor);
    const moved = next.clips.find((entry) => entry.id === item.id);
    cursor = (moved?.start_us ?? cursor) + (moved?.duration_us ?? item.duration_us);
  }
  if (next.playheadUs > sequenceDurationUs(next)) {
    return { ...next, playheadUs: sequenceDurationUs(next) };
  }
  return next;
}

export function trimPreviewTimeUs(clip: ClipRecord, edge: 'in' | 'out', timeUs: number): number {
  if (edge === 'in') {
    return clip.in_us + Math.max(0, timeUs - clip.start_us) * (clip.speed || 1);
  }
  const end = clip.start_us + clip.duration_us;
  return clip.in_us + Math.max(0, Math.min(clip.duration_us, timeUs - clip.start_us)) * (clip.speed || 1) || end;
}
