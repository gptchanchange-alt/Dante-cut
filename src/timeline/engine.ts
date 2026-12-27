import { createId, nowIso } from '../domain/ids';
import { parseStudioJson } from '../domain/studio';
import { framesToUs, snapUsToFrame, usToFrames } from '../domain/time';
import {
  ClipRecord,
  ClipboardPayload,
  TimelineState,
  TrackKind,
  TrackRecord,
} from '../domain/types';
import { hasSpeedCurve, sourceOffsetUs, speedCurveDurationUs, timelineOffsetUs } from '../speed/curve';

const SNAP_FRAMES = 4;

export function createEmptyTimeline(input: {
  projectId: string;
  sequenceId: string;
  fpsNum: number;
  fpsDen: number;
  tracks: TrackRecord[];
}): TimelineState {
  return {
    projectId: input.projectId,
    sequenceId: input.sequenceId,
    fpsNum: input.fpsNum,
    fpsDen: input.fpsDen,
    tracks: [...input.tracks].sort((a, b) => a.sort_index - b.sort_index),
    clips: [],
    markers: [],
    playheadUs: 0,
    selectedClipIds: [],
    snapping: true,
    magnetic: false,
    zoom: 80,
  };
}

export function cloneTimeline(state: TimelineState): TimelineState {
  return {
    ...state,
    tracks: state.tracks.map((track) => ({ ...track })),
    clips: state.clips.map((clip) => ({ ...clip })),
    markers: state.markers.map((marker) => ({ ...marker })),
    selectedClipIds: [...state.selectedClipIds],
  };
}

export function sequenceDurationUs(state: TimelineState): number {
  return state.clips.reduce((max, clip) => {
    const end = clip.start_us + clip.duration_us;
    return Number.isFinite(end) ? Math.max(max, end) : max;
  }, 0);
}

export function sanitizePlayheadUs(timeUs: number, fallbackUs: number, durationUs: number): number {
  const duration = Number.isFinite(durationUs) && durationUs > 0 ? durationUs : 0;
  const fallback = Number.isFinite(fallbackUs) ? Math.min(duration, Math.max(0, fallbackUs)) : 0;
  if (!Number.isFinite(timeUs)) {
    return fallback;
  }
  return Math.min(duration, Math.max(0, timeUs));
}

export function clipContainsPlayhead(
  clip: Pick<ClipRecord, 'start_us' | 'duration_us'>,
  playheadUs: number,
  sequenceDuration: number
): boolean {
  if (!Number.isFinite(playheadUs) || !Number.isFinite(clip.start_us) || !Number.isFinite(clip.duration_us)) {
    return false;
  }
  const endUs = clip.start_us + clip.duration_us;
  if (playheadUs >= clip.start_us && playheadUs < endUs) {
    return true;
  }
  return (
    Number.isFinite(sequenceDuration) &&
    sequenceDuration > 0 &&
    playheadUs >= sequenceDuration &&
    endUs >= sequenceDuration &&
    playheadUs >= clip.start_us
  );
}

export function selectClips(state: TimelineState, clipIds: string[]): TimelineState {
  const next = cloneTimeline(state);
  next.selectedClipIds = clipIds.filter((id) => next.clips.some((clip) => clip.id === id));
  return next;
}

export function snapTimeUs(state: TimelineState, timeUs: number): number {
  let time = snapUsToFrame(timeUs, rateOf(state));
  if (!state.snapping) {
    return time;
  }
  const threshold = framesToUs(SNAP_FRAMES, rateOf(state));
  const points = [0, ...state.markers.map((marker) => marker.timeUs)];
  for (const clip of state.clips) {
    points.push(clip.start_us, clip.start_us + clip.duration_us);
  }
  for (const point of points) {
    if (Math.abs(point - time) <= threshold) {
      time = point;
    }
  }
  return snapUsToFrame(time, rateOf(state));
}

