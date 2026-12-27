import { DcpDocument } from '../dcp/format';
import { packDcpz, PackedAsset, unpackDcpz } from './dcpz';

export type RelinkGuide = {
  assetId: string;
  displayName: string;
  originalUri: string;
  packagedPath: string | null;
  reason: string;
};

export function collectPackageAssets(document: DcpDocument, options: { includeMedia: boolean }): PackedAsset[] {
  const assets: PackedAsset[] = [];
  for (const font of document.fonts) {
    const uri = String(font.uri ?? '');
    if (uri) {
      assets.push({ path: `fonts/${String(font.display_name ?? font.id)}`, contents: uri });
    }
  }
  for (const lut of document.luts) {
    const uri = String(lut.uri ?? '');
    if (uri) {
      assets.push({ path: `luts/${String(lut.display_name ?? lut.id)}`, contents: uri });
    }
  }
  assets.push({
    path: 'references.json',
    contents: JSON.stringify(
      {
        effects: document.effects,
        transitions: document.transitions,
        fonts: document.fonts,
        luts: document.luts,
        media: document.mediaAssets.map((asset) => ({
          id: asset.id,
          uri: asset.uri,
          kind: asset.kind,
          display_name: asset.display_name,
        })),
      },
      null,
      2
    ),
  });
  if (options.includeMedia) {
    for (const media of document.mediaAssets) {
      if (media.kind === 'font' || media.kind === 'lut') continue;
      assets.push({
        path: `media/${String(media.id)}-${String(media.display_name ?? 'asset')}`,
        contents: String(media.uri ?? ''),
      });
    }
  }
  return assets;
}

export function packProjectArchive(document: DcpDocument, includeMedia: boolean, extraAssets: PackedAsset[] = []): Uint8Array {
  return packDcpz({
    document,
    includeMedia,
    assets: [...collectPackageAssets(document, { includeMedia }), ...extraAssets],
  });
}

export function importProjectArchive(buffer: Uint8Array): {
  document: DcpDocument;
  missing: string[];
  relink: RelinkGuide[];
  includeMedia: boolean;
} {
  const unpacked = unpackDcpz(buffer);
  const packaged = new Set(Object.keys(unpacked.files));
  const relink: RelinkGuide[] = [];
  for (const asset of unpacked.document.mediaAssets) {
    const id = String(asset.id ?? '');
    const displayName = String(asset.display_name ?? id);
    const originalUri = String(asset.uri ?? '');
    const packagedPath =
      [...packaged].find((name) => name.startsWith(`media/${id}-`) || name === `fonts/${displayName}` || name === `luts/${displayName}`) ??
      null;
    if (!unpacked.manifest.includeMedia && (asset.kind === 'video' || asset.kind === 'audio' || asset.kind === 'image')) {
      relink.push({
        assetId: id,
        displayName,
        originalUri,
        packagedPath,
        reason: 'Media was referenced, not embedded. Relink the original file; Dante Cut never overwrites user originals.',
      });
    } else if (unpacked.manifest.includeMedia && !packagedPath && asset.kind !== 'font' && asset.kind !== 'lut') {
      relink.push({
        assetId: id,
        displayName,
        originalUri,
        packagedPath,
        reason: 'Packaged media is missing from the archive. Relink without overwriting originals.',
      });
    }
  }
  return {
    document: unpacked.document,
    missing: unpacked.missing,
    relink,
    includeMedia: unpacked.manifest.includeMedia,
  };
}
