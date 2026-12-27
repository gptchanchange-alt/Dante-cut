import { Directory, File, Paths } from 'expo-file-system';

import { FileStore } from './fileStore';

export class ExpoFileStore implements FileStore {
  readonly root: string;

  constructor(root = Paths.document.uri) {
    this.root = root.endsWith('/') ? root.slice(0, -1) : root;
  }

  async ensureDir(dir: string): Promise<void> {
    const directory = new Directory(dir);
    if (!directory.exists) {
      directory.create({ intermediates: true, idempotent: true });
    }
  }

  async writeText(filePath: string, contents: string): Promise<void> {
    const file = new File(filePath);
    if (!file.exists) {
      file.create({ intermediates: true, overwrite: true });
    }
    file.write(contents);
  }

  async writeBytes(filePath: string, bytes: Uint8Array): Promise<void> {
    const file = new File(filePath);
    if (!file.exists) {
      file.create({ intermediates: true, overwrite: true });
    }
    file.write(bytes);
  }

  async readText(filePath: string): Promise<string> {
    return new File(filePath).text();
  }

  async exists(filePath: string): Promise<boolean> {
    return new File(filePath).exists || new Directory(filePath).exists;
  }

  async list(dir: string): Promise<string[]> {
    const directory = new Directory(dir);
    if (!directory.exists) {
      return [];
    }
    return directory.list().map((entry) => entry.name);
  }

  async remove(filePath: string): Promise<void> {
    const file = new File(filePath);
    if (file.exists) {
      file.delete();
      return;
    }
    const directory = new Directory(filePath);
    if (directory.exists) {
      directory.delete();
    }
  }

  join(...parts: string[]): string {
    return parts
      .map((part, index) => (index === 0 ? part.replace(/\/$/, '') : part.replace(/^\//, '').replace(/\/$/, '')))
      .join('/');
  }
}
