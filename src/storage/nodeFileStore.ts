import fs from 'node:fs/promises';
import path from 'node:path';

import { FileStore } from './fileStore';

export class NodeFileStore implements FileStore {
  async ensureDir(dir: string): Promise<void> {
    await fs.mkdir(dir, { recursive: true });
  }

  async writeText(filePath: string, contents: string): Promise<void> {
    await this.ensureDir(path.dirname(filePath));
    await fs.writeFile(filePath, contents, 'utf8');
  }

  async writeBytes(filePath: string, bytes: Uint8Array): Promise<void> {
    await this.ensureDir(path.dirname(filePath));
    await fs.writeFile(filePath, bytes);
  }

  async readText(filePath: string): Promise<string> {
    return fs.readFile(filePath, 'utf8');
  }

  async exists(filePath: string): Promise<boolean> {
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  async list(dir: string): Promise<string[]> {
    try {
      return await fs.readdir(dir);
    } catch {
      return [];
    }
  }

  async remove(filePath: string): Promise<void> {
    await fs.rm(filePath, { recursive: true, force: true });
  }

  join(...parts: string[]): string {
    return path.join(...parts);
  }
}
