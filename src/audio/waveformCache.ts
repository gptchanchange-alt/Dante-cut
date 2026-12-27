import { FileStore } from '../storage/fileStore';

export type WaveformCache = {
  assetId: string;
  peaks: number[];
  sampleCount: number;
};

export async function writeWaveformCache(files: FileStore, path: string, cache: WaveformCache): Promise<void> {
  await files.writeText(path, JSON.stringify(cache));
}

export async function readWaveformCache(files: FileStore, path: string): Promise<WaveformCache | null> {
  if (!(await files.exists(path))) {
    return null;
  }
  return JSON.parse(await files.readText(path)) as WaveformCache;
}