export function setPlayhead(state: TimelineState, timeUs: number, snapToMarkers = false): TimelineState {
  const next = cloneTimeline(state);
  const duration = sequenceDurationUs(state);
  const requested = sanitizePlayheadUs(timeUs, state.playheadUs, duration);
  const snapped = snapToMarkers ? snapTimeUs(state, requested) : snapUsToFrame(requested, rateOf(state));
  next.playheadUs = sanitizePlayheadUs(snapped, state.playheadUs, duration);
  return next;
}

export function setZoom(state: TimelineState, zoom: number): TimelineState {
  const next = cloneTimeline(state);
  next.zoom = Math.min(400, Math.max(20, zoom));
  return next;
}

export function setSnapping(state: TimelineState, snapping: boolean): TimelineState {
  const next = cloneTimeline(state);
  next.snapping = snapping;
  return next;
}

export function setMagnetic(state: TimelineState, magnetic: boolean): TimelineState {
  const next = cloneTimeline(state);
  next.magnetic = magnetic;
  if (magnetic) {
    closeGaps(next);
  }
  return next;
}

export function addMarker(state: TimelineState, timeUs: number, label: string): TimelineState {
  const next = cloneTimeline(state);
  next.markers.push({
    id: createId('mrk'),
    timeUs: snapUsToFrame(timeUs, rateOf(state)),
    label,
  });
  next.markers.sort((a, b) => a.timeUs - b.timeUs);
  return next;
}

export function addClip(
  state: TimelineState,
  input: {
    trackId: string;
    name: string;
    mediaAssetId?: string | null;
    startUs: number;
    durationUs: number;
    inUs?: number;
  }
): TimelineState {
  const track = requireTrack(state, input.trackId);
  assertUnlocked(track);
  const next = cloneTimeline(state);
  const start = resolveStart(next, input.trackId, input.startUs, input.durationUs);
  const requestedDuration = Number.isFinite(input.durationUs) && input.durationUs > 0 ? input.durationUs : framesToUs(1, rateOf(state));
  const duration = snapUsToFrame(Math.max(framesToUs(1, rateOf(state)), requestedDuration), rateOf(state));
  const timestamp = nowIso();
  const clip: ClipRecord = {
    id: createId('clp'),
    track_id: input.trackId,
    media_asset_id: input.mediaAssetId ?? null,
    name: input.name,
    start_us: start,
    duration_us: duration,
    in_us: input.inUs ?? 0,
    out_us: (input.inUs ?? 0) + duration,
    group_id: null,
    speed: 1,
    opacity: 1,
    volume: 1,
    studio_json: '{}',
    created_at: timestamp,
    updated_at: timestamp,
  };
  next.clips.push(clip);
  next.selectedClipIds = [clip.id];
  if (next.magnetic) {
    closeGaps(next);
  }
  return next;
}

export function moveClip(
  state: TimelineState,
  clipId: string,
  startUs: number,
  trackId?: string
): TimelineState {
  const clip = requireClip(state, clipId);
  const sourceTrack = requireTrack(state, clip.track_id);
  assertUnlocked(sourceTrack);
  const targetTrackId = trackId ?? clip.track_id;
  const targetTrack = requireTrack(state, targetTrackId);
  assertUnlocked(targetTrack);
  if (targetTrack.kind !== sourceTrack.kind && !compatibleKinds(sourceTrack.kind, targetTrack.kind)) {
    throw new Error(`Cannot move a ${sourceTrack.kind} clip onto a ${targetTrack.kind} track`);
  }

  const next = cloneTimeline(state);
  const movingIds = groupedIds(next, clip);
  const delta = snapUsToFrame(startUs, rateOf(state)) - clip.start_us;
  for (const id of movingIds) {
    const item = requireClip(next, id);
    item.track_id = id === clipId ? targetTrackId : item.track_id;
    item.start_us = Math.max(0, resolveStart(next, item.track_id, item.start_us + delta, item.duration_us, id));
    item.updated_at = nowIso();
  }
  if (next.magnetic) {
    closeGaps(next);
  }
  return next;
}

