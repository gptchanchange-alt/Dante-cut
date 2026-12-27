import { SqlClient } from '../db/sqlClient';
import { createId, nowIso } from '../domain/ids';
import { FileStore } from '../storage/fileStore';
import { classifyExportError, RESTART_POLICY } from './recovery';
import { assertEnoughStorage, estimateExportBytes } from './storage';

export type ExportPresetRecord = {
  id: string;
  project_id: string | null;
  name: string;
  width: number;
  height: number;
  fps_num: number;
  fps_den: number;
  video_codec: string;
  audio_codec: string;
  bitrate: number | null;
  container: string;
  is_default: number;
  audio_bitrate?: number;
  aspect?: string;
  social_preset?: string | null;
};

export type RenderJobRecord = {
  id: string;
  project_id: string;
  preset_id: string | null;
  status: string;
  progress: number;
  output_uri: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  error_code?: string | null;
  restart_policy?: string;
};

export class ExportService {
  constructor(
    private readonly db: SqlClient,
    private readonly files?: FileStore
  ) {}

  async listPresets(projectId: string): Promise<ExportPresetRecord[]> {
    return this.db.all<ExportPresetRecord>(
      'SELECT * FROM export_presets WHERE project_id = ? ORDER BY is_default DESC, name ASC',
      [projectId]
    );
  }

  async createPreset(projectId: string, preset: Omit<ExportPresetRecord, 'id' | 'project_id' | 'is_default'> & { is_default?: number }): Promise<ExportPresetRecord> {
    const row: ExportPresetRecord = {
      id: createId('exp'),
      project_id: projectId,
      is_default: preset.is_default ?? 0,
      ...preset,
    };
    await this.db.run(
      `INSERT INTO export_presets (
        id, project_id, name, width, height, fps_num, fps_den, video_codec, audio_codec, bitrate, container, is_default,
        audio_bitrate, aspect, social_preset
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id, row.project_id, row.name, row.width, row.height, row.fps_num, row.fps_den, row.video_codec, row.audio_codec,
        row.bitrate, row.container, row.is_default, row.audio_bitrate ?? 192000, row.aspect ?? '16:9', row.social_preset ?? null,
      ]
    );
    return row;
  }

  async updatePreset(
    presetId: string,
    patch: Partial<Pick<ExportPresetRecord, 'name' | 'width' | 'height' | 'fps_num' | 'fps_den' | 'bitrate' | 'container' | 'video_codec' | 'audio_bitrate' | 'aspect' | 'social_preset'>>
  ): Promise<void> {
    const current = await this.db.get<ExportPresetRecord>('SELECT * FROM export_presets WHERE id = ?', [presetId]);
    if (!current) {
      throw new Error(`Export preset ${presetId} was not found`);
    }
    await this.db.run(
      `UPDATE export_presets SET name = ?, width = ?, height = ?, fps_num = ?, fps_den = ?, bitrate = ?, container = ?,
        video_codec = ?, audio_bitrate = ?, aspect = ?, social_preset = ?
       WHERE id = ?`,
      [
        patch.name ?? current.name,
        patch.width ?? current.width,
        patch.height ?? current.height,
        patch.fps_num ?? current.fps_num,
        patch.fps_den ?? current.fps_den,
        patch.bitrate ?? current.bitrate,
        patch.container ?? current.container,
        patch.video_codec ?? current.video_codec,
        patch.audio_bitrate ?? current.audio_bitrate ?? 192000,
        patch.aspect ?? current.aspect ?? '16:9',
        patch.social_preset ?? current.social_preset ?? null,
        presetId,
      ]
    );
  }

  async listJobs(projectId?: string): Promise<RenderJobRecord[]> {
    if (projectId) {
      return this.db.all<RenderJobRecord>(
        'SELECT * FROM render_jobs WHERE project_id = ? ORDER BY updated_at DESC',
        [projectId]
      );
    }
    return this.db.all<RenderJobRecord>('SELECT * FROM render_jobs ORDER BY updated_at DESC');
  }

  async listCheckpoints(jobId: string) {
    return this.db.all('SELECT * FROM render_checkpoints WHERE render_job_id = ? ORDER BY frame_index ASC', [jobId]);
  }

  async touchJob(jobId: string): Promise<void> {
    await this.db.run('UPDATE render_jobs SET updated_at = ? WHERE id = ?', [nowIso(), jobId]);
  }

  async createJob(projectId: string, presetId: string | null, outputUri: string): Promise<RenderJobRecord> {
    const timestamp = nowIso();
    const job: RenderJobRecord = {
      id: createId('job'),
      project_id: projectId,
      preset_id: presetId,
      status: 'queued',
      progress: 0,
      output_uri: outputUri,
      error_message: null,
      created_at: timestamp,
      updated_at: timestamp,
      error_code: null,
      restart_policy: RESTART_POLICY,
    };
    await this.db.run(
      `INSERT INTO render_jobs (id, project_id, preset_id, status, progress, output_uri, error_message, created_at, updated_at, error_code, restart_policy)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [job.id, job.project_id, job.preset_id, job.status, job.progress, job.output_uri, job.error_message, job.created_at, job.updated_at, job.error_code, job.restart_policy]
    );
    return job;
  }

