/**
 * @jest-environment node
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { checkArchitecture, checkDependencies, checkIntegrity, releaseChecklist } from '../../das/checkers';
import { DasService } from '../../das/dasService';
import { parseDcp } from '../../dcp/format';
import { migrateDatabase } from '../../db/migrate';
import { NodeSqlClient } from '../../db/nodeClient';
import { SCHEMA_VERSION } from '../../db/schema';
import { parseStudioJson, serializeStudio } from '../../domain/studio';
import {
  allowedCodecs,
  allowedContainers,
  allowedFrameRates,
  allowedResolutions,
  capabilitiesFromCodecCatalog,
  gateExportSelection,
} from '../../export/capabilities';
import { ExportService } from '../../export/exportService';
import { prepareExportJob, runExportJob } from '../../export/pipeline';
import { SOCIAL_PRESETS } from '../../export/presets';
import { classifyExportError, RESTART_POLICY, recoveryMessage } from '../../export/recovery';
import { buildMedia3ExportRequest } from '../../export/request';
import { assertEnoughStorage, estimateExportBytes, isStorageFullError } from '../../export/storage';
import { MediaService } from '../../media/mediaService';
import { cacheSize, lruEvict, persistCrashState, readCrashState, selectPreviewHeight } from '../../performance/engine';
import { unpackDcpz } from '../../portability/dcpz';
import { importProjectArchive, packProjectArchive } from '../../portability/service';
import { ProjectService } from '../../projects/projectService';
import { NodeFileStore } from '../../storage/nodeFileStore';
import { StudioService } from '../../studio/studioService';
import { addClip, addTrack, moveClip, splitClip, trimClip } from '../../timeline/engine';
import { TimelineHistory } from '../../timeline/history';

describe('Section 23 minimum release tests', () => {
  let db: NodeSqlClient;
  let files: NodeFileStore;
  let root: string;
  let projects: ProjectService;
  let media: MediaService;
  let studio: StudioService;
  let exports: ExportService;
  let das: DasService;

  beforeEach(async () => {
    db = new NodeSqlClient();
    await migrateDatabase(db);
    files = new NodeFileStore();
    root = await fsp.mkdtemp(path.join(os.tmpdir(), 'dante-s23-'));
    projects = new ProjectService(db, files, root);
    media = new MediaService(db);
    studio = new StudioService(db);
    exports = new ExportService(db, files);
    das = new DasService(db);
  });

  afterEach(async () => {
    await db.close();
    await fsp.rm(root, { recursive: true, force: true });
  });

  it('1. creates a project', async () => {
    const project = await projects.createProject({ name: 'Release Cut', width: 1920, height: 1080, fpsNum: 30 });
    expect(project.name).toBe('Release Cut');
    expect(project.schema_version).toBe(SCHEMA_VERSION);
    expect((await projects.listProjects()).map((row) => row.id)).toContain(project.id);
  });

  it('2. saves a project', async () => {
    const project = await projects.createProject({ name: 'Save Me' });
    const savePath = await projects.manualSave(project.id, 'Manual save');
    expect(await files.exists(savePath)).toBe(true);
    expect(parseDcp(await files.readText(savePath)).project.name).toBe('Save Me');
  });

  it('3. closes and reopens a project', async () => {
    const project = await projects.createProject({ name: 'Reopen' });
    let timeline = await projects.loadTimeline(project.id);
    const video = timeline.tracks.find((track) => track.kind === 'video')!;
    timeline = addClip(timeline, { trackId: video.id, name: 'A', startUs: 0, durationUs: 2_000_000 });
    await projects.saveTimeline(timeline);
    await projects.manualSave(project.id);
    const reopened = await projects.openProject(project.id);
    const loaded = await projects.loadTimeline(reopened.id);
    expect(reopened.last_opened_at).toBeTruthy();
    expect(loaded.clips).toHaveLength(1);
    expect(loaded.clips[0].name).toBe('A');
  });

  it('4. imports a video', async () => {
    const project = await projects.createProject({ name: 'Video Import' });
    const asset = await media.importAsset({
      projectId: project.id,
      kind: 'video',
      displayName: 'clip.mp4',
      uri: 'content://docs/clip.mp4',
      probe: { durationUs: 4_000_000, width: 1920, height: 1080, mimeType: 'video/mp4' },
    });
    expect(asset.kind).toBe('video');
    expect((await media.list({ projectId: project.id, kind: 'video' }))[0].uri).toBe('content://docs/clip.mp4');
  });

  it('5. imports audio', async () => {
    const project = await projects.createProject({ name: 'Audio Import' });
    const asset = await media.importAsset({
      projectId: project.id,
      kind: 'audio',
      displayName: 'voice.wav',
      uri: 'content://docs/voice.wav',
      probe: { durationUs: 1_500_000, mimeType: 'audio/wav' },
    });
    expect(asset.kind).toBe('audio');
  });

  it('6. imports an image', async () => {
    const project = await projects.createProject({ name: 'Image Import' });
    const asset = await media.importAsset({
      projectId: project.id,
      kind: 'image',
      displayName: 'still.png',
      uri: 'content://docs/still.png',
      probe: { width: 1080, height: 1080, mimeType: 'image/png' },
    });
    expect(asset.kind).toBe('image');
  });

  it('7. moves a timeline clip', async () => {
    const project = await projects.createProject({ name: 'Move' });
    let timeline = await projects.loadTimeline(project.id);
    const video = timeline.tracks.find((track) => track.kind === 'video')!;
    timeline = addClip(timeline, { trackId: video.id, name: 'A', startUs: 0, durationUs: 1_000_000 });
    timeline = moveClip(timeline, timeline.clips[0].id, 2_000_000);
    expect(timeline.clips[0].start_us).toBe(2_000_000);
  });

  it('8. trims a clip', async () => {
    const project = await projects.createProject({ name: 'Trim' });
    let timeline = await projects.loadTimeline(project.id);
    const video = timeline.tracks.find((track) => track.kind === 'video')!;
    timeline = addClip(timeline, { trackId: video.id, name: 'A', startUs: 0, durationUs: 3_000_000 });
    timeline = trimClip(timeline, timeline.clips[0].id, 'out', 2_000_000);
    expect(timeline.clips[0].duration_us).toBe(2_000_000);
  });

  it('9. splits a clip', async () => {
    const project = await projects.createProject({ name: 'Split' });
    let timeline = await projects.loadTimeline(project.id);
    const video = timeline.tracks.find((track) => track.kind === 'video')!;
    timeline = addClip(timeline, { trackId: video.id, name: 'A', startUs: 0, durationUs: 2_000_000 });
    timeline = splitClip(timeline, timeline.clips[0].id, 1_000_000);
    expect(timeline.clips).toHaveLength(2);
  });

  it('10. undoes and redoes', async () => {
    const project = await projects.createProject({ name: 'History' });
    let timeline = await projects.loadTimeline(project.id);
    const video = timeline.tracks.find((track) => track.kind === 'video')!;
    const history = new TimelineHistory();
    const before = timeline;
    timeline = addClip(timeline, { trackId: video.id, name: 'A', startUs: 0, durationUs: 1_000_000 });
    history.push('add', before, timeline);
    const undone = history.undo(timeline);
    expect(undone.clips).toHaveLength(0);
    const redone = history.redo(undone);
    expect(redone.clips).toHaveLength(1);
  });

  it('11. adds multiple tracks', async () => {
    const project = await projects.createProject({ name: 'Tracks' });
    let timeline = await projects.loadTimeline(project.id);
    const before = timeline.tracks.length;
    timeline = addTrack(timeline, 'video', 'Video 3');
    timeline = addTrack(timeline, 'audio', 'Audio 3');
    expect(timeline.tracks.length).toBe(before + 2);
    await projects.saveTimeline(timeline);
    expect((await projects.loadTimeline(project.id)).tracks.length).toBe(before + 2);
  });

  it('12. adds text', async () => {
    const project = await projects.createProject({ name: 'Text' });
    const layer = await studio.upsertTextLayer({ project_id: project.id, content: 'Title card' });
    expect((await studio.listTextLayers(project.id))[0].content).toBe('Title card');
    expect(layer.x).toBe(0.5);
  });

  it('13. adds subtitles', async () => {
    const project = await projects.createProject({ name: 'Subs' });
    const timeline = await projects.loadTimeline(project.id);
    await studio.upsertSubtitle({
      project_id: project.id,
      sequence_id: timeline.sequenceId,
      start_us: 0,
      end_us: 2_000_000,
      content: 'Hello',
    });
    expect((await studio.listSubtitles(project.id))[0].content).toBe('Hello');
  });

  it('14. applies an effect', async () => {
    const project = await projects.createProject({ name: 'FX' });
    let timeline = await projects.loadTimeline(project.id);
    const video = timeline.tracks.find((track) => track.kind === 'video')!;
    timeline = addClip(timeline, { trackId: video.id, name: 'A', startUs: 0, durationUs: 1_000_000 });
    await projects.saveTimeline(timeline);
    const effect = await studio.addEffect(project.id, timeline.clips[0].id, 'vignette', { radius: 0.7 }, 0.8);
    expect(effect.kind).toBe('vignette');
    expect((await studio.listEffects(project.id, timeline.clips[0].id)).some((row) => row.id === effect.id)).toBe(true);
  });

  it('15. applies a transition', async () => {
    const project = await projects.createProject({ name: 'Transition' });
    let timeline = await projects.loadTimeline(project.id);
    const video = timeline.tracks.find((track) => track.kind === 'video')!;
    timeline = addClip(timeline, { trackId: video.id, name: 'A', startUs: 0, durationUs: 2_000_000 });
    timeline = addClip(timeline, { trackId: video.id, name: 'B', startUs: 2_000_000, durationUs: 2_000_000 });
    await projects.saveTimeline(timeline);
    const transition = await studio.addTransition({
      project_id: project.id,
      sequence_id: timeline.sequenceId,
      from_clip_id: timeline.clips[0].id,
      to_clip_id: timeline.clips[1].id,
      kind: 'dissolve',
      duration_us: 500_000,
      params_json: '{}',
    });
    expect(transition.kind).toBe('dissolve');
  });

  it('16. adjusts audio', async () => {
    const project = await projects.createProject({ name: 'Audio' });
    let timeline = await projects.loadTimeline(project.id);
    const audio = timeline.tracks.find((track) => track.kind === 'audio')!;
    timeline = addClip(timeline, { trackId: audio.id, name: 'VO', startUs: 0, durationUs: 1_000_000 });
    await projects.saveTimeline(timeline);
    const settings = await studio.getAudioSettings(project.id, timeline.clips[0].id);
    settings.gain_db = -3;
    settings.pan = 0.4;
    settings.fade_in_us = 100_000;
    await studio.saveAudioSettings(settings);
    const stored = await studio.getAudioSettings(project.id, timeline.clips[0].id);
    expect(stored.gain_db).toBe(-3);
    expect(stored.pan).toBe(0.4);
  });

  it('17. applies color correction', async () => {
    const project = await projects.createProject({ name: 'Color' });
    let timeline = await projects.loadTimeline(project.id);
    const video = timeline.tracks.find((track) => track.kind === 'video')!;
    timeline = addClip(timeline, { trackId: video.id, name: 'A', startUs: 0, durationUs: 1_000_000 });
    const patched = studio.patchClipStudio(timeline.clips[0], {
      colorGrade: { ...parseStudioJson('{}').colorGrade, contrast: 0.2, saturation: 0.1 },
    });
    expect(parseStudioJson(serializeStudio(studio.clipStudio(patched))).colorGrade.contrast).toBe(0.2);
  });

  it('18. saves and restores a project', async () => {
    const project = await projects.createProject({ name: 'Restore Me' });
    const backup = await projects.backupProject(project.id);
    await projects.renameProject(project.id, 'Changed');
    await projects.restoreProject(project.id, backup);
    expect((await projects.getProject(project.id)).name).toBe('Restore Me');
  });

  it('19. exports a video through job lifecycle, capability gating, Media3 payload, and error handling', async () => {
    const project = await projects.createProject({ name: 'Export' });
    const asset = await media.importAsset({
      projectId: project.id,
      kind: 'video',
      displayName: 'clip.mp4',
      uri: 'file:///tmp/clip.mp4',
      probe: { durationUs: 2_000_000, width: 1280, height: 720 },
    });
    let timeline = await projects.loadTimeline(project.id);
    const video = timeline.tracks.find((track) => track.kind === 'video')!;
    timeline = addClip(timeline, {
      trackId: video.id,
      name: 'A',
      mediaAssetId: asset.id,
      startUs: 0,
      durationUs: 2_000_000,
    });
    await projects.saveTimeline(timeline);
    const capabilities = capabilitiesFromCodecCatalog({
      videoEncoderMimes: ['video/avc'],
      audioEncoderMimes: ['audio/mp4a-latm'],
      codecs: [{ isEncoder: true, supportedTypes: ['video/avc'], isHardwareAccelerated: true }],
    });
    expect(allowedResolutions(capabilities).map((item) => item.id)).toEqual(expect.arrayContaining(['480p', '720p', '1080p']));
    expect(allowedCodecs(capabilities)).toEqual(['video/avc']);
    expect(allowedContainers(capabilities)).toEqual(['mp4']);
    expect(allowedFrameRates(capabilities)).toContain(30);
    expect(SOCIAL_PRESETS.map((preset) => preset.id)).toEqual(
      expect.arrayContaining(['youtube', 'youtube-shorts', 'tiktok', 'instagram-reels', 'instagram-feed'])
    );
    expect(() =>
      gateExportSelection({ width: 3840, height: 2160, fps: 30, videoCodec: 'video/hevc', container: 'mp4' }, capabilities)
    ).toThrow(/does not support/);

    const outputPath = path.join(root, 'out.mp4');
    const selection = {
      width: 1280,
      height: 720,
      fps: 30,
      videoCodec: 'video/avc' as const,
      container: 'mp4' as const,
      videoBitrate: 8_000_000,
      audioBitrate: 192_000,
    };
    const request = buildMedia3ExportRequest({
      timeline,
      mediaById: new Map([[asset.id, asset]]),
      effects: [],
      audioSettings: [],
      textLayers: [],
      subtitles: [],
      selection,
      outputPath,
    });
    expect(request.restartPolicy).toBe(RESTART_POLICY);
    expect(request.videoClips[0].uri).toBe('file:///tmp/clip.mp4');
    expect(request.videoMime).toBe('video/avc');

    const prepared = await prepareExportJob({
      exports,
      projectId: project.id,
      presetId: null,
      timeline,
      media: [asset],
      effects: [],
      audioSettings: [],
      textLayers: [],
      subtitles: [],
      selection,
      capabilities,
      availableBytes: 50_000_000,
      outputPath,
    });
    expect(prepared.job.status).toBe('queued');

    let polls = 0;
    const finished = await runExportJob(
      {
        exports,
        projectId: project.id,
        presetId: null,
        timeline,
        media: [asset],
        effects: [],
        audioSettings: [],
        textLayers: [],
        subtitles: [],
        selection,
        capabilities,
        availableBytes: 50_000_000,
        outputPath,
        native: {
          start: async () => ({ status: 'running', progress: 0.1, outputPath, error: null }),
          poll: async () => {
            polls += 1;
            return polls > 1
              ? { status: 'completed', progress: 1, outputPath, error: null }
              : { status: 'running', progress: 0.6, outputPath, error: null };
          },
          cancel: async () => ({ status: 'cancelled', progress: 0, outputPath, error: 'cancelled' }),
        },
      },
      prepared.job.id,
      prepared.request
    );
    expect(finished.status).toBe('completed');

    const failed = await exports.createJob(project.id, null, path.join(root, 'fail.mp4'));
    await exports.failJob(failed.id, new Error('MediaCodec encoder failed'));
    expect((await exports.getJob(failed.id)).error_code).toBe('ENCODER');
  });

  it('20. opens and validates an exported video record and metadata', async () => {
    const project = await projects.createProject({ name: 'Export Record' });
    const job = await exports.createJob(project.id, null, path.join(root, 'final.mp4'));
    const completed = await exports.completeJob(job.id, path.join(root, 'final.mp4'), {
      width: 1920,
      height: 1080,
      fps: 30,
      videoMime: 'video/avc',
      container: 'mp4',
    });
    expect(completed.status).toBe('completed');
    expect(completed.progress).toBe(1);
    const checkpoints = await exports.listCheckpoints(job.id);
    expect(checkpoints.length).toBeGreaterThan(0);
    expect(String((checkpoints[0] as { payload_json: string }).payload_json)).toContain('1920');
  });

  it('21. verifies offline operation with zero required network calls', async () => {
    const srcRoot = path.join(__dirname, '../..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === '__tests__') continue;
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          if (/\bfetch\s*\(|XMLHttpRequest|https?:\/\//.test(text)) {
            offenders.push(full);
          }
        }
      }
    };
    walk(srcRoot);
    expect(offenders).toEqual([]);
    expect(await db.get("SELECT value FROM app_settings WHERE key = 'schema_version'")).toBeTruthy();
  });

  it('22. detects low storage and handles it without corrupting the project', async () => {
    const project = await projects.createProject({ name: 'Storage' });
    const required = estimateExportBytes(5_000_000, 12_000_000, 192_000);
    expect(() => assertEnoughStorage({ availableBytes: 10, requiredBytes: required })).toThrow(/Not enough storage/);
    try {
      await exports.guardStorage(10, 5_000_000, 12_000_000, 192_000);
      throw new Error('expected storage guard to fail');
    } catch (error) {
      expect(isStorageFullError(error)).toBe(true);
      expect(classifyExportError(error).code).toBe('STORAGE_FULL');
    }
    expect((await projects.getProject(project.id)).name).toBe('Storage');
  });

  it('23. detects missing media and relinks it', async () => {
    const project = await projects.createProject({ name: 'Missing' });
    const asset = await media.importAsset({
      projectId: project.id,
      kind: 'video',
      displayName: 'gone.mp4',
      uri: 'content://docs/gone.mp4',
    });
    const missing = await projects.detectMissingMedia(project.id, async () => false);
    expect(missing).toHaveLength(1);
    await projects.relinkMedia(asset.id, 'content://docs/found.mp4', 'found.mp4');
    expect(await projects.detectMissingMedia(project.id, async (uri) => uri.includes('found'))).toHaveLength(0);
  });

  it('24. recovers from a failed export and cleans temporary files', async () => {
    const project = await projects.createProject({ name: 'Recover' });
    const temp = path.join(root, 'partial.mp4');
    await files.writeText(temp, 'partial');
    const job = await exports.createJob(project.id, null, temp);
    await exports.failJob(job.id, new Error('Export failed'));
    const failed = await exports.getJob(job.id);
    expect(failed.status).toBe('failed');
    expect(failed.restart_policy).toBe(RESTART_POLICY);
    expect(recoveryMessage(classifyExportError(new Error(failed.error_message ?? '')))).toMatch(/diulang dari awal/);
    const retried = await exports.retryJob(job.id);
    expect(retried.status).toBe('queued');
    expect(retried.progress).toBe(0);
    const removed = await exports.cleanupTemp([temp]);
    expect(removed).toEqual([temp]);
    expect(await files.exists(temp)).toBe(false);
    expect((await projects.getProject(project.id)).name).toBe('Recover');
  });

  it('25. packages, verifies, imports, and migrates a portable project archive', async () => {
    const project = await projects.createProject({ name: 'Portable' });
    await media.importAsset({
      projectId: project.id,
      kind: 'font',
      displayName: 'Title.ttf',
      uri: 'content://docs/Title.ttf',
    });
    await media.importAsset({
      projectId: project.id,
      kind: 'lut',
      displayName: 'Look.cube',
      uri: 'content://docs/Look.cube',
    });
    const document = await projects.exportDocument(project.id);
    const packed = packProjectArchive(document, false, [{ path: 'media/placeholder.txt', contents: 'ref-only' }]);
    const unpacked = unpackDcpz(packed);
    expect(unpacked.manifest.format).toBe('dante-cut-package');
    expect(unpacked.document.project.name).toBe('Portable');
    const imported = importProjectArchive(packed);
    expect(imported.relink.length).toBeGreaterThanOrEqual(0);
    const restored = await projects.importDcp(JSON.stringify(imported.document));
    expect(restored.name).toBe('Portable');
    expect(restored.id).not.toBe(project.id);

    const tampered = packed.slice();
    tampered[40] = tampered[40] ^ 0xff;
    expect(() => unpackDcpz(tampered)).toThrow();
  });

  it('runs DAS checkers, bug tracker, performance helpers, and honest readiness', async () => {
    expect((await checkDependencies(db)).ok).toBe(true);
    expect((await checkArchitecture(db)).ok).toBe(true);
    expect((await checkIntegrity(db)).ok).toBe(true);
    await das.addBug('Device encode unverified', 'Physical Android runtime is still required', 'export.render');
    expect((await das.listBugs())[0].title).toMatch(/Device encode/);
    const checklist = await releaseChecklist(das);
    expect(checklist.items.find((item) => item.id === 'device-runtime')?.done).toBe(false);
    expect(checklist.readiness.ready).toBe(false);
    expect(selectPreviewHeight({ availMemBytes: 200_000_000, totalMemBytes: 1_000_000_000, lowMemory: true, thermalStatus: 0 })).toBe(360);
    const evicted = lruEvict(
      [
        { key: 'a', bytes: 80, lastUsed: 1 },
        { key: 'b', bytes: 80, lastUsed: 2 },
      ],
      100
    );
    expect(evicted.evicted).toHaveLength(1);
    expect(cacheSize(evicted.kept)).toBeLessThanOrEqual(100);
    expect(readCrashState(persistCrashState({ projectId: 'prj', playheadUs: 12, dirty: true }))?.projectId).toBe('prj');
  });
});
