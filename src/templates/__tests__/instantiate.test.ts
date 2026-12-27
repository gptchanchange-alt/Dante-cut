/**
 * @jest-environment node
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { parseDcp } from '../../dcp/format';
import { migrateDatabase } from '../../db/migrate';
import { NodeSqlClient } from '../../db/nodeClient';
import { parseStudioJson } from '../../domain/studio';
import { MediaAssetRecord } from '../../domain/types';
import { MediaService } from '../../media/mediaService';
import { ProjectService } from '../../projects/projectService';
import { NodeFileStore } from '../../storage/nodeFileStore';
import { StudioService } from '../../studio/studioService';
import { persistTemplateProject } from '../apply';
import { OFFLINE_TEMPLATES, templateDurationUs } from '../catalog';
import { instantiateTemplate } from '../instantiate';

function asset(id: string, name: string, durationUs: number): MediaAssetRecord {
  return {
    id,
    project_id: 'prj',
    kind: 'video',
    display_name: name,
    uri: `content://${id}`,
    mime_type: 'video/mp4',
    duration_us: durationUs,
    width: 1080,
    height: 1920,
    frame_rate: 30,
    codec: 'video/avc',
    audio_channels: 2,
    sample_rate: 48000,
    file_size: 1000,
    thumbnail_path: null,
    favorite: 0,
    last_used_at: null,
    missing: 0,
    proxy_uri: null,
    use_proxy: 0,
    waveform_path: null,
    created_at: 'now',
    updated_at: 'now',
  };
}

describe('offline template instantiation', () => {
  it('ships 24 original templates with slots, text, grade, and duration', () => {
    expect(OFFLINE_TEMPLATES.length).toBe(24);
    expect(new Set(OFFLINE_TEMPLATES.map((item) => item.category)).size).toBe(8);
    for (const template of OFFLINE_TEMPLATES) {
      expect(template.slots.length).toBeGreaterThan(1);
      expect(template.texts.length).toBeGreaterThan(0);
      expect(templateDurationUs(template)).toBeGreaterThan(0);
      expect(['9:16', '16:9', '1:1']).toContain(template.aspect);
    }
  });

  it('fills clip slots from user media and applies grade, curve, and transitions', async () => {
    const db = new NodeSqlClient();
    await migrateDatabase(db);
    const files = new NodeFileStore();
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dante-template-'));
    const projects = new ProjectService(db, files, root);
    const media = new MediaService(db);
    const studio = new StudioService(db);
    const template = OFFLINE_TEMPLATES.find((item) => item.id === 'reels-cepat')!;
    const project = await projects.createProject({ name: template.name, width: template.width, height: template.height });
    const first = await media.importAsset({
      projectId: project.id,
      kind: 'video',
      displayName: 'liburan.mp4',
      uri: 'content://liburan',
      probe: { durationUs: 8_000_000, width: 1080, height: 1920, mimeType: 'video/mp4' },
    });
    const second = await media.importAsset({
      projectId: project.id,
      kind: 'image',
      displayName: 'foto.jpg',
      uri: 'content://foto',
      probe: { width: 1080, height: 1920, mimeType: 'image/jpeg' },
    });
    const timeline = await persistTemplateProject({
      projects,
      studio,
      projectId: project.id,
      template,
      assets: [first, second],
    });
    const videoClips = timeline.clips.filter((clip) => clip.media_asset_id);
    expect(videoClips).toHaveLength(template.slots.length);
    expect(videoClips[0].media_asset_id).toBe(first.id);
    expect(parseStudioJson(videoClips[0].studio_json).colorGrade.temperature).toBeGreaterThan(0);
    expect(parseStudioJson(videoClips[0].studio_json).speedCurve?.length).toBeGreaterThan(1);
    expect((await studio.listTransitions(project.id)).length).toBe(template.slots.length - 1);
    expect((await studio.listTextLayers(project.id)).some((layer) => layer.content === 'Hari ini')).toBe(true);
    const saved = parseDcp(await files.readText(await projects.manualSave(project.id, 'Template test')));
    expect(saved.clips.length).toBeGreaterThanOrEqual(template.slots.length);
    expect(saved.keyframes.some((row) => row.property === 'speed')).toBe(true);
    const pure = instantiateTemplate(await projects.loadTimeline(project.id), template, [asset('a', 'a.mp4', 5_000_000)]);
    expect(pure.clipIds.length).toBe(template.slots.length);
    await db.close();
    await fs.rm(root, { recursive: true, force: true });
  });
});
