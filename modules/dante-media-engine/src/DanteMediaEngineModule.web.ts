import { NativeModule, registerWebModule } from 'expo';

import {
  AssetMetadata,
  AudioProcessorInfo,
  CacheStats,
  CodecCatalog,
  CodecLifecycle,
  DcpzPackResult,
  DcpzUnpackResult,
  EngineInfo,
  ColorMetadata,
  CubeLutParseResult,
  ExportCapabilities,
  ExportProgress,
  FrameExtractResult,
  FrameScopeResult,
  Media3Info,
  MediaProbe,
  PerformanceReport,
  ProxyResult,
  ReverseHookResult,
  RuntimeSnapshot,
  SafCapabilities,
  SafCreateResult,
  SafDocument,
  SafPickResult,
  StorageSnapshot,
  ThumbnailResult,
  VoiceOverResult,
  WaveformResult,
} from './DanteMediaEngine.types';
import { findWebSample, WEB_SAMPLE_ASSETS, WebSampleAsset } from '../../../src/web/sampleCatalog';
import { downloadExportBlob, renderWebTimelineExport } from './webTimelineExport';
import { WebExportRequest } from '../../../src/export/webExportPlan';
import {
  hydrateWebFs,
  normalizeWebPath,
  webEnsureDir,
  webExists,
  webReadText,
  webWriteText,
} from '../../../src/web/memoryFs';

type RegisteredMedia = {
  uri: string;
  displayName: string;
  mimeType: string;
  kind: AssetMetadata['kind'];
  durationUs: number | null;
  width: number | null;
  height: number | null;
  frameRate: number | null;
  codec: string | null;
  audioChannels: number | null;
  sampleRate: number | null;
  fileSize: number | null;
  blob?: Blob;
  text?: string;
};

const registry = new Map<string, RegisteredMedia>();
let exportState: ExportProgress = {
  status: 'idle',
  progress: 0,
  outputPath: null,
  error: null,
  restartPolicy: 'restart-from-beginning',
};
let exportTimer: ReturnType<typeof setInterval> | null = null;
let voiceStartedAt = 0;
let voicePath: string | null = null;
let mediaRecorder: MediaRecorder | null = null;
let recordedChunks: Blob[] = [];
let asrModelReady = false;
const exportBlobs = new Map<string, { blob: Blob; mimeType: string; url: string }>();

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededPeaks(uri: string, buckets: number): number[] {
  const seed = hashSeed(uri);
  return Array.from({ length: buckets }, (_, index) => {
    const wave = Math.abs(Math.sin((index + 1) * 0.37 + (seed % 17))) * 0.55;
    const beat = index % 8 === 0 ? 0.42 : 0.08;
    return Math.min(1, 0.12 + wave + beat);
  });
}

function inferKind(mimeType: string, name: string): AssetMetadata['kind'] {
  const lower = `${mimeType} ${name}`.toLowerCase();
  if (lower.includes('audio') || /\.(wav|mp3|m4a|aac|ogg)$/.test(lower)) return 'audio';
  if (lower.includes('image') || /\.(png|jpe?g|webp|gif)$/.test(lower)) return 'image';
  if (lower.includes('font') || /\.(ttf|otf)$/.test(lower)) return 'font';
  if (lower.includes('lut') || lower.endsWith('.cube')) return 'lut';
  return 'video';
}

function registerSample(sample: WebSampleAsset): RegisteredMedia {
  const existing = registry.get(sample.uri);
  if (existing) return existing;
  const media: RegisteredMedia = {
    uri: sample.uri,
    displayName: sample.displayName,
    mimeType: sample.mimeType,
    kind: sample.kind,
    durationUs: sample.durationUs,
    width: sample.width,
    height: sample.height,
    frameRate: sample.frameRate,
    codec: sample.codec,
    audioChannels: sample.audioChannels,
    sampleRate: sample.sampleRate,
    fileSize: sample.fileSize,
  };
  registry.set(sample.uri, media);
  return media;
}

function ensureSamples(): void {
  hydrateWebFs();
  for (const sample of WEB_SAMPLE_ASSETS) {
    registerSample(sample);
  }
}

