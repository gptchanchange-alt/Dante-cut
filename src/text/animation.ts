import { TextAnimation } from '../domain/studio';

export type AnimatedTextStyle = {
  opacity: number;
  translateX: number;
  translateY: number;
  scale: number;
  visibleChars: number;
};

export function evaluateTextAnimation(params: {
  animationIn: TextAnimation | string;
  animationOut: TextAnimation | string;
  playheadUs: number;
  startUs: number;
  endUs: number;
  contentLength: number;
  durationUs?: number;
}): AnimatedTextStyle {
  const duration = params.durationUs ?? 400_000;
  const local = params.playheadUs - params.startUs;
  const remaining = params.endUs - params.playheadUs;
  const inT = clamp01(local / duration);
  const outT = clamp01(remaining / duration);
  const incoming = applyAnimation(params.animationIn, inT, params.contentLength, false);
  const outgoing = applyAnimation(params.animationOut, outT, params.contentLength, true);
  return {
    opacity: incoming.opacity * outgoing.opacity,
    translateX: incoming.translateX + outgoing.translateX,
    translateY: incoming.translateY + outgoing.translateY,
    scale: incoming.scale * outgoing.scale,
    visibleChars: Math.min(incoming.visibleChars, outgoing.visibleChars),
  };
}

function applyAnimation(
  animation: string,
  t: number,
  contentLength: number,
  outgoing: boolean
): AnimatedTextStyle {
  const progress = outgoing ? t : t;
  switch (animation) {
    case 'fade':
    case 'pudar-halus':
      return base({ opacity: progress, visibleChars: contentLength });
    case 'slide-up':
    case 'geser-naik':
      return base({ opacity: progress, translateY: (1 - progress) * (outgoing ? -24 : 24), visibleChars: contentLength });
    case 'slide-down':
      return base({ opacity: progress, translateY: (1 - progress) * (outgoing ? 24 : -24), visibleChars: contentLength });
    case 'slide-left':
      return base({ opacity: progress, translateX: (1 - progress) * (outgoing ? -24 : 24), visibleChars: contentLength });
    case 'slide-right':
      return base({ opacity: progress, translateX: (1 - progress) * (outgoing ? 24 : -24), visibleChars: contentLength });
    case 'pop':
    case 'pantul':
      return base({
        opacity: progress,
        scale: animation === 'pantul' ? 0.4 + 0.75 * progress - 0.15 * Math.sin(progress * Math.PI) : 0.6 + 0.4 * progress,
        visibleChars: contentLength,
      });
    case 'zoom-masuk':
      return base({ opacity: progress, scale: 0.35 + 0.65 * progress, visibleChars: contentLength });
    case 'typewriter':
    case 'ketik':
      return base({ opacity: 1, visibleChars: Math.round(contentLength * progress) });
    case 'kilau':
      return base({
        opacity: 0.55 + 0.45 * Math.abs(Math.sin(progress * Math.PI)),
        scale: 0.96 + 0.08 * progress,
        visibleChars: contentLength,
      });
    case 'gelombang':
      return base({
        opacity: progress,
        translateY: Math.sin(progress * Math.PI * 2) * 10,
        visibleChars: contentLength,
      });
    default:
      return base({ opacity: 1, visibleChars: contentLength });
  }
}

function base(partial: Partial<AnimatedTextStyle>): AnimatedTextStyle {
  return {
    opacity: partial.opacity ?? 1,
    translateX: partial.translateX ?? 0,
    translateY: partial.translateY ?? 0,
    scale: partial.scale ?? 1,
    visibleChars: partial.visibleChars ?? 0,
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export const TEXT_TEMPLATES = [
  { id: 'title', name: 'Judul', font_size: 64, font_weight: '700', color: '#FFFFFF', animation_in: 'zoom-masuk' },
  { id: 'lower-third', name: 'Lower third', font_size: 36, font_weight: '600', color: '#F4F7FB', animation_in: 'geser-naik' },
  { id: 'caption', name: 'Keterangan', font_size: 28, font_weight: '500', color: '#FFFFFF', animation_in: 'ketik' },
] as const;
