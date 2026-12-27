/**
 * @jest-environment node
 */

import { createEmptyTimeline } from '../../timeline/engine';
import { appendAssetsToTimeline, clipDurationUs } from '../projectFlow';

describe('new project timeline assembly', () => {
  it('places imported video and photo clips on the main track in order', () => {
    const timeline = createEmptyTimeline({
      projectId: 'prj',
      sequenceId: 'seq',
      fpsNum: 30,
      fpsDen: 1,
      tracks: [
        {
          id: 'trk-video',
          sequence_id: 'seq',
          kind: 'video',
          name: 'Video 1',
          sort_index: 0,
          locked: 0,
          hidden: 0,
          muted: 0,
          created_at: '2026-12-26T00:00:00.000Z',
          updated_at: '2026-12-26T00:00:00.000Z',
        },
      ],
    });
    const next = appendAssetsToTimeline(timeline, [
      {
        id: 'med-1',
        project_id: 'prj',
        kind: 'video',
        display_name: 'Liburan.mp4',
        uri: 'content://video/1',
        mime_type: 'video/mp4',
        duration_us: 4_000_000,
        width: 1920,
        height: 1080,
        frame_rate: 30,
        codec: 'video/avc',
        audio_channels: 2,
        sample_rate: 48000,
        file_size: 1000,
        thumbnail_path: '/tmp/a.jpg',
        favorite: 0,
        last_used_at: null,
        missing: 0,
        proxy_uri: null,
        use_proxy: 0,
        waveform_path: null,
        created_at: '2026-12-26T00:00:00.000Z',
        updated_at: '2026-12-26T00:00:00.000Z',
      },
      {
        id: 'med-2',
        project_id: 'prj',
        kind: 'image',
        display_name: 'Foto.jpg',
        uri: 'content://image/2',
        mime_type: 'image/jpeg',
        duration_us: null,
        width: 1080,
        height: 1080,
        frame_rate: null,
        codec: null,
        audio_channels: null,
        sample_rate: null,
        file_size: 200,
        thumbnail_path: '/tmp/b.jpg',
        favorite: 0,
        last_used_at: null,
        missing: 0,
        proxy_uri: null,
        use_proxy: 0,
        waveform_path: null,
        created_at: '2026-12-26T00:00:00.000Z',
        updated_at: '2026-12-26T00:00:00.000Z',
      },
    ]);
    expect(next.clips).toHaveLength(2);
    expect(next.clips[0].start_us).toBe(0);
    expect(next.clips[1].start_us).toBe(next.clips[0].duration_us);
    expect(clipDurationUs({ kind: 'image', duration_us: null } as never)).toBe(3_000_000);
  });
});