export function trimClip(
  state: TimelineState,
  clipId: string,
  edge: 'in' | 'out',
  timeUs: number
): TimelineState {
  const clip = requireClip(state, clipId);
  assertUnlocked(requireTrack(state, clip.track_id));
  const next = cloneTimeline(state);
  const target = requireClip(next, clipId);
  const snapped = snapTimeUs(state, timeUs);
  const minDuration = framesToUs(1, rateOf(state));

  if (edge === 'in') {
    const maxStart = target.start_us + target.duration_us - minDuration;
    const newStart = Math.min(maxStart, Math.max(0, snapped));
    const delta = newStart - target.start_us;
    target.start_us = newStart;
    target.in_us += delta;
    target.duration_us -= delta;
  } else {
    const minEnd = target.start_us + minDuration;
    const newEnd = Math.max(minEnd, snapped);
    target.duration_us = newEnd - target.start_us;
  }
  target.out_us = target.in_us + target.duration_us;
  target.updated_at = nowIso();
  if (next.magnetic) {
    closeGaps(next);
  }
  return next;
}

export function splitClip(state: TimelineState, clipId: string, timeUs: number): TimelineState {
  const clip = requireClip(state, clipId);
  assertUnlocked(requireTrack(state, clip.track_id));
  const clipEnd = clip.start_us + clip.duration_us;
  const requested = Number.isFinite(timeUs) ? timeUs : state.playheadUs;
  const inside = Number.isFinite(requested) && requested > clip.start_us && requested < clipEnd;
  const splitAt = snapTimeUs(state, inside ? requested : clip.start_us + clip.duration_us / 2);
  if (splitAt <= clip.start_us || splitAt >= clipEnd) {
    throw new Error('Split point must be inside the clip');
  }
  const next = cloneTimeline(state);
  const left = requireClip(next, clipId);
  const leftDuration = splitAt - left.start_us;
  const rightDuration = left.duration_us - leftDuration;
  const timestamp = nowIso();
  const right: ClipRecord = {
    ...left,
    id: createId('clp'),
    start_us: splitAt,
    duration_us: rightDuration,
    in_us: left.in_us + leftDuration,
    out_us: left.in_us + leftDuration + rightDuration,
    created_at: timestamp,
    updated_at: timestamp,
  };
  left.duration_us = leftDuration;
  left.out_us = left.in_us + leftDuration;
  left.updated_at = timestamp;
  next.clips.push(right);
  next.selectedClipIds = [right.id];
  return next;
}

export function deleteClips(state: TimelineState, clipIds: string[], ripple = false): TimelineState {
  const next = cloneTimeline(state);
  const ids = new Set(clipIds.flatMap((id) => groupedIds(next, requireClip(next, id))));
  for (const id of ids) {
    assertUnlocked(requireTrack(next, requireClip(next, id).track_id));
  }
  const removed = next.clips.filter((clip) => ids.has(clip.id));
  next.clips = next.clips.filter((clip) => !ids.has(clip.id));
  next.selectedClipIds = next.selectedClipIds.filter((id) => !ids.has(id));
  if (ripple || next.magnetic) {
    for (const clip of removed) {
      rippleTrack(next, clip.track_id, clip.start_us, clip.duration_us);
    }
  }
  return next;
}

export function duplicateClips(state: TimelineState, clipIds: string[]): TimelineState {
  const next = cloneTimeline(state);
  const timestamp = nowIso();
  const created: string[] = [];
  for (const id of clipIds) {
    const clip = requireClip(next, id);
    assertUnlocked(requireTrack(next, clip.track_id));
    const copy: ClipRecord = {
      ...clip,
      id: createId('clp'),
      start_us: clip.start_us + clip.duration_us,
      group_id: null,
      created_at: timestamp,
      updated_at: timestamp,
    };
    next.clips.push(copy);
    created.push(copy.id);
  }
  next.selectedClipIds = created;
  return next;
}

