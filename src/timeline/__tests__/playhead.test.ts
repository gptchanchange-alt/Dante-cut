/**
 * @jest-environment node
 */

import { TrackRecord } from '../../domain/types';
import { appendAssetsToTimeline } from '../../editor/projectFlow';
import { resolvePreviewTarget } from '../../preview/previewSync';
import { addClip, createEmptyTimeline, sequenceDurationUs, setPlayhead, splitClip } from '../engine';
import { formatDuration } from '../../ui/format';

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

function twoClipTimeline() {
  let state = createEmptyTimeline({
    projectId: 'prj',
    sequenceId: 'seq',
    fpsNum: 30,
    fpsDen: 1,
    tracks: [track('v1', 'video', 0)],
  });
  state = addClip(state, {
    trackId: 'v1',
    name: 'video-1.mp4',
    mediaAssetId: 'med1',
    startUs: 0,
    durationUs: 65_000_000,
  });
  state = addClip(state, {
    trackId: 'v1',
    name: 'video-2.mp4',
    mediaAssetId: 'med2',
    startUs: 65_000_000,
    durationUs: 30_000_000,
  });
  return state;
}

describe('playhead sanitization and multi-clip editing', () => {
  it('never stores NaN when setPlayhead receives a non-finite time', () => {
    let state = twoClipTimeline();
    state = setPlayhead(state, 12_000_000);
    const kept = state.playheadUs;
    state = setPlayhead(state, Number.NaN);
    expect(Number.isFinite(state.playheadUs)).toBe(true);
    expect(state.playheadUs).toBe(kept);
    expect(formatDuration(Number.NaN)).toBe('00:00');
  });

  it('keeps the last clip active on the final frame and switches clips at the boundary', () => {
    let state = twoClipTimeline();
    const duration = sequenceDurationUs(state);
    expect(duration).toBe(95_000_000);

    state = setPlayhead(state, 64_966_667);
    expect(resolvePreviewTarget(state, new Map()).clip.name).toBe('video-1.mp4');

    state = setPlayhead(state, 65_000_000);
    expect(resolvePreviewTarget(state, new Map()).clip.name).toBe('video-2.mp4');

    state = setPlayhead(state, duration);
    const endTarget = resolvePreviewTarget(state, new Map());
    expect(endTarget.kind).toBe('video');
    expect(endTarget.clip.name).toBe('video-2.mp4');
    expect(endTarget.label).not.toBe('Tidak ada klip di playhead');
  });

  it('splits an imported clip even when the playhead is not inside it', () => {
    let state = createEmptyTimeline({
      projectId: 'prj',
      sequenceId: 'seq',
      fpsNum: 30,
      fpsDen: 1,
      tracks: [track('v1', 'video', 0)],
    });
    state = appendAssetsToTimeline(
      state,
      [
        {
          id: 'med1',
          project_id: 'prj',
          kind: 'video',
          display_name: 'video-1.mp4',
          uri: 'blob:video-1',
          mime_type: 'video/mp4',
          duration_us: 65_000_000,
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
        {
          id: 'med2',
          project_id: 'prj',
          kind: 'video',
          display_name: 'video-2.mp4',
          uri: 'blob:video-2',
          mime_type: 'video/mp4',
          duration_us: 30_000_000,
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
      'video'
    );
    expect(sequenceDurationUs(state)).toBe(95_000_000);
    const second = state.clips.find((clip) => clip.name === 'video-2.mp4');
    expect(second).toBeTruthy();
    state = setPlayhead(state, 1_000_000);
    state = splitClip(state, second!.id, Number.NaN);
    expect(state.clips.filter((clip) => clip.name === 'video-2.mp4')).toHaveLength(2);
    expect(state.clips.every((clip) => Number.isFinite(clip.start_us) && Number.isFinite(clip.duration_us))).toBe(true);
  });
});
