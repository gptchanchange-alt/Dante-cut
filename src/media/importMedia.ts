import { Paths } from '../storage/paths';

import DanteMediaEngine from '../../modules/dante-media-engine';
import { MediaKind } from '../domain/types';
import { MediaAssetRecord } from '../domain/types';
import { inferMediaKind, MediaService, mimeForKind } from './mediaService';

export async function importFromSaf(
  media: MediaService,
  kind: MediaKind,
  projectId?: string | null
): Promise<number> {
  const assets = await importAssetsFromSaf(media, kind, projectId);
  return assets.length;
}

export async function importAssetsFromSaf(
  media: MediaService,
  kind: MediaKind | 'visual',
  projectId?: string | null
): Promise<MediaAssetRecord[]> {
  const mime = kind === 'visual' ? '*/*' : mimeForKind(kind);
  const picked = await DanteMediaEngine.pickDocumentsAsync(mime, true);
  if (picked.cancelled) {
    return [];
  }
  const imported: MediaAssetRecord[] = [];
  for (const document of picked.documents) {
    const metadata = await DanteMediaEngine.probeAssetAsync(document.uri);
    const resolvedKind = inferMediaKind(
      metadata.mimeType ?? document.mimeType,
      metadata.displayName ?? document.displayName ?? (kind === 'visual' ? 'video' : kind)
    );
    if (kind === 'visual' && resolvedKind !== 'video' && resolvedKind !== 'image') {
      continue;
    }
    let thumbnailPath: string | null = null;
    if (metadata.kind === 'video' || metadata.kind === 'image' || resolvedKind === 'video' || resolvedKind === 'image') {
      try {
        const thumbnail = await DanteMediaEngine.extractThumbnailAsync(
          document.uri,
          `${Paths.cache.uri.replace(/\/$/, '')}/dante_cache/thumbnails`,
          0
        );
        thumbnailPath = thumbnail.thumbnailPath;
      } catch {
        thumbnailPath = null;
      }
    }
    imported.push(
      await media.importAsset({
        projectId: projectId ?? null,
        kind: resolvedKind,
        displayName: metadata.displayName ?? document.displayName ?? document.uri,
        uri: document.uri,
        probe: {
          durationUs: metadata.durationUs,
          width: metadata.width,
          height: metadata.height,
          frameRate: metadata.frameRate,
          codec: metadata.codec,
          audioChannels: metadata.audioChannels,
          sampleRate: metadata.sampleRate,
          fileSize: metadata.fileSize ?? document.sizeBytes,
          mimeType: metadata.mimeType ?? document.mimeType,
          thumbnailPath,
        },
      })
    );
  }
  return imported;
}

export async function relinkFromSaf(): Promise<{ uri: string; displayName: string } | null> {
  const picked = await DanteMediaEngine.pickDocumentsAsync('*/*', false);
  if (picked.cancelled || picked.documents.length === 0) {
    return null;
  }
  const document = picked.documents[0];
  return {
    uri: document.uri,
    displayName: document.displayName ?? document.uri,
  };
}

export async function uriAvailable(uri: string): Promise<boolean> {
  try {
    const inspected = DanteMediaEngine.inspectSafUri(uri);
    if (!inspected.exists || !inspected.canRead) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
