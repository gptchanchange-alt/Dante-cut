import { FileStore } from './fileStore';
import {
  WEB_DOCUMENT_ROOT,
  hydrateWebFs,
  webEnsureDir,
  webExists,
  webJoin,
  webList,
  webReadText,
  webRemove,
  webWriteText,
} from '../web/memoryFs';

export class ExpoFileStore implements FileStore {
  readonly root: string;

  constructor(root = WEB_DOCUMENT_ROOT) {
    hydrateWebFs();
    this.root = root.endsWith('/') ? root.slice(0, -1) : root;
    webEnsureDir(this.root);
  }

  async ensureDir(dir: string): Promise<void> {
    webEnsureDir(dir);
  }

  async writeText(filePath: string, contents: string): Promise<void> {
    webWriteText(filePath, contents);
  }

  async writeBytes(filePath: string, bytes: Uint8Array): Promise<void> {
    let binary = '';
    for (const value of bytes) binary += String.fromCharCode(value);
    webWriteText(filePath, `base64:${btoa(binary)}`);
  }

  async readText(filePath: string): Promise<string> {
    return webReadText(filePath);
  }

  async exists(filePath: string): Promise<boolean> {
    return webExists(filePath);
  }

  async list(dir: string): Promise<string[]> {
    return webList(dir);
  }

  async remove(filePath: string): Promise<void> {
    webRemove(filePath);
  }

  join(...parts: string[]): string {
    return webJoin(...parts);
  }
}
