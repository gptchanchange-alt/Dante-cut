import { DcpDocument, parseDcp, serializeDcp } from '../dcp/format';
import { SCHEMA_VERSION } from '../db/schema';
import { createZip, readZip, sha256, ZipEntry } from './zip';

export const DCPZ_FORMAT = 'dante-cut-package';
export const DCPZ_SCHEMA_VERSION = 1;

export type DcpzManifestFile = {
  path: string;
  sha256: string;
  bytes: number;
};

export type DcpzManifest = {
  format: typeof DCPZ_FORMAT;
  schemaVersion: number;
  appSchemaVersion: number;
  createdAt: string;
  includeMedia: boolean;
  files: DcpzManifestFile[];
};

export type PackedAsset = {
  path: string;
  contents: Uint8Array | string;
};

export function packDcpz(input: {
  document: DcpDocument;
  assets?: PackedAsset[];
  includeMedia: boolean;
  createdAt?: string;
}): Uint8Array {
  const files: ZipEntry[] = [];
  const dcp = new TextEncoder().encode(serializeDcp(input.document));
  files.push({ name: 'project.dcp', data: dcp });
  for (const asset of input.assets ?? []) {
    files.push({
      name: asset.path,
      data: typeof asset.contents === 'string' ? new TextEncoder().encode(asset.contents) : asset.contents,
    });
  }
  const manifest: DcpzManifest = {
    format: DCPZ_FORMAT,
    schemaVersion: DCPZ_SCHEMA_VERSION,
    appSchemaVersion: SCHEMA_VERSION,
    createdAt: input.createdAt ?? new Date().toISOString(),
    includeMedia: input.includeMedia,
    files: files.map((file) => ({ path: file.name, sha256: sha256(file.data), bytes: file.data.length })),
  };
  files.unshift({ name: 'manifest.json', data: new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`) });
  return createZip(files);
}

export function unpackDcpz(buffer: Uint8Array): {
  manifest: DcpzManifest;
  document: DcpDocument;
  files: Record<string, Uint8Array>;
  missing: string[];
} {
  const entries = readZip(buffer);
  const byName = new Map(entries.map((entry) => [entry.name, entry.data]));
  const manifestRaw = byName.get('manifest.json');
  if (!manifestRaw) {
    throw new Error('.dcpz package is missing manifest.json');
  }
  const manifest = JSON.parse(new TextDecoder().decode(manifestRaw)) as DcpzManifest;
  if (manifest.format !== DCPZ_FORMAT) {
    throw new Error('File is not a Dante Cut .dcpz package');
  }
  if (manifest.schemaVersion > DCPZ_SCHEMA_VERSION) {
    throw new Error(`Unsupported .dcpz schema ${manifest.schemaVersion}`);
  }
  const missing: string[] = [];
  for (const file of manifest.files) {
    const data = byName.get(file.path);
    if (!data) {
      missing.push(file.path);
      continue;
    }
    if (sha256(data) !== file.sha256) {
      throw new Error(`Checksum mismatch for ${file.path}`);
    }
  }
  const dcp = byName.get('project.dcp');
  if (!dcp) {
    throw new Error('.dcpz package is missing project.dcp');
  }
  const files: Record<string, Uint8Array> = {};
  for (const [name, data] of byName.entries()) {
    files[name] = data;
  }
  return { manifest: migrateManifest(manifest), document: parseDcp(new TextDecoder().decode(dcp)), files, missing };
}

export function migrateManifest(manifest: DcpzManifest): DcpzManifest {
  if (manifest.schemaVersion === DCPZ_SCHEMA_VERSION) {
    return manifest;
  }
  return { ...manifest, schemaVersion: DCPZ_SCHEMA_VERSION };
}
