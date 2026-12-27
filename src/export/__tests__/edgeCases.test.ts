/**
 * @jest-environment node
 */

import { addClip, createEmptyTimeline, trimClip } from '../../timeline/engine';
import { TrackRecord } from '../../domain/types';
import { emptyTimelineExportError, lowStorageWarning, safAccessLost } from '../edgeCases';

function track(id: string, kind: TrackRecord['kind'], sort: number): TrackRecord {
  return {
    id,
    sequence_id: 's1',
    kind,
    name: kind,
    sort_index: sort,
    locked: 0,
    hidden: 0,
    muted: 0,
    created_at: 'now',
    updated_at: 'now',
  };
}

describe('export and timeline edge cases', () => {
  it('rejects an empty timeline, keeps at least one frame after trim, and warns on low storage', () => {
    const empty = createEmptyTimeline({
      projectId: 'p1',
      sequenceId: 's1',
      fpsNum: 30,
      fpsDen: 1,
      tracks: [track('v1', 'video', 0)],
    });
    expect(emptyTimelineExportError(empty)).toContain('at least one clip');
    let timeline = addClip(empty, {
      trackId: 'v1',
      name: 'A',
      mediaAssetId: 'm1',
      startUs: 0,
      durationUs: 1_000_000,
    });
    const clipId = timeline.clips[0].id;
    timeline = trimClip(timeline, clipId, 'out', 0);
    expect(timeline.clips[0].duration_us).toBeGreaterThan(0);
    expect(lowStorageWarning(1000, 5000)).toContain('tidak cukup');
    expect(lowStorageWarning(6000, 5000)).toContain('hampir penuh');
    expect(safAccessLost({ exists: false, canRead: false })).toBe(true);
    expect(safAccessLost({ exists: true, canRead: true })).toBe(false);
  });
});
