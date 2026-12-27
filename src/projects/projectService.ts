import { DcpDocument, parseDcp, serializeDcp, DCP_FORMAT, DCP_SCHEMA_VERSION } from '../dcp/format';
import { SqlClient } from '../db/sqlClient';
import { SCHEMA_VERSION } from '../db/schema';
import { createId, nowIso } from '../domain/ids';
import {
  ClipRecord,
  MediaAssetRecord,
  ProjectRecord,
  SequenceRecord,
  TrackRecord,
} from '../domain/types';
import { FileStore } from '../storage/fileStore';
import { writeAtomicSnapshot } from '../storage/atomicAutosave';
import { createEmptyTimeline } from '../timeline/engine';
import { TimelineState } from '../domain/types';

export type CreateProjectInput = {
  name: string;
  width?: number;
  height?: number;
  fpsNum?: number;
  fpsDen?: number;
};

export type IntegrityReport = {
  ok: boolean;
  missingMedia: MediaAssetRecord[];
  orphanClips: string[];
  issues: string[];
};

const DEFAULT_TRACKS: Array<{ kind: TrackRecord['kind']; name: string }> = [
  { kind: 'video', name: 'Video 1' },
  { kind: 'video', name: 'Video 2' },
  { kind: 'audio', name: 'Audio 1' },
  { kind: 'audio', name: 'Audio 2' },
  { kind: 'text', name: 'Text 1' },
  { kind: 'image', name: 'Images' },
  { kind: 'overlay', name: 'Overlay 1' },
];

export class ProjectService {
  constructor(
    private readonly db: SqlClient,
    private readonly files: FileStore,
    private readonly rootDir: string
  ) {}

  async listProjects(): Promise<ProjectRecord[]> {
    return this.db.all<ProjectRecord>('SELECT * FROM projects ORDER BY updated_at DESC');
  }

  async getProject(projectId: string): Promise<ProjectRecord> {
    const project = await this.db.get<ProjectRecord>('SELECT * FROM projects WHERE id = ?', [projectId]);
    if (!project) {
      throw new Error(`Project ${projectId} was not found`);
    }
    return project;
  }

