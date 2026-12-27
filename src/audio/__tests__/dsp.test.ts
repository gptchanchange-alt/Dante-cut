/**
 * @jest-environment node
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { migrateDatabase } from '../../db/migrate';
import { NodeSqlClient } from '../../db/nodeClient';
import { NodeFileStore } from '../../storage/nodeFileStore';
import { StudioService } from '../../studio/studioService';
import {
  compressSample,
  crossfadeGains,
  dbToGain,
  duckGain,
  fadeEnvelope,
  limitSample,
  mixTracks,
  noiseGate,
  normalizationGain,
  panGains,
  peakAndRms,
  stereoToMono,
  waveformPeaks,
} from '../dsp';
import { channelAudible, mixerGain } from '../mixer';
import { readWaveformCache, writeWaveformCache } from '../waveformCache';

describe('Audio Studio DSP, mixer, normalization, ducking, and waveform cache', () => {
  it('applies gain, pan, mono fold-down, fades, and crossfades', () => {
    expect(dbToGain(0)).toBeCloseTo(1);
    expect(dbToGain(6)).toBeGreaterThan(1.9);
    const pan = panGains(-1);
    expect(pan.left).toBeGreaterThan(pan.right);
    expect(stereoToMono(0.4, 0.2)).toBeCloseTo(0.3);
    expect(fadeEnvelope(0, 1_000_000, 500_000, 0)).toBe(0);
    expect(fadeEnvelope(250_000, 1_000_000, 500_000, 0)).toBeCloseTo(0.5);
    const xf = crossfadeGains(200_000, 400_000);
    expect(xf.outgoing).toBeGreaterThan(0);
    expect(xf.incoming).toBeGreaterThan(0);
  });

  it('compresses, limits, gates, normalizes, ducks, and mixes tracks', () => {
    expect(Math.abs(compressSample(0.9, -18, 4))).toBeLessThan(0.9);
    expect(limitSample(0.95, -1)).toBeLessThan(0.95);
    expect(noiseGate(0.001, -40)).toBe(0);
    const samples = [0.1, -0.5, 0.25];
    const { peak, rms } = peakAndRms(samples);
    expect(peak).toBeCloseTo(0.5);
    expect(rms).toBeGreaterThan(0);
    expect(normalizationGain(samples, 0.89)).toBeCloseTo(0.89 / 0.5);
    expect(
      duckGain({
        enabled: true,
        triggerActive: true,
        targetDb: -12,
        elapsedUs: 80_000,
        attackMs: 80,
        releaseMs: 240,
        releasing: false,
      })
    ).toBeLessThan(1);
    const mixed = mixTracks([
      { samples: [0.5, 0.5], gainDb: 0, muted: false, solo: false },
      { samples: [0.5, 0.5], gainDb: 0, muted: true, solo: false },
      { samples: [0.25, 0.25], gainDb: 0, muted: false, solo: true },
    ]);
    expect(mixed[0]).toBeCloseTo(0.25);
    expect(waveformPeaks([0, 0.2, -0.8, 0.1], 2)).toEqual([0.2, 0.8]);
  });

  it('honors mute/solo mixer rules and caches waveform peaks', async () => {
    const settings = {
      id: 'aud',
      project_id: 'prj',
      clip_id: 'clp',
      track_id: null,
      gain_db: 0,
      pan: 0,
      fade_in_us: 0,
      fade_out_us: 0,
      muted: 0,
      solo: 1,
      eq_json: '[0,0,0,0,0]',
      compressor_json: null,
      pitch: 0,
      speed: 1,
      mono: 0,
      limiter_json: null,
      noise_json: null,
      duck_json: null,
      sync_offset_us: 0,
      normalize: 0,
      crossfade_us: 0,
    };
    const other = { ...settings, id: 'aud2', clip_id: 'clp2', solo: 0 };
    const channels = [
      { clipId: 'clp', trackId: 'a1', settings, trackMuted: false },
      { clipId: 'clp2', trackId: 'a2', settings: other, trackMuted: false },
    ];
    expect(channelAudible(channels[0], channels)).toBe(true);
    expect(channelAudible(channels[1], channels)).toBe(false);
    expect(mixerGain(channels[1], channels, 1)).toBe(0);

    const files = new NodeFileStore();
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dante-wave-'));
    const cachePath = path.join(dir, 'wave.json');
    await writeWaveformCache(files, cachePath, { assetId: 'med', peaks: [0.1, 0.9], sampleCount: 8 });
    expect(await readWaveformCache(files, cachePath)).toEqual({ assetId: 'med', peaks: [0.1, 0.9], sampleCount: 8 });

    const db = new NodeSqlClient();
    await migrateDatabase(db);
    const studio = new StudioService(db);
    await db.run(
      `INSERT INTO projects (id, name, width, height, fps_num, fps_den, sample_rate, thumbnail_path, duration_us, schema_version, created_at, updated_at, last_opened_at, notes)
       VALUES ('prj', 'A', 1920, 1080, 30, 1, 48000, NULL, 0, 2, 'now', 'now', 'now', NULL)`
    );
    await db.run(
      `INSERT INTO sequences (id, project_id, name, is_root, duration_us, created_at, updated_at)
       VALUES ('seq', 'prj', 'Main', 1, 0, 'now', 'now')`
    );
    await db.run(
      `INSERT INTO tracks (id, sequence_id, kind, name, sort_index, locked, hidden, muted, created_at, updated_at)
       VALUES ('trk', 'seq', 'audio', 'Audio 1', 0, 0, 0, 0, 'now', 'now')`
    );
    await db.run(
      `INSERT INTO clips (id, track_id, media_asset_id, name, start_us, duration_us, in_us, out_us, group_id, speed, opacity, volume, studio_json, created_at, updated_at)
       VALUES ('clp', 'trk', NULL, 'VO', 0, 1000, 0, 1000, NULL, 1, 1, 1, '{}', 'now', 'now')`
    );
    const saved = await studio.getAudioSettings('prj', 'clp');
    saved.gain_db = -3;
    saved.duck_json = JSON.stringify({ enabled: true, targetDb: -12, attackMs: 80, releaseMs: 240, triggerTrackId: 'v1' });
    await studio.saveAudioSettings(saved);
    expect((await studio.getAudioSettings('prj', 'clp')).gain_db).toBe(-3);
    await db.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
});
