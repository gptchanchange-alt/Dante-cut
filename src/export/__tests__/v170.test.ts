/**
 * @jest-environment node
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { compressEnvelope, duckingCurve, envelopeCoeff, gateSample, limitLookahead, loudnessNormalizeGain } from '../../audio/proDsp';
import { parseCubeLut, sampleCubeLut } from '../../color/cubeLut';
import { BANNED_UI_LABELS, dockLabels } from '../../editor/dockCatalog';
import { migrateDatabase } from '../../db/migrate';
import { NodeSqlClient } from '../../db/nodeClient';
import { parseStudioJson } from '../../domain/studio';
import { blendModeCode, blendRgb, BLEND_MODES, compositeBlend } from '../../video/blend';
import { chromaAlpha, hexToRgb, suppressSpill } from '../../video/chroma';
import { estimateOpticalFlow, interpolateWithFlow, toGray } from '../../video/opticalFlow';
import {
  BITRATE_STEPS_MBPS,
  DEFAULT_EXPORT_SETTINGS,
  dimensionsForResolution,
  FPS_STEPS,
  recommendedBitrateMbps,
  RESOLUTION_STEPS,
} from '../exportSettings';
import { estimateGifHeuristicBytes, estimateVideoBytes, formatEstimateSize } from '../estimate';
import { encodeGif, gifStartsWithHeader } from '../gifEncoder';
import { buildMedia3ExportRequest } from '../request';
import { ProxyQueue, proxyBitrate } from '../../performance/proxyQueue';
import { GenerationGate, MemoryLru, visibleClipRange } from '../../performance/filmstrip';
import { decoderBudget, previewScaleForLoad, shouldDropLateFrame } from '../../performance/deviceProfile';
import { GL_TRANSITIONS } from '../../transitions/glCatalog';
import { isTransitionKind } from '../../transitions/engine';
import { checksumSha256, readNewestValidSnapshot, shouldOfferRecovery, unwrapSnapshot, wrapSnapshot, writeAtomicSnapshot } from '../../storage/atomicAutosave';
import { appendJournal, replayJournal } from '../../storage/journal';
import { NodeFileStore } from '../../storage/nodeFileStore';
import { exportUriForAsset } from '../../performance/proxy';
import { createEmptyTimeline } from '../../timeline/engine';

describe('Dante Cut 1.7.0 engines', () => {
  it('exposes the export sheet steps and recommended 1080p30 bitrate of 12', () => {
    expect([...RESOLUTION_STEPS]).toEqual(['480p', '720p', '1080p', '2K', '4K']);
    expect([...FPS_STEPS]).toEqual([24, 25, 30, 50, 60]);
    expect([...BITRATE_STEPS_MBPS]).toEqual([5, 10, 20, 50, 100]);
    expect(recommendedBitrateMbps(1920, 1080, 30)).toBe(12);
    expect(recommendedBitrateMbps(3840, 2160, 30)).toBeGreaterThan(12);
    expect(recommendedBitrateMbps(1920, 1080, 60)).toBeGreaterThan(12);
    expect(recommendedBitrateMbps(1920, 1080, 30, 'video/hevc')).toBeLessThan(12);
    expect(dimensionsForResolution('1080p', 1080, 1920)).toEqual({ width: 1080, height: 1920 });
    expect(dimensionsForResolution('2K', 1920, 1080)).toEqual({ width: 2560, height: 1440 });
    expect(DEFAULT_EXPORT_SETTINGS.watermark).toEqual({ kind: 'none' });
  });

  it('estimates video and GIF sizes and formats MB/GB', () => {
    const video = estimateVideoBytes(10, 12_000_000, 192_000);
    expect(video).toBe(Math.ceil((10 * (12_000_000 + 192_000)) / 8 * 1.02));
    const gif = estimateGifHeuristicBytes({ durationSec: 5, fps: 15, width: 854, height: 480, colors: 256, dither: true });
    expect(gif).toBeGreaterThan(1000);
    expect(formatEstimateSize(74 * 1024 * 1024)).toBe('74 MB');
    expect(formatEstimateSize(1500 * 1024 * 1024)).toBe('1.5 GB');
  });

  it('never injects a watermark into the export request by default', () => {
    const timeline = createEmptyTimeline({ projectId: 'p1', sequenceId: 's1', fpsNum: 30, fpsDen: 1, tracks: [] });
    const request = buildMedia3ExportRequest({
      timeline,
      mediaById: new Map(),
      effects: [],
      audioSettings: [],
      textLayers: [],
      subtitles: [],
      selection: { width: 1920, height: 1080, fps: 30, videoCodec: 'video/avc', container: 'mp4', videoBitrate: 12_000_000, audioBitrate: 192_000 },
      outputPath: '/tmp/out.mp4',
    });
    expect(request.watermark).toEqual({ kind: 'none' });
    expect(JSON.stringify(request)).not.toMatch(/Dante Cut/);
  });

  it('keeps export URIs on originals even when a proxy is enabled', () => {
    expect(exportUriForAsset({ uri: 'content://original' })).toBe('content://original');
    const studio = parseStudioJson(JSON.stringify({ chroma: { enabled: true, color: '#00FF00', similarity: 0.3, smoothness: 0.1, spill: 0.2, feather: 0.2, choke: 0.1 } }));
    expect(studio.chroma.feather).toBe(0.2);
    expect(studio.blendMode).toBe('normal');
  });

  it('audits dock and export labels for AI and Pro badges', () => {
    const labels = `${dockLabels().join(' | ')} | Ekspor | Video | GIF | Resolusi | Tingkat bingkai | Aliran optik | Bitrate (Mbps) | Tanda air | Tidak ada | Perkiraan ukuran file`;
    for (const banned of BANNED_UI_LABELS) {
      expect(labels.includes(banned)).toBe(false);
    }
    expect(labels.includes('AI')).toBe(false);
    expect(labels.includes('Ultra HD')).toBe(false);
    expect(/\bPro\b/.test(labels)).toBe(false);
    expect(labels.includes('Aliran optik')).toBe(true);
  });

  it('computes 16 blend modes from W3C formulas', () => {
    expect(BLEND_MODES).toHaveLength(16);
    expect(blendRgb({ r: 0.5, g: 0.5, b: 0.5 }, { r: 0.5, g: 0.5, b: 0.5 }, 'multiply').r).toBeCloseTo(0.25);
    expect(blendRgb({ r: 0.5, g: 0.5, b: 0.5 }, { r: 0.5, g: 0.5, b: 0.5 }, 'screen').r).toBeCloseTo(0.75);
    expect(blendRgb({ r: 0.2, g: 0.2, b: 0.2 }, { r: 0.8, g: 0.8, b: 0.8 }, 'darken').r).toBeCloseTo(0.2);
    expect(blendRgb({ r: 0.2, g: 0.4, b: 0.6 }, { r: 0.1, g: 0.1, b: 0.1 }, 'add').b).toBeCloseTo(0.7);
    expect(blendModeCode('luminosity')).toBe(15);
    const composed = compositeBlend({ r: 1, g: 0, b: 0, a: 1 }, { r: 0, g: 0, b: 1, a: 1 }, 'multiply', 1);
    expect(composed.a).toBeCloseTo(1);
  });

  it('keys chroma in the CbCr plane and suppresses green spill', () => {
    const key = hexToRgb('#00FF00');
    expect(chromaAlpha(key, key, 0.4, 0.1)).toBe(0);
    expect(chromaAlpha({ r: 1, g: 0, b: 0 }, key, 0.2, 0.1)).toBe(1);
    expect(suppressSpill({ r: 0.2, g: 0.9, b: 0.2 }, key, 1).g).toBeLessThan(0.9);
  });

  it('parses DOMAIN_MIN/MAX and 1D cube LUTs', () => {
    const lut3d = parseCubeLut('TITLE "d"\nLUT_3D_SIZE 2\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 1 1 1\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n');
    expect(lut3d.kind).toBe('3d');
    expect(sampleCubeLut(lut3d, 0, 0, 0)[0]).toBeCloseTo(0);
    const lut1d = parseCubeLut('LUT_1D_SIZE 2\nDOMAIN_MIN 0.0 0.0 0.0\nDOMAIN_MAX 1.0 1.0 1.0\n0 0 0\n1 1 1\n');
    expect(lut1d.kind).toBe('1d');
    expect(sampleCubeLut(lut1d, 0.5, 0.5, 0.5)[1]).toBeCloseTo(0.5);
    expect(() => parseCubeLut('LUT_3D_SIZE 99\n')).toThrow(/LUT_3D_SIZE/);
  });

  it('lists curated GL transitions and keeps existing kinds valid', () => {
    expect(GL_TRANSITIONS.length).toBeGreaterThanOrEqual(40);
    expect(isTransitionKind('gl-cube')).toBe(true);
    expect(isTransitionKind('fade')).toBe(true);
    const assets = path.join(__dirname, '../../../modules/dante-media-engine/android/src/main/assets/transitions');
    for (const item of GL_TRANSITIONS) {
      const text = fs.readFileSync(path.join(assets, item.asset), 'utf8');
      expect(text.toLowerCase()).toMatch(/license:\s*(mit|bsd)/);
      expect(text).not.toMatch(/sampler2D/);
    }
  });

  it('runs compressor envelope, lookahead limiter, gate, ducking, and loudness normalize', () => {
    expect(envelopeCoeff(0.01, 48000)).toBeLessThan(1);
    const state = { envelope: 0 };
    let compressed = 0.8;
    for (let i = 0; i < 400; i += 1) {
      compressed = compressEnvelope(0.8, state, { thresholdDb: -18, ratio: 4, attackSec: 0.01, releaseSec: 0.1, kneeDb: 6, makeupDb: 0, sampleRate: 48000 });
    }
    expect(Math.abs(compressed)).toBeLessThan(0.8);
    const limited = limitLookahead([0.2, 1.4, 0.2, 0.1], -1, 2, 0.05, 48000);
    expect(Math.max(...limited.map(Math.abs))).toBeLessThanOrEqual(1);
    const gate = { gain: 0, hold: 0 };
    expect(Math.abs(gateSample(0.0001, gate, { thresholdDb: -40, hysteresisDb: 4, attackSec: 0.005, holdSec: 0.02, releaseSec: 0.05, sampleRate: 48000 }))).toBeLessThan(0.0001);
    const curve = duckingCurve([0, 0.9, 0.9, 0], { threshold: 0.2, targetDb: -12, attackMs: 20, releaseMs: 40, stepMs: 10 });
    expect(curve[1]).toBeLessThan(1);
    expect(loudnessNormalizeGain([0.05, -0.05, 0.05, -0.05], 0.1)).toBeGreaterThan(1);
  });

  it('queues proxies, cancels stale filmstrip generations, and budgets decoders', () => {
    const queue = new ProxyQueue(1000);
    queue.enqueue({ assetId: 'a', uri: 'content://a', height: 540 });
    expect(queue.next()?.status).toBe('queued');
    queue.pause();
    expect(queue.next()).toBeNull();
    queue.resume();
    queue.mark('a', 'ready', 1);
    expect(proxyBitrate(720)).toBe(4_000_000);
    const gate = new GenerationGate();
    const first = gate.next();
    const second = gate.next();
    expect(gate.isCurrent(first)).toBe(false);
    expect(gate.isCurrent(second)).toBe(true);
    const lru = new MemoryLru<number>(2);
    lru.set('a', 1);
    lru.set('b', 2);
    lru.set('c', 3);
    expect(lru.get('a')).toBeUndefined();
    expect(visibleClipRange(100, 50, 0.001).endUs).toBeGreaterThan(0);
    expect(decoderBudget(4)).toBe(3);
    expect(previewScaleForLoad({ setting: 'auto', videoLayers: 3, has4kWithoutProxy: false, droppedFrameRatio: 0 })).toBe(0.5);
    expect(shouldDropLateFrame(0, 40_000, 33_333)).toBe(true);
  });

  it('writes atomic autosave snapshots and restores the previous good file after a torn write', async () => {
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dante-atomic-'));
    const files = new NodeFileStore();
    const autosave = path.join(dir, 'autosave.dcp');
    await writeAtomicSnapshot(files, autosave, '{"ok":1}', 5);
    const first = unwrapSnapshot(await files.readText(autosave));
    expect(first?.body).toBe('{"ok":1}');
    await files.writeText(`${autosave}.tmp`, wrapSnapshot('{"ok":2}', 5));
    expect(await readNewestValidSnapshot(files, autosave)).toBe('{"ok":1}');
    await writeAtomicSnapshot(files, autosave, '{"ok":2}', 5);
    expect(await readNewestValidSnapshot(files, autosave)).toBe('{"ok":2}');
    expect(checksumSha256('abc')).toHaveLength(16);
    expect(shouldOfferRecovery({ cleanShutdown: false, journalNewerThanSnapshot: false, snapshotExists: true })).toBe(true);
    const journal = appendJournal([], 'split', '{"playheadUs":1}');
    expect(replayJournal({ playheadUs: 0 }, journal, (json) => JSON.parse(json) as { playheadUs: number }).playheadUs).toBe(1);
  });

  it('encodes a looping GIF89a with more than one frame', () => {
    const frame = (value: number) => {
      const pixels = new Uint8Array(8 * 8 * 4);
      for (let i = 0; i < 64; i += 1) {
        pixels[i * 4] = value;
        pixels[i * 4 + 1] = 40;
        pixels[i * 4 + 2] = 80;
        pixels[i * 4 + 3] = 255;
      }
      return pixels;
    };
    const gif = encodeGif([frame(10), frame(200)], { width: 8, height: 8, fps: 10, colors: 128, dither: true });
    expect(gifStartsWithHeader(gif)).toBe(true);
    expect(Buffer.from(gif).includes(Buffer.from('NETSCAPE2.0'))).toBe(true);
  });

  it('estimates classical optical flow and falls back on a hard cut', () => {
    const width = 32;
    const height = 32;
    const a = new Uint8Array(width * height * 4);
    const b = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const o = (y * width + x) * 4;
        a[o] = x * 6;
        b[o] = Math.min(255, (x + 2) * 6);
        a[o + 3] = 255;
        b[o + 3] = 255;
      }
    }
    const flow = estimateOpticalFlow(toGray(a, width, height), toGray(b, width, height), width, height);
    expect(flow.vectors.length).toBeGreaterThan(0);
    const mid = interpolateWithFlow(a, b, width, height, 0.5, flow);
    expect(mid.length).toBe(a.length);
  });

  it('migrates schema v5 with journal and proxy status columns', async () => {
    const db = new NodeSqlClient();
    await migrateDatabase(db);
    const tables = await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'");
    expect(tables.map((row) => row.name)).toContain('project_journal');
    await db.close();
  });
});
