/**
 * @jest-environment node
 */

import { migrateDatabase } from '../../db/migrate';
import { NodeSqlClient } from '../../db/nodeClient';
import { parseStudioJson, serializeStudio, snapRotation, clampSpeed, clampCrop } from '../../domain/studio';
import { MediaService } from '../../media/mediaService';
import { ProjectService } from '../../projects/projectService';
import { NodeFileStore } from '../../storage/nodeFileStore';
import { StudioService } from '../../studio/studioService';
import { addClip, createEmptyTimeline, setClipSpeed, updateClip } from '../../timeline/engine';
import { chromaAlpha, hexToRgb, maskContains, suppressSpill } from '../chroma';
import { interpolateKeyframes } from '../keyframes';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

describe('Video Studio transforms, chroma, mask, freeze, and photo layers', () => {
  it('clamps speed, snaps rotation, and stores crop/transform/chroma/mask on the clip', () => {
    expect(clampSpeed(0.1)).toBe(0.25);
    expect(clampSpeed(12)).toBe(8);
    expect(snapRotation(100)).toBe(90);
    expect(clampCrop({ x: -1, y: 0.9, w: 0.5, h: 0.5 })).toEqual({ x: 0, y: 0.5, w: 0.5, h: 0.5 });

    const studio = parseStudioJson('{}');
    studio.crop = { x: 0.1, y: 0.2, w: 0.7, h: 0.6 };
    studio.rotation = 90;
    studio.fineAngle = 5;
    studio.flipH = true;
    studio.scaleX = 1.25;
    studio.posX = 0.4;
    studio.chroma = { enabled: true, color: '#00FF00', similarity: 0.35, smoothness: 0.12, spill: 0.2 };
    studio.mask = { kind: 'circle', x: 0.2, y: 0.2, w: 0.6, h: 0.6, feather: 0.1, invert: true, rotation: 0 };
    studio.blendMode = 'multiply';
    studio.pip = true;
    const restored = parseStudioJson(serializeStudio(studio));
    expect(restored.crop.w).toBe(0.7);
    expect(restored.rotation).toBe(90);
    expect(restored.chroma.enabled).toBe(true);
    expect(restored.mask.kind).toBe('circle');
    expect(restored.blendMode).toBe('multiply');
    expect(restored.pip).toBe(true);
  });

  it('computes chroma alpha, spill suppression, and mask containment', () => {
    const key = hexToRgb('#00FF00');
    expect(chromaAlpha(key, key, 0.4, 0.1)).toBe(0);
    expect(chromaAlpha({ r: 1, g: 0, b: 0 }, key, 0.2, 0.1)).toBe(1);
    const spilled = suppressSpill({ r: 0.2, g: 0.9, b: 0.2 }, key, 0.5);
    expect(spilled.g).toBeLessThan(0.9);
    expect(maskContains('rectangle', 0.5, 0.5, { x: 0.1, y: 0.1, w: 0.8, h: 0.8, invert: false })).toBe(true);
    expect(maskContains('circle', 0.5, 0.5, { x: 0.25, y: 0.25, w: 0.5, h: 0.5, invert: false })).toBe(true);
    expect(maskContains('circle', 0.01, 0.01, { x: 0.25, y: 0.25, w: 0.5, h: 0.5, invert: false })).toBe(false);
    expect(maskContains('rectangle', 0.5, 0.5, { x: 0.1, y: 0.1, w: 0.8, h: 0.8, invert: true })).toBe(false);
  });

  it('changes clip speed and duration, interpolates opacity keyframes, and records freeze-frame state', async () => {
    const db = new NodeSqlClient();
    await migrateDatabase(db);
    const files = new NodeFileStore();
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dante-studio-'));
    const projects = new ProjectService(db, files, root);
    const media = new MediaService(db);
    const studio = new StudioService(db);
    const project = await projects.createProject({ name: 'Studio' });
    let timeline = await projects.loadTimeline(project.id);
    const videoTrack = timeline.tracks.find((track) => track.kind === 'video')!;
    timeline = addClip(timeline, {
      trackId: videoTrack.id,
      name: 'A',
      startUs: 0,
      durationUs: 2_000_000,
    });
    const clip = timeline.clips[0];
    timeline = setClipSpeed(timeline, clip.id, 2);
    expect(timeline.clips[0].speed).toBe(2);
    expect(timeline.clips[0].duration_us).toBe(1_000_000);

    const patched = studio.patchClipStudio(timeline.clips[0], {
      freeze: true,
      freezeFramePath: 'file:///tmp/freeze.png',
      border: { width: 4, color: '#FFFFFF', radius: 8 },
      shadow: { offsetX: 2, offsetY: 3, blur: 6, color: '#000000', opacity: 0.5 },
    });
    timeline = updateClip(timeline, patched.id, { studio_json: patched.studio_json, opacity: 0.4 });
    await projects.saveTimeline(timeline);
    const imageTrack = timeline.tracks.find((track) => track.kind === 'image')!;
    timeline = addClip(timeline, {
      trackId: imageTrack.id,
      name: 'Freeze',
      startUs: 0,
      durationUs: 1_000_000,
    });
    await projects.saveTimeline(timeline);
    await studio.upsertEffect(project.id, patched.id, 'chroma', { enabled: true, color: '#00FF00' });
    await studio.addKeyframe({
      project_id: project.id,
      clip_id: patched.id,
      effect_id: null,
      property: 'opacity',
      time_us: 0,
      value_json: '0.2',
      interpolation: 'linear',
    });
    await studio.addKeyframe({
      project_id: project.id,
      clip_id: patched.id,
      effect_id: null,
      property: 'opacity',
      time_us: 1_000_000,
      value_json: '1',
      interpolation: 'linear',
    });
    const keyframes = await studio.listKeyframes(project.id, patched.id);
    expect(interpolateKeyframes(keyframes, 'opacity', 500_000, 1)).toBeCloseTo(0.6);
    const reloaded = await projects.loadTimeline(project.id);
    expect(parseStudioJson(reloaded.clips.find((item) => item.id === patched.id)?.studio_json).freeze).toBe(true);
    expect(parseStudioJson(reloaded.clips.find((item) => item.id === patched.id)?.studio_json).border.width).toBe(4);
    expect(reloaded.clips.some((item) => item.name === 'Freeze')).toBe(true);
    const grouped = timeline.clips.map((item) => item.id);
    expect(grouped.length).toBeGreaterThan(1);
    const asset = await media.importAsset({
      projectId: project.id,
      kind: 'image',
      displayName: 'layer.png',
      uri: 'content://layer.png',
    });
    await media.setProxy(asset.id, 'file:///proxy.mp4', true);
    expect((await media.get(asset.id))?.use_proxy).toBe(1);
    await db.close();
    await fs.rm(root, { recursive: true, force: true });
  });
});
