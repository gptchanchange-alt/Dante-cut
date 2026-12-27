export const SCHEMA_VERSION = 5;

export const REQUIRED_TABLES = [
  'projects',
  'sequences',
  'tracks',
  'clips',
  'media_assets',
  'effects',
  'keyframes',
  'transitions',
  'text_layers',
  'subtitles',
  'audio_settings',
  'export_presets',
  'render_jobs',
  'render_checkpoints',
  'project_versions',
  'audit_features',
  'audit_tests',
  'audit_results',
  'bug_reports',
  'app_settings',
  'project_journal',
] as const;

export const MIGRATION_V1 = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  fps_num INTEGER NOT NULL,
  fps_den INTEGER NOT NULL,
  sample_rate INTEGER NOT NULL DEFAULT 48000,
  thumbnail_path TEXT,
  duration_us INTEGER NOT NULL DEFAULT 0,
  schema_version INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_opened_at TEXT,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS sequences (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_root INTEGER NOT NULL DEFAULT 1,
  duration_us INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  display_name TEXT NOT NULL,
  uri TEXT NOT NULL,
  mime_type TEXT,
  duration_us INTEGER,
  width INTEGER,
  height INTEGER,
  frame_rate REAL,
  codec TEXT,
  audio_channels INTEGER,
  sample_rate INTEGER,
  file_size INTEGER,
  thumbnail_path TEXT,
  favorite INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT,
  missing INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tracks (
  id TEXT PRIMARY KEY NOT NULL,
  sequence_id TEXT NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  sort_index INTEGER NOT NULL,
  locked INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  muted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS clips (
  id TEXT PRIMARY KEY NOT NULL,
  track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  media_asset_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  start_us INTEGER NOT NULL,
  duration_us INTEGER NOT NULL,
  in_us INTEGER NOT NULL DEFAULT 0,
  out_us INTEGER NOT NULL,
  group_id TEXT,
  speed REAL NOT NULL DEFAULT 1,
  opacity REAL NOT NULL DEFAULT 1,
  volume REAL NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS effects (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  clip_id TEXT REFERENCES clips(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  intensity REAL NOT NULL DEFAULT 1,
  params_json TEXT NOT NULL DEFAULT '{}',
  sort_index INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS keyframes (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  clip_id TEXT REFERENCES clips(id) ON DELETE CASCADE,
  effect_id TEXT REFERENCES effects(id) ON DELETE CASCADE,
  property TEXT NOT NULL,
  time_us INTEGER NOT NULL,
  value_json TEXT NOT NULL,
  interpolation TEXT NOT NULL DEFAULT 'linear'
);

CREATE TABLE IF NOT EXISTS transitions (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  sequence_id TEXT NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  from_clip_id TEXT REFERENCES clips(id) ON DELETE CASCADE,
  to_clip_id TEXT REFERENCES clips(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  duration_us INTEGER NOT NULL,
  params_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS text_layers (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  clip_id TEXT REFERENCES clips(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  font_family TEXT,
  font_uri TEXT,
  font_size REAL NOT NULL DEFAULT 48,
  font_weight TEXT NOT NULL DEFAULT '600',
  color TEXT NOT NULL DEFAULT '#FFFFFF',
  stroke_color TEXT,
  stroke_width REAL NOT NULL DEFAULT 0,
  shadow_json TEXT,
  background_json TEXT,
  alignment TEXT NOT NULL DEFAULT 'center',
  letter_spacing REAL NOT NULL DEFAULT 0,
  line_spacing REAL NOT NULL DEFAULT 1,
  x REAL NOT NULL DEFAULT 0.5,
  y REAL NOT NULL DEFAULT 0.5
);

CREATE TABLE IF NOT EXISTS subtitles (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  sequence_id TEXT NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  start_us INTEGER NOT NULL,
  end_us INTEGER NOT NULL,
  content TEXT NOT NULL,
  style_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS audio_settings (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  clip_id TEXT REFERENCES clips(id) ON DELETE CASCADE,
  track_id TEXT REFERENCES tracks(id) ON DELETE CASCADE,
  gain_db REAL NOT NULL DEFAULT 0,
  pan REAL NOT NULL DEFAULT 0,
  fade_in_us INTEGER NOT NULL DEFAULT 0,
  fade_out_us INTEGER NOT NULL DEFAULT 0,
  muted INTEGER NOT NULL DEFAULT 0,
  solo INTEGER NOT NULL DEFAULT 0,
  eq_json TEXT,
  compressor_json TEXT
);

CREATE TABLE IF NOT EXISTS export_presets (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  fps_num INTEGER NOT NULL,
  fps_den INTEGER NOT NULL,
  video_codec TEXT NOT NULL,
  audio_codec TEXT NOT NULL,
  bitrate INTEGER,
  container TEXT NOT NULL DEFAULT 'mp4',
  is_default INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS render_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  preset_id TEXT REFERENCES export_presets(id) ON DELETE SET NULL,
  status TEXT NOT NULL,
  progress REAL NOT NULL DEFAULT 0,
  output_uri TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS render_checkpoints (
  id TEXT PRIMARY KEY NOT NULL,
  render_job_id TEXT NOT NULL REFERENCES render_jobs(id) ON DELETE CASCADE,
  frame_index INTEGER NOT NULL,
  time_us INTEGER NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS project_versions (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version_index INTEGER NOT NULL,
  label TEXT NOT NULL,
  dcp_path TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_features (
  id TEXT PRIMARY KEY NOT NULL,
  module TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL,
  evidence TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_tests (
  id TEXT PRIMARY KEY NOT NULL,
  feature_id TEXT NOT NULL REFERENCES audit_features(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  command TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_results (
  id TEXT PRIMARY KEY NOT NULL,
  test_id TEXT NOT NULL REFERENCES audit_tests(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  details TEXT,
  ran_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bug_reports (
  id TEXT PRIMARY KEY NOT NULL,
  feature_id TEXT REFERENCES audit_features(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS timeline_markers (
  id TEXT PRIMARY KEY NOT NULL,
  sequence_id TEXT NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  time_us INTEGER NOT NULL,
  label TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sequences_project ON sequences(project_id);
CREATE INDEX IF NOT EXISTS idx_tracks_sequence ON tracks(sequence_id);
CREATE INDEX IF NOT EXISTS idx_clips_track ON clips(track_id);
CREATE INDEX IF NOT EXISTS idx_media_project ON media_assets(project_id);
CREATE INDEX IF NOT EXISTS idx_media_kind ON media_assets(kind);
CREATE INDEX IF NOT EXISTS idx_versions_project ON project_versions(project_id);
CREATE INDEX IF NOT EXISTS idx_audit_module ON audit_features(module);
CREATE INDEX IF NOT EXISTS idx_markers_sequence ON timeline_markers(sequence_id);
`;

export const MIGRATION_V2 = `
ALTER TABLE clips ADD COLUMN studio_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE media_assets ADD COLUMN proxy_uri TEXT;
ALTER TABLE media_assets ADD COLUMN use_proxy INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media_assets ADD COLUMN waveform_path TEXT;
ALTER TABLE text_layers ADD COLUMN rotation REAL NOT NULL DEFAULT 0;
ALTER TABLE text_layers ADD COLUMN scale REAL NOT NULL DEFAULT 1;
ALTER TABLE text_layers ADD COLUMN animation_in TEXT NOT NULL DEFAULT 'none';
ALTER TABLE text_layers ADD COLUMN animation_out TEXT NOT NULL DEFAULT 'none';
ALTER TABLE text_layers ADD COLUMN template_id TEXT;
ALTER TABLE audio_settings ADD COLUMN pitch REAL NOT NULL DEFAULT 0;
ALTER TABLE audio_settings ADD COLUMN speed REAL NOT NULL DEFAULT 1;
ALTER TABLE audio_settings ADD COLUMN mono INTEGER NOT NULL DEFAULT 0;
ALTER TABLE audio_settings ADD COLUMN limiter_json TEXT;
ALTER TABLE audio_settings ADD COLUMN noise_json TEXT;
ALTER TABLE audio_settings ADD COLUMN duck_json TEXT;
ALTER TABLE audio_settings ADD COLUMN sync_offset_us INTEGER NOT NULL DEFAULT 0;
ALTER TABLE audio_settings ADD COLUMN normalize INTEGER NOT NULL DEFAULT 0;
ALTER TABLE audio_settings ADD COLUMN crossfade_us INTEGER NOT NULL DEFAULT 0;
ALTER TABLE subtitles ADD COLUMN karaoke_json TEXT NOT NULL DEFAULT '[]';
`;

export const MIGRATION_V3 = `
ALTER TABLE keyframes ADD COLUMN curve_json TEXT NOT NULL DEFAULT '{}';
`;

export const MIGRATION_V4 = `
ALTER TABLE export_presets ADD COLUMN audio_bitrate INTEGER NOT NULL DEFAULT 192000;
ALTER TABLE export_presets ADD COLUMN aspect TEXT NOT NULL DEFAULT '16:9';
ALTER TABLE export_presets ADD COLUMN social_preset TEXT;
ALTER TABLE render_jobs ADD COLUMN error_code TEXT;
ALTER TABLE render_jobs ADD COLUMN restart_policy TEXT NOT NULL DEFAULT 'restart-from-beginning';
`;

export const MIGRATION_V5 = `
ALTER TABLE media_assets ADD COLUMN proxy_status TEXT NOT NULL DEFAULT 'none';
ALTER TABLE media_assets ADD COLUMN proxy_height INTEGER;
ALTER TABLE media_assets ADD COLUMN proxy_fingerprint TEXT;
ALTER TABLE media_assets ADD COLUMN waveform_pyramid_path TEXT;
ALTER TABLE projects ADD COLUMN clean_shutdown INTEGER NOT NULL DEFAULT 1;
ALTER TABLE projects ADD COLUMN last_snapshot_sha TEXT;
ALTER TABLE audio_settings ADD COLUMN eq_bands_json TEXT;
ALTER TABLE audio_settings ADD COLUMN gate_json TEXT;
CREATE TABLE IF NOT EXISTS project_journal (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  op_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_journal_project ON project_journal(project_id, seq);
`;