  async createProject(input: CreateProjectInput): Promise<ProjectRecord> {
    const timestamp = nowIso();
    const project: ProjectRecord = {
      id: createId('prj'),
      name: input.name.trim() || 'Untitled Project',
      width: input.width ?? 1920,
      height: input.height ?? 1080,
      fps_num: input.fpsNum ?? 30,
      fps_den: input.fpsDen ?? 1,
      sample_rate: 48000,
      thumbnail_path: null,
      duration_us: 0,
      schema_version: SCHEMA_VERSION,
      created_at: timestamp,
      updated_at: timestamp,
      last_opened_at: timestamp,
      notes: null,
    };
    const sequenceId = createId('seq');
    await this.db.withTransaction(async () => {
      await this.db.run(
        `INSERT INTO projects (
          id, name, width, height, fps_num, fps_den, sample_rate, thumbnail_path, duration_us,
          schema_version, created_at, updated_at, last_opened_at, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          project.id,
          project.name,
          project.width,
          project.height,
          project.fps_num,
          project.fps_den,
          project.sample_rate,
          project.thumbnail_path,
          project.duration_us,
          project.schema_version,
          project.created_at,
          project.updated_at,
          project.last_opened_at,
          project.notes,
        ]
      );
      await this.db.run(
        `INSERT INTO sequences (id, project_id, name, is_root, duration_us, created_at, updated_at)
         VALUES (?, ?, ?, 1, 0, ?, ?)`,
        [sequenceId, project.id, 'Main Sequence', timestamp, timestamp]
      );
      for (const [index, track] of DEFAULT_TRACKS.entries()) {
        await this.db.run(
          `INSERT INTO tracks (
            id, sequence_id, kind, name, sort_index, locked, hidden, muted, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`,
          [createId('trk'), sequenceId, track.kind, track.name, index, timestamp, timestamp]
        );
      }
      await this.db.run(
        `INSERT INTO export_presets (
          id, project_id, name, width, height, fps_num, fps_den, video_codec, audio_codec, bitrate, container, is_default
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          createId('exp'),
          project.id,
          'Project Default',
          project.width,
          project.height,
          project.fps_num,
          project.fps_den,
          'video/avc',
          'audio/mp4a-latm',
          12_000_000,
          'mp4',
        ]
      );
    });
    await this.manualSave(project.id, 'Initial save');
    return project;
  }

  async openProject(projectId: string): Promise<ProjectRecord> {
    const timestamp = nowIso();
    await this.db.run('UPDATE projects SET last_opened_at = ?, updated_at = ? WHERE id = ?', [
      timestamp,
      timestamp,
      projectId,
    ]);
    return this.getProject(projectId);
  }

  async renameProject(projectId: string, name: string): Promise<ProjectRecord> {
    await this.db.run('UPDATE projects SET name = ?, updated_at = ? WHERE id = ?', [
      name.trim() || 'Untitled Project',
      nowIso(),
      projectId,
    ]);
    return this.getProject(projectId);
  }

  async updateProjectSettings(
    projectId: string,
    patch: Partial<Pick<ProjectRecord, 'width' | 'height' | 'fps_num' | 'fps_den' | 'notes' | 'thumbnail_path'>>
  ): Promise<ProjectRecord> {
    const project = await this.getProject(projectId);
    await this.db.run(
      `UPDATE projects SET width = ?, height = ?, fps_num = ?, fps_den = ?, notes = ?, thumbnail_path = ?, updated_at = ?
       WHERE id = ?`,
      [
        patch.width ?? project.width,
        patch.height ?? project.height,
        patch.fps_num ?? project.fps_num,
        patch.fps_den ?? project.fps_den,
        patch.notes ?? project.notes,
        patch.thumbnail_path ?? project.thumbnail_path,
        nowIso(),
        projectId,
      ]
    );
    return this.getProject(projectId);
  }

  async duplicateProject(projectId: string): Promise<ProjectRecord> {
    const document = await this.exportDocument(projectId);
    document.project = {
      ...document.project,
      id: createId('prj'),
      name: `${String(document.project.name)} Copy`,
    };
    return this.importDocument(document, { preserveIds: false });
  }

  async deleteProject(projectId: string): Promise<void> {
    await this.getProject(projectId);
    await this.db.run('DELETE FROM projects WHERE id = ?', [projectId]);
    await this.files.remove(this.projectDir(projectId));
  }

  async loadTimeline(projectId: string): Promise<TimelineState> {
    const project = await this.getProject(projectId);
    const sequence = await this.rootSequence(projectId);
    const tracks = await this.db.all<TrackRecord>(
      'SELECT * FROM tracks WHERE sequence_id = ? ORDER BY sort_index ASC',
      [sequence.id]
    );
    const clips = await this.db.all<ClipRecord>(
      `SELECT clips.* FROM clips
       INNER JOIN tracks ON tracks.id = clips.track_id
       WHERE tracks.sequence_id = ?
       ORDER BY clips.start_us ASC`,
      [sequence.id]
    );
    const timeline = createEmptyTimeline({
      projectId,
      sequenceId: sequence.id,
      fpsNum: project.fps_num,
      fpsDen: project.fps_den,
      tracks,
    });
    timeline.clips = clips.map((clip) => ({ ...clip, studio_json: clip.studio_json ?? '{}' }));
    const markers = await this.db.all<{ id: string; time_us: number; label: string }>(
      'SELECT id, time_us, label FROM timeline_markers WHERE sequence_id = ? ORDER BY time_us ASC',
      [sequence.id]
    );
    timeline.markers = markers.map((marker) => ({
      id: marker.id,
      timeUs: marker.time_us,
      label: marker.label,
    }));
    return timeline;
  }

  async saveTimeline(state: TimelineState): Promise<void> {
    const timestamp = nowIso();
    await this.db.withTransaction(async () => {
      const existingTracks = await this.db.all<{ id: string }>(
        'SELECT id FROM tracks WHERE sequence_id = ?',
        [state.sequenceId]
      );
      const nextTrackIds = new Set(state.tracks.map((track) => track.id));
      for (const track of existingTracks) {
        if (!nextTrackIds.has(track.id)) {
          await this.db.run('DELETE FROM tracks WHERE id = ?', [track.id]);
        }
      }
      for (const track of state.tracks) {
        await this.db.run(
          `INSERT INTO tracks (
            id, sequence_id, kind, name, sort_index, locked, hidden, muted, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            kind = excluded.kind,
            name = excluded.name,
            sort_index = excluded.sort_index,
            locked = excluded.locked,
            hidden = excluded.hidden,
            muted = excluded.muted,
            updated_at = excluded.updated_at`,
          [
            track.id,
            track.sequence_id,
            track.kind,
            track.name,
            track.sort_index,
            track.locked,
            track.hidden,
            track.muted,
            track.created_at,
            timestamp,
          ]
        );
      }
      const existingClips = await this.db.all<{ id: string }>(
        `SELECT clips.id FROM clips INNER JOIN tracks ON tracks.id = clips.track_id WHERE tracks.sequence_id = ?`,
        [state.sequenceId]
      );
      const nextClipIds = new Set(state.clips.map((clip) => clip.id));
      for (const clip of existingClips) {
        if (!nextClipIds.has(clip.id)) {
          await this.db.run('DELETE FROM clips WHERE id = ?', [clip.id]);
        }
      }
      for (const clip of state.clips) {
        await this.db.run(
          `INSERT INTO clips (
            id, track_id, media_asset_id, name, start_us, duration_us, in_us, out_us, group_id,
            speed, opacity, volume, studio_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            track_id = excluded.track_id,
            media_asset_id = excluded.media_asset_id,
            name = excluded.name,
            start_us = excluded.start_us,
            duration_us = excluded.duration_us,
            in_us = excluded.in_us,
            out_us = excluded.out_us,
            group_id = excluded.group_id,
            speed = excluded.speed,
            opacity = excluded.opacity,
            volume = excluded.volume,
            studio_json = excluded.studio_json,
            updated_at = excluded.updated_at`,
          [
            clip.id,
            clip.track_id,
            clip.media_asset_id,
            clip.name,
            clip.start_us,
            clip.duration_us,
            clip.in_us,
            clip.out_us,
            clip.group_id,
            clip.speed,
            clip.opacity,
            clip.volume,
            clip.studio_json ?? '{}',
            clip.created_at,
            timestamp,
          ]
        );
      }
      await this.db.run('DELETE FROM timeline_markers WHERE sequence_id = ?', [state.sequenceId]);
      for (const marker of state.markers) {
        await this.db.run(
          'INSERT INTO timeline_markers (id, sequence_id, time_us, label) VALUES (?, ?, ?, ?)',
          [marker.id, state.sequenceId, marker.timeUs, marker.label]
        );
      }
      const duration = state.clips.reduce((max, clip) => Math.max(max, clip.start_us + clip.duration_us), 0);
      await this.db.run('UPDATE sequences SET duration_us = ?, updated_at = ? WHERE id = ?', [
        duration,
        timestamp,
        state.sequenceId,
      ]);
      await this.db.run('UPDATE projects SET duration_us = ?, updated_at = ? WHERE id = ?', [
        duration,
        timestamp,
        state.projectId,
      ]);
    });
  }

  async autosave(projectId: string): Promise<string> {
    const path = this.files.join(this.projectDir(projectId), 'autosave.dcp');
    await this.writeSnapshot(projectId, 'autosave', path);
    await this.recordVersion(projectId, 'Autosave', path);
    try {
      await this.db.run('UPDATE projects SET clean_shutdown = 0, last_snapshot_sha = ?, updated_at = ? WHERE id = ?', [
        path,
        nowIso(),
        projectId,
      ]);
      await this.db.run('INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)', [
        'clean_shutdown',
        '0',
        nowIso(),
      ]);
    } catch {
      // Older databases without recovery columns still autosave the snapshot.
    }
    return path;
  }

  async manualSave(projectId: string, label = 'Manual save'): Promise<string> {
    const path = this.files.join(this.projectDir(projectId), 'project.dcp');
    await this.writeSnapshot(projectId, label, path);
    await this.recordVersion(projectId, label, path);
    return path;
  }

  async backupProject(projectId: string): Promise<string> {
    const stamp = nowIso().replace(/[:.]/g, '-');
    const path = this.files.join(this.projectDir(projectId), 'backups', `${stamp}.dcp`);
    await this.writeSnapshot(projectId, 'Backup', path);
    await this.recordVersion(projectId, 'Backup', path);
    return path;
  }

  async restoreProject(projectId: string, dcpPath: string): Promise<ProjectRecord> {
    const document = parseDcp(await this.files.readText(dcpPath));
    if (String(document.project.id) !== projectId) {
      document.project.id = projectId;
    }
    await this.replaceProjectFromDocument(document);
    await this.writeSnapshot(projectId, 'Restore', this.files.join(this.projectDir(projectId), 'project.dcp'));
    await this.recordVersion(projectId, 'Restore', dcpPath);
    return this.getProject(projectId);
  }

  async saveHistory(projectId: string, raw: string): Promise<void> {
    await this.files.ensureDir(this.projectDir(projectId));
    await this.files.writeText(this.files.join(this.projectDir(projectId), 'history.json'), raw);
  }

  async loadHistory(projectId: string): Promise<string | null> {
    const path = this.files.join(this.projectDir(projectId), 'history.json');
    if (!(await this.files.exists(path))) {
      return null;
    }
    return this.files.readText(path);
  }

  async listVersions(projectId: string) {
    return this.db.all<{
      id: string;
      version_index: number;
      label: string;
      dcp_path: string;
      created_at: string;
    }>('SELECT * FROM project_versions WHERE project_id = ? ORDER BY version_index DESC', [projectId]);
  }

  async exportDcp(projectId: string, destinationPath: string): Promise<string> {
    await this.writeSnapshot(projectId, 'Export', destinationPath);
    return destinationPath;
  }

  async importDcp(raw: string): Promise<ProjectRecord> {
    return this.importDocument(parseDcp(raw), { preserveIds: false });
  }

  async detectMissingMedia(
    projectId: string,
    probe: (uri: string) => Promise<boolean>
  ): Promise<MediaAssetRecord[]> {
    const assets = await this.db.all<MediaAssetRecord>(
      'SELECT * FROM media_assets WHERE project_id = ?',
      [projectId]
    );
    const missing: MediaAssetRecord[] = [];
    for (const asset of assets) {
      const available = await probe(asset.uri);
      await this.db.run('UPDATE media_assets SET missing = ?, updated_at = ? WHERE id = ?', [
        available ? 0 : 1,
        nowIso(),
        asset.id,
      ]);
      if (!available) {
        missing.push({ ...asset, missing: 1 });
      }
    }
    return missing;
  }

  async relinkMedia(assetId: string, uri: string, displayName?: string): Promise<void> {
    await this.db.run(
      'UPDATE media_assets SET uri = ?, display_name = COALESCE(?, display_name), missing = 0, updated_at = ? WHERE id = ?',
      [uri, displayName ?? null, nowIso(), assetId]
    );
  }

  async checkIntegrity(projectId: string): Promise<IntegrityReport> {
    const issues: string[] = [];
    const project = await this.getProject(projectId);
    if (project.schema_version !== SCHEMA_VERSION) {
      issues.push(`Project schema ${project.schema_version} does not match app schema ${SCHEMA_VERSION}`);
    }
    const sequences = await this.db.all<SequenceRecord>('SELECT * FROM sequences WHERE project_id = ?', [
      projectId,
    ]);
    if (sequences.length === 0) {
      issues.push('Project has no sequences');
    }
    const missingMedia = await this.db.all<MediaAssetRecord>(
      'SELECT * FROM media_assets WHERE project_id = ? AND missing = 1',
      [projectId]
    );
    const orphanClips = await this.db.all<{ id: string }>(
      `SELECT clips.id FROM clips
       LEFT JOIN tracks ON tracks.id = clips.track_id
       LEFT JOIN sequences ON sequences.id = tracks.sequence_id
       WHERE sequences.project_id = ? AND clips.media_asset_id IS NOT NULL
         AND clips.media_asset_id NOT IN (SELECT id FROM media_assets)`,
      [projectId]
    );
    if (missingMedia.length > 0) {
      issues.push(`${missingMedia.length} media asset(s) are missing`);
    }
    if (orphanClips.length > 0) {
      issues.push(`${orphanClips.length} clip(s) reference missing media rows`);
    }
    return {
      ok: issues.length === 0,
      missingMedia,
      orphanClips: orphanClips.map((row) => row.id),
      issues,
    };
  }

  async exportDocument(projectId: string): Promise<DcpDocument> {
    const project = await this.getProject(projectId);
    const sequences = await this.db.all<SequenceRecord>('SELECT * FROM sequences WHERE project_id = ?', [
      projectId,
    ]);
    const sequenceIds = sequences.map((sequence) => sequence.id);
    const tracks = sequenceIds.length
      ? await this.db.all<TrackRecord>(
          `SELECT * FROM tracks WHERE sequence_id IN (${sequenceIds.map(() => '?').join(',')})`,
          sequenceIds
        )
      : [];
    const trackIds = tracks.map((track) => track.id);
    const clips = trackIds.length
      ? await this.db.all<ClipRecord>(
          `SELECT * FROM clips WHERE track_id IN (${trackIds.map(() => '?').join(',')})`,
          trackIds
        )
      : [];
    const mediaAssets = await this.db.all<MediaAssetRecord>(
      'SELECT * FROM media_assets WHERE project_id = ?',
      [projectId]
    );
    const markers = sequenceIds.length
      ? await this.db.all(
          `SELECT * FROM timeline_markers WHERE sequence_id IN (${sequenceIds.map(() => '?').join(',')})`,
          sequenceIds
        )
      : [];
    return {
      format: DCP_FORMAT,
      schemaVersion: DCP_SCHEMA_VERSION,
      savedAt: nowIso(),
      project: project as unknown as Record<string, unknown>,
      sequences: sequences as unknown as Record<string, unknown>[],
      tracks: tracks as unknown as Record<string, unknown>[],
      clips: clips as unknown as Record<string, unknown>[],
      mediaAssets: mediaAssets as unknown as Record<string, unknown>[],
      effects: await this.db.all('SELECT * FROM effects WHERE project_id = ?', [projectId]),
      keyframes: await this.db.all('SELECT * FROM keyframes WHERE project_id = ?', [projectId]),
      transitions: await this.db.all('SELECT * FROM transitions WHERE project_id = ?', [projectId]),
      textLayers: await this.db.all('SELECT * FROM text_layers WHERE project_id = ?', [projectId]),
      subtitles: await this.db.all('SELECT * FROM subtitles WHERE project_id = ?', [projectId]),
      audioSettings: await this.db.all('SELECT * FROM audio_settings WHERE project_id = ?', [projectId]),
      exportPresets: await this.db.all('SELECT * FROM export_presets WHERE project_id = ?', [projectId]),
      fonts: mediaAssets.filter((asset) => asset.kind === 'font') as unknown as Record<string, unknown>[],
      luts: mediaAssets.filter((asset) => asset.kind === 'lut') as unknown as Record<string, unknown>[],
      markers: markers as Record<string, unknown>[],
    };
  }

  private async importDocument(
    document: DcpDocument,
    options: { preserveIds: boolean }
  ): Promise<ProjectRecord> {
    const remap = new Map<string, string>();
    const mapId = (id: string, prefix: string) => {
      if (options.preserveIds) {
        return id;
      }
      if (!remap.has(id)) {
        remap.set(id, createId(prefix));
      }
      return remap.get(id)!;
    };

    const projectId = mapId(String(document.project.id), 'prj');
    const timestamp = nowIso();
    await this.db.withTransaction(async () => {
      await this.insertProjectRow(document.project, projectId, timestamp);
      for (const asset of document.mediaAssets) {
        await this.insertMediaRow(asset, mapId(String(asset.id), 'med'), projectId, timestamp);
      }
      for (const sequence of document.sequences) {
        await this.db.run(
          `INSERT INTO sequences (id, project_id, name, is_root, duration_us, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            mapId(String(sequence.id), 'seq'),
            projectId,
            sequence.name,
            sequence.is_root,
            sequence.duration_us,
            timestamp,
            timestamp,
          ]
        );
      }
      for (const track of document.tracks) {
        await this.db.run(
          `INSERT INTO tracks (
            id, sequence_id, kind, name, sort_index, locked, hidden, muted, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            mapId(String(track.id), 'trk'),
            mapId(String(track.sequence_id), 'seq'),
            track.kind,
            track.name,
            track.sort_index,
            track.locked,
            track.hidden,
            track.muted,
            timestamp,
            timestamp,
          ]
        );
      }
      for (const clip of document.clips) {
        await this.db.run(
          `INSERT INTO clips (
            id, track_id, media_asset_id, name, start_us, duration_us, in_us, out_us, group_id,
            speed, opacity, volume, studio_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            mapId(String(clip.id), 'clp'),
            mapId(String(clip.track_id), 'trk'),
            clip.media_asset_id ? mapId(String(clip.media_asset_id), 'med') : null,
            clip.name,
            clip.start_us,
            clip.duration_us,
            clip.in_us,
            clip.out_us,
            clip.group_id,
            clip.speed,
            clip.opacity,
            clip.volume,
            clip.studio_json ?? '{}',
            timestamp,
            timestamp,
          ]
        );
      }
      await this.importRelatedRows(document, projectId, mapId);
    });
    await this.manualSave(projectId, 'Imported .dcp');
    return this.getProject(projectId);
  }

  private async replaceProjectFromDocument(document: DcpDocument): Promise<void> {
    const projectId = String(document.project.id);
    const timestamp = nowIso();
    await this.db.withTransaction(async () => {
      await this.db.run('DELETE FROM sequences WHERE project_id = ?', [projectId]);
      await this.db.run('DELETE FROM media_assets WHERE project_id = ?', [projectId]);
      await this.db.run('DELETE FROM effects WHERE project_id = ?', [projectId]);
      await this.db.run('DELETE FROM keyframes WHERE project_id = ?', [projectId]);
      await this.db.run('DELETE FROM transitions WHERE project_id = ?', [projectId]);
      await this.db.run('DELETE FROM text_layers WHERE project_id = ?', [projectId]);
      await this.db.run('DELETE FROM subtitles WHERE project_id = ?', [projectId]);
      await this.db.run('DELETE FROM audio_settings WHERE project_id = ?', [projectId]);
      await this.db.run('DELETE FROM export_presets WHERE project_id = ?', [projectId]);
      await this.db.run(
        `UPDATE projects SET name = ?, width = ?, height = ?, fps_num = ?, fps_den = ?, sample_rate = ?,
          thumbnail_path = ?, duration_us = ?, schema_version = ?, updated_at = ?, notes = ?
         WHERE id = ?`,
        [
          document.project.name,
          document.project.width,
          document.project.height,
          document.project.fps_num,
          document.project.fps_den,
          document.project.sample_rate ?? 48000,
          document.project.thumbnail_path ?? null,
          document.project.duration_us ?? 0,
          SCHEMA_VERSION,
          timestamp,
          document.project.notes ?? null,
          projectId,
        ]
      );
      const mapId = (id: string) => id;
      for (const asset of document.mediaAssets) {
        await this.insertMediaRow(asset, String(asset.id), projectId, timestamp);
      }
      for (const sequence of document.sequences) {
        await this.db.run(
          `INSERT INTO sequences (id, project_id, name, is_root, duration_us, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            sequence.id,
            projectId,
            sequence.name,
            sequence.is_root,
            sequence.duration_us,
            timestamp,
            timestamp,
          ]
        );
      }
      for (const track of document.tracks) {
        await this.db.run(
          `INSERT INTO tracks (
            id, sequence_id, kind, name, sort_index, locked, hidden, muted, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            track.id,
            track.sequence_id,
            track.kind,
            track.name,
            track.sort_index,
            track.locked,
            track.hidden,
            track.muted,
            timestamp,
            timestamp,
          ]
        );
      }
      for (const clip of document.clips) {
        await this.db.run(
          `INSERT INTO clips (
            id, track_id, media_asset_id, name, start_us, duration_us, in_us, out_us, group_id,
            speed, opacity, volume, studio_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            clip.id,
            clip.track_id,
            clip.media_asset_id ?? null,
            clip.name,
            clip.start_us,
            clip.duration_us,
            clip.in_us,
            clip.out_us,
            clip.group_id,
            clip.speed,
            clip.opacity,
            clip.volume,
            clip.studio_json ?? '{}',
            timestamp,
            timestamp,
          ]
        );
      }
      await this.importRelatedRows(document, projectId, mapId);
    });
  }

  private async importRelatedRows(
    document: DcpDocument,
    projectId: string,
    mapId: (id: string, prefix: string) => string
  ): Promise<void> {
    for (const marker of document.markers ?? []) {
      await this.db.run(
        'INSERT INTO timeline_markers (id, sequence_id, time_us, label) VALUES (?, ?, ?, ?)',
        [
          mapId(String(marker.id), 'mrk'),
          mapId(String(marker.sequence_id), 'seq'),
          marker.time_us,
          marker.label,
        ]
      );
    }
    for (const effect of document.effects) {
      await this.db.run(
        `INSERT INTO effects (id, project_id, clip_id, kind, enabled, intensity, params_json, sort_index)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mapId(String(effect.id), 'fx'),
          projectId,
          effect.clip_id ? mapId(String(effect.clip_id), 'clp') : null,
          effect.kind,
          effect.enabled ?? 1,
          effect.intensity ?? 1,
          effect.params_json ?? '{}',
          effect.sort_index ?? 0,
        ]
      );
    }
    for (const keyframe of document.keyframes) {
      await this.db.run(
        `INSERT INTO keyframes (id, project_id, clip_id, effect_id, property, time_us, value_json, interpolation, curve_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mapId(String(keyframe.id), 'kf'),
          projectId,
          keyframe.clip_id ? mapId(String(keyframe.clip_id), 'clp') : null,
          keyframe.effect_id ? mapId(String(keyframe.effect_id), 'fx') : null,
          keyframe.property,
          keyframe.time_us,
          keyframe.value_json,
          keyframe.interpolation ?? 'linear',
          keyframe.curve_json ?? '{}',
        ]
      );
    }
    for (const transition of document.transitions) {
      await this.db.run(
        `INSERT INTO transitions (
          id, project_id, sequence_id, from_clip_id, to_clip_id, kind, duration_us, params_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mapId(String(transition.id), 'trn'),
          projectId,
          mapId(String(transition.sequence_id), 'seq'),
          transition.from_clip_id ? mapId(String(transition.from_clip_id), 'clp') : null,
          transition.to_clip_id ? mapId(String(transition.to_clip_id), 'clp') : null,
          transition.kind,
          transition.duration_us,
          transition.params_json ?? '{}',
        ]
      );
    }
    for (const layer of document.textLayers) {
      await this.db.run(
        `INSERT INTO text_layers (
          id, project_id, clip_id, content, font_family, font_uri, font_size, font_weight, color,
          stroke_color, stroke_width, shadow_json, background_json, alignment, letter_spacing,
          line_spacing, x, y, rotation, scale, animation_in, animation_out, template_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mapId(String(layer.id), 'txt'),
          projectId,
          layer.clip_id ? mapId(String(layer.clip_id), 'clp') : null,
          layer.content,
          layer.font_family ?? null,
          layer.font_uri ?? null,
          layer.font_size ?? 48,
          layer.font_weight ?? '600',
          layer.color ?? '#FFFFFF',
          layer.stroke_color ?? null,
          layer.stroke_width ?? 0,
          layer.shadow_json ?? null,
          layer.background_json ?? null,
          layer.alignment ?? 'center',
          layer.letter_spacing ?? 0,
          layer.line_spacing ?? 1,
          layer.x ?? 0.5,
          layer.y ?? 0.5,
          layer.rotation ?? 0,
          layer.scale ?? 1,
          layer.animation_in ?? 'none',
          layer.animation_out ?? 'none',
          layer.template_id ?? null,
        ]
      );
    }
    for (const subtitle of document.subtitles) {
      await this.db.run(
        `INSERT INTO subtitles (id, project_id, sequence_id, start_us, end_us, content, style_json, karaoke_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mapId(String(subtitle.id), 'sub'),
          projectId,
          mapId(String(subtitle.sequence_id), 'seq'),
          subtitle.start_us,
          subtitle.end_us,
          subtitle.content,
          subtitle.style_json ?? '{}',
          subtitle.karaoke_json ?? '[]',
        ]
      );
    }
    for (const audio of document.audioSettings) {
      await this.db.run(
        `INSERT INTO audio_settings (
          id, project_id, clip_id, track_id, gain_db, pan, fade_in_us, fade_out_us, muted, solo, eq_json, compressor_json,
          pitch, speed, mono, limiter_json, noise_json, duck_json, sync_offset_us, normalize, crossfade_us
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mapId(String(audio.id), 'aud'),
          projectId,
          audio.clip_id ? mapId(String(audio.clip_id), 'clp') : null,
          audio.track_id ? mapId(String(audio.track_id), 'trk') : null,
          audio.gain_db ?? 0,
          audio.pan ?? 0,
          audio.fade_in_us ?? 0,
          audio.fade_out_us ?? 0,
          audio.muted ?? 0,
          audio.solo ?? 0,
          audio.eq_json ?? null,
          audio.compressor_json ?? null,
          audio.pitch ?? 0,
          audio.speed ?? 1,
          audio.mono ?? 0,
          audio.limiter_json ?? null,
          audio.noise_json ?? null,
          audio.duck_json ?? null,
          audio.sync_offset_us ?? 0,
          audio.normalize ?? 0,
          audio.crossfade_us ?? 0,
        ]
      );
    }
    for (const preset of document.exportPresets) {
      await this.db.run(
        `INSERT INTO export_presets (
          id, project_id, name, width, height, fps_num, fps_den, video_codec, audio_codec, bitrate, container, is_default
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mapId(String(preset.id), 'exp'),
          projectId,
          preset.name,
          preset.width,
          preset.height,
          preset.fps_num,
          preset.fps_den,
          preset.video_codec,
          preset.audio_codec,
          preset.bitrate ?? null,
          preset.container ?? 'mp4',
          preset.is_default ?? 0,
        ]
      );
    }
  }

  private async insertProjectRow(
    project: Record<string, unknown>,
    projectId: string,
    timestamp: string
  ): Promise<void> {
    await this.db.run(
      `INSERT INTO projects (
        id, name, width, height, fps_num, fps_den, sample_rate, thumbnail_path, duration_us,
        schema_version, created_at, updated_at, last_opened_at, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        projectId,
        project.name,
        project.width,
        project.height,
        project.fps_num,
        project.fps_den,
        project.sample_rate ?? 48000,
        project.thumbnail_path ?? null,
        project.duration_us ?? 0,
        SCHEMA_VERSION,
        project.created_at ?? timestamp,
        timestamp,
        timestamp,
        project.notes ?? null,
      ]
    );
  }

  private async insertMediaRow(
    asset: Record<string, unknown>,
    assetId: string,
    projectId: string,
    timestamp: string
  ): Promise<void> {
    await this.db.run(
      `INSERT INTO media_assets (
        id, project_id, kind, display_name, uri, mime_type, duration_us, width, height, frame_rate,
        codec, audio_channels, sample_rate, file_size, thumbnail_path, favorite, last_used_at, missing,
        proxy_uri, use_proxy, waveform_path, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        assetId,
        projectId,
        asset.kind,
        asset.display_name,
        asset.uri,
        asset.mime_type ?? null,
        asset.duration_us ?? null,
        asset.width ?? null,
        asset.height ?? null,
        asset.frame_rate ?? null,
        asset.codec ?? null,
        asset.audio_channels ?? null,
        asset.sample_rate ?? null,
        asset.file_size ?? null,
        asset.thumbnail_path ?? null,
        asset.favorite ?? 0,
        asset.last_used_at ?? null,
        asset.missing ?? 0,
        asset.proxy_uri ?? null,
        asset.use_proxy ?? 0,
        asset.waveform_path ?? null,
        timestamp,
        timestamp,
      ]
    );
  }

  private async writeSnapshot(projectId: string, _label: string, path: string): Promise<string> {
    await this.files.ensureDir(this.projectDir(projectId));
    const document = await this.exportDocument(projectId);
    const body = serializeDcp(document);
    if (path.endsWith('autosave.dcp')) {
      await writeAtomicSnapshot(this.files, path, body, 5);
    } else {
      await this.files.writeText(path, body);
    }
    return path;
  }

  private async recordVersion(projectId: string, label: string, dcpPath: string): Promise<void> {
    const row = await this.db.get<{ max_index: number | null }>(
      'SELECT MAX(version_index) as max_index FROM project_versions WHERE project_id = ?',
      [projectId]
    );
    await this.db.run(
      `INSERT INTO project_versions (id, project_id, version_index, label, dcp_path, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [createId('ver'), projectId, (row?.max_index ?? 0) + 1, label, dcpPath, nowIso()]
    );
  }

  private async rootSequence(projectId: string): Promise<SequenceRecord> {
    const sequence = await this.db.get<SequenceRecord>(
      'SELECT * FROM sequences WHERE project_id = ? AND is_root = 1',
      [projectId]
    );
    if (!sequence) {
      throw new Error(`Project ${projectId} has no root sequence`);
    }
    return sequence;
  }

  projectDir(projectId: string): string {
    return this.files.join(this.rootDir, 'projects', projectId);
  }
}