export function copyClips(state: TimelineState, clipIds: string[]): ClipboardPayload {
  const clips = clipIds.map((id) => ({ ...requireClip(state, id) }));
  const originUs = clips.reduce((min, clip) => Math.min(min, clip.start_us), Number.POSITIVE_INFINITY);
  return { clips, originUs: Number.isFinite(originUs) ? originUs : 0 };
}

export function pasteClips(state: TimelineState, clipboard: ClipboardPayload, atUs?: number): TimelineState {
  if (clipboard.clips.length === 0) {
    return cloneTimeline(state);
  }
  const next = cloneTimeline(state);
  const destination = snapUsToFrame(atUs ?? next.playheadUs, rateOf(state));
  const timestamp = nowIso();
  const created: string[] = [];
  for (const clip of clipboard.clips) {
    assertUnlocked(requireTrack(next, clip.track_id));
    const copy: ClipRecord = {
      ...clip,
      id: createId('clp'),
      start_us: destination + (clip.start_us - clipboard.originUs),
      group_id: null,
      created_at: timestamp,
      updated_at: timestamp,
    };
    next.clips.push(copy);
    created.push(copy.id);
  }
  next.selectedClipIds = created;
  return next;
}

export function insertClip(
  state: TimelineState,
  input: {
    trackId: string;
    name: string;
    mediaAssetId?: string | null;
    durationUs: number;
    atUs?: number;
  }
): TimelineState {
  const at = snapUsToFrame(input.atUs ?? state.playheadUs, rateOf(state));
  const next = cloneTimeline(state);
  for (const clip of next.clips) {
    if (clip.track_id === input.trackId && clip.start_us >= at) {
      clip.start_us += snapUsToFrame(input.durationUs, rateOf(state));
      clip.updated_at = nowIso();
    }
  }
  return addClip(next, {
    trackId: input.trackId,
    name: input.name,
    mediaAssetId: input.mediaAssetId,
    startUs: at,
    durationUs: input.durationUs,
  });
}

export function groupSelected(state: TimelineState): TimelineState {
  if (state.selectedClipIds.length < 2) {
    throw new Error('Select at least two clips to create a group');
  }
  const next = cloneTimeline(state);
  const groupId = createId('grp');
  for (const id of next.selectedClipIds) {
    requireClip(next, id).group_id = groupId;
  }
  return next;
}

export function ungroupSelected(state: TimelineState): TimelineState {
  const next = cloneTimeline(state);
  const groups = new Set(
    next.selectedClipIds
      .map((id) => requireClip(next, id).group_id)
      .filter((value): value is string => Boolean(value))
  );
  for (const clip of next.clips) {
    if (clip.group_id && groups.has(clip.group_id)) {
      clip.group_id = null;
    }
  }
  return next;
}

export function updateTrack(
  state: TimelineState,
  trackId: string,
  patch: Partial<Pick<TrackRecord, 'name' | 'locked' | 'hidden' | 'muted'>>
): TimelineState {
  const next = cloneTimeline(state);
  const track = requireTrack(next, trackId);
  Object.assign(track, patch, { updated_at: nowIso() });
  return next;
}

export function reorderTrack(state: TimelineState, trackId: string, toIndex: number): TimelineState {
  const next = cloneTimeline(state);
  const ordered = [...next.tracks].sort((a, b) => a.sort_index - b.sort_index);
  const fromIndex = ordered.findIndex((track) => track.id === trackId);
  if (fromIndex < 0) {
    throw new Error(`Unknown track ${trackId}`);
  }
  const [track] = ordered.splice(fromIndex, 1);
  ordered.splice(Math.max(0, Math.min(ordered.length, toIndex)), 0, track);
  ordered.forEach((item, index) => {
    item.sort_index = index;
    item.updated_at = nowIso();
  });
  next.tracks = ordered;
  return next;
}

