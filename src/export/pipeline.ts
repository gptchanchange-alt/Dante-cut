import { MediaAssetRecord, TimelineState } from '../domain/types';
import {
  AudioSettingsRecord,
  EffectRecord,
  KeyframeRecord,
  SubtitleRecord,
  TextLayerRecord,
  TransitionRecord,
} from '../studio/studioService';
import { DeviceExportCapabilities, ExportSelection, gateExportSelection } from './capabilities';
import { ExportService, RenderJobRecord } from './exportService';
import { classifyExportError, recoveryMessage, RESTART_POLICY } from './recovery';
import { buildMedia3ExportRequest, Media3ExportRequest } from './request';
import { estimateExportBytes } from './storage';

export type NativeExportBridge = {
  start(requestJson: string): Promise<{ status: string; progress: number; outputPath: string | null; error: string | null }>;
  poll(): Promise<{ status: string; progress: number; outputPath: string | null; error: string | null }>;
  cancel(): Promise<{ status: string; progress: number; outputPath: string | null; error: string | null }>;
  recover?(requestJson: string): Promise<string | null>;
};

export type ExportPipelineInput = {
  exports: ExportService;
  projectId: string;
  presetId: string | null;
  timeline: TimelineState;
  media: MediaAssetRecord[];
  effects: EffectRecord[];
  audioSettings: AudioSettingsRecord[];
  textLayers: TextLayerRecord[];
  subtitles: SubtitleRecord[];
  keyframes?: KeyframeRecord[];
  transitions?: TransitionRecord[];
  drawingJson?: string;
  selection: ExportSelection & { videoBitrate: number; audioBitrate: number };
  capabilities: DeviceExportCapabilities;
  availableBytes: number;
  outputPath: string;
  native?: NativeExportBridge;
  opticalFlow?: boolean;
  watermark?: { kind: 'none' } | { kind: 'image'; uri: string; x: number; y: number; scale: number; opacity: number } | { kind: 'text'; text: string; x: number; y: number; opacity: number };
  mode?: 'video' | 'gif';
  gifColors?: 128 | 256;
  gifDither?: boolean;
};

export function timelineDurationUs(timeline: TimelineState): number {
  return timeline.clips.reduce((max, clip) => Math.max(max, clip.start_us + clip.duration_us), 0);
}

export async function prepareExportJob(input: ExportPipelineInput): Promise<{
  job: RenderJobRecord;
  request: Media3ExportRequest;
  requiredBytes: number;
}> {
  gateExportSelection(input.selection, input.capabilities);
  const durationUs = Math.max(1, timelineDurationUs(input.timeline));
  const requiredBytes = await input.exports.guardStorage(
    input.availableBytes,
    durationUs,
    input.selection.videoBitrate,
    input.selection.audioBitrate
  );
  const request = buildMedia3ExportRequest({
    timeline: input.timeline,
    mediaById: new Map(input.media.map((asset) => [asset.id, asset])),
    effects: input.effects,
    audioSettings: input.audioSettings,
    textLayers: input.textLayers,
    subtitles: input.subtitles,
    keyframes: input.keyframes,
    transitions: input.transitions,
    drawingJson: input.drawingJson,
    selection: input.selection,
    outputPath: input.outputPath,
    colorProfile: input.selection.colorProfile ?? 'sdr',
    opticalFlow: input.opticalFlow,
    watermark: input.watermark ?? { kind: 'none' },
    mode: input.mode,
    gifColors: input.gifColors,
    gifDither: input.gifDither,
  });
  if (request.videoClips.length === 0 && request.audioClips.length === 0) {
    throw new Error('Export needs at least one clip with media');
  }
  const job = await input.exports.createJob(input.projectId, input.presetId, input.outputPath);
  await input.exports.addCheckpoint(job.id, 0, 0, {
    kind: 'queued',
    restartPolicy: RESTART_POLICY,
    requiredBytes,
    requestSummary: {
      width: request.width,
      height: request.height,
      fps: request.fps,
      videoMime: request.videoMime,
      clipCount: request.videoClips.length + request.audioClips.length,
    },
  });
  return { job, request, requiredBytes };
}

export async function runExportJob(
  input: ExportPipelineInput,
  jobId: string,
  request: Media3ExportRequest
): Promise<RenderJobRecord> {
  await input.exports.updateJob(jobId, { status: 'running', progress: 0 });
  if (!input.native) {
    const failure = classifyExportError(new Error('Native Media3 Transformer is unavailable in this runtime'));
    await input.exports.failJob(jobId, new Error(failure.message));
    await input.exports.cleanupTemp([request.outputPath]);
    throw new Error(recoveryMessage(failure));
  }
  try {
    let snapshot = await input.native.start(JSON.stringify(request));
    while (snapshot.status === 'running') {
      await input.exports.updateJob(jobId, { status: 'running', progress: snapshot.progress });
      snapshot = await input.native.poll();
    }
    if (snapshot.status === 'cancelled') {
      await input.exports.cancelJob(jobId);
      await input.exports.cleanupTemp([request.outputPath]);
      return input.exports.getJob(jobId);
    }
    if (snapshot.status !== 'completed') {
      const recovered = input.native.recover ? await input.native.recover(JSON.stringify(request)) : null;
      if (recovered) {
        return input.exports.completeJob(jobId, recovered, {
          width: request.width,
          height: request.height,
          fps: request.fps,
          videoMime: request.videoMime,
          container: request.container,
          restartPolicy: RESTART_POLICY,
        });
      }
      throw new Error(snapshot.error ?? 'Export failed');
    }
    return input.exports.completeJob(jobId, snapshot.outputPath ?? request.outputPath, {
      width: request.width,
      height: request.height,
      fps: request.fps,
      videoMime: request.videoMime,
      container: request.container,
      restartPolicy: RESTART_POLICY,
    });
  } catch (error) {
    await input.exports.failJob(jobId, error);
    await input.exports.cleanupTemp([request.outputPath]);
    throw error;
  }
}

export function estimateJobBytes(timeline: TimelineState, videoBitrate: number, audioBitrate: number): number {
  return estimateExportBytes(Math.max(1, timelineDurationUs(timeline)), videoBitrate, audioBitrate);
}
