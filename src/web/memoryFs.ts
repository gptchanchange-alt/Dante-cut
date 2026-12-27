const STORAGE_KEY = 'dante-cut-web-fs-v1';

export type WebFsEntry = {
  kind: 'file' | 'dir';
  contents?: string;
};

const memory = new Map<string, WebFsEntry>();
let hydrated = false;

export const WEB_DOCUMENT_ROOT = 'web-document';
export const WEB_CACHE_ROOT = 'web-cache';

export function normalizeWebPath(path: string): string {
  const trimmed = path.replace(/\\/g, '/').replace(/\/+/g, '/');
  if (!trimmed) return WEB_DOCUMENT_ROOT;
  return trimmed.endsWith('/') && trimmed.length > 1 ? trimmed.slice(0, -1) : trimmed;
}

function persist(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const payload: Record<string, WebFsEntry> = {};
    for (const [key, value] of memory.entries()) {
      payload[key] = value;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Quota errors keep the in-memory copy usable for the current session.
  }
}

export function hydrateWebFs(): void {
  if (hydrated) return;
  hydrated = true;
  memory.set(WEB_DOCUMENT_ROOT, { kind: 'dir' });
  memory.set(WEB_CACHE_ROOT, { kind: 'dir' });
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, WebFsEntry>;
    for (const [key, value] of Object.entries(parsed)) {
      memory.set(normalizeWebPath(key), value);
    }
  } catch {
    // Corrupt snapshots start from an empty document root.
  }
}

export function webEnsureDir(dir: string): void {
  hydrateWebFs();
  const normalized = normalizeWebPath(dir);
  const parts = normalized.split('/').filter(Boolean);
  let current = '';
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    if (!memory.has(current)) {
      memory.set(current, { kind: 'dir' });
    }
  }
  persist();
}

export function webWriteText(filePath: string, contents: string): void {
  hydrateWebFs();
  const normalized = normalizeWebPath(filePath);
  const parent = normalized.split('/').slice(0, -1).join('/');
  if (parent) webEnsureDir(parent);
  memory.set(normalized, { kind: 'file', contents });
  persist();
}

export function webReadText(filePath: string): string {
  hydrateWebFs();
  const entry = memory.get(normalizeWebPath(filePath));
  if (!entry || entry.kind !== 'file') {
    throw new Error(`File ${filePath} was not found`);
  }
  return entry.contents ?? '';
}

export function webExists(filePath: string): boolean {
  hydrateWebFs();
  return memory.has(normalizeWebPath(filePath));
}

export function webList(dir: string): string[] {
  hydrateWebFs();
  const prefix = `${normalizeWebPath(dir)}/`;
  const names = new Set<string>();
  for (const key of memory.keys()) {
    if (!key.startsWith(prefix)) continue;
    const rest = key.slice(prefix.length);
    const name = rest.split('/')[0];
    if (name) names.add(name);
  }
  return [...names];
}

export function webRemove(filePath: string): void {
  hydrateWebFs();
  const normalized = normalizeWebPath(filePath);
  for (const key of [...memory.keys()]) {
    if (key === normalized || key.startsWith(`${normalized}/`)) {
      memory.delete(key);
    }
  }
  persist();
}

export function webJoin(...parts: string[]): string {
  return parts
    .map((part, index) => (index === 0 ? part.replace(/\/$/, '') : part.replace(/^\//, '').replace(/\/$/, '')))
    .join('/');
}
