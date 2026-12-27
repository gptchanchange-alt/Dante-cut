/**
 * @jest-environment node
 */

import { detectBeatPeaks } from '../../audio/beats';
import { encodeWavPcm16, synthesizeSfx, SFX_LIBRARY } from '../../audio/sfx';
import { VOICE_FX } from '../../audio/voiceFx';
import { autoLevelGrade, grayWorldGrade, matchColorGrade } from '../../color/autoAdjust';
import { appendStroke, clearStrokes, parseDrawing, serializeDrawing, undoStroke } from '../../drawing/strokes';
import { BANNED_UI_LABELS, DOCK_ACTIONS, MAIN_DOCK, RATIO_PRESETS, dockLabels } from '../dockCatalog';
import { snapToCanvasCenter } from '../canvasSnap';
import { scaledTextSize, visualTextFraction } from '../../export/textScale';
import { applyQualityPatch, DEFAULT_QUALITY, qualityPreviewFilter } from '../../video/qualityTools';
import { parseSrt, parseVtt } from '../../subtitles/srtVtt';

describe('Dante Cut 1.6.0 engines', () => {
  it('keeps the main dock in the specified order with Indonesian labels', () => {
    expect(MAIN_DOCK.map((item) => item.label)).toEqual([
      'Edit',
      'Audio',
      'Teks',
      'Efek',
      'Overlay',
      'Keterangan',
      'Filter',
      'Sesuaikan',
      'Stiker',
      'Rasio aspek',
    ]);
    expect(DOCK_ACTIONS.edit.map((item) => item.label)).toContain('Irama');
    expect(DOCK_ACTIONS.edit.map((item) => item.label)).toContain('Ganti');
    expect(DOCK_ACTIONS.audio.map((item) => item.label)).toEqual(['Ekstrak', 'Suara', 'Efek suara', 'Rekam', 'Teks ke audio']);
    expect(RATIO_PRESETS.map((item) => item.label)).toEqual(['Asli', '9:16', '16:9', '1:1', '4:3', '3:4', '4:5', '21:9']);
  });

  it('does not expose banned AI or paywall labels', () => {
    const labels = dockLabels().join(' | ');
    for (const banned of BANNED_UI_LABELS) {
      expect(labels.includes(banned)).toBe(false);
    }
    expect(labels.includes('AI')).toBe(false);
  });

  it('scales preview text to the same visual fraction as export', () => {
    const preview = scaledTextSize(48, 360, 360, 1);
    const exported = scaledTextSize(48, 1920, 360, 1);
    expect(preview).toBe(48);
    expect(exported).toBe(256);
    expect(visualTextFraction(preview, 360)).toBeCloseTo(visualTextFraction(exported, 1920), 5);
  });

  it('snaps overlay drags to the canvas center and reports guide lines', () => {
    const snapped = snapToCanvasCenter(0.52, 0.48);
    expect(snapped.x).toBe(0.5);
    expect(snapped.y).toBe(0.5);
    expect(snapped.guide.vertical).toBe(true);
    expect(snapped.guide.horizontal).toBe(true);
    const free = snapToCanvasCenter(0.2, 0.8);
    expect(free.guide.vertical).toBe(false);
  });

  it('persists freehand drawing strokes with undo and clear', () => {
    const drawn = appendStroke(clearStrokes(), {
      id: 's1',
      color: '#06B6D4',
      size: 8,
      points: [
        { x: 0.1, y: 0.2 },
        { x: 0.3, y: 0.4 },
      ],
    });
    const restored = parseDrawing(serializeDrawing(drawn));
    expect(restored.strokes).toHaveLength(1);
    expect(undoStroke(restored).strokes).toHaveLength(0);
  });

  it('synthesizes offline sound effects into wav bytes', () => {
    expect(SFX_LIBRARY).toHaveLength(6);
    const wav = encodeWavPcm16(synthesizeSfx('ding'));
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
    expect(wav.length).toBeGreaterThan(44);
  });

  it('detects beat onsets from local audio energy peaks', () => {
    const peaks = [0.1, 0.12, 0.8, 0.2, 0.11, 0.1, 0.75, 0.18, 0.1];
    const beats = detectBeatPeaks(peaks, 4_000_000, 'tinggi');
    expect(beats.length).toBeGreaterThan(0);
  });

  it('builds real color and quality adjustments', () => {
    expect(autoLevelGrade([0.1, 0.2, 0.8, 0.9]).contrast).toBeGreaterThan(0);
    expect(grayWorldGrade(0.7, 0.5, 0.3).temperature).toBeLessThan(0);
    expect(matchColorGrade({ r: 0.2, g: 0.2, b: 0.2 }, { r: 0.6, g: 0.5, b: 0.4 }).brightness).toBeGreaterThan(0);
    const quality = applyQualityPatch(DEFAULT_QUALITY, 'superres');
    expect(quality.superRes).toBe(true);
    expect(qualityPreviewFilter(quality).contrast).toBeGreaterThan(1);
    expect(VOICE_FX.clarity.settings.compression).toBeGreaterThan(0);
  });

  it('parses imported srt and vtt captions', () => {
    const srt = parseSrt('1\n00:00:00,000 --> 00:00:01,000\nHalo Dante\n');
    const vtt = parseVtt('WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHalo Dante\n');
    expect(srt[0].content).toBe('Halo Dante');
    expect(vtt[0].content).toBe('Halo Dante');
  });
});
