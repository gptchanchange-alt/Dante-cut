import { Paths } from '../storage/paths';
import { mediaDisplayUri } from '../ui/mediaUri';

import DanteMediaEngine from '../../modules/dante-media-engine';
import { writeWaveformCache } from '../audio/waveformCache';
import { parseStudioJson, serializeStudio } from '../domain/studio';
import { ClipRecord, MediaAssetRecord, TimelineState } from '../domain/types';
import { MediaService } from '../media/mediaService';
import { addClip, updateClip } from '../timeline/engine';
import { insertFreezeClip } from '../timeline/commercialEdits';
import { ExpoFileStore } from '../storage/expoFileStore';
import { StudioService } from './studioService';

export function projectStorageRoot(files: ExpoFileStore, projectId: string): string {
  return files.join(files.root, 'dante-cut', 'projects', projectId);
}

export async function persistClipStudio(
  timeline: TimelineState,
  clip: ClipRecord,
  studio: StudioService,
  patch: Parameters<StudioService['patchClipStudio']>[1]
): Promise<TimelineState> {
  const nextClip = studio.patchClipStudio(clip, patch);
  await studio.upsertEffect(timeline.projectId, clip.id, 'studio', parseStudioJson(nextClip.studio_json) as unknown as Record<string, unknown>);
  return updateClip(timeline, clip.id, { studio_json: nextClip.studio_json });
}

export async function extractAndCacheWaveform(
  media: MediaService,
  files: ExpoFileStore,
  asset: MediaAssetRecord,
  projectId: string
): Promise<number[]> {
  const cachePath = `${Paths.cache.uri.replace(/\/$/, '')}/dante_cache/waveforms/${asset.id}-${asset.uri.length}.json`;
  const result = await DanteMediaEngine.extractWaveformAsync(asset.uri, cachePath.replace('file://', ''), 240);
  await writeWaveformCache(files, cachePath, {
    assetId: asset.id,
    peaks: result.peaks,
    sampleCount: result.sampleCount,
  });
  await media.setWaveformPath(asset.id, cachePath);
  return result.peaks;
}

export async function freezeFrameAtPlayhead(params: {
  timeline: TimelineState;
  clip: ClipRecord;
  asset: MediaAssetRecord;
  media: MediaService;
  files: ExpoFileStore;
  studio: StudioService;
}): Promise<TimelineState> {
  const sourceTimeUs = params.clip.in_us + Math.max(0, params.timeline.playheadUs - params.clip.start_us) * params.clip.speed;
  const outputPath = params.files
    .join(projectStorageRoot(params.files, params.timeline.projectId), 'frames', `${params.clip.id}-${Math.round(sourceTimeUs)}.png`)
    .replace('file://', '');
  const frame = await DanteMediaEngine.extractFrameAsync(params.asset.uri, outputPath, sourceTimeUs, 'png');
  const image = await params.media.importAsset({
    projectId: params.timeline.projectId,
    kind: 'image',
    displayName: `${params.clip.name} freeze.png`,
    uri: mediaDisplayUri(frame.outputPath),
    probe: { width: frame.width, height: frame.height, mimeType: 'image/png' },
  });
  let next = insertFreezeClip(params.timeline, params.clip, image.id, params.timeline.playheadUs, 3_000_000);
  const freezeClip = next.clips.find((item) => item.id === next.selectedClipIds[0]);
  if (freezeClip) {
    const patched = params.studio.patchClipStudio(freezeClip, {
      freeze: true,
      freezeFramePath: mediaDisplayUri(frame.outputPath),
    });
    next = updateClip(next, freezeClip.id, { studio_json: patched.studio_json });
  }
  return next;
}

export async function generateProxyForAsset(
  media: MediaService,
  files: ExpoFileStore,
  asset: MediaAssetRecord,
  projectId: string,
  height = 540
): Promise<string> {
  const outputPath = `${Paths.cache.uri.replace(/\/$/, '')}/dante_cache/proxies/${asset.id}-${height}.mp4`;
  const result = await DanteMediaEngine.generateProxyAsync(asset.uri, outputPath.replace('file://', ''), height);
  const proxyUri = mediaDisplayUri(result.proxyPath);
  await media.setProxy(asset.id, proxyUri, true);
  return proxyUri;
}

export function serializeStudioState(clip: ClipRecord): string {
  return serializeStudio(parseStudioJson(clip.studio_json));
}

export function documentCachePath(name: string): string {
  return `${Paths.cache.uri.replace(/\/$/, '')}/dante-cut/${name}`;
}
