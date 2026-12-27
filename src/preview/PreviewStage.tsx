import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Image, PanResponder, Text, View } from 'react-native';

import { DantePreviewView } from '../../modules/dante-media-engine';
import { useAppState } from '../app/AppState';
import { previewAudioPayload } from '../audio/mixer';
import { DEFAULT_COLOR_MANAGEMENT, ColorManagementState } from '../color/management';
import { parseStudioJson } from '../domain/studio';
import { MediaAssetRecord, TimelineState } from '../domain/types';
import { StudioService, SubtitleRecord, TextLayerRecord } from '../studio/studioService';
import { activeKaraokeIndex } from '../subtitles/srtVtt';
import { StickerView } from '../stickers/StickerView';
import { evaluateTextAnimation } from '../text/animation';
import { colors } from '../ui/theme';
import { evaluateMotion } from '../motion/keyframeEngine';
import { mediaDisplayUri } from '../ui/mediaUri';
import { evaluateClipPreview } from './previewEvaluation';
import { cssMixBlendMode } from '../video/blend';
import { scaledTextSize } from '../export/textScale';
import { clipContainsPlayhead, sequenceDurationUs } from '../timeline/engine';
import { playheadFromSource, resolvePreviewTarget } from './previewSync';

export function PreviewStage({
  timeline,
  mediaById,
  playing,
  studio,
  onPlayhead,
  revision = 0,
  fill = false,
  onMoveText,
  onMoveSticker,
}: {
  timeline: TimelineState;
  mediaById: Map<string, MediaAssetRecord>;
  playing: boolean;
  studio: StudioService;
  onPlayhead: (timeUs: number) => void;
  revision?: number;
  fill?: boolean;
  onMoveText?: (layerId: string, x: number, y: number) => void;
  onMoveSticker?: (clipId: string, patch: { x?: number; y?: number; scale?: number; rotation?: number }) => void;
}) {
  const { session } = useAppState();
  const target = resolvePreviewTarget(timeline, mediaById);
  const clip = target.clip.id ? target.clip : null;
  const studioState = clip ? parseStudioJson(clip.studio_json) : parseStudioJson('{}');
  const [keyframes, setKeyframes] = useState<Awaited<ReturnType<StudioService['listKeyframes']>>>([]);
  const [textLayers, setTextLayers] = useState<TextLayerRecord[]>([]);
  const [subtitles, setSubtitles] = useState<SubtitleRecord[]>([]);
  const [audioSettings, setAudioSettings] = useState<Awaited<ReturnType<StudioService['listAudioSettings']>>>([]);
  const [effects, setEffects] = useState<Awaited<ReturnType<StudioService['listEffects']>>>([]);
  const [transitions, setTransitions] = useState<Awaited<ReturnType<StudioService['listTransitions']>>>([]);
  const [colorManagement, setColorManagement] = useState<ColorManagementState>(DEFAULT_COLOR_MANAGEMENT);
  const [canvas, setCanvas] = useState({ width: 1, height: 1 });

  useEffect(() => {
    void studio.listTextLayers(timeline.projectId).then(setTextLayers);
    void studio.listSubtitles(timeline.projectId).then(setSubtitles);
    void studio.listAudioSettings(timeline.projectId).then(setAudioSettings);
    void studio.listTransitions(timeline.projectId, timeline.sequenceId).then(setTransitions);
    if (session) {
      void session.settings.get(`color_management_${timeline.projectId}`, JSON.stringify(DEFAULT_COLOR_MANAGEMENT)).then((raw) => {
        try {
          setColorManagement({ ...DEFAULT_COLOR_MANAGEMENT, ...(JSON.parse(raw) as ColorManagementState), hdrEnabled: false });
        } catch {
          setColorManagement(DEFAULT_COLOR_MANAGEMENT);
        }
      });
    }
    void studio.listProjectKeyframes(timeline.projectId).then(setKeyframes);
    if (!clip) {
      setEffects([]);
      return;
    }
    void studio.listEffects(timeline.projectId, clip.id).then(setEffects);
  }, [clip?.id, studio, timeline.projectId, timeline.playheadUs, timeline.clips.length, timeline.sequenceId, session, revision]);

  const clipKeyframes = clip ? keyframes.filter((keyframe) => keyframe.clip_id === clip.id) : [];
  const evaluated = clip
    ? evaluateClipPreview({ clip, timeline, keyframes: clipKeyframes, effects, transitions, colorManagement })
    : null;
  const opacity = evaluated?.opacity ?? 1;
  const settings = audioSettings.find((row) => row.clip_id === clip?.id);
  const muted =
    timeline.tracks.find((track) => track.id === clip?.track_id)?.muted === 1 || settings?.muted === 1;
  const reverse = studioState.reverse;
  const nativePaused = !playing || target.kind !== 'video';

  const visibleText = useMemo(() => {
    const textTrackIds = new Set(
      timeline.tracks.filter((track) => track.kind === 'text' && track.hidden === 0).map((track) => track.id)
    );
    const duration = sequenceDurationUs(timeline);
    const activeClipIds = new Set(
      timeline.clips
        .filter((item) => textTrackIds.has(item.track_id) && clipContainsPlayhead(item, timeline.playheadUs, duration))
        .map((item) => item.id)
    );
    return textLayers.filter((layer) => !layer.clip_id || activeClipIds.has(layer.clip_id) || activeClipIds.size === 0);
  }, [textLayers, timeline]);

  const activeSubtitle = subtitles.find(
    (cue) => timeline.playheadUs >= cue.start_us && timeline.playheadUs < cue.end_us
  );

  return (
    <View
      style={{ height: fill ? undefined : 240, flex: fill ? 1 : undefined, backgroundColor: '#000', borderRadius: fill ? 0 : 10, overflow: 'hidden' }}
      onLayout={(event) => {
        setCanvas({
          width: Math.max(1, event.nativeEvent.layout.width),
          height: Math.max(1, event.nativeEvent.layout.height),
        });
      }}
    >
      {target.kind === 'video' && target.uri ? (
        <View
          style={{
            flex: 1,
            transform: [
              { translateX: ((evaluated?.posX ?? studioState.posX) - 0.5) * 180 },
              { translateY: ((evaluated?.posY ?? studioState.posY) - 0.5) * 120 },
            ],
          }}
        >
          <DantePreviewView
            key={clip?.id ?? target.clip.id}
            style={{ flex: 1 }}
            sourceUri={target.uri}
            paused={nativePaused}
            seekToUs={target.sourceTimeUs}
            muted={Boolean(muted)}
            playbackSpeed={evaluated?.speed ?? clip?.speed ?? 1}
            pitch={settings?.pitch ?? 0}
            volume={evaluated?.volume ?? clip?.volume ?? 1}
            videoEffectsJson={evaluated?.videoEffectsJson ?? '{}'}
            usingProxy={target.usingProxy}
            reverse={reverse}
            audioJson={settings ? previewAudioPayload(settings, clip?.volume ?? 1, clip?.duration_us ?? 0) : '{}'}
            onPlaybackStatus={(event) => {
              if (!playing || !clip) return;
              if (!Number.isFinite(event.nativeEvent.positionUs)) return;
              const nextPlayhead = playheadFromSource(clip, event.nativeEvent.positionUs);
              if (!Number.isFinite(nextPlayhead)) return;
              if (event.nativeEvent.didJustFinish) {
                onPlayhead(clip.start_us + clip.duration_us);
              } else if (Math.abs(nextPlayhead - timeline.playheadUs) > 40_000) {
                onPlayhead(nextPlayhead);
              }
            }}
          />
        </View>
      ) : target.kind === 'image' && target.uri ? (
        <Image
          source={{ uri: mediaDisplayUri(target.uri) }}
          style={{
            flex: 1,
            opacity,
            transform: [
              { translateX: ((evaluated?.posX ?? studioState.posX) - 0.5) * 180 },
              { translateY: ((evaluated?.posY ?? studioState.posY) - 0.5) * 120 },
              { scaleX: (evaluated?.scaleX ?? studioState.scaleX) * (studioState.flipH ? -1 : 1) },
              { scaleY: (evaluated?.scaleY ?? studioState.scaleY) * (studioState.flipV ? -1 : 1) },
              { rotate: `${evaluated?.rotation ?? studioState.rotation + studioState.fineAngle}deg` },
            ],
            borderWidth: studioState.border.width,
            borderColor: studioState.border.color,
            borderRadius: studioState.border.radius,
          }}
          resizeMode="contain"
        />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.text }}>{target.label}</Text>
        </View>
      )}

      {timeline.clips
        .filter((item) => {
          const track = timeline.tracks.find((entry) => entry.id === item.track_id);
          return (
            item.id !== clip?.id &&
            track &&
            (track.kind === 'overlay' || track.kind === 'image') &&
            track.hidden === 0 &&
            clipContainsPlayhead(item, timeline.playheadUs, sequenceDurationUs(timeline))
          );
        })
        .map((item) => {
          const media = item.media_asset_id ? mediaById.get(item.media_asset_id) : null;
          const overlayStudio = parseStudioJson(item.studio_json);
          if (!media?.uri) return null;
          const blend = cssMixBlendMode(overlayStudio.blendMode);
          return (
            <View
              key={`overlay-${item.id}`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                opacity: item.opacity,
                mixBlendMode: blend as 'normal',
              }}
            >
              {media.kind === 'video' ? (
                <DantePreviewView
                  style={{ flex: 1 }}
                  sourceUri={media.uri}
                  paused={!playing}
                  seekToUs={Math.max(0, item.in_us + (timeline.playheadUs - item.start_us) * item.speed)}
                  muted
                  volume={0}
                  videoEffectsJson={JSON.stringify({
                    opacity: item.opacity,
                    blendMode: overlayStudio.blendMode,
                    chroma: overlayStudio.chroma,
                    mask: overlayStudio.mask,
                    stabilize: overlayStudio.stabilize,
                    crop: overlayStudio.crop,
                    lutPath: overlayStudio.lutPath,
                    lutIntensity: overlayStudio.lutIntensity,
                  })}
                />
              ) : (
                <Image
                  source={{ uri: mediaDisplayUri(media.uri) }}
                  style={{ flex: 1, opacity: item.opacity }}
                  resizeMode="contain"
                />
              )}
            </View>
          );
        })}

      {timeline.clips
        .filter((item) => {
          const track = timeline.tracks.find((entry) => entry.id === item.track_id);
          const pip = parseStudioJson(item.studio_json).pip;
          return (
            pip &&
            item.id !== clip?.id &&
            track &&
            track.hidden === 0 &&
            clipContainsPlayhead(item, timeline.playheadUs, sequenceDurationUs(timeline))
          );
        })
        .map((item) => {
          const media = item.media_asset_id ? mediaById.get(item.media_asset_id) : null;
          const pipStudio = parseStudioJson(item.studio_json);
          if (!media?.uri) return null;
          const localUs = Math.max(0, timeline.playheadUs - item.start_us);
          const pipMotion = evaluateMotion(
            keyframes.filter((keyframe) => keyframe.clip_id === item.id),
            localUs,
            { posX: pipStudio.posX, posY: pipStudio.posY }
          );
          return (
            <Image
              key={item.id}
              source={{ uri: media.thumbnail_path ? mediaDisplayUri(media.thumbnail_path) : mediaDisplayUri(media.uri) }}
              style={{
                position: 'absolute',
                width: 96 * pipStudio.scaleX,
                height: 64 * pipStudio.scaleY,
                left: `${pipMotion.posX * 100}%`,
                top: `${pipMotion.posY * 100}%`,
                opacity: item.opacity,
                borderWidth: pipStudio.border.width,
                borderColor: pipStudio.border.color,
              }}
            />
          );
        })}

      {timeline.clips
        .filter((item) => {
          const track = timeline.tracks.find((entry) => entry.id === item.track_id);
          const sticker = parseStudioJson(item.studio_json).sticker;
          return (
            Boolean(sticker) &&
            track &&
            track.hidden === 0 &&
            clipContainsPlayhead(item, timeline.playheadUs, sequenceDurationUs(timeline))
          );
        })
        .map((item) => {
          const sticker = parseStudioJson(item.studio_json).sticker!;
          const localUs = Math.max(0, timeline.playheadUs - item.start_us);
          const motion = evaluateMotion(
            keyframes.filter((keyframe) => keyframe.clip_id === item.id),
            localUs,
            { posX: sticker.x, posY: sticker.y }
          );
          return (
            <DraggableText
              key={item.id}
              x={motion.posX}
              y={motion.posY}
              enabled={Boolean(onMoveSticker)}
              canvas={canvas}
              onMove={(x, y) => onMoveSticker?.(item.id, { x, y })}
            >
              <View style={{ transform: [{ scale: sticker.scale }, { rotate: `${sticker.rotation}deg` }] }}>
                <StickerView id={sticker.id} size={72} />
              </View>
              {onMoveSticker ? (
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                  <Text onPress={() => onMoveSticker(item.id, { scale: Math.max(0.4, sticker.scale - 0.15) })} style={{ color: '#fff', fontWeight: '800' }}>−</Text>
                  <Text onPress={() => onMoveSticker(item.id, { scale: Math.min(2.5, sticker.scale + 0.15) })} style={{ color: '#fff', fontWeight: '800' }}>+</Text>
                  <Text onPress={() => onMoveSticker(item.id, { rotation: sticker.rotation + 15 })} style={{ color: '#fff', fontWeight: '800' }}>⟳</Text>
                </View>
              ) : null}
            </DraggableText>
          );
        })}

      {visibleText.map((layer) => {
        const host = timeline.clips.find((item) => item.id === layer.clip_id);
        const startUs = host?.start_us ?? 0;
        const endUs = host ? host.start_us + host.duration_us : Number.MAX_SAFE_INTEGER;
        const localUs = Math.max(0, timeline.playheadUs - startUs);
        const tracked = host
          ? evaluateMotion(
              keyframes.filter((keyframe) => keyframe.clip_id === host.id),
              localUs,
              { posX: layer.x, posY: layer.y }
            )
          : { posX: layer.x, posY: layer.y };
        const animated = evaluateTextAnimation({
          animationIn: layer.animation_in,
          animationOut: layer.animation_out,
          playheadUs: timeline.playheadUs,
          startUs,
          endUs,
          contentLength: layer.content.length,
        });
        const background = layer.background_json ? JSON.parse(layer.background_json) as { color?: string; opacity?: number; padding?: number; radius?: number } : null;
        const shadow = layer.shadow_json ? JSON.parse(layer.shadow_json) as { offsetX?: number; offsetY?: number; blur?: number; color?: string } : null;
        return (
          <DraggableText
            key={layer.id}
            x={tracked.posX}
            y={tracked.posY}
            enabled={Boolean(onMoveText)}
            canvas={canvas}
            onMove={(x, y) => onMoveText?.(layer.id, x, y)}
          >
            <Text
              style={{
                color: layer.color,
                fontSize: scaledTextSize(layer.font_size, canvas.width, 360, layer.scale * animated.scale),
                fontWeight: layer.font_weight as '600',
                fontFamily: layer.font_family ?? undefined,
                letterSpacing: layer.letter_spacing,
                lineHeight: scaledTextSize(layer.font_size, canvas.width, 360, layer.scale) * layer.line_spacing,
                textAlign: layer.alignment as 'center',
                opacity: animated.opacity,
                transform: [
                  { translateX: animated.translateX },
                  { translateY: animated.translateY },
                  { rotate: `${layer.rotation}deg` },
                ],
                textShadowColor: shadow?.color,
                textShadowOffset: shadow ? { width: shadow.offsetX ?? 0, height: shadow.offsetY ?? 0 } : undefined,
                textShadowRadius: shadow?.blur,
                backgroundColor: background?.color,
                padding: background?.padding,
                borderRadius: background?.radius,
              }}
            >
              {layer.content.slice(0, animated.visibleChars)}
            </Text>
          </DraggableText>
        );
      })}

      {activeSubtitle ? (
        <View style={{ position: 'absolute', left: 12, right: 12, bottom: 12 }}>
          <KaraokeLine cue={activeSubtitle} playheadUs={timeline.playheadUs} />
        </View>
      ) : null}
    </View>
  );
}