export function addTrack(state: TimelineState, kind: TrackKind, name?: string): TimelineState {
  const next = cloneTimeline(state);
  const timestamp = nowIso();
  const count = next.tracks.filter((track) => track.kind === kind).length + 1;
  next.tracks.push({
    id: createId('trk'),
    sequence_id: next.sequenceId,
    kind,
    name: name ?? `${capitalize(kind)} ${count}`,
    sort_index: next.tracks.length,
    locked: 0,
    hidden: 0,
    muted: 0,
    created_at: timestamp,
    updated_at: timestamp,
  });
  return next;
}

export function activeVideoClip(state: TimelineState): ClipRecord | null {
  const videoTrackIds = new Set(
    state.tracks.filter((track) => track.kind === 'video' && track.hidden === 0).map((track) => track.id)
  );
  const duration = sequenceDurationUs(state);
  const candidates = state.clips
    .filter((clip) => videoTrackIds.has(clip.track_id) && clipContainsPlayhead(clip, state.playheadUs, duration))
    .sort((a, b) => {
      const trackA = state.tracks.find((track) => track.id === a.track_id)?.sort_index ?? 0;
      const trackB = state.tracks.find((track) => track.id === b.track_id)?.sort_index ?? 0;
      return trackB - trackA;
    });
  return candidates[0] ?? null;
}

export function sourceTimeUs(clip: ClipRecord, playheadUs: number): number {
  const duration = Number.isFinite(clip.duration_us) ? Math.max(0, clip.duration_us) : 0;
  const rawLocal = Number.isFinite(playheadUs) && Number.isFinite(clip.start_us) ? playheadUs - clip.start_us : 0;
  const local = Math.min(Math.max(0, rawLocal), Math.max(0, duration > 0 ? duration - 1 : 0));
  const studio = parseStudioJson(clip.studio_json);
  const sourceOffset = hasSpeedCurve(studio.speedCurve)
    ? sourceOffsetUs(local, clip.duration_us, studio.speedCurve ?? [])
    : local * (clip.speed || 1);
  if (studio.reverse) {
    return Math.max(clip.in_us, clip.out_us - sourceOffset);
  }
  return clip.in_us + sourceOffset;
}

export function playheadFromClipSource(clip: ClipRecord, sourceUs: number): number {
  const studio = parseStudioJson(clip.studio_json);
  const sourceDuration = Math.max(1, clip.out_us - clip.in_us);
  if (hasSpeedCurve(studio.speedCurve)) {
    const sourceOffset = studio.reverse ? Math.max(0, clip.out_us - sourceUs) : Math.max(0, sourceUs - clip.in_us);
    return clip.start_us + timelineOffsetUs(sourceOffset, sourceDuration, clip.duration_us, studio.speedCurve ?? []);
  }
  const speed = clip.speed || 1;
  if (studio.reverse) {
    return clip.start_us + Math.max(0, clip.out_us - sourceUs) / speed;
  }
  return clip.start_us + Math.max(0, sourceUs - clip.in_us) / speed;
}

export function updateClip(
  state: TimelineState,
  clipId: string,
  patch: Partial<Pick<ClipRecord, 'speed' | 'opacity' | 'volume' | 'studio_json' | 'media_asset_id' | 'name' | 'group_id' | 'duration_us' | 'out_us' | 'in_us' | 'start_us'>>
): TimelineState {
  const clip = requireClip(state, clipId);
  assertUnlocked(requireTrack(state, clip.track_id));
  const next = cloneTimeline(state);
  const target = requireClip(next, clipId);
  Object.assign(target, patch, { updated_at: nowIso() });
  return next;
}

export function setClipSpeed(state: TimelineState, clipId: string, speed: number): TimelineState {
  const clip = requireClip(state, clipId);
  const clamped = Math.min(8, Math.max(0.25, speed));
  const sourceDuration = Math.max(1, clip.out_us - clip.in_us);
  const duration = snapUsToFrame(sourceDuration / clamped, rateOf(state));
  const studio = parseStudioJson(clip.studio_json);
  studio.speedCurve = null;
  return updateClip(state, clipId, {
    speed: clamped,
    duration_us: duration,
    out_us: clip.in_us + sourceDuration,
    studio_json: JSON.stringify(studio),
  });
}