  async updateJob(jobId: string, patch: Partial<Pick<RenderJobRecord, 'status' | 'progress' | 'output_uri' | 'error_message' | 'error_code'>>): Promise<RenderJobRecord> {
    const current = await this.getJob(jobId);
    const next = { ...current, ...patch, updated_at: nowIso() };
    await this.db.run(
      `UPDATE render_jobs SET status = ?, progress = ?, output_uri = ?, error_message = ?, error_code = ?, updated_at = ? WHERE id = ?`,
      [next.status, next.progress, next.output_uri, next.error_message, next.error_code ?? null, next.updated_at, jobId]
    );
    return next;
  }

  async getJob(jobId: string): Promise<RenderJobRecord> {
    const job = await this.db.get<RenderJobRecord>('SELECT * FROM render_jobs WHERE id = ?', [jobId]);
    if (!job) throw new Error(`Render job ${jobId} was not found`);
    return job;
  }

  async addCheckpoint(jobId: string, frameIndex: number, timeUs: number, payload: Record<string, unknown>): Promise<void> {
    await this.db.run(
      `INSERT INTO render_checkpoints (id, render_job_id, frame_index, time_us, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [createId('chk'), jobId, frameIndex, timeUs, JSON.stringify(payload), nowIso()]
    );
  }

  async failJob(jobId: string, error: unknown): Promise<RenderJobRecord> {
    const failure = classifyExportError(error);
    return this.updateJob(jobId, {
      status: 'failed',
      error_message: failure.message,
      error_code: failure.code,
    });
  }

  async cancelJob(jobId: string): Promise<RenderJobRecord> {
    return this.updateJob(jobId, { status: 'cancelled', error_code: 'CANCELLED', error_message: 'Export cancelled' });
  }

  async completeJob(jobId: string, outputUri: string, metadata: Record<string, unknown>): Promise<RenderJobRecord> {
    await this.addCheckpoint(jobId, 0, 0, { kind: 'completed', ...metadata });
    return this.updateJob(jobId, { status: 'completed', progress: 1, output_uri: outputUri, error_message: null, error_code: null });
  }

  async retryJob(jobId: string): Promise<RenderJobRecord> {
    const job = await this.getJob(jobId);
    return this.updateJob(job.id, {
      status: 'queued',
      progress: 0,
      error_message: 'Retry restarts Media3 Transformer from the beginning.',
      error_code: null,
    });
  }

  async guardStorage(availableBytes: number, durationUs: number, videoBitrate: number, audioBitrate: number): Promise<number> {
    const requiredBytes = estimateExportBytes(durationUs, videoBitrate, audioBitrate);
    assertEnoughStorage({ availableBytes, requiredBytes });
    return requiredBytes;
  }

  async cleanupTemp(paths: string[]): Promise<string[]> {
    if (!this.files) return [];
    const removed: string[] = [];
    for (const path of paths) {
      if (await this.files.exists(path)) {
        await this.files.remove(path);
        removed.push(path);
      }
    }
    return removed;
  }
}
