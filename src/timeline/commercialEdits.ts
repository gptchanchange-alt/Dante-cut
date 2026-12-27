import { parseStudioJson, serializeStudio } from '../domain/studio';
import { ClipRecord, TimelineState } from '../domain/types';
import { addClip, addTrack, deleteClips, splitClip, updateClip } from './engine';
import { SilenceRange } from '../audio/silenceCut';

export function detachClipAudio(timeline: TimelineState, clip: ClipRecord): TimelineState {
  let next = timeline;
  let audioTrack = next.tracks.find((track) => track.kind === 'audio');
  if (!audioTrack) {
    next = addTrack(next, 'audio', 'Audio');
    audioTrack = next.tracks.find((track) => track.kind === 'audio');
  }
  if (!audioTrack) {
    throw new Error('Trek audio tidak tersedia');
  }
  next = addClip(next, {
    trackId: audioTrack.id,
    name: `${clip.name} audio`,
    mediaAssetId: clip.media_asset_id,
    startUs: clip.start_us,
    durationUs: clip.duration_us,
    inUs: clip.in_us,
  });
  const audioClip = next.clips.find((item) => item.id === next.selectedClipIds[0]);
  if (audioClip) {
    next = updateClip(next, audioClip.id, {
      in_us: clip.in_us,
      out_us: clip.out_us,
      volume: clip.volume,
      studio_json: clip.studio_json,
    });
  }
  const studio = parseStudioJson(clip.studio_json);
  return updateClip(next, clip.id, {
    volume: 0,
    studio_json: serializeStudio({ ...studio, audioDetached: true }),
  });
}

export function insertFreezeClip(
  timeline: TimelineState,
  source: ClipRecord,
  imageAssetId: string,
  playheadUs: number,
  durationUs = 3_000_000
): TimelineState {
  let next = timeline;
  const clipEnd = source.start_us + source.duration_us;
  if (playheadUs > source.start_us && playheadUs < clipEnd) {
    next = splitClip(next, source.id, playheadUs);
  }
  const insertAt = Math.max(source.start_us, Math.min(playheadUs, clipEnd));
  for (const clip of next.clips.filter((item) => item.track_id === source.track_id && item.start_us >= insertAt)) {
    next = updateClip(next, clip.id, { start_us: clip.start_us + durationUs });
  }
  next = addClip(next, {
    trackId: source.track_id,
    name: `${source.name} freeze`,
    mediaAssetId: imageAssetId,
    startUs: insertAt,
    durationUs,
  });
  const freeze = next.clips.find((item) => item.id === next.selectedClipIds[0]);
  if (!freeze) return next;
  const studio = parseStudioJson(source.studio_json);
  return updateClip(next, freeze.id, {
    studio_json: serializeStudio({ ...studio, freeze: true, reverse: false }),
  });
}

export function cutSilenceRanges(timeline: TimelineState, clipId: string, ranges: SilenceRange[]): TimelineState {
  let next = timeline;
  const ordered = [...ranges].sort((a, b) => b.startUs - a.startUs);
  for (const range of ordered) {
    const clip = next.clips.find((item) => item.id === clipId) ?? next.clips.find((item) => item.start_us <= range.startUs && item.start_us + item.duration_us >= range.endUs);
    if (!clip) continue;
    const clipEnd = clip.start_us + clip.duration_us;
    const start = Math.max(clip.start_us, range.startUs);
    const end = Math.min(clipEnd, range.endUs);
    if (end - start < 40_000) continue;
    if (start > clip.start_us && start < clipEnd) {
      next = splitClip(next, clip.id, start);
    }
    const middle = next.clips.find(
      (item) => item.track_id === clip.track_id && item.start_us >= start - 1 && item.start_us < end
    );
    if (!middle) continue;
    if (end < middle.start_us + middle.duration_us) {
      next = splitClip(next, middle.id, end);
    }
    const silent = next.clips.find(
      (item) => item.track_id === clip.track_id && Math.abs(item.start_us - start) < 2_000 && item.duration_us <= end - start + 2_000
    );
    if (silent) {
      next = deleteClips(next, [silent.id], true);
    }
  }
  return next;
}
