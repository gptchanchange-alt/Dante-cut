export interface FileStore {
  ensureDir(path: string): Promise<void>;
  writeText(path: string, contents: string): Promise<void>;
  writeBytes?(path: string, bytes: Uint8Array): Promise<void>;
  readText(path: string): Promise<string>;
  exists(path: string): Promise<boolean>;
  list(path: string): Promise<string[]>;
  remove(path: string): Promise<void>;
  join(...parts: string[]): string;
}
