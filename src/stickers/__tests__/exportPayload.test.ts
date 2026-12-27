/**
 * @jest-environment node
 */

import { parseStudioJson, serializeStudio } from '../../domain/studio';
import { TrackRecord } from '../../domain/types';
import { buildMedia3ExportRequest } from '../../export/request';
import { addClip, createEmptyTimeline, updateClip } from '../../timeline/engine';
import { defaultSticker } from '../catalog';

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

describe('sticker overlay export payload', () => {
  it('emits BitmapOverlay sticker payloads with transform and timing', () => {
    let timeline = createEmptyTimeline({
      projectId: 'prj',
      sequenceId: 'seq',
      fpsNum: 30,
      fpsDen: 1,
      tracks: [track('v1', 'video', 0), track('o1', 'overlay', 1)],
    });
    timeline = addClip(timeline, {
      trackId: 'v1',
      name: 'A',
      mediaAssetId: 'med1',
      startUs: 0,
      durationUs: 2_000_000,
    });
    timeline = addClip(timeline, {
      trackId: 'o1',
      name: 'Panah',
      startUs: 300_000,
      durationUs: 1_500_000,
    });
    const stickerClip = timeline.clips.find((clip) => clip.track_id === 'o1')!;
    const studio = parseStudioJson(stickerClip.studio_json);
    studio.sticker = { ...defaultSticker('panah'), x: 0.3, y: 0.4, scale: 1.4, rotation: 20 };
    timeline = updateClip(timeline, stickerClip.id, { studio_json: serializeStudio(studio) });

    const request = buildMedia3ExportRequest({
      timeline,
      mediaById: new Map([
        [
          'med1',
          {
            id: 'med1',
            project_id: 'prj',
            kind: 'video',
            display_name: 'a.mp4',
            uri: 'content://a',
            mime_type: 'video/mp4',
            duration_us: 2_000_000,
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
      ]),
      effects: [],
      audioSettings: [],
      textLayers: [],
      subtitles: [],
      selection: {
        width: 1080,
        height: 1920,
        fps: 30,
        videoCodec: 'video/avc',
        container: 'mp4',
        videoBitrate: 8_000_000,
        audioBitrate: 192_000,
      },
      outputPath: '/tmp/out.mp4',
    });

    const sticker = request.overlays.find((overlay) => overlay.kind === 'sticker');
    expect(sticker).toBeTruthy();
    expect(sticker?.stickerId).toBe('panah');
    expect(sticker?.x).toBeCloseTo(0.3);
    expect(sticker?.scale).toBeCloseTo(1.4);
    expect(sticker?.rotation).toBe(20);
    expect(sticker?.startUs).toBe(300_000);
    expect(sticker?.endUs).toBe(1_800_000);
    expect(request.videoClips[0].speedSamples).toEqual([]);
  });
});
