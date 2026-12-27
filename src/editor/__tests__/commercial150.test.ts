/**
 * @jest-environment node
 */

import { detectSilenceFromPeaks, silenceRangesInsideClip } from '../../audio/silenceCut';
import { applyNoiseReduction, noiseReductionFromJson } from '../../audio/noiseReduction';
import { detectAspectRatio, exportSizeForProject, projectSizeForAspect } from '../../export/aspect';
import { activeExportTransition, clipAtTime, isPlayableExport, pickRecorderMime, sourceTimeForClip, webExportDurationUs } from '../../export/webExportPlan';
import { dimensionsForAspect } from '../../export/presets';
import { gateExportSelection } from '../../export/capabilities';
import { parseStudioJson, serializeStudio } from '../../domain/studio';
import { TrackRecord } from '../../domain/types';
import { addClip, createEmptyTimeline } from '../../timeline/engine';
import { cutSilenceRanges, detachClipAudio, insertFreezeClip } from '../../timeline/commercialEdits';
import { clipKeyframeDiamonds, formatTrimBadge, magneticSnap, reorderClipOnTrack, retimeKeyframeLocalUs } from '../../timeline/gestures';
import { maskAlphaAt, evaluateMaskAt } from '../../video/maskEval';
import { applyStabilizeCrop, stabilizeTransform } from '../../video/stabilize';
import { formatAspect } from '../../ui/format';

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

function timelineWithClip() {
  let timeline = createEmptyTimeline({
    projectId: 'p1',
    sequenceId: 's1',
    fpsNum: 30,
    fpsDen: 1,
    tracks: [track('v1', 'video', 0), track('a1', 'audio', 1)],
  });
  timeline = addClip(timeline, {
    trackId: 'v1',
    name: 'A',
    mediaAssetId: 'm1',
    startUs: 0,
    durationUs: 4_000_000,
  });
  return timeline;
}

