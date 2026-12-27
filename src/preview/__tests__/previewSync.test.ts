import { createEmptyTimeline, addClip, setPlayhead } from '../../timeline/engine';
import { TrackRecord } from '../../domain/types';
import { nextClipAfter, playheadFromSource, resolvePreviewTarget } from '../previewSync';

function track(id: string, kind: TrackRecord['kind'], index: number): TrackRecord {
  return {
    id,
    sequence_id: 'seq',
    kind,
    name: id,
    sort_index: index,
    locked: 0,
    hidden: 0,
    muted: 0,
    created_at: 'now',
    updated_at: 'now',
  };
}

describe('preview synchronization', () => {
  it('resolves the active video clip and source time from the playhead', () => {
    let state = createEmptyTimeline({
      projectId: 'prj',
      sequenceId: 'seq',
      fpsNum: 30,
      fpsDen: 1,
      tracks: [track('v1', 'video', 0)],
    });
    state = addClip(state, {
      trackId: 'v1',
      name: 'A',
      mediaAssetId: 'med1',
      startUs: 0,
      durationUs: 1_000_000,
    });
    state = addClip(state, {
      trackId: 'v1',
      name: 'B',
      mediaAssetId: 'med2',
      startUs: 1_000_000,
      durationUs: 1_000_000,
    });
    state = setPlayhead(state, 1_200_000);
    const media = new Map([
      [
        'med2',
        {
          id: 'med2',
          project_id: 'prj',
          kind: 'video' as const,
          display_name: 'b.mp4',
          uri: 'content://b',
          mime_type: 'video/mp4',
          duration_us: 1_000_000,
          width: 1920,
          height: 1080,
          frame_rate: 30,
          codec: 'video/avc',
          audio_channels: 2,
          sample_rate: 48000,
          file_size: 10,
          thumbnail_path: null,
          favorite: 0,
          last_used_at: null,
          missing: 0,
          proxy_uri: null,
          use_proxy: 0,
          waveform_path: null,
          created_at: 'now',
          updated_at: 'now',
        },
      ],
    ]);
    const target = resolvePreviewTarget(state, media);
    expect(target.kind).toBe('video');
    expect(target.uri).toBe('content://b');
    expect(target.sourceTimeUs).toBeGreaterThan(0);
    expect(nextClipAfter(state, state.clips[0])?.name).toBe('B');
    expect(playheadFromSource(state.clips[1], target.sourceTimeUs)).toBe(state.playheadUs);
  });
});