export function setClipSpeedCurve(
  state: TimelineState,
  clipId: string,
  points: Array<{ t: number; speed: number }>
): TimelineState {
  const clip = requireClip(state, clipId);
  const sourceDuration = Math.max(1, clip.out_us - clip.in_us);
  const duration = snapUsToFrame(speedCurveDurationUs(sourceDuration, points), rateOf(state));
  const studio = parseStudioJson(clip.studio_json);
  studio.speedCurve = points;
  const mean =
    points.reduce((sum, point) => sum + point.speed, 0) / Math.max(1, points.length);
  return updateClip(state, clipId, {
    speed: Math.min(8, Math.max(0.25, mean)),
    duration_us: duration,
    out_us: clip.in_us + sourceDuration,
    studio_json: JSON.stringify(studio),
  });
}

function rateOf(state: TimelineState) {
  return { fpsNum: state.fpsNum, fpsDen: state.fpsDen };
}

function requireTrack(state: TimelineState, trackId: string): TrackRecord {
  const track = state.tracks.find((item) => item.id === trackId);
  if (!track) {
    throw new Error(`Unknown track ${trackId}`);
  }
  return track;
}

function requireClip(state: TimelineState, clipId: string): ClipRecord {
  const clip = state.clips.find((item) => item.id === clipId);
  if (!clip) {
    throw new Error(`Unknown clip ${clipId}`);
  }
  return clip;
}

function assertUnlocked(track: TrackRecord) {
  if (track.locked) {
    throw new Error(`Track ${track.name} is locked`);
  }
}

function groupedIds(state: TimelineState, clip: ClipRecord): string[] {
  if (!clip.group_id) {
    return [clip.id];
  }
  return state.clips.filter((item) => item.group_id === clip.group_id).map((item) => item.id);
}

function resolveStart(
  state: TimelineState,
  trackId: string,
  startUs: number,
  durationUs: number,
  ignoreClipId?: string
): number {
  let start = snapUsToFrame(Math.max(0, startUs), rateOf(state));
  if (!state.snapping) {
    return start;
  }
  const threshold = framesToUs(SNAP_FRAMES, rateOf(state));
  const points = [0, state.playheadUs, ...state.markers.map((marker) => marker.timeUs)];
  for (const clip of state.clips) {
    if (clip.id === ignoreClipId || clip.track_id !== trackId) {
      continue;
    }
    points.push(clip.start_us, clip.start_us + clip.duration_us);
  }
  for (const point of points) {
    if (Math.abs(point - start) <= threshold) {
      start = point;
    }
    if (Math.abs(point - (start + durationUs)) <= threshold) {
      start = Math.max(0, point - durationUs);
    }
  }
  return snapUsToFrame(start, rateOf(state));
}

function closeGaps(state: TimelineState) {
  const trackIds = [...new Set(state.clips.map((clip) => clip.track_id))];
  for (const trackId of trackIds) {
    const clips = state.clips
      .filter((clip) => clip.track_id === trackId)
      .sort((a, b) => a.start_us - b.start_us);
    let cursor = 0;
    for (const clip of clips) {
      clip.start_us = cursor;
      cursor += clip.duration_us;
    }
  }
}

function rippleTrack(state: TimelineState, trackId: string, startUs: number, durationUs: number) {
  for (const clip of state.clips) {
    if (clip.track_id === trackId && clip.start_us >= startUs) {
      clip.start_us = Math.max(0, clip.start_us - durationUs);
    }
  }
}

function compatibleKinds(from: TrackKind, to: TrackKind): boolean {
  return from === to || (from === 'image' && to === 'video') || (from === 'video' && to === 'overlay');
}

function capitalize(value: string): string {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}

export function framesOf(state: TimelineState, timeUs: number): number {
  return usToFrames(timeUs, rateOf(state));
}
