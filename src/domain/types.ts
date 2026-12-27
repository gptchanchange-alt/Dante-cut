export type TrackKind = 'video' | 'audio' | 'text' | 'image' | 'overlay';
export type MediaKind = 'video' | 'audio' | 'image' | 'font' | 'lut';

export type AuditStatus =
  | 'NOT STARTED'
  | 'IN PROGRESS'
  | 'UI COMPLETE'
  | 'CODE COMPLETE'
  | 'BUILD PASSED'
  | 'FUNCTIONALLY TESTED'
  | 'VERIFIED'
  | 'BLOCKED';

export const AUDIT_STATUSES: AuditStatus[] = [
  'NOT STARTED',
  'IN PROGRESS',
  'UI COMPLETE',
  'CODE COMPLETE',
  'BUILD PASSED',
  'FUNCTIONALLY TESTED',
  'VERIFIED',
  'BLOCKED',
];

export type ProjectRecord = {
  id: string;
  name: string;
  width: number;
  height: number;
  fps_num: number;
  fps_den: number;
  sample_rate: number;
  thumbnail_path: string | null;
  duration_us: number;
  schema_version: number;
  created_at: string;
  updated_at: string;
  last_opened_at: string | null;
  notes: string | null;
};

export type SequenceRecord = {
  id: string;
  project_id: string;
  name: string;
  is_root: number;
  duration_us: number;
  created_at: string;
  updated_at: string;
};

export type TrackRecord = {
  id: string;
  sequence_id: string;
  kind: TrackKind;
  name: string;
  sort_index: number;
  locked: number;
  hidden: number;
  muted: number;
  created_at: string;
  updated_at: string;
};

export type ClipRecord = {
  id: string;
  track_id: string;
  media_asset_id: string | null;
  name: string;
  start_us: number;
  duration_us: number;
  in_us: number;
  out_us: number;
  group_id: string | null;
  speed: number;
  opacity: number;
  volume: number;
  studio_json: string;
  created_at: string;
  updated_at: string;
};

export type MediaAssetRecord = {
  id: string;
  project_id: string | null;
  kind: MediaKind;
  display_name: string;
  uri: string;
  mime_type: string | null;
  duration_us: number | null;
  width: number | null;
  height: number | null;
  frame_rate: number | null;
  codec: string | null;
  audio_channels: number | null;
  sample_rate: number | null;
  file_size: number | null;
  thumbnail_path: string | null;
  favorite: number;
  last_used_at: string | null;
  missing: number;
  proxy_uri: string | null;
  use_proxy: number;
  waveform_path: string | null;
  proxy_status?: string | null;
  proxy_height?: number | null;
  proxy_fingerprint?: string | null;
  waveform_pyramid_path?: string | null;
  created_at: string;
  updated_at: string;
};

export type Marker = {
  id: string;
  timeUs: number;
  label: string;
};

export type TimelineClip = ClipRecord & {
  trackKind: TrackKind;
};

export type TimelineState = {
  projectId: string;
  sequenceId: string;
  fpsNum: number;
  fpsDen: number;
  tracks: TrackRecord[];
  clips: ClipRecord[];
  markers: Marker[];
  playheadUs: number;
  selectedClipIds: string[];
  snapping: boolean;
  magnetic: boolean;
  zoom: number;
};

export type ClipboardPayload = {
  clips: ClipRecord[];
  originUs: number;
};
