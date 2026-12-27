export type FilmstripRequest = {
  assetId: string;
  startUs: number;
  endUs: number;
  stepUs: number;
  generation: number;
};

export function filmstripTimes(startUs: number, endUs: number, stepUs: number): number[] {
  const times: number[] = [];
  const step = Math.max(1, stepUs);
  for (let t = startUs; t <= endUs; t += step) times.push(t);
  return times;
}

export function filmstripCacheKey(fingerprint: string, timeUs: number, tileHeight: number): string {
  return `${fingerprint}:${timeUs}:${tileHeight}`;
}

export class GenerationGate {
  private generation = 0;

  next(): number {
    this.generation += 1;
    return this.generation;
  }

  isCurrent(generation: number): boolean {
    return generation === this.generation;
  }
}

export function visibleClipRange(scrollX: number, viewportWidth: number, pxPerUs: number): { startUs: number; endUs: number } {
  const startUs = Math.max(0, (scrollX - viewportWidth) / Math.max(pxPerUs, 1e-9));
  const endUs = (scrollX + viewportWidth * 2) / Math.max(pxPerUs, 1e-9);
  return { startUs, endUs };
}

export class MemoryLru<T> {
  private map = new Map<string, T>();
  constructor(private readonly maxEntries: number) {}

  get(key: string): T | undefined {
    const value = this.map.get(key);
    if (value === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key: string, value: T): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, value);
    while (this.map.size > this.maxEntries) {
      const first = this.map.keys().next().value;
      if (first === undefined) break;
      this.map.delete(first);
    }
  }
}
