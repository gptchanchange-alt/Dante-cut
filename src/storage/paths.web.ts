import { WEB_CACHE_ROOT, WEB_DOCUMENT_ROOT, webEnsureDir, webExists, webJoin, webList, webReadText, webRemove, webWriteText } from '../web/memoryFs';

class WebDirectory {
  readonly uri: string;

  constructor(uri: string) {
    this.uri = uri;
  }

  get exists(): boolean {
    return webExists(this.uri);
  }

  create(_options?: { intermediates?: boolean; idempotent?: boolean }): void {
    webEnsureDir(this.uri);
  }

  list(): Array<{ name: string }> {
    return webList(this.uri).map((name) => ({ name }));
  }

  delete(): void {
    webRemove(this.uri);
  }
}

class WebFile {
  readonly uri: string;

  constructor(uri: string) {
    this.uri = uri;
  }

  get exists(): boolean {
    return webExists(this.uri);
  }

  create(_options?: { intermediates?: boolean; overwrite?: boolean }): void {
    if (!webExists(this.uri)) {
      webWriteText(this.uri, '');
    }
  }

  write(contents: string): void {
    webWriteText(this.uri, contents);
  }

  async text(): Promise<string> {
    return webReadText(this.uri);
  }

  delete(): void {
    webRemove(this.uri);
  }
}

export const Paths = {
  get cache() {
    return new WebDirectory(WEB_CACHE_ROOT);
  },
  get document() {
    return new WebDirectory(WEB_DOCUMENT_ROOT);
  },
  get bundle() {
    return new WebDirectory('web-bundle');
  },
};

export { WebDirectory as Directory, WebFile as File, webJoin };