function DraggableText({
  x,
  y,
  enabled,
  canvas,
  onMove,
  children,
}: {
  x: number;
  y: number;
  enabled: boolean;
  canvas: { width: number; height: number };
  onMove: (x: number, y: number) => void;
  children: ReactNode;
}) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  const origin = useRef({ x, y });
  origin.current = { x, y };
  const canvasRef = useRef(canvas);
  canvasRef.current = canvas;
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => enabled,
        onMoveShouldSetPanResponder: () => enabled,
        onPanResponderRelease: (_event, gesture) => {
          const nextX = Math.min(0.95, Math.max(0.05, origin.current.x + gesture.dx / canvasRef.current.width));
          const nextY = Math.min(0.95, Math.max(0.05, origin.current.y + gesture.dy / canvasRef.current.height));
          onMove(nextX, nextY);
        },
      }),
    [enabled, onMove]
  );
  const pad = 8;
  const half = box.width / 2;
  const minX = canvas.width > 1 ? (half + pad) / canvas.width : 0.08;
  const maxX = canvas.width > 1 ? 1 - minX : 0.92;
  const clampedX = minX <= maxX ? Math.min(maxX, Math.max(minX, x)) : 0.5;
  return (
    <View
      testID="preview-text"
      onLayout={(event) => {
        const width = event.nativeEvent.layout.width;
        const height = event.nativeEvent.layout.height;
        setBox((current) => (current.width === width && current.height === height ? current : { width, height }));
      }}
      style={{
        position: 'absolute',
        left: `${clampedX * 100}%`,
        top: `${y * 100}%`,
        maxWidth: Math.max(24, canvas.width - pad * 2),
        transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
        alignItems: 'center',
      }}
      {...(enabled ? responder.panHandlers : {})}
    >
      {children}
    </View>
  );
}

function KaraokeLine({ cue, playheadUs }: { cue: SubtitleRecord; playheadUs: number }) {
  const karaoke = JSON.parse(cue.karaoke_json || '[]') as Array<{ text: string; startUs: number; endUs: number }>;
  const words = karaoke.length
    ? karaoke
    : cue.content.split(/\s+/).filter(Boolean).map((text) => ({ text, startUs: cue.start_us, endUs: cue.end_us }));
  const active = activeKaraokeIndex(
    { startUs: cue.start_us, endUs: cue.end_us, content: cue.content, karaoke: words },
    playheadUs
  );
  const style = JSON.parse(cue.style_json || '{}') as { color?: string; highlight?: string; fontSize?: number };
  return (
    <Text style={{ textAlign: 'center', fontSize: style.fontSize ?? 18 }}>
      {words.map((word, index) => (
        <Text key={`${word.text}-${index}`} style={{ color: index === active ? style.highlight ?? '#7CDBD5' : style.color ?? '#FFFFFF' }}>
          {word.text}
          {index < words.length - 1 ? ' ' : ''}
        </Text>
      ))}
    </Text>
  );
}
