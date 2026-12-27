import { SqlClient } from '../db/sqlClient';
import { createId, nowIso } from '../domain/ids';
import { MediaAssetRecord, MediaKind } from '../domain/types';

export type MediaProbeResult = {
  durationUs?: number | null;
  width?: number | null;
  height?: number | null;
  frameRate?: number | null;
  codec?: string | null;
  audioChannels?: number | null;
  sampleRate?: number | null;
  fileSize?: number | null;
  mimeType?: string | null;
  thumbnailPath?: string | null;
};

export type MediaQuery = {
  projectId?: string | null;
  search?: string;
  kind?: MediaKind | 'all';
  favoritesOnly?: boolean;
  sort?: 'recent' | 'name' | 'duration' | 'size';
};

export class MediaService {
  constructor(private readonly db: SqlClient) {}

  async list(query: MediaQuery = {}): Promise<MediaAssetRecord[]> {
    const clauses: string[] = [];
    const params: Array<string | number | null> = [];
    if (query.projectId) {
      clauses.push('(project_id = ? OR project_id IS NULL)');
      params.push(query.projectId);
    }
    if (query.kind && query.kind !== 'all') {
      clauses.push('kind = ?');
      params.push(query.kind);
    }
    if (query.favoritesOnly) {
      clauses.push('favorite = 1');
    }
    if (query.search?.trim()) {
      clauses.push('display_name LIKE ?');
      params.push(`%${query.search.trim()}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const order =
      query.sort === 'name'
        ? 'display_name COLLATE NOCASE ASC'
        : query.sort === 'duration'
          ? 'duration_us DESC'
          : query.sort === 'size'
            ? 'file_size DESC'
            : 'COALESCE(last_used_at, created_at) DESC';
    return this.db.all<MediaAssetRecord>(`SELECT * FROM media_assets ${where} ORDER BY ${order}`, params);
  }

  async recent(limit = 20): Promise<MediaAssetRecord[]> {
    return this.db.all<MediaAssetRecord>(
      'SELECT * FROM media_assets WHERE last_used_at IS NOT NULL ORDER BY last_used_at DESC LIMIT ?',
      [limit]
    );
  }

  async importAsset(input: {
    projectId?: string | null;
    kind: MediaKind;
    displayName: string;
    uri: string;
    probe?: MediaProbeResult;
  }): Promise<MediaAssetRecord> {
    const timestamp = nowIso();
    const asset: MediaAssetRecord = {
      id: createId('med'),
      project_id: input.projectId ?? null,
      kind: input.kind,
      display_name: input.displayName,
      uri: input.uri,
      mime_type: input.probe?.mimeType ?? null,
      duration_us: input.probe?.durationUs ?? null,
      width: input.probe?.width ?? null,
      height: input.probe?.height ?? null,
      frame_rate: input.probe?.frameRate ?? null,
      codec: input.probe?.codec ?? null,
      audio_channels: input.probe?.audioChannels ?? null,
      sample_rate: input.probe?.sampleRate ?? null,
      file_size: input.probe?.fileSize ?? null,
      thumbnail_path: input.probe?.thumbnailPath ?? null,
      favorite: 0,
      last_used_at: timestamp,
      missing: 0,
      proxy_uri: null,
      use_proxy: 0,
      waveform_path: null,
      created_at: timestamp,
      updated_at: timestamp,
    };
    await this.db.run(
      `INSERT INTO media_assets (
        id, project_id, kind, display_name, uri, mime_type, duration_us, width, height, frame_rate,
        codec, audio_channels, sample_rate, file_size, thumbnail_path, favorite, last_used_at, missing,
        proxy_uri, use_proxy, waveform_path, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        asset.id,
        asset.project_id,
        asset.kind,
        asset.display_name,
        asset.uri,
        asset.mime_type,
        asset.duration_us,
        asset.width,
        asset.height,
        asset.frame_rate,
        asset.codec,
        asset.audio_channels,
        asset.sample_rate,
        asset.file_size,
        asset.thumbnail_path,
        asset.favorite,
        asset.last_used_at,
        asset.missing,
        asset.proxy_uri,
        asset.use_proxy,
        asset.waveform_path,
        asset.created_at,
        asset.updated_at,
      ]
    );
    return asset;
  }

  async toggleFavorite(assetId: string): Promise<void> {
    await this.db.run(
      'UPDATE media_assets SET favorite = CASE favorite WHEN 1 THEN 0 ELSE 1 END, updated_at = ? WHERE id = ?',
      [nowIso(), assetId]
    );
  }

  async markUsed(assetId: string): Promise<void> {
    await this.db.run('UPDATE media_assets SET last_used_at = ?, updated_at = ? WHERE id = ?', [
      nowIso(),
      assetId,
      assetId,
    ]);
  }

  async replaceAsset(assetId: string, uri: string, displayName: string, probe?: MediaProbeResult): Promise<void> {
    await this.db.run(
      `UPDATE media_assets SET
        uri = ?, display_name = ?, mime_type = COALESCE(?, mime_type), duration_us = COALESCE(?, duration_us),
        width = COALESCE(?, width), height = COALESCE(?, height), frame_rate = COALESCE(?, frame_rate),
        codec = COALESCE(?, codec), audio_channels = COALESCE(?, audio_channels), sample_rate = COALESCE(?, sample_rate),
        file_size = COALESCE(?, file_size), thumbnail_path = COALESCE(?, thumbnail_path), missing = 0, updated_at = ?
       WHERE id = ?`,
      [
        uri,
        displayName,
        probe?.mimeType ?? null,
        probe?.durationUs ?? null,
        probe?.width ?? null,
        probe?.height ?? null,
        probe?.frameRate ?? null,
        probe?.codec ?? null,
        probe?.audioChannels ?? null,
        probe?.sampleRate ?? null,
        probe?.fileSize ?? null,
        probe?.thumbnailPath ?? null,
        nowIso(),
        assetId,
      ]
    );
  }

  async get(assetId: string): Promise<MediaAssetRecord | null> {
    return this.db.get<MediaAssetRecord>('SELECT * FROM media_assets WHERE id = ?', [assetId]);
  }

  async setProxy(assetId: string, proxyUri: string, useProxy: boolean): Promise<void> {
    await this.db.run(
      'UPDATE media_assets SET proxy_uri = ?, use_proxy = ?, updated_at = ? WHERE id = ?',
      [proxyUri, useProxy ? 1 : 0, nowIso(), assetId]
    );
  }

  async setWaveformPath(assetId: string, waveformPath: string): Promise<void> {
    await this.db.run('UPDATE media_assets SET waveform_path = ?, updated_at = ? WHERE id = ?', [
      waveformPath,
      nowIso(),
      assetId,
    ]);
  }
}

export function inferMediaKind(mimeType: string | null | undefined, displayName: string): MediaKind {
  const mime = (mimeType ?? '').toLowerCase();
  const name = displayName.toLowerCase();
  if (mime.startsWith('video/') || /\.(mp4|mov|mkv|webm|3gp)$/.test(name)) return 'video';
  if (mime.startsWith('audio/') || /\.(mp3|wav|aac|m4a|flac|ogg)$/.test(name)) return 'audio';
  if (mime.startsWith('font/') || /\.(ttf|otf|woff2?)$/.test(name)) return 'font';
  if (/\.(cube|3dl|lut)$/.test(name)) return 'lut';
  return 'image';
}

export function mimeForKind(kind: MediaKind): string {
  switch (kind) {
    case 'video':
      return 'video/*';
    case 'audio':
      return 'audio/*';
    case 'image':
      return 'image/*';
    case 'font':
      return '*/*';
    case 'lut':
      return '*/*';
  }
}
