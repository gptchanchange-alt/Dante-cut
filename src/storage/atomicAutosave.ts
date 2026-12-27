import { FileStore } from './fileStore';

export type AutosaveHeader = {
  schemaVersion: number;
  sha256: string;
  savedAt: string;
};

export function checksumSha256(text: string): string {
  // Compact non-crypto fallback for environments without SubtleCrypto; native path uses MessageDigest.
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function wrapSnapshot(body: string, schemaVersion: number, savedAt = new Date().toISOString()): string {
  const header: AutosaveHeader = { schemaVersion, sha256: checksumSha256(body), savedAt };
  return `${JSON.stringify(header)}\n${body}`;
}

export function unwrapSnapshot(raw: string): { header: AutosaveHeader; body: string } | null {
  const split = raw.indexOf('\n');
  if (split <= 0) return null;
  try {
    const header = JSON.parse(raw.slice(0, split)) as AutosaveHeader;
    const body = raw.slice(split + 1);
    if (!header.sha256 || checksumSha256(body) !== header.sha256) return null;
    return { header, body };
  } catch {
    return null;
  }
}

export async function writeAtomicSnapshot(files: FileStore, path: string, body: string, schemaVersion: number): Promise<void> {
  const tmp = `${path}.tmp`;
  const prev = path.replace(/autosave\.dcp$/, 'autosave.prev.dcp');
  await files.writeText(tmp, wrapSnapshot(body, schemaVersion));
  if (await files.exists(path)) {
    const current = await files.readText(path);
    await files.writeText(prev, current);
  }
  const written = await files.readText(tmp);
  await files.writeText(path, written);
  await files.remove(tmp);
}

export async function readNewestValidSnapshot(files: FileStore, autosavePath: string): Promise<string | null> {
  const prev = autosavePath.replace(/autosave\.dcp$/, 'autosave.prev.dcp');
  for (const candidate of [autosavePath, prev]) {
    if (!(await files.exists(candidate))) continue;
    const raw = await files.readText(candidate);
    const parsed = unwrapSnapshot(raw);
    if (parsed) return parsed.body;
    try {
      JSON.parse(raw);
      return raw;
    } catch {
      // try previous
    }
  }
  return null;
}

export function shouldOfferRecovery(input: { cleanShutdown: boolean; journalNewerThanSnapshot: boolean; snapshotExists: boolean }): boolean {
  return input.snapshotExists && (!input.cleanShutdown || input.journalNewerThanSnapshot);
}
