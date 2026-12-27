/**
 * @jest-environment node
 */

import {
  boxesOverlap,
  clampCenteredTextX,
  exportFrameTimes,
  exportShouldStop,
  fitMediaRect,
  previewFrameSize,
  sourcePixelSize,
  textBoundsInsideFrame,
  trimTimeFromHandleDrag,
  webExportFormatLabel,
} from '../../export/frameGeometry';
import { patchWebmDuration } from '../../export/webmDuration';
import { addClip, createEmptyTimeline, trimClip } from '../../timeline/engine';
import { TrackRecord } from '../../domain/types';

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

describe('Dante Cut 1.5.1 QC regressions', () => {
  it('fits source pixels into the export canvas and centers them', () => {
    const source = sourcePixelSize({ videoWidth: 640, videoHeight: 360 });
    const fitted = fitMediaRect(source.width, source.height, 1080, 1920, 'contain');
    expect(fitted.dw).toBeCloseTo(1080, 5);
    expect(fitted.dh).toBeCloseTo(607.5, 5);
    expect(fitted.dx).toBeCloseTo(0, 5);
    expect(fitted.dy).toBeCloseTo((1920 - 607.5) / 2, 5);
    expect(fitted.dw).toBeGreaterThan(640);
    expect(fitted.dy).toBeGreaterThan(0);
  });

  it('stops export frames at the timeline duration without looping', () => {
    const durationUs = 14_600_000;
    const times = exportFrameTimes(durationUs, 30);
    expect(times[0]).toBe(0);
    expect(times.every((timeUs) => timeUs < durationUs)).toBe(true);
    expect(times[times.length - 1]).toBeLessThan(durationUs);
    expect(exportShouldStop(durationUs, durationUs)).toBe(true);
    expect(exportShouldStop(durationUs - 1, durationUs)).toBe(false);
    expect(times.length).toBe(Math.ceil(durationUs / (1_000_000 / 30)));
    expect(times.length * (1000 / 30)).toBeLessThan(durationUs / 1000 + 40);
  });

  it('reshapes the preview frame for every project aspect ratio', () => {
    const viewport = { width: 390, height: 420 };
    const portrait = previewFrameSize(viewport.width, viewport.height, 1080, 1920);
    const landscape = previewFrameSize(viewport.width, viewport.height, 1920, 1080);
    const square = previewFrameSize(viewport.width, viewport.height, 1080, 1080);
    const fourFive = previewFrameSize(viewport.width, viewport.height, 1080, 1350);
    const ultra = previewFrameSize(viewport.width, viewport.height, 1920, 823);
    expect(portrait.width / portrait.height).toBeCloseTo(9 / 16, 2);
    expect(landscape.width / landscape.height).toBeCloseTo(16 / 9, 2);
    expect(square.width / square.height).toBeCloseTo(1, 2);
    expect(fourFive.width / fourFive.height).toBeCloseTo(4 / 5, 2);
    expect(ultra.width / ultra.height).toBeCloseTo(21 / 9, 2);
    expect(landscape.width).toBeGreaterThan(portrait.width);
    expect(landscape.height).toBeLessThan(portrait.height);
    expect(portrait.height).toBeLessThanOrEqual(viewport.height);
    expect(landscape.width).toBeLessThanOrEqual(viewport.width);
  });

  it('maps trim-handle drags onto clip start and end times', () => {
    const pxPerUs = 80 / 1_000_000;
    expect(
      trimTimeFromHandleDrag({
        edge: 'out',
        startUs: 0,
        durationUs: 4_000_000,
        deltaPx: -80,
        pxPerUs,
      })
    ).toBe(3_000_000);
    expect(
      trimTimeFromHandleDrag({
        edge: 'in',
        startUs: 0,
        durationUs: 4_000_000,
        deltaPx: 40,
        pxPerUs,
      })
    ).toBe(500_000);

    let timeline = createEmptyTimeline({
      projectId: 'p1',
      sequenceId: 's1',
      fpsNum: 30,
      fpsDen: 1,
      tracks: [track('v1', 'video', 0)],
    });
    timeline = addClip(timeline, {
      trackId: 'v1',
      name: 'video-1.mp4',
      mediaAssetId: 'm1',
      startUs: 0,
      durationUs: 4_000_000,
    });
    const clipId = timeline.clips[0].id;
    const trimmed = trimClip(timeline, clipId, 'out', 3_000_000);
    expect(trimmed.clips[0].duration_us).toBe(3_000_000);
  });

  it('centers new text and keeps bagus inside a 9:16 frame', () => {
    const canvasWidth = 360;
    const textWidth = 78;
    const center = clampCenteredTextX(canvasWidth, textWidth, 0.5 * canvasWidth, 12);
    const bounds = textBoundsInsideFrame(canvasWidth, textWidth, center, 12);
    expect(center).toBeCloseTo(180, 5);
    expect(bounds.inside).toBe(true);
    expect(bounds.left).toBeGreaterThan(0);

    const rescued = clampCenteredTextX(canvasWidth, textWidth, 0.1 * canvasWidth, 12);
    const rescuedBounds = textBoundsInsideFrame(canvasWidth, textWidth, rescued, 12);
    expect(rescuedBounds.inside).toBe(true);
    expect(rescuedBounds.left).toBeGreaterThanOrEqual(12);
  });

  it('labels web recorder output honestly and keeps transport clear of the snap row', () => {
    expect(webExportFormatLabel('video/webm;codecs=vp9,opus')).toBe('WebM');
    expect(webExportFormatLabel('video/mp4')).toBe('MP4');
    expect(
      boxesOverlap(
        { x: 12, y: 500, width: 44, height: 44 },
        { x: 0, y: 560, width: 390, height: 28 }
      )
    ).toBe(false);
  });

  it('writes a readable WebM duration when the recorder omitted one', () => {
    const infoPayload = Uint8Array.from([
      0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40,
    ]);
    const infoSize = infoPayload.length;
    const segmentPayload = Uint8Array.from([0x15, 0x49, 0xa9, 0x66, 0x80 | infoSize, ...infoPayload]);
    const bytes = Uint8Array.from([
      0x1a, 0x45, 0xdf, 0xa3, 0x80,
      0x18, 0x53, 0x80, 0x67, 0x80 | segmentPayload.length,
      ...segmentPayload,
    ]);
    const patched = patchWebmDuration(bytes, 7000);
    expect(patched.length).toBeGreaterThan(bytes.length);
    expect([...patched].includes(0x44)).toBe(true);
  });
});
