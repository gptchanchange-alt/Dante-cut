export interface FileStore {
  ensureDir(path: string): Promise<void>;
  writeText(path: string, contents: string): Promise<void>;
  readText(path: string): Promise<string>;
  exists(path: string): Promise<boolean>;
  list(path: string): Promise<string[]>;
  remove(path: string): Promise<void>;
  join(...parts: string[]): string;
}