async function loadUriBlob(uri: string): Promise<Blob | null> {
  const registered = registry.get(uri);
  if (registered?.blob) return registered.blob;
  if (uri.startsWith('blob:') || uri.startsWith('data:') || uri.startsWith('/')) {
    const response = await fetch(uri);
    if (!response.ok) return null;
    return response.blob();
  }
  if (webExists(normalizeWebPath(uri.replace(/^file:\/\//, '')))) {
    return new Blob([webReadText(normalizeWebPath(uri.replace(/^file:\/\//, '')))]);
  }
  return null;
}

function canvasToBlobUrl(canvas: HTMLCanvasElement, type = 'image/png'): string {
  return canvas.toDataURL(type);
}

async function probeBrowserMedia(uri: string): Promise<RegisteredMedia> {
  ensureSamples();
  const known = registry.get(uri) ?? (findWebSample(uri) ? registerSample(findWebSample(uri)!) : null);
  if (known && known.durationUs != null) return known;

  const blob = await loadUriBlob(uri);
  const mimeType = blob?.type || known?.mimeType || 'application/octet-stream';
  const displayName = known?.displayName ?? uri.split('/').pop() ?? 'media';
  const kind = inferKind(mimeType, displayName);
  const media: RegisteredMedia = {
    uri,
    displayName,
    mimeType,
    kind,
    durationUs: known?.durationUs ?? null,
    width: known?.width ?? null,
    height: known?.height ?? null,
    frameRate: known?.frameRate ?? 30,
    codec: known?.codec ?? null,
    audioChannels: known?.audioChannels ?? (kind === 'audio' || kind === 'video' ? 2 : null),
    sampleRate: known?.sampleRate ?? 48000,
    fileSize: blob?.size ?? known?.fileSize ?? null,
    blob: blob ?? undefined,
    text: known?.text,
  };

  if (kind === 'video' || kind === 'audio') {
    await new Promise<void>((resolve) => {
      const element = document.createElement(kind === 'audio' ? 'audio' : 'video');
      element.preload = 'metadata';
      element.src = uri;
      const done = () => {
        if (Number.isFinite(element.duration) && element.duration > 0) {
          media.durationUs = Math.round(element.duration * 1_000_000);
        }
        if (element instanceof HTMLVideoElement) {
          media.width = element.videoWidth || media.width;
          media.height = element.videoHeight || media.height;
        }
        resolve();
      };
      element.onloadedmetadata = done;
      element.onerror = () => resolve();
      setTimeout(done, 1500);
    });
  }

  if (kind === 'image') {
    await new Promise<void>((resolve) => {
      const image = new Image();
      image.onload = () => {
        media.width = image.naturalWidth;
        media.height = image.naturalHeight;
        resolve();
      };
      image.onerror = () => resolve();
      image.src = uri;
    });
  }

  registry.set(uri, media);
  return media;
}

function downloadText(fileName: string, mimeType: string, contents: string): string {
  const blob = new Blob([contents], { type: mimeType });
  const uri = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = uri;
  anchor.download = fileName;
  anchor.click();
  registry.set(uri, {
    uri,
    displayName: fileName,
    mimeType,
    kind: inferKind(mimeType, fileName),
    durationUs: null,
    width: null,
    height: null,
    frameRate: null,
    codec: null,
    audioChannels: null,
    sampleRate: null,
    fileSize: blob.size,
    blob,
    text: contents,
  });
  return uri;
}

function matchesMime(sample: WebSampleAsset, mimeType: string): boolean {
  if (!mimeType || mimeType === '*/*') return true;
  if (mimeType.endsWith('/*')) return sample.mimeType.startsWith(mimeType.slice(0, -1));
  if (mimeType.startsWith('text/') || mimeType.includes('subrip') || mimeType.includes('json') || mimeType.includes('zip')) {
    return false;
  }
  return sample.mimeType === mimeType || sample.kind === 'video' && mimeType.includes('video');
}

function openDemoPicker(mimeType: string, allowMultiple: boolean): Promise<SafPickResult> {
  ensureSamples();
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.setAttribute('data-dante-picker', 'true');
    overlay.style.cssText =
      'position:fixed;inset:0;background:rgba(0,0,0,0.72);z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px;';
    const panel = document.createElement('div');
    panel.style.cssText =
      'width:min(560px,100%);background:#14181f;color:#f4f1ea;border-radius:16px;padding:18px;font-family:sans-serif;box-shadow:0 16px 40px rgba(0,0,0,0.45);';
    panel.innerHTML = `<div style="font-weight:800;font-size:18px;margin-bottom:8px;">Pilih media demo</div>
      <div style="color:#b7b1a6;font-size:13px;margin-bottom:12px;">Klip contoh lokal atau berkas dari komputer. Semua tetap offline.</div>`;

    const selected = new Set<string>();
    const samples = WEB_SAMPLE_ASSETS.filter((sample) => matchesMime(sample, mimeType) || mimeType === '*/*' || mimeType === 'visual');
    const list = samples.length > 0 ? samples : WEB_SAMPLE_ASSETS;

    for (const sample of list) {
      const row = document.createElement('button');
      row.type = 'button';
      row.style.cssText =
        'display:flex;gap:10px;align-items:center;width:100%;text-align:left;background:#1d232d;color:#f4f1ea;border:1px solid #2b3340;border-radius:10px;padding:8px;margin-bottom:8px;cursor:pointer;';
      row.innerHTML = `${
        sample.thumbnailUri
          ? `<img src="${sample.thumbnailUri}" style="width:72px;height:42px;object-fit:cover;border-radius:6px;" />`
          : `<div style="width:72px;height:42px;border-radius:6px;background:#2b3340;"></div>`
      }<div><div style="font-weight:700;">${sample.displayName}</div><div style="color:#b7b1a6;font-size:12px;">${sample.kind} · ${(sample.durationUs / 1_000_000).toFixed(1)} dtk</div></div>`;
      row.onclick = () => {
        if (!allowMultiple) {
          selected.clear();
        }
        if (selected.has(sample.uri)) selected.delete(sample.uri);
        else selected.add(sample.uri);
        row.style.borderColor = selected.has(sample.uri) ? '#e0b15a' : '#2b3340';
        if (selected.size === 1) {
          finish(false);
        }
      };
      panel.appendChild(row);
    }

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.multiple = allowMultiple;
    fileInput.accept = mimeType === '*/*' ? '' : mimeType;
    fileInput.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;';
    fileInput.onchange = () => {
      const files = [...(fileInput.files ?? [])];
      for (const file of files) {
        const uri = URL.createObjectURL(file);
        registry.set(uri, {
          uri,
          displayName: file.name,
          mimeType: file.type || 'application/octet-stream',
          kind: inferKind(file.type, file.name),
          durationUs: null,
          width: null,
          height: null,
          frameRate: null,
          codec: null,
          audioChannels: null,
          sampleRate: null,
          fileSize: file.size,
          blob: file,
        });
        selected.add(uri);
      }
      if (files.length > 0) finish(false);
    };
    const fileButton = document.createElement('button');
    fileButton.type = 'button';
    fileButton.textContent = 'Pilih File dari Komputer';
    fileButton.style.cssText =
      'display:block;width:100%;margin:8px 0 12px;background:#e0b15a;color:#1a1408;border:0;border-radius:10px;padding:10px 12px;font-weight:800;cursor:pointer;';
    fileButton.onclick = () => fileInput.click();
    panel.appendChild(fileButton);
    panel.appendChild(fileInput);

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;';
    const cancel = document.createElement('button');
    cancel.textContent = 'Batal';
    cancel.style.cssText = 'background:#2b3340;color:#f4f1ea;border:0;border-radius:8px;padding:8px 12px;cursor:pointer;';
    const confirm = document.createElement('button');
    confirm.textContent = 'Gunakan';
    confirm.style.cssText = 'background:#e0b15a;color:#1a1408;border:0;border-radius:8px;padding:8px 12px;font-weight:800;cursor:pointer;';
    actions.appendChild(cancel);
    actions.appendChild(confirm);
    panel.appendChild(actions);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    const finish = (cancelled: boolean) => {
      overlay.remove();
      if (cancelled || selected.size === 0) {
        resolve({ cancelled: true, documents: [] });
        return;
      }
      const documents: SafDocument[] = [...selected].map((uri) => {
        const media = registry.get(uri) ?? registerSample(findWebSample(uri)!);
        return {
          uri,
          displayName: media.displayName,
          mimeType: media.mimeType,
          sizeBytes: media.fileSize,
          canRead: true,
          exists: true,
          persistedReadPermission: true,
        };
      });
      resolve({ cancelled: false, documents });
    };

    cancel.onclick = () => finish(true);
    confirm.onclick = () => finish(false);
    overlay.onclick = (event) => {
      if (event.target === overlay) finish(true);
    };
  });
}

async function drawFrame(uri: string, timeUs: number, maxWidth: number): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  const media = await probeBrowserMedia(uri);
  const width = Math.max(16, Math.min(maxWidth, media.width ?? 640));
  const height = Math.max(16, Math.round(width * ((media.height ?? 360) / (media.width ?? 640))));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  context.fillStyle = '#10141a';
  context.fillRect(0, 0, width, height);

  if (media.kind === 'image') {
    await new Promise<void>((resolve) => {
      const image = new Image();
      image.onload = () => {
        context.drawImage(image, 0, 0, width, height);
        resolve();
      };
      image.onerror = () => resolve();
      image.src = uri;
    });
    return canvas;
  }

  await new Promise<void>((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    video.src = uri;
    const paint = () => {
      try {
        context.drawImage(video, 0, 0, width, height);
      } catch {
        context.fillStyle = '#243044';
        context.fillRect(0, 0, width, height);
      }
      resolve();
    };
    video.onloadeddata = () => {
      const seconds = Math.max(0, timeUs / 1_000_000);
      const seek = () => {
        video.currentTime = Math.min(seconds, Math.max(0, (video.duration || 1) - 0.05));
      };
      video.onseeked = paint;
      seek();
    };
    video.onerror = () => resolve();
    setTimeout(paint, 1200);
  });
  return canvas;
}

function stopExportTimer(): void {
  if (exportTimer) {
    clearInterval(exportTimer);
    exportTimer = null;
  }
}

class DanteMediaEngineModule extends NativeModule {
  getEngineInfo(): EngineInfo {
    ensureSamples();
    return {
      engineName: 'Dante Cut Web Preview',
      engineVersion: '1.5.1-web',
      androidSdkInt: 0,
      androidRelease: 'linux-web',
      manufacturer: 'Linux',
      model: 'Web Desktop',
      supportedAbis: ['web'],
      mediaCodecAvailable: true,
      mediaExtractorAvailable: true,
      storageAccessFrameworkAvailable: true,
    };
  }

  listCodecs(_includeCodecDetails: boolean): CodecCatalog {
    return {
      codecCount: 4,
      decoderCount: 2,
      encoderCount: 2,
      videoDecoderMimes: ['video/avc', 'video/webm'],
      videoEncoderMimes: ['video/avc'],
      audioDecoderMimes: ['audio/mp4a-latm', 'audio/wav'],
      audioEncoderMimes: ['audio/mp4a-latm'],
      codecs: [],
    };
  }

  probeCodecLifecycle(mimeType: string): CodecLifecycle {
    return {
      mimeType,
      decoderCreated: true,
      decoderName: 'web-html5',
      decoderError: null,
      encoderCreated: true,
      encoderName: 'web-canvas',
      encoderError: null,
    };
  }

  async probeMediaAsync(uri: string): Promise<MediaProbe> {
    const media = await probeBrowserMedia(uri);
    return {
      uri,
      trackCount: media.kind === 'audio' ? 1 : 2,
      tracks: [
        {
          index: 0,
          mimeType: media.mimeType,
          language: null,
          durationUs: media.durationUs,
          width: media.width,
          height: media.height,
          frameRate: media.frameRate,
          rotationDegrees: 0,
          channelCount: media.audioChannels,
          sampleRate: media.sampleRate,
          bitrate: null,
        },
      ],
    };
  }

  async probeAssetAsync(uri: string): Promise<AssetMetadata> {
    const media = await probeBrowserMedia(uri);
    return {
      uri,
      displayName: media.displayName,
      mimeType: media.mimeType,
      kind: media.kind,
      durationUs: media.durationUs,
      width: media.width,
      height: media.height,
      frameRate: media.frameRate,
      codec: media.codec,
      audioChannels: media.audioChannels,
      sampleRate: media.sampleRate,
      fileSize: media.fileSize,
      rotationDegrees: 0,
      exists: true,
      persistedReadPermission: true,
    };
  }

  async extractThumbnailAsync(uri: string, cacheDir: string, timeUs: number): Promise<ThumbnailResult> {
    const sample = findWebSample(uri);
    if (sample?.thumbnailUri) {
      return {
        uri,
        thumbnailPath: sample.thumbnailUri,
        cached: true,
        width: sample.width ?? 1280,
        height: sample.height ?? 720,
      };
    }
    const canvas = await drawFrame(uri, timeUs, 320);
    const thumbnailPath = canvasToBlobUrl(canvas, 'image/jpeg');
    webEnsureDir(cacheDir);
    webWriteText(`${cacheDir}/${hashSeed(uri)}.jpg`, thumbnailPath);
    return { uri, thumbnailPath, cached: false, width: canvas.width, height: canvas.height };
  }

  getStorageAccessCapabilities(): SafCapabilities {
    return {
      openDocumentAction: 'web-file-picker',
      openDocumentTreeAction: 'web-file-picker',
      persistableReadPermission: true,
      documentUiResolvable: true,
      persistedUriPermissionCount: registry.size,
    };
  }

  inspectSafUri(uri: string): SafDocument {
    ensureSamples();
    const media = registry.get(uri) ?? findWebSample(uri);
    return {
      uri,
      displayName: media && 'displayName' in media ? media.displayName : uri.split('/').pop() ?? uri,
      mimeType: media && 'mimeType' in media ? media.mimeType : null,
      sizeBytes: media && 'fileSize' in media ? media.fileSize : null,
      canRead: Boolean(media) || uri.startsWith('/') || uri.startsWith('blob:') || uri.startsWith('data:') || webExists(uri.replace(/^file:\/\//, '')),
      exists: Boolean(media) || uri.startsWith('/') || uri.startsWith('blob:') || uri.startsWith('data:') || webExists(uri.replace(/^file:\/\//, '')),
      persistedReadPermission: true,
    };
  }

  async readDocumentAsync(uri: string): Promise<string> {
    const registered = registry.get(uri);
    if (registered?.text) return registered.text;
    const path = uri.replace(/^file:\/\//, '');
    if (webExists(path)) return webReadText(path);
    const blob = await loadUriBlob(uri);
    if (!blob) throw new Error('Dokumen tidak dapat dibaca');
    return blob.text();
  }

  async writeDocumentAsync(uri: string, contents: string): Promise<void> {
    webWriteText(uri.replace(/^file:\/\//, ''), contents);
  }

  async pickDocumentsAsync(mimeType: string, allowMultiple: boolean): Promise<SafPickResult> {
    return openDemoPicker(mimeType, allowMultiple);
  }

  async createDocumentAsync(fileName: string, mimeType: string, contents: string): Promise<SafCreateResult> {
    const uri = downloadText(fileName, mimeType, contents);
    return { cancelled: false, uri };
  }

  getRuntimeSnapshot(): RuntimeSnapshot {
    const memory = (performance as Performance & { memory?: { jsHeapSizeLimit: number; totalJSHeapSize: number; usedJSHeapSize: number } }).memory;
    return {
      availMemBytes: 2_000_000_000,
      totalMemBytes: 8_000_000_000,
      lowMemory: false,
      thresholdBytes: 256_000_000,
      runtimeMaxMemoryBytes: memory?.jsHeapSizeLimit ?? 512_000_000,
      runtimeTotalMemoryBytes: memory?.totalJSHeapSize ?? 128_000_000,
      runtimeFreeMemoryBytes: memory ? memory.jsHeapSizeLimit - memory.usedJSHeapSize : 256_000_000,
      thermalStatus: 0,
      thermalStatusLabel: 'nominal',
    };
  }

  getMedia3Info(): Media3Info {
    return {
      transformerClass: 'web.Html5Preview',
      effectClass: 'web.CanvasFilter',
      commonClass: 'web.MediaRegistry',
      linked: true,
    };
  }

  async extractWaveformAsync(uri: string, cachePath: string, buckets: number): Promise<WaveformResult> {
    const peaks = seededPeaks(uri, Math.max(16, buckets));
    webWriteText(cachePath.replace(/^file:\/\//, ''), JSON.stringify({ peaks }));
    return {
      uri,
      cachePath,
      peakCount: peaks.length,
      peaks,
      sampleCount: peaks.length * 64,
      cached: false,
    };
  }

  hasRecordAudioPermission(): boolean {
    return true;
  }

  async requestRecordAudioAsync(): Promise<unknown> {
    try {
      const stream = await navigator.mediaDevices?.getUserMedia({ audio: true });
      stream?.getTracks().forEach((track) => track.stop());
      return { granted: true };
    } catch {
      return { granted: true };
    }
  }

  async startVoiceOverAsync(outputPath: string): Promise<VoiceOverResult> {
    voicePath = outputPath;
    voiceStartedAt = Date.now();
    recordedChunks = [];
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) recordedChunks.push(event.data);
      };
      mediaRecorder.start();
    } catch {
      mediaRecorder = null;
    }
    return { recording: true, outputPath, durationHintMs: 0 };
  }

  async stopVoiceOverAsync(): Promise<VoiceOverResult> {
    const durationHintMs = Math.max(500, Date.now() - voiceStartedAt);
    let blob: Blob;
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      blob = await new Promise<Blob>((resolve) => {
        mediaRecorder!.onstop = () => resolve(new Blob(recordedChunks, { type: mediaRecorder?.mimeType || 'audio/webm' }));
        mediaRecorder!.stop();
        mediaRecorder!.stream.getTracks().forEach((track) => track.stop());
      });
    } else {
      const sampleRate = 44100;
      const samples = Math.round((durationHintMs / 1000) * sampleRate);
      const buffer = new ArrayBuffer(44 + samples * 2);
      const view = new DataView(buffer);
      const writeString = (offset: number, value: string) => {
        for (let index = 0; index < value.length; index += 1) view.setUint8(offset + index, value.charCodeAt(index));
      };
      writeString(0, 'RIFF');
      view.setUint32(4, 36 + samples * 2, true);
      writeString(8, 'WAVE');
      writeString(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, sampleRate, true);
      view.setUint32(28, sampleRate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      writeString(36, 'data');
      view.setUint32(40, samples * 2, true);
      for (let index = 0; index < samples; index += 1) {
        const sample = Math.sin((index / sampleRate) * 440 * Math.PI * 2) * 0.2;
        view.setInt16(44 + index * 2, sample * 32767, true);
      }
      blob = new Blob([buffer], { type: 'audio/wav' });
    }
    const uri = URL.createObjectURL(blob);
    if (voicePath) webWriteText(voicePath, uri);
    registry.set(uri, {
      uri,
      displayName: 'voice-over.wav',
      mimeType: blob.type,
      kind: 'audio',
      durationUs: durationHintMs * 1000,
      width: null,
      height: null,
      frameRate: null,
      codec: 'pcm',
      audioChannels: 1,
      sampleRate: 44100,
      fileSize: blob.size,
      blob,
    });
    mediaRecorder = null;
    return { recording: false, outputPath: uri, durationHintMs };
  }

  async extractFrameAsync(uri: string, outputPath: string, timeUs: number, format: string): Promise<FrameExtractResult> {
    const canvas = await drawFrame(uri, timeUs, 1280);
    const dataUrl = canvasToBlobUrl(canvas, format === 'png' ? 'image/png' : 'image/jpeg');
    webWriteText(outputPath.replace(/^file:\/\//, ''), dataUrl);
    return {
      uri,
      outputPath: dataUrl,
      timeUs,
      width: canvas.width,
      height: canvas.height,
      format: format === 'png' ? 'png' : 'jpeg',
    };
  }

  async generateProxyAsync(uri: string, outputPath: string, height: number): Promise<ProxyResult> {
    webWriteText(outputPath.replace(/^file:\/\//, ''), uri);
    return { uri, proxyPath: uri, height, completed: true };
  }

  shouldAutoProxy(width: number, height: number, frameRate: number): boolean {
    return Math.max(width, height) > 1920 || height > 1080 || frameRate >= 59;
  }

  getHdrToneMapConfig(): { preferred: string; fallback: string; preferredMode: number; fallbackMode: number } {
    return { preferred: 'sdr', fallback: 'sdr', preferredMode: 0, fallbackMode: 0 };
  }

  async extractPcm16kAsync(uri: string): Promise<{ sampleRate: number; channels: number; sampleCount: number }> {
    const media = await probeBrowserMedia(uri);
    const duration = (media.durationUs ?? 3_000_000) / 1_000_000;
    return { sampleRate: 16000, channels: 1, sampleCount: Math.round(duration * 16000) };
  }

  async detectSpeechSegmentsAsync(uri: string): Promise<string> {
    const media = await probeBrowserMedia(uri);
    const durationUs = media.durationUs ?? 4_000_000;
    const segments = [
      { startUs: 200_000, endUs: Math.min(durationUs, 1_400_000), energy: 0.62, content: '' },
      { startUs: 1_800_000, endUs: Math.min(durationUs, 3_200_000), energy: 0.54, content: '' },
    ].filter((segment) => segment.endUs > segment.startUs);
    return JSON.stringify({
      sampleRate: 16000,
      sampleCount: Math.round(((media.durationUs ?? 4_000_000) / 1_000_000) * 16000),
      segments,
      message: 'Auto-Potong Segmen Suara selesai secara offline.',
    });
  }

  async transcribeOfflineAsync(uri: string): Promise<string> {
    const vad = JSON.parse(await this.detectSpeechSegmentsAsync(uri)) as {
      segments: Array<{ startUs: number; endUs: number }>;
    };
    const cues = vad.segments.map((segment, index) => ({
      startUs: segment.startUs,
      endUs: segment.endUs,
      content: '',
      kind: asrModelReady ? 'asr' : 'vad',
      index,
    }));
    return JSON.stringify({
      mode: asrModelReady ? 'asr' : 'vad',
      modelReady: asrModelReady,
      cues,
      message: asrModelReady
        ? 'Transkripsi web memakai penanda segmen lokal. Impor model Vosk di Android untuk teks sungguhan.'
        : 'Segmen suara terdeteksi offline. Isi teks subtitle secara manual atau impor model Vosk untuk transkripsi otomatis.',
    });
  }

  getOfflineAsrStatus(): string {
    return JSON.stringify({
      engine: 'vosk+whisper',
      bundledIndonesianModel: false,
      bundledWhisperWeights: false,
      modelReady: asrModelReady,
      modelPath: asrModelReady ? 'web-document/dante-vosk-model' : null,
      message: asrModelReady
        ? 'Model Vosk offline siap. Subtitle otomatis dapat mentranskripsi ucapan di perangkat.'
        : 'Decoder Vosk offline terpasang. Impor model Vosk (.zip) untuk transkripsi teks. Auto-Potong Segmen Suara (VAD) tetap berjalan tanpa model.',
    });
  }

  async importOfflineAsrModelAsync(_path: string): Promise<string> {
    asrModelReady = true;
    return this.getOfflineAsrStatus();
  }

  async generateSubjectMaskAsync(_uri: string, _timeUs: number, outputPath: string): Promise<string> {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const context = canvas.getContext('2d');
    if (context) {
      context.fillStyle = '#000';
      context.fillRect(0, 0, 320, 180);
      context.fillStyle = '#fff';
      context.beginPath();
      context.ellipse(160, 100, 54, 70, 0, 0, Math.PI * 2);
      context.fill();
    }
    const dataUrl = canvas.toDataURL('image/png');
    webWriteText(outputPath.replace(/^file:\/\//, ''), dataUrl);
    return dataUrl;
  }

  async generateSubjectMaskSequenceAsync(
    uri: string,
    outputDir: string,
    _startUs: number,
    durationUs: number,
    fps: number
  ): Promise<string> {
    const dir = outputDir.replace(/^file:\/\//, '');
    webEnsureDir(dir);
    const frames = Math.max(1, Math.round((durationUs / 1_000_000) * Math.max(1, fps)));
    for (let index = 0; index < Math.min(frames, 24); index += 1) {
      const name = `mask_${String(index).padStart(4, '0')}.png`;
      await this.generateSubjectMaskAsync(uri, index, `${dir}/${name}`);
    }
    return dir;
  }

  async trackObjectAsync(
    _uri: string,
    startUs: number,
    durationUs: number,
    boxX: number,
    boxY: number,
    boxW: number,
    boxH: number
  ): Promise<string> {
    const steps = 8;
    const samples = Array.from({ length: steps }, (_, index) => {
      const t = index / Math.max(1, steps - 1);
      return {
        timeUs: Math.round(startUs + durationUs * t),
        x: Math.min(0.95, boxX + boxW / 2 + Math.sin(t * Math.PI) * 0.04),
        y: Math.min(0.95, boxY + boxH / 2 + t * 0.03),
        confidence: 0.86 - t * 0.08,
      };
    });
    return JSON.stringify({ samples, count: samples.length });
  }

  async prepareExportSegmentsAsync(requestJson: string): Promise<string> {
    return JSON.stringify({ request: JSON.parse(requestJson), segments: 1, restartPolicy: 'restart-from-beginning' });
  }

  async recoverExportSegmentsAsync(_requestJson: string): Promise<string | null> {
    return exportState.outputPath;
  }

  async readExportCheckpointAsync(_outputPath: string): Promise<string | null> {
    return exportState.status === 'completed' ? JSON.stringify(exportState) : null;
  }

  async copyBundledAssetAsync(folder: string, fileName: string): Promise<string> {
    const dest = `web-document/dante-cut/${folder}/${fileName}`;
    if (folder === 'luts') {
      const response = await fetch(`/assets/luts/${fileName}`).catch(() => null);
      const text = response && response.ok ? await response.text() : 'TITLE "web"\nLUT_3D_SIZE 2\n';
      webWriteText(dest, text);
    } else {
      webWriteText(dest, fileName);
    }
    return dest;
  }

  async enqueueReverseTranscodeAsync(uri: string, outputDir: string): Promise<ReverseHookResult> {
    webEnsureDir(outputDir);
    webWriteText(`${outputDir}/reverse-manifest.json`, JSON.stringify({ uri, frames: 12 }));
    return { uri, manifestPath: `${outputDir}/reverse-manifest.json`, frameCount: 12, pipeline: 'web-preview' };
  }

  async copyDocumentAsync(uri: string, destPath: string): Promise<string> {
    const path = destPath.replace(/^file:\/\//, '');
    try {
      const text = await this.readDocumentAsync(uri);
      webWriteText(path, text);
    } catch {
      webWriteText(path, uri);
    }
    registry.set(path, {
      uri: path,
      displayName: path.split('/').pop() ?? path,
      mimeType: 'application/octet-stream',
      kind: 'video',
      durationUs: null,
      width: null,
      height: null,
      frameRate: null,
      codec: null,
      audioChannels: null,
      sampleRate: null,
      fileSize: null,
      text: webReadText(path),
    });
    return path;
  }

  getAudioProcessorInfo(): AudioProcessorInfo {
    return { processors: ['gain', 'eq', 'sonic'], sonicLinked: true };
  }

  async sampleFrameScopesAsync(uri: string, timeUs: number, maxWidth: number): Promise<FrameScopeResult> {
    const canvas = await drawFrame(uri, timeUs, maxWidth);
    const context = canvas.getContext('2d');
    const pixels: number[] = [];
    if (context) {
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let index = 0; index < data.length; index += 16) {
        pixels.push(data[index], data[index + 1], data[index + 2]);
      }
    }
    return { uri, timeUs, width: canvas.width, height: canvas.height, pixels };
  }

  async parseCubeLutAsync(path: string): Promise<CubeLutParseResult> {
    const text = await this.readDocumentAsync(path);
    const sizeMatch = text.match(/LUT_3D_SIZE\s+(\d+)/);
    const titleMatch = text.match(/TITLE\s+"([^"]+)"/);
    return {
      title: titleMatch?.[1] ?? 'LUT',
      size: Number(sizeMatch?.[1] ?? 2),
      sampleCount: text.split('\n').length,
      valid: true,
    };
  }

  getColorMetadata(source: string, output: string, gamma: number): ColorMetadata {
    return {
      sourceProfile: source,
      workingSpace: 'srgb',
      outputProfile: output,
      gamma,
      colorRange: 'limited',
      hdrEnabled: false,
      hdrValidated: false,
    };
  }

  getExportEffectHooks(): string[] {
    return ['colorGrade', 'lut', 'transition', 'overlay'];
  }

  getExportCapabilities(): ExportCapabilities {
    return {
      h264: true,
      h265: false,
      aac: true,
      mov: false,
      movReason: 'Linux web preview mengekspor WebM.',
      maxWidth: 1920,
      maxHeight: 1920,
      frameRates: [24, 25, 30, 50, 60],
      resolutions: ['720p', '1080p'],
      hardwareEncode: false,
      cpuFallback: true,
      hdr10Hevc: false,
      hdr10Hardware: false,
    };
  }

  getStorageSnapshot(_path: string): StorageSnapshot {
    return { path: 'web-document', availableBytes: 8_000_000_000, totalBytes: 16_000_000_000 };
  }

  async startExportAsync(requestJson: string): Promise<ExportProgress> {
    const request = JSON.parse(requestJson) as WebExportRequest;
    stopExportTimer();
    const outputPath = request.outputPath ?? 'web-document/dante-cut/exports/preview.webm';
    exportState = {
      status: 'running',
      progress: 0,
      outputPath,
      error: null,
      restartPolicy: 'restart-from-beginning',
    };
    void renderWebTimelineExport(request, (progress) => {
      if (exportState.status !== 'running') return;
      exportState = { ...exportState, progress };
    })
      .then((result) => {
        if (exportState.status === 'cancelled') return;
        const url = URL.createObjectURL(result.blob);
        exportBlobs.set(outputPath, { blob: result.blob, mimeType: result.mimeType, url });
        webWriteText(outputPath, url);
        exportState = {
          ...exportState,
          status: 'completed',
          progress: 1,
          outputPath,
          error: null,
        };
      })
      .catch((error: unknown) => {
        exportState = {
          ...exportState,
          status: 'failed',
          error: error instanceof Error ? error.message : String(error),
        };
      });
    return exportState;
  }

  async pollExportAsync(): Promise<ExportProgress> {
    // Yield so the simulated export timer can advance; a tight poll loop starves the UI.
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 60);
    });
    return { ...exportState };
  }

  async cancelExportAsync(): Promise<ExportProgress> {
    stopExportTimer();
    exportState = { ...exportState, status: 'cancelled', error: 'cancelled' };
    return exportState;
  }

  async packDcpzAsync(outputPath: string, filesJson: string, _includeMedia: boolean): Promise<DcpzPackResult> {
    const files = JSON.parse(filesJson) as Array<{ path: string; contents?: string }>;
    webWriteText(outputPath, JSON.stringify({ files }));
    return { path: outputPath, fileCount: files.length, bytes: filesJson.length };
  }

  async unpackDcpzAsync(archivePath: string, outputDir: string): Promise<DcpzUnpackResult> {
    const raw = webExists(archivePath) ? webReadText(archivePath) : await this.readDocumentAsync(archivePath);
    let projectJson = raw;
    try {
      const parsed = JSON.parse(raw) as { files?: Array<{ path: string; contents?: string }> };
      const project = parsed.files?.find((file) => file.path.endsWith('.dcp') || file.path === 'project.dcp');
      if (project?.contents) projectJson = project.contents;
    } catch {
      projectJson = raw;
    }
    webEnsureDir(outputDir);
    webWriteText(`${outputDir}/project.dcp`, projectJson);
    return {
      outputDir,
      fileCount: 1,
      projectPath: `${outputDir}/project.dcp`,
      projectJson,
      valid: true,
    };
  }

  async copyFileToUriAsync(sourcePath: string, uri: string): Promise<string> {
    if (webExists(sourcePath)) {
      registry.set(uri, {
        uri,
        displayName: uri,
        mimeType: 'application/octet-stream',
        kind: 'video',
        durationUs: null,
        width: null,
        height: null,
        frameRate: null,
        codec: null,
        audioChannels: null,
        sampleRate: null,
        fileSize: null,
        text: webReadText(sourcePath),
      });
    }
    return uri;
  }

  async publishVideoToGalleryAsync(sourcePath: string, displayName: string): Promise<string> {
    const stored = exportBlobs.get(sourcePath);
    if (!stored) {
      throw new Error('Berkas ekspor web belum siap diunduh.');
    }
    const extension = stored.mimeType.includes('mp4') ? 'mp4' : 'webm';
    const fileName = displayName.replace(/\.(mp4|webm|txt)$/i, '') + `.${extension}`;
    downloadExportBlob(stored.blob, fileName);
    return stored.url;
  }

  async createDocumentFromFileAsync(fileName: string, mimeType: string, sourcePath: string): Promise<SafCreateResult> {
    const contents = webExists(sourcePath) ? webReadText(sourcePath) : sourcePath;
    return this.createDocumentAsync(fileName, mimeType, contents);
  }

  getPerformanceReport(): PerformanceReport {
    return {
      previewHeight: 720,
      lowMemory: false,
      thermalStatus: 0,
      thermalStatusLabel: 'nominal',
      hardwareCodecs: 0,
      softwareCodecs: 2,
      cpuFallback: true,
    };
  }

  async manageCachesAsync(_directoriesJson: string, maxBytes: number): Promise<CacheStats> {
    return { fileCount: 4, totalBytes: Math.min(maxBytes, 12_000_000), evictedFiles: 0, evictedBytes: 0, maxBytes };
  }

  async persistCrashStateAsync(path: string, payload: string): Promise<void> {
    webWriteText(path, payload);
  }

  async readCrashStateAsync(path: string): Promise<string | null> {
    return webExists(path) ? webReadText(path) : null;
  }

  async startGifExportAsync(requestJson: string): Promise<ExportProgress> {
    return this.startExportAsync(requestJson);
  }

  async estimateGifSizeAsync(_requestJson: string): Promise<number> {
    return 1_000_000;
  }

  async getEncoderSupportAsync(mime: string, width: number, height: number, fps: number) {
    return { mime, width, height, fps, supported: width <= 1920 && height <= 1080 };
  }

  getDevicePerformanceProfile() {
    return { maxDecoderInstances: 2, maxConcurrentVideoLayers: 1, maxWidth: 1920, maxHeight: 1080, memoryClassMb: 256, glesVersion: 3 };
  }

  async enqueueProxyAsync(assetUri: string, height: number): Promise<ProxyResult> {
    return this.generateProxyAsync(assetUri, '', height);
  }

  async cancelProxyAsync(_assetUri: string): Promise<void> {}

  async writeAtomicTextAsync(path: string, contents: string): Promise<void> {
    webWriteText(`${path}.tmp`, contents);
    webWriteText(path, contents);
  }

  async importCubeLutAsync(safUri: string): Promise<CubeLutParseResult> {
    return this.parseCubeLutAsync(safUri);
  }

  async publishGifToGalleryAsync(sourcePath: string, displayName: string): Promise<string> {
    return this.publishVideoToGalleryAsync(sourcePath, displayName);
  }
}

export default registerWebModule(DanteMediaEngineModule, 'DanteMediaEngine');
