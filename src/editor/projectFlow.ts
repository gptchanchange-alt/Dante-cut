import { MediaAssetRecord, TimelineState } from '../domain/types';
import { addClip } from '../timeline/engine';

export function clipDurationUs(asset: MediaAssetRecord): number {
  if (asset.kind === 'image') {
    return 3_000_000;
  }
  const duration = asset.duration_us;
  if (!Number.isFinite(duration) || !duration || duration <= 0) {
    return 3_000_000;
  }
  return Math.max(1_000_000, duration);
}

export function appendAssetsToTimeline(
  timeline: TimelineState,
  assets: MediaAssetRecord[],
  trackKind: 'video' | 'audio' | 'image' | 'overlay' = 'video'
): TimelineState {
  let next = timeline;
  for (const asset of assets) {
    const track =
      next.tracks.find((item) => item.kind === (asset.kind === 'image' && trackKind === 'video' ? 'video' : trackKind)) ??
      next.tracks.find((item) => item.kind === 'video') ??
      next.tracks[0];
    const startUs = next.clips
      .filter((clip) => clip.track_id === track.id)
      .reduce((max, clip) => Math.max(max, clip.start_us + clip.duration_us), 0);
    next = addClip(next, {
      trackId: track.id,
      name: asset.display_name,
      mediaAssetId: asset.id,
      startUs,
      durationUs: clipDurationUs(asset),
    });
  }
  return next;
}