describe('Dante Cut 1.5.0 commercial engines', () => {
  it('formats trim badges, snaps magnetically, and reorders the main track', () => {
    expect(formatTrimBadge(12_400_000)).toBe('00:12.4');
    let timeline = timelineWithClip();
    const first = timeline.clips[0];
    timeline = addClip(timeline, { trackId: 'v1', name: 'B', mediaAssetId: 'm2', startUs: 4_000_000, durationUs: 2_000_000 });
    const snapped = magneticSnap(timeline, first.start_us + first.duration_us + 20_000, 120_000, timeline.clips[1].id);
    expect(snapped.guide).not.toBeNull();
    const reordered = reorderClipOnTrack(timeline, timeline.clips[1].id, 0);
    const ordered = reordered.clips.filter((clip) => clip.track_id === 'v1').sort((a, b) => a.start_us - b.start_us);
    expect(ordered[0].name).toBe('B');
  });

  it('places keyframe diamonds and retimes them inside the clip', () => {
    const timeline = timelineWithClip();
    const clip = timeline.clips[0];
    const diamonds = clipKeyframeDiamonds(clip, [
      {
        id: 'kf1',
        project_id: 'p1',
        clip_id: clip.id,
        effect_id: null,
        property: 'opacity',
        time_us: 1_000_000,
        value_json: '{"value":0.5}',
        interpolation: 'linear',
      },
      {
        id: 'kf2',
        project_id: 'p1',
        clip_id: clip.id,
        effect_id: null,
        property: 'maskX',
        time_us: 2_000_000,
        value_json: '{"value":0.2}',
        interpolation: 'linear',
      },
    ]);
    expect(diamonds).toHaveLength(2);
    expect(retimeKeyframeLocalUs(clip, 1_000_000, 500_000)).toBe(1_500_000);
  });

  it('evaluates mirror masks, feather, invert, and mask keyframes', () => {
    const mask = { kind: 'mirror' as const, x: 0.25, y: 0, w: 0.5, h: 1, feather: 0, invert: false, rotation: 0 };
    expect(maskAlphaAt(mask, 0.5, 0.5)).toBe(1);
    expect(maskAlphaAt(mask, 0.05, 0.5)).toBe(0);
    expect(maskAlphaAt({ ...mask, invert: true }, 0.05, 0.5)).toBe(1);
    expect(maskAlphaAt({ kind: 'rectangle', x: 0.4, y: 0.4, w: 0.2, h: 0.2, feather: 0, invert: false, rotation: 45 }, 0.5, 0.5)).toBe(1);
    expect(maskAlphaAt({ kind: 'rectangle', x: 0.4, y: 0.4, w: 0.2, h: 0.2, feather: 0, invert: false, rotation: 45 }, 0.05, 0.05)).toBe(0);
    const animated = evaluateMaskAt(mask, [
      {
        id: 'kf',
        project_id: 'p1',
        clip_id: 'c1',
        effect_id: null,
        property: 'maskX',
        time_us: 0,
        value_json: '{"value":0.1}',
        interpolation: 'linear',
      },
      {
        id: 'kf2',
        project_id: 'p1',
        clip_id: 'c1',
        effect_id: null,
        property: 'maskX',
        time_us: 1_000_000,
        value_json: '{"value":0.4}',
        interpolation: 'linear',
      },
    ], 1_000_000);
    expect(animated.x).toBeCloseTo(0.4);
  });

  it('detaches audio, inserts a 3s freeze, reverses studio state, and stores blend/stabilize', () => {
    const timeline = timelineWithClip();
    const clip = timeline.clips[0];
    const detached = detachClipAudio(timeline, clip);
    expect(detached.clips.some((item) => item.track_id === 'a1')).toBe(true);
    expect(detached.clips.find((item) => item.id === clip.id)?.volume).toBe(0);
    const frozen = insertFreezeClip(timeline, clip, 'img1', 1_000_000, 3_000_000);
    expect(frozen.clips.some((item) => item.media_asset_id === 'img1' && item.duration_us === 3_000_000)).toBe(true);
    const studio = parseStudioJson(serializeStudio({ ...parseStudioJson('{}'), reverse: true, blendMode: 'screen', stabilize: 'maksimal' }));
    expect(studio.reverse).toBe(true);
    expect(studio.blendMode).toBe('screen');
    expect(studio.stabilize).toBe('maksimal');
    expect(stabilizeTransform('standar').scale).toBeGreaterThan(1);
    expect(applyStabilizeCrop({ x: 0, y: 0, w: 1, h: 1 }, 'maksimal').w).toBeLessThan(1);
  });

  it('detects silence, reduces noise, and switches every aspect ratio', () => {
    const peaks = [0.4, 0.5, 0.01, 0.01, 0.01, 0.02, 0.6, 0.5];
    const silence = detectSilenceFromPeaks(peaks, 2_000_000, 0.08, 400_000);
    expect(silence.length).toBeGreaterThan(0);
    const inside = silenceRangesInsideClip(silence, 0, 2_000_000, 0);
    expect(inside[0].endUs).toBeGreaterThan(inside[0].startUs);
    const timeline = timelineWithClip();
    const cut = cutSilenceRanges(timeline, timeline.clips[0].id, [{ startUs: 1_000_000, endUs: 2_000_000 }]);
    expect(cut.clips.length).toBeGreaterThan(0);
    const samples = new Float32Array([0.2, -0.2, 0.01, -0.01, 0.3]);
    const reduced = applyNoiseReduction(samples, 0.8, 16_000);
    expect(reduced.length).toBe(samples.length);
    expect(noiseReductionFromJson('{"reduction":0.4}')).toBeCloseTo(0.4);
    expect(detectAspectRatio(1080, 1920)).toBe('9:16');
    expect(detectAspectRatio(1920, 1080)).toBe('16:9');
    expect(detectAspectRatio(1080, 1080)).toBe('1:1');
    expect(detectAspectRatio(1080, 1350)).toBe('4:5');
    expect(projectSizeForAspect('21:9').width).toBe(1920);
    expect(dimensionsForAspect('4:5', 1350).height).toBe(1350);
    expect(exportSizeForProject(1080, 1920, 1920)).toEqual({ width: 1080, height: 1920 });
    expect(formatAspect(1920, 823)).toBe('21:9');
    expect(
      gateExportSelection(
        { width: 1080, height: 1920, fps: 30, videoCodec: 'video/avc', container: 'mp4' },
        { h264: true, h265: false, aac: true, mov: false, maxWidth: 1920, maxHeight: 1080, frameRates: [30], hardwareEncode: false, cpuFallback: true }
      ).height
    ).toBe(1920);
  });

  it('plans a real web export and recognizes playable containers', () => {
    const request = {
      outputPath: 'out.webm',
      width: 1280,
      height: 720,
      fps: 30,
      videoClips: [
        {
          id: 'c1',
          uri: 'blob:clip',
          kind: 'video',
          timelineStartUs: 0,
          durationUs: 2_000_000,
          inUs: 0,
          outUs: 2_000_000,
          speed: 1,
          volume: 1,
          effectsJson: '{"reverse":true}',
          audioJson: '{}',
          removeAudio: false,
        },
      ],
      audioClips: [],
    };
    expect(webExportDurationUs(request)).toBe(2_000_000);
    expect(clipAtTime(request.videoClips, 500_000)?.id).toBe('c1');
    expect(sourceTimeForClip(request.videoClips[0], 500_000)).toBe(1_500_000);
    expect(pickRecorderMime((mime) => mime === 'video/webm')).toBe('video/webm');
    expect(isPlayableExport(12, new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]))).toBe(true);
    expect(isPlayableExport(0, new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]))).toBe(false);
    expect(
      activeExportTransition(
        [{ fromClipId: 'a', toClipId: 'b', kind: 'fade', durationUs: 500_000, cutUs: 2_000_000 }],
        2_000_000
      )?.kind
    ).toBe('fade');
  });
});
