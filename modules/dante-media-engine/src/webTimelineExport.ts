import { applyNoiseReduction, noiseReductionFromJson } from '../../../src/audio/noiseReduction';
import { maskAlphaAt } from '../../../src/video/maskEval';
import { MaskState } from '../../../src/domain/studio';
import {
  clampCenteredTextX,
  exportFrameTimes,
  fitMediaRect,
  sourcePixelSize,
} from '../../../src/export/frameGeometry';
import { blobWithWebmDuration } from '../../../src/export/webmDuration';
import { scaledTextSize } from '../../../src/export/textScale';
import { parseDrawing } from '../../../src/drawing/strokes';
import {
  activeExportTransition,
  clipAtTime,
  pickRecorderMime,
  sourceTimeForClip,
  WebExportClip,
  WebExportRequest,
  webExportDurationUs,
} from '../../../src/export/webExportPlan';

export type WebExportResult = {
  blob: Blob;
  mimeType: string;
  bytes: number;
  durationUs: number;
};

type EffectPayload = {
  opacity?: number;
  reverse?: boolean;
  blendMode?: string;
  stabilize?: string;
  crop?: { x?: number; y?: number; w?: number; h?: number };
  mask?: MaskState;
  colorGrade?: { brightness?: number; contrast?: number; saturation?: number; temperature?: number; exposure?: number };
  lutIntensity?: number;
  scaleX?: number;
  scaleY?: number;
  rotation?: number;
  posX?: number;
  posY?: number;
};

function parseEffects(raw: string): EffectPayload {
  try {
    return JSON.parse(raw || '{}') as EffectPayload;
  } catch {
    return {};
  }
}

function cssFilter(effects: EffectPayload): string {
  const grade = effects.colorGrade ?? {};
  const brightness = 1 + (grade.brightness ?? 0) + (grade.exposure ?? 0) * 0.35;
  const contrast = 1 + (grade.contrast ?? 0);
  const saturation = 1 + (grade.saturation ?? 0) + (effects.lutIntensity ?? 0) * 0.12;
  const hue = (grade.temperature ?? 0) * 12;
  return `brightness(${brightness.toFixed(3)}) contrast(${contrast.toFixed(3)}) saturate(${saturation.toFixed(3)}) hue-rotate(${hue.toFixed(1)}deg)`;
}

function compositeFor(mode: string | undefined): GlobalCompositeOperation {
  if (mode === 'multiply') return 'multiply';
  if (mode === 'screen') return 'screen';
  if (mode === 'overlay') return 'overlay';
  if (mode === 'lighten') return 'lighten';
  if (mode === 'darken') return 'darken';
  return 'source-over';
}

