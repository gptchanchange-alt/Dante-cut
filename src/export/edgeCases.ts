import { TimelineState } from '../domain/types';
import { timelineDurationUs } from './pipeline';

export function exportHasMedia(timeline: TimelineState): boolean {
  return timeline.clips.some((clip) => Boolean(clip.media_asset_id) || clip.duration_us > 0);
}

export function emptyTimelineExportError(timeline: TimelineState): string | null {
  if (timeline.clips.length === 0 || timelineDurationUs(timeline) <= 0) {
    return 'Export needs at least one clip with media';
  }
  return null;
}

export function lowStorageWarning(availableBytes: number, estimateBytes: number): string | null {
  if (availableBytes <= 0) return null;
  if (availableBytes < estimateBytes) {
    return 'Penyimpanan tidak cukup untuk mengekspor video ini. Kosongkan ruang, lalu coba lagi.';
  }
  if (availableBytes < estimateBytes * 1.25) {
    return 'Ruang penyimpanan hampir penuh. Kosongkan sedikit ruang sebelum mengekspor.';
  }
  return null;
}

export function safAccessLost(document: {
  exists?: boolean;
  canRead?: boolean;
  persistedReadPermission?: boolean;
}): boolean {
  return document.exists === false || document.canRead === false;
}
