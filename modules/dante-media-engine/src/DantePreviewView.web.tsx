import { createElement, useEffect, useRef } from 'react';
import { Text, View } from 'react-native';

import { MaskState } from '../../../src/domain/studio';
import { fitMediaRect, sourcePixelSize } from '../../../src/export/frameGeometry';
import { maskAlphaAt } from '../../../src/video/maskEval';
import { DantePreviewViewProps } from './DantePreviewView.types';

type EffectPayload = {
  colorGrade?: {
    brightness?: number;
    contrast?: number;
    saturation?: number;
    temperature?: number;
    exposure?: number;
  };
  lutIntensity?: number;
  opacity?: number;
  crop?: { x?: number; y?: number; w?: number; h?: number };
  mask?: MaskState;
  blendMode?: string;
  stabilize?: string;
};

function cssFilter(videoEffectsJson?: string): string {
  try {
    const parsed = JSON.parse(videoEffectsJson || '{}') as EffectPayload;
    const grade = parsed.colorGrade ?? {};
    const brightness = 1 + (grade.brightness ?? 0) + (grade.exposure ?? 0) * 0.35;
    const contrast = 1 + (grade.contrast ?? 0);
    const saturation = 1 + (grade.saturation ?? 0) + (parsed.lutIntensity ?? 0) * 0.12;
    const hue = (grade.temperature ?? 0) * 12;
    return `brightness(${brightness.toFixed(3)}) contrast(${contrast.toFixed(3)}) saturate(${saturation.toFixed(3)}) hue-rotate(${hue.toFixed(1)}deg)`;
  } catch {
    return 'none';
  }
}

function parseEffects(videoEffectsJson?: string): EffectPayload {
  try {
    return JSON.parse(videoEffectsJson || '{}') as EffectPayload;
  } catch {
    return {};
  }
}

function applyMask(context: CanvasRenderingContext2D, width: number, height: number, mask?: MaskState): void {
  if (!mask || mask.kind === 'none') return;
  const image = context.getImageData(0, 0, width, height);
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const alpha = maskAlphaAt(mask, x / width, y / height);
      for (let dy = 0; dy < 2 && y + dy < height; dy += 1) {
        for (let dx = 0; dx < 2 && x + dx < width; dx += 1) {
          const index = ((y + dy) * width + (x + dx)) * 4 + 3;
          image.data[index] = Math.round(image.data[index] * alpha);
        }
      }
    }
  }
  context.putImageData(image, 0, 0);
}

function opacityFromEffects(videoEffectsJson?: string): number {
  const parsed = parseEffects(videoEffectsJson);
  return typeof parsed.opacity === 'number' ? parsed.opacity : 1;
}

function blendFromEffects(videoEffectsJson?: string): string {
  const mode = parseEffects(videoEffectsJson).blendMode;
  if (mode === 'multiply' || mode === 'screen' || mode === 'overlay' || mode === 'lighten' || mode === 'darken') {
    return mode;
  }
  return 'normal';
}

function noiseAmount(audioJson?: string): number {
  try {
    const parsed = JSON.parse(audioJson || '{}') as { noiseReduction?: number };
    return Math.max(0, Math.min(1, parsed.noiseReduction ?? 0));
  } catch {
    return 0;
  }
}

