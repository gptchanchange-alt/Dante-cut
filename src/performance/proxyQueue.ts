export type ProxyStatus = 'none' | 'queued' | 'running' | 'ready' | 'failed';

export type ProxyJob = {
  assetId: string;
  uri: string;
  height: 540 | 720;
  status: ProxyStatus;
  progress: number;
};

export class ProxyQueue {
  private jobs: ProxyJob[] = [];
  private paused = false;
  budgetBytes: number;

  constructor(budgetBytes = 4 * 1024 * 1024 * 1024) {
    this.budgetBytes = budgetBytes;
  }

  enqueue(job: Omit<ProxyJob, 'status' | 'progress'>): ProxyJob {
    const existing = this.jobs.find((item) => item.assetId === job.assetId);
    if (existing) return existing;
    const next: ProxyJob = { ...job, status: 'queued', progress: 0 };
    this.jobs.push(next);
    return next;
  }

  cancel(assetId: string): void {
    this.jobs = this.jobs.filter((job) => job.assetId !== assetId || job.status === 'ready');
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  next(): ProxyJob | null {
    if (this.paused) return null;
    return this.jobs.find((job) => job.status === 'queued') ?? null;
  }

  mark(assetId: string, status: ProxyStatus, progress = 0): void {
    const job = this.jobs.find((item) => item.assetId === assetId);
    if (!job) return;
    job.status = status;
    job.progress = progress;
  }

  snapshot(): ProxyJob[] {
    return this.jobs.map((job) => ({ ...job }));
  }
}

export function proxyBitrate(height: 540 | 720): number {
  return height >= 720 ? 4_000_000 : 2_000_000;
}

export function proxyFps(sourceFps: number, height: 540 | 720): number {
  if (height <= 540) return Math.min(sourceFps || 30, 30);
  return Math.min(sourceFps || 30, 60);
}

export function withinStorageBudget(usedBytes: number, incomingBytes: number, budgetBytes: number): boolean {
  return usedBytes + incomingBytes <= budgetBytes;
}
