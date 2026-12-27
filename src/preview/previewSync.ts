import { parseStudioJson } from '../domain/studio';
import { ClipRecord, MediaAssetRecord, TimelineState } from '../domain/types';
import { activeVideoClip, clipContainsPlayhead, playheadFromClipSource, sequenceDurationUs, sourceTimeUs } from '../timeline/engine';


export type PreviewTarget = {
  clip: ClipRecord;
  uri: string | null;
  sourceTimeUs: number;
  kind: 'video' | 'image' | 'text' | 'empty';
  label: string;
  usingProxy: boolean;
};

export function resolvePreviewTarget(
  state: TimelineState,
  mediaById: Map<string, MediaAssetRecord>
): PreviewTarget {
  const video = activeVideoClip(state);
  if (video) {
    const media = video.media_asset_id ? mediaById.get(video.media_asset_id) ?? null : null;
    const studio = parseStudioJson(video.studio_json);
    const usingProxy = Boolean(media?.use_proxy === 1 && media.proxy_uri);
    const proxyUri = usingProxy ? media?.proxy_uri ?? null : media?.uri ?? null;
    return {
      clip: video,
      uri: studio.freeze && studio.freezeFramePath ? studio.freezeFramePath : proxyUri,
      sourceTimeUs: sourceTimeUs(video, state.playheadUs),
      kind: studio.freeze || media?.kind === 'image' ? 'image' : 'video',
      label: video.name,
      usingProxy: usingProxy && !(studio.freeze && studio.freezeFramePath),
    };
  }

  const imageTrackIds = new Set(
    state.tracks.filter((track) => (track.kind === 'image' || track.kind === 'overlay') && track.hidden === 0).map((track) => track.id)
  );
  const duration = sequenceDurationUs(state);
  const imageClip = state.clips.find(
    (clip) => imageTrackIds.has(clip.track_id) && clipContainsPlayhead(clip, state.playheadUs, duration)
  );
  if (imageClip) {
    const media = imageClip.media_asset_id ? mediaById.get(imageClip.media_asset_id) ?? null : null;
    return {
      clip: imageClip,
      uri: media?.uri ?? null,
      sourceTimeUs: sourceTimeUs(imageClip, state.playheadUs),
      kind: 'image',
      label: imageClip.name,
      usingProxy: false,
    };
  }

  const textTrackIds = new Set(
    state.tracks.filter((track) => track.kind === 'text' && track.hidden === 0).map((track) => track.id)
  );
  const textClip = state.clips.find(
    (clip) => textTrackIds.has(clip.track_id) && clipContainsPlayhead(clip, state.playheadUs, duration)
  );
  if (textClip) {
    return {
      clip: textClip,
      uri: null,
      sourceTimeUs: 0,
      kind: 'text',
      label: textClip.name,
      usingProxy: false,
    };
  }

  return {
    clip: {
      id: '',
      track_id: '',
      media_asset_id: null,
      name: 'Tidak ada klip di playhead',
      start_us: 0,
      duration_us: 0,
      in_us: 0,
      out_us: 0,
      group_id: null,
      speed: 1,
      opacity: 1,
      volume: 1,
      studio_json: '{}',
      created_at: '',
      updated_at: '',
    },
    uri: null,
    sourceTimeUs: 0,
    kind: 'empty',
    label: 'Tidak ada klip di playhead',
    usingProxy: false,
  };
}

export function nextClipAfter(state: TimelineState, clip: ClipRecord): ClipRecord | null {
  return (
    state.clips
      .filter((item) => item.track_id === clip.track_id && item.start_us >= clip.start_us + clip.duration_us)
      .sort((a, b) => a.start_us - b.start_us)[0] ?? null
  );
}

export function playbackEnded(state: TimelineState): boolean {
  const duration = sequenceDurationUs(state);
  return duration > 0 && state.playheadUs >= duration;
}

export function playheadFromSource(clip: ClipRecord, sourceUs: number): number {
  return playheadFromClipSource(clip, sourceUs);
}