function loadMedia(uri: string, kind: 'video' | 'audio' | 'image'): Promise<HTMLVideoElement | HTMLAudioElement | HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (kind === 'image') {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Gagal memuat gambar ${uri}`));
      image.src = uri;
      return;
    }
    const element = document.createElement(kind);
    element.preload = 'auto';
    element.crossOrigin = 'anonymous';
    element.muted = true;
    element.loop = false;
    element.src = uri;
    const ready = () => resolve(element);
    element.onloadeddata = ready;
    element.onerror = () => reject(new Error(`Gagal memuat media ${uri}`));
    setTimeout(() => {
      if (element.readyState >= 2) ready();
    }, 4000);
  });
}

function seekMedia(element: HTMLMediaElement, timeUs: number): Promise<void> {
  return new Promise((resolve) => {
    const target = Math.max(0, timeUs / 1_000_000);
    if (Math.abs((element.currentTime || 0) - target) < 0.02) {
      resolve();
      return;
    }
    const done = () => {
      element.removeEventListener('seeked', done);
      resolve();
    };
    element.addEventListener('seeked', done);
    try {
      element.currentTime = Math.min(target, Math.max(0, (element.duration || target) - 0.001));
    } catch {
      resolve();
    }
    setTimeout(done, 250);
  });
}

function drawMasked(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
  effects: EffectPayload
): void {
  const pixels = sourcePixelSize(source as HTMLVideoElement);
  const crop = effects.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = (crop.x ?? 0) * pixels.width;
  const sy = (crop.y ?? 0) * pixels.height;
  const sw = Math.max(1, (crop.w ?? 1) * pixels.width);
  const sh = Math.max(1, (crop.h ?? 1) * pixels.height);
  const fitted = fitMediaRect(sw, sh, width, height, 'contain');
  context.save();
  context.filter = cssFilter(effects);
  context.globalAlpha = effects.opacity ?? 1;
  context.globalCompositeOperation = compositeFor(effects.blendMode);
  const scale = effects.stabilize === 'maksimal' ? 1.16 : effects.stabilize === 'standar' ? 1.08 : 1;
  context.translate(width / 2, height / 2);
  context.rotate((((effects.rotation ?? 0) * Math.PI) / 180));
  context.scale((effects.scaleX ?? 1) * scale, (effects.scaleY ?? 1) * scale);
  context.drawImage(
    source,
    sx,
    sy,
    sw,
    sh,
    fitted.dx - width / 2,
    fitted.dy - height / 2,
    fitted.dw,
    fitted.dh
  );
  context.restore();
  const mask = effects.mask;
  if (!mask || mask.kind === 'none') return;
  const image = context.getImageData(0, 0, width, height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = maskAlphaAt(mask, x / width, y / height);
      const index = (y * width + x) * 4 + 3;
      image.data[index] = Math.round(image.data[index] * alpha);
    }
  }
  context.putImageData(image, 0, 0);
}

async function mixAudio(request: WebExportRequest, durationUs: number): Promise<AudioBuffer | null> {
  const clips = [
    ...request.videoClips.filter((clip) => !clip.removeAudio),
    ...request.audioClips,
    ...(request.audioTracks ?? []).flatMap((track) => track.clips),
  ].filter((clip) => clip.uri);
  if (clips.length === 0 || typeof OfflineAudioContext === 'undefined') return null;
  const sampleRate = 48_000;
  const frames = Math.max(1, Math.ceil((durationUs / 1_000_000) * sampleRate));
  const offline = new OfflineAudioContext(2, frames, sampleRate);
  for (const clip of clips) {
    try {
      const response = await fetch(clip.uri);
      const raw = await response.arrayBuffer();
      const decoded = await offline.decodeAudioData(raw.slice(0));
      const amount = noiseReductionFromJson(clip.audioJson) || Number((JSON.parse(clip.audioJson || '{}') as { noiseReduction?: number }).noiseReduction ?? 0);
      const channels = Math.min(2, decoded.numberOfChannels);
      const processed = offline.createBuffer(2, decoded.length, decoded.sampleRate);
      for (let channel = 0; channel < 2; channel += 1) {
        const source = decoded.getChannelData(Math.min(channel, channels - 1));
        const reduced = applyNoiseReduction(source, amount, decoded.sampleRate);
        processed.copyToChannel(new Float32Array(reduced), channel);
      }
      const node = offline.createBufferSource();
      node.buffer = processed;
      const gain = offline.createGain();
      const audio = JSON.parse(clip.audioJson || '{}') as { volume?: number };
      gain.gain.value = Math.max(0, clip.volume * (audio.volume ?? 1));
      node.connect(gain);
      gain.connect(offline.destination);
      const effects = parseEffects(clip.effectsJson);
      const offset = clip.inUs / 1_000_000;
      const duration = Math.max(0.05, (clip.outUs - clip.inUs) / 1_000_000);
      if (effects.reverse) {
        const reversed = offline.createBuffer(2, processed.length, processed.sampleRate);
        for (let channel = 0; channel < 2; channel += 1) {
          const data = processed.getChannelData(channel);
          const copy = new Float32Array(data.length);
          for (let index = 0; index < data.length; index += 1) copy[index] = data[data.length - 1 - index];
          reversed.copyToChannel(new Float32Array(copy), channel);
        }
        node.buffer = reversed;
      }
      node.start(clip.timelineStartUs / 1_000_000, offset, duration);
    } catch {
      // A clip without decodable audio is skipped; video frames still export.
    }
  }
  return offline.startRendering();
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Frame ekspor gagal dikodekan.'));
      else resolve(blob);
    }, 'image/jpeg', 0.92);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

export async function renderWebTimelineExport(
  request: WebExportRequest,
  onProgress: (progress: number) => void
): Promise<WebExportResult> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Ekspor web membutuhkan Canvas dan MediaRecorder.');
  }
  const width = Math.max(16, request.width || 1280);
  const height = Math.max(16, request.height || 720);
  const fps = Math.max(1, request.fps || 30);
  const durationUs = Math.max(1, webExportDurationUs(request));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D tidak tersedia.');

  const videoTracks = request.videoTracks?.length
    ? request.videoTracks.map((track) => track.clips)
    : [request.videoClips];
  const media = new Map<string, HTMLVideoElement | HTMLImageElement>();
  for (const clip of videoTracks.flat()) {
    if (!clip.uri || media.has(clip.uri)) continue;
    const kind = clip.kind === 'image' ? 'image' : 'video';
    media.set(clip.uri, (await loadMedia(clip.uri, kind)) as HTMLVideoElement | HTMLImageElement);
  }

  const allClips = videoTracks.flat();
  const drawClip = async (clip: WebExportClip, timeUs: number, opacity = 1) => {
    const source = media.get(clip.uri);
    if (!source) return;
    if (source instanceof HTMLVideoElement) {
      await seekMedia(source, sourceTimeForClip(clip, timeUs));
    }
    const effects = parseEffects(clip.effectsJson);
    drawMasked(context, source, width, height, { ...effects, opacity: (effects.opacity ?? 1) * opacity });
  };

  const drawFrame = async (timeUs: number) => {
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
    const transition = activeExportTransition(request.transitions, timeUs);
    if (transition) {
      const half = transition.durationUs / 2;
      const progress = Math.min(1, Math.max(0, (timeUs - (transition.cutUs - half)) / Math.max(1, transition.durationUs)));
      const outgoing = allClips.find((clip) => clip.id === transition.fromClipId);
      const incoming = allClips.find((clip) => clip.id === transition.toClipId);
      if (outgoing) await drawClip(outgoing, timeUs, transition.kind === 'fade' || transition.kind === 'fade-black' ? 1 - progress : 1);
      if (incoming) {
        if (transition.kind === 'wipe' || transition.kind.startsWith('slide') || transition.kind === 'push') {
          context.save();
          context.beginPath();
          context.rect(0, 0, width * progress, height);
          context.clip();
          await drawClip(incoming, timeUs, 1);
          context.restore();
        } else {
          await drawClip(incoming, timeUs, progress);
        }
      }
    } else {
      for (const clips of videoTracks) {
        const clip = clipAtTime(clips, timeUs);
        if (!clip) continue;
        await drawClip(clip, timeUs);
      }
    }
    for (const overlay of request.overlays ?? []) {
      if (timeUs < overlay.startUs || timeUs > overlay.endUs) continue;
      context.save();
      context.fillStyle = overlay.color || '#FFFFFF';
      const fontSize = scaledTextSize(overlay.fontSize || 28, width, 360, overlay.scale ?? 1);
      context.font = `700 ${fontSize}px sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      const measured = context.measureText(overlay.text).width;
      const x = clampCenteredTextX(width, measured, overlay.x * width, Math.max(12, width * 0.04));
      context.fillText(overlay.text, x, overlay.y * height);
      context.restore();
    }
    const drawing = parseDrawing(request.drawingJson);
    for (const stroke of drawing.strokes) {
      if (stroke.points.length < 2) continue;
      context.save();
      context.strokeStyle = stroke.color;
      context.lineWidth = Math.max(1, stroke.size * (width / 360));
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      context.moveTo(stroke.points[0].x * width, stroke.points[0].y * height);
      for (const point of stroke.points.slice(1)) {
        context.lineTo(point.x * width, point.y * height);
      }
      context.stroke();
      context.restore();
    }
  };

  const frameTimes = exportFrameTimes(durationUs, fps);
  const frameBlobs: Blob[] = [];
  for (let frame = 0; frame < frameTimes.length; frame += 1) {
    const timeUs = frameTimes[frame];
    if (timeUs >= durationUs) break;
    await drawFrame(timeUs);
    frameBlobs.push(await canvasBlob(canvas));
    onProgress(Math.min(0.7, ((frame + 1) / frameTimes.length) * 0.7));
  }

  const mimeType = pickRecorderMime((value) => MediaRecorder.isTypeSupported(value));
  const canvasStream = canvas.captureStream(0);
  const videoTrack = canvasStream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
  const audioBuffer = await mixAudio(request, durationUs);
  let audioContext: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  if (audioBuffer) {
    audioContext = new AudioContext();
    const destination = audioContext.createMediaStreamDestination();
    audioSource = audioContext.createBufferSource();
    audioSource.buffer = audioBuffer;
    audioSource.connect(destination);
    for (const track of destination.stream.getAudioTracks()) {
      canvasStream.addTrack(track);
    }
  }

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(canvasStream, { mimeType, videoBitsPerSecond: 4_000_000 });
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('MediaRecorder gagal merekam ekspor.'));
  });

  const frameMs = 1000 / fps;
  if (audioContext?.state === 'suspended') {
    await audioContext.resume().catch(() => undefined);
  }
  const bitmaps: ImageBitmap[] = [];
  for (const blob of frameBlobs) {
    bitmaps.push(await createImageBitmap(blob));
  }
  recorder.start(100);
  const playbackStarted = performance.now();
  if (audioSource && audioContext) {
    audioSource.start();
    audioSource.stop(audioContext.currentTime + durationUs / 1_000_000);
  }
  for (let frame = 0; frame < bitmaps.length; frame += 1) {
    const target = playbackStarted + frame * frameMs;
    const wait = target - performance.now();
    if (wait > 1) await sleep(wait);
    context.drawImage(bitmaps[frame], 0, 0, width, height);
    videoTrack?.requestFrame?.();
    onProgress(Math.min(0.99, 0.7 + ((frame + 1) / bitmaps.length) * 0.29));
  }
  const endAt = playbackStarted + durationUs / 1000;
  const tail = endAt - performance.now();
  if (tail > 1) await sleep(tail);

  recorder.stop();
  for (const bitmap of bitmaps) bitmap.close();
  await stopped;
  audioContext?.close().catch(() => undefined);
  const recorded = new Blob(chunks, { type: mimeType });
  const blob = mimeType.includes('webm') ? await blobWithWebmDuration(recorded, durationUs / 1000) : recorded;
  if (blob.size <= 0) {
    throw new Error('Ekspor web menghasilkan berkas kosong.');
  }
  onProgress(1);
  return { blob, mimeType, bytes: blob.size, durationUs };
}

export function downloadExportBlob(blob: Blob, fileName: string): string {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  return url;
}
