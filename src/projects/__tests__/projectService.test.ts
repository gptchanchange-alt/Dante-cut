/**
 * @jest-environment node
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { parseDcp } from '../../dcp/format';
import { migrateDatabase } from '../../db/migrate';
import { NodeSqlClient } from '../../db/nodeClient';
import { MediaService } from '../../media/mediaService';
import { NodeFileStore } from '../../storage/nodeFileStore';
import { ProjectService } from '../projectService';

describe('Project manager and .dcp portability', () => {
  let db: NodeSqlClient;
  let files: NodeFileStore;
  let root: string;
  let projects: ProjectService;
  let media: MediaService;

  beforeEach(async () => {
    db = new NodeSqlClient();
    await migrateDatabase(db);
    files = new NodeFileStore();
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'dante-cut-'));
    projects = new ProjectService(db, files, root);
    media = new MediaService(db);
  });

  afterEach(async () => {
    await db.close();
    await fs.rm(root, { recursive: true, force: true });
  });

  it('creates, opens, renames, duplicates, and deletes projects', async () => {
    const created = await projects.createProject({ name: 'Cut A', width: 1280, height: 720, fpsNum: 24 });
    expect(created.name).toBe('Cut A');
    expect((await projects.listProjects()).length).toBe(1);

    await projects.renameProject(created.id, 'Cut B');
    expect((await projects.getProject(created.id)).name).toBe('Cut B');

    const opened = await projects.openProject(created.id);
    expect(opened.last_opened_at).toBeTruthy();

    const copy = await projects.duplicateProject(created.id);
    expect(copy.id).not.toBe(created.id);
    expect(copy.name).toBe('Cut B Copy');
    expect((await projects.listProjects()).length).toBe(2);

    await projects.deleteProject(copy.id);
    expect((await projects.listProjects()).map((project) => project.id)).toEqual([created.id]);
  });

  it('saves, autosaves, backs up, restores, and records version history', async () => {
    const project = await projects.createProject({ name: 'History' });
    const timeline = await projects.loadTimeline(project.id);
    expect(timeline.tracks.length).toBeGreaterThanOrEqual(5);

    const savePath = await projects.manualSave(project.id, 'Manual save');
    const autosavePath = await projects.autosave(project.id);
    const backupPath = await projects.backupProject(project.id);
    expect(await files.exists(savePath)).toBe(true);
    expect(await files.exists(autosavePath)).toBe(true);
    expect(await files.exists(backupPath)).toBe(true);

    const document = parseDcp(await files.readText(savePath));
    expect(document.format).toBe('dante-cut-project');
    expect(document.schemaVersion).toBe(1);
    expect(document.tracks.length).toBe(timeline.tracks.length);
    expect(JSON.stringify(document)).not.toMatch(/AAAA/);

    await projects.renameProject(project.id, 'Changed');
    await projects.restoreProject(project.id, backupPath);
    expect((await projects.getProject(project.id)).name).toBe('History');

    const versions = await projects.listVersions(project.id);
    expect(versions.length).toBeGreaterThanOrEqual(3);
    expect(versions.some((version) => version.label === 'Restore')).toBe(true);
  });

  it('persists timeline markers and undo history with the project', async () => {
    const project = await projects.createProject({ name: 'Markers' });
    const timeline = await projects.loadTimeline(project.id);
    timeline.markers = [{ id: 'mrk_1', timeUs: 1_000_000, label: 'Beat' }];
    await projects.saveTimeline(timeline);
    const reloaded = await projects.loadTimeline(project.id);
    expect(reloaded.markers).toEqual([{ id: 'mrk_1', timeUs: 1_000_000, label: 'Beat' }]);
    await projects.saveHistory(project.id, '{"undoStack":[],"redoStack":[]}');
    expect(await projects.loadHistory(project.id)).toContain('undoStack');
  });

  it('detects missing media, relinks it, and reports integrity', async () => {
    const project = await projects.createProject({ name: 'Media' });
    const asset = await media.importAsset({
      projectId: project.id,
      kind: 'video',
      displayName: 'clip.mp4',
      uri: 'content://media/clip.mp4',
      probe: { durationUs: 2_000_000, width: 1920, height: 1080, fileSize: 1234 },
    });

    const missing = await projects.detectMissingMedia(project.id, async () => false);
    expect(missing).toHaveLength(1);
    expect(missing[0].id).toBe(asset.id);

    let integrity = await projects.checkIntegrity(project.id);
    expect(integrity.ok).toBe(false);
    expect(integrity.missingMedia).toHaveLength(1);

    await projects.relinkMedia(asset.id, 'content://media/clip-relinked.mp4', 'clip-relinked.mp4');
    const stillMissing = await projects.detectMissingMedia(project.id, async (uri) =>
      uri.includes('relinked')
    );
    expect(stillMissing).toHaveLength(0);
    integrity = await projects.checkIntegrity(project.id);
    expect(integrity.ok).toBe(true);
  });

  it('rejects unsupported .dcp schema versions', async () => {
    const project = await projects.createProject({ name: 'Schema' });
    const raw = await files.readText(await projects.manualSave(project.id));
    const document = parseDcp(raw);
    document.schemaVersion = 99;
    expect(() => parseDcp(JSON.stringify(document))).toThrow(/schema version/);
  });
});