export default function DantePreviewView({
  sourceUri,
  paused = true,
  seekToUs = 0,
  muted = false,
  playbackSpeed = 1,
  volume = 1,
  videoEffectsJson,
  audioJson,
  usingProxy = false,
  reverse = false,
  style,
  onPlaybackStatus,
}: DantePreviewViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paintRef = useRef<() => void>(() => undefined);
  const seekTargetRef = useRef(0);
  const pausedRef = useRef(paused);
  const primedRef = useRef(false);
  const audioGraphRef = useRef<{ context: AudioContext; source: MediaElementAudioSourceNode; filter: BiquadFilterNode; gain: GainNode } | null>(null);
  seekTargetRef.current = Number.isFinite(seekToUs) ? Math.max(0, seekToUs / 1_000_000) : 0;
  pausedRef.current = paused;

  const paint = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const context = canvas.getContext('2d');
    if (!context || video.videoWidth <= 0 || video.readyState < 2) return;
    const cssWidth = Math.max(1, canvas.clientWidth || canvas.width || 1);
    const cssHeight = Math.max(1, canvas.clientHeight || canvas.height || 1);
    const dpr = typeof window !== 'undefined' ? Math.max(1, window.devicePixelRatio || 1) : 1;
    const pixelWidth = Math.max(1, Math.round(cssWidth * dpr));
    const pixelHeight = Math.max(1, Math.round(cssHeight * dpr));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const effects = parseEffects(videoEffectsJson);
    const pixels = sourcePixelSize(video);
    const crop = effects.crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const sx = (crop.x ?? 0) * pixels.width;
    const sy = (crop.y ?? 0) * pixels.height;
    const sw = Math.max(1, (crop.w ?? 1) * pixels.width);
    const sh = Math.max(1, (crop.h ?? 1) * pixels.height);
    const fitted = fitMediaRect(sw, sh, cssWidth, cssHeight, 'contain');
    const scale = effects.stabilize === 'maksimal' ? 1.16 : effects.stabilize === 'standar' ? 1.08 : 1;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.filter = cssFilter(videoEffectsJson);
    context.fillStyle = '#000';
    context.fillRect(0, 0, cssWidth, cssHeight);
    context.save();
    context.translate(cssWidth / 2, cssHeight / 2);
    context.scale(scale, scale);
    context.drawImage(
      video,
      sx,
      sy,
      sw,
      sh,
      fitted.dx - cssWidth / 2,
      fitted.dy - cssHeight / 2,
      fitted.dw,
      fitted.dh
    );
    context.restore();
    applyMask(context, canvas.width, canvas.height, effects.mask);
  };
  paintRef.current = paint;

  const paintWhenReady = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.videoWidth > 0 && video.readyState >= 2) {
      paintRef.current();
      return;
    }
    let attempts = 0;
    const retry = () => {
      attempts += 1;
      if (!videoRef.current) return;
      if (videoRef.current.videoWidth > 0 && videoRef.current.readyState >= 2) {
        paintRef.current();
        return;
      }
      if (attempts < 24) requestAnimationFrame(retry);
    };
    requestAnimationFrame(retry);
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !sourceUri) return;
    const resolvedSrc = new URL(sourceUri, window.location.href).href;
    if (video.src !== resolvedSrc) {
      video.src = sourceUri;
      primedRef.current = false;
    }
    video.muted = muted;
    video.volume = Math.max(0, Math.min(1, volume));
    video.playbackRate = Math.max(0.1, playbackSpeed || 1);
    const target = Number.isFinite(seekToUs) ? Math.max(0, seekToUs / 1_000_000) : 0;
    const current = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const shouldSeek = paused ? Math.abs(current - target) > 0.04 : target - current > 0.45 || current - target > 0.45;
    if (shouldSeek) {
      try {
        video.currentTime = target;
      } catch {
        // Ignore seek races while metadata is loading.
      }
    }
    if (paused || reverse) {
      video.pause();
      paintWhenReady();
    } else {
      void video.play().catch(() => undefined);
    }
  }, [sourceUri, paused, seekToUs, muted, playbackSpeed, volume, reverse]);

  useEffect(() => {
    paintWhenReady();
  }, [videoEffectsJson, sourceUri]);

  useEffect(() => {
    const video = videoRef.current;
    const amount = noiseAmount(audioJson);
    if (!video || amount <= 0.01 || muted) {
      if (audioGraphRef.current) {
        audioGraphRef.current.gain.gain.value = 1;
        audioGraphRef.current.filter.frequency.value = 20;
      }
      return;
    }
    try {
      if (!audioGraphRef.current) {
        const context = new AudioContext();
        const source = context.createMediaElementSource(video);
        const filter = context.createBiquadFilter();
        const gain = context.createGain();
        filter.type = 'highpass';
        source.connect(filter);
        filter.connect(gain);
        gain.connect(context.destination);
        audioGraphRef.current = { context, source, filter, gain };
      }
      const graph = audioGraphRef.current;
      graph.filter.frequency.value = 80 + amount * 220;
      graph.gain.gain.value = 1 - amount * 0.2;
      void graph.context.resume().catch(() => undefined);
    } catch {
      // Preview stays audible even if the browser refuses a second media-element graph.
    }
  }, [audioJson, muted, sourceUri]);

  useEffect(() => {
    if (paused) return;
    let frame = 0;
    const tick = () => {
      paintRef.current();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [paused, sourceUri]);

  const emit = (didJustFinish = false, error = '') => {
    const video = videoRef.current;
    onPlaybackStatus?.({
      nativeEvent: {
        positionUs: Number.isFinite(video?.currentTime) ? Math.round((video?.currentTime ?? 0) * 1_000_000) : 0,
        durationUs: Number.isFinite(video?.duration) ? Math.round((video?.duration ?? 0) * 1_000_000) : 0,
        isPlaying: Boolean(video && !video.paused),
        didJustFinish,
        error,
      },
    });
  };

  return (
    <View style={[{ flex: 1, backgroundColor: '#000', overflow: 'hidden' }, style]}>
      {createElement('video', {
        ref: videoRef,
        src: sourceUri ?? undefined,
        playsInline: true,
        preload: 'auto',
        crossOrigin: 'anonymous',
        style: {
          position: 'absolute',
          width: 1,
          height: 1,
          opacity: 0,
        },
        onLoadedMetadata: () => {
          const video = videoRef.current;
          if (!video) return;
          const target = seekTargetRef.current;
          if (video.paused && Math.abs((video.currentTime || 0) - target) > 0.04) {
            try {
              video.currentTime = target;
            } catch {
              // Metadata can arrive before the element accepts a seek.
            }
          } else if (video.paused && target <= 0.001 && (video.currentTime || 0) <= 0.001) {
            try {
              video.currentTime = 0.001;
            } catch {
              // Some sources cannot seek until data is ready.
            }
          }
          paintWhenReady();
        },
        onLoadedData: () => {
          paintWhenReady();
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!video || !canvas || !pausedRef.current || primedRef.current) return;
          if (video.videoWidth > 0 && canvas.width > 1) return;
          primedRef.current = true;
          const resumeMuted = video.muted;
          video.muted = true;
          void video
            .play()
            .then(() => {
              if (pausedRef.current) video.pause();
              video.muted = resumeMuted;
              try {
                video.currentTime = seekTargetRef.current;
              } catch {
                // First-frame seek can race metadata.
              }
              paintWhenReady();
            })
            .catch(() => {
              video.muted = resumeMuted;
              paintWhenReady();
            });
        },
        onCanPlay: () => paintWhenReady(),
        onSeeked: () => paintWhenReady(),
        onTimeUpdate: () => {
          paintRef.current();
          emit(false);
        },
        onEnded: () => emit(true),
        onError: () => emit(false, 'Pratinjau web gagal memuat media'),
      })}
      {createElement('canvas', {
        ref: canvasRef,
        style: {
          width: '100%',
          height: '100%',
          objectFit: 'fill',
          opacity: opacityFromEffects(videoEffectsJson),
          filter: cssFilter(videoEffectsJson),
          mixBlendMode: blendFromEffects(videoEffectsJson),
        },
      })}
      {usingProxy ? (
        <View
          style={{
            position: 'absolute',
            top: 8,
            left: 8,
            backgroundColor: 'rgba(224,177,90,0.92)',
            borderRadius: 6,
            paddingHorizontal: 8,
            paddingVertical: 3,
          }}
        >
          <Text style={{ color: '#1a1408', fontWeight: '800', fontSize: 11 }}>PROXY</Text>
        </View>
      ) : null}
    </View>
  );
}
