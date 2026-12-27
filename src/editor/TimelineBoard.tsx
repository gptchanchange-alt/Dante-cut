import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, PanResponder, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { readWaveformCache } from '../audio/waveformCache';
import { MediaAssetRecord, TimelineState, TrackRecord } from '../domain/types';
import { extractAndCacheWaveform } from '../studio/studioActions';
import { sequenceDurationUs, setPlayhead, trimClip } from '../timeline/engine';
import { clipKeyframeDiamonds, formatTrimBadge, magneticSnap } from '../timeline/gestures';
import { KeyframeRecord } from '../studio/studioService';
import { timeUsFromPointer } from './pointer';
import { trimTimeFromHandleDrag } from '../export/frameGeometry';
import { BEAT_MARKER_LABEL } from '../audio/beatMarkers';
import { AppIcon } from '../ui/icons';
import { formatDuration } from '../ui/format';
import { mediaDisplayUri } from '../ui/mediaUri';
import { colors } from '../ui/theme';
import { useAppState } from '../app/AppState';

const TRACK_COLORS: Record<string, string> = {
  video: colors.clipVideo,
  audio: '#0F3D3A',
  text: '#F59E0B',
  image: colors.clipImage,
  overlay: colors.clipOverlay,
};

const TRACK_GUTTER = 62;

function trackShortLabel(kind: string): string {
  if (kind === 'video') return 'Video';
  if (kind === 'audio') return 'Audio';
  if (kind === 'text') return 'Teks';
  if (kind === 'overlay') return 'Stiker';
  if (kind === 'image') return 'Overlay';
  return kind;
}

export function TimelineBoard({
  timeline,
  mediaById,
  onSelect,
  onScrub,
  onTrim,
  onAddMedia,
  onAddTrack,
  onToggleTrack,
  onZoom,
  keyframes = [],
  onTrimPreview,
  onReorder,
  onSeekKeyframe,
  onRetimeKeyframe,
}: {
  timeline: TimelineState;
  mediaById: Map<string, MediaAssetRecord>;
  onSelect: (clipId: string | null) => void;
  onScrub: (timeUs: number) => void;
  onTrim: (clipId: string, edge: 'in' | 'out', timeUs: number) => void;
  onAddMedia: () => void;
  onAddTrack: (kind: 'audio' | 'text' | 'overlay') => void;
  onToggleTrack: (track: TrackRecord, field: 'muted' | 'hidden' | 'locked') => void;
  onZoom?: (zoom: number) => void;
  keyframes?: KeyframeRecord[];
  onTrimPreview?: (clipId: string, edge: 'in' | 'out', timeUs: number) => void;
  onReorder?: (clipId: string, dropStartUs: number) => void;
  onSeekKeyframe?: (timeUs: number) => void;
  onRetimeKeyframe?: (keyframeId: string, localUs: number) => void;
}) {
  const { session } = useAppState();
  const duration = Math.max(sequenceDurationUs(timeline), 1_000_000);
  const pxPerUs = timeline.zoom / 1_000_000;
  const [revealedTrackIds, setRevealedTrackIds] = useState<string[]>([]);
  const knownTrackCount = useRef<number | null>(null);
  const knownSequenceId = useRef(timeline.sequenceId);
  const mainVideoTrackId = [...timeline.tracks]
    .filter((track) => track.kind === 'video')
    .sort((a, b) => a.sort_index - b.sort_index)[0]?.id;
  const occupiedTrackIds = new Set(timeline.clips.map((clip) => clip.track_id));
  const visibleTracks = timeline.tracks.filter((track) => {
    if (track.hidden !== 0) return false;
    if (track.id === mainVideoTrackId) return true;
    if (occupiedTrackIds.has(track.id)) return true;
    return revealedTrackIds.includes(track.id);
  });

  useEffect(() => {
    if (knownSequenceId.current !== timeline.sequenceId) {
      knownSequenceId.current = timeline.sequenceId;
      knownTrackCount.current = timeline.tracks.length;
      setRevealedTrackIds([]);
      return;
    }
    if (knownTrackCount.current == null) {
      knownTrackCount.current = timeline.tracks.length;
      return;
    }
    if (timeline.tracks.length > knownTrackCount.current) {
      const newest = [...timeline.tracks].sort((a, b) => b.sort_index - a.sort_index)[0];
      if (newest) {
        setRevealedTrackIds((ids) => (ids.includes(newest.id) ? ids : [...ids, newest.id]));
      }
    }
    knownTrackCount.current = timeline.tracks.length;
  }, [timeline.sequenceId, timeline.tracks]);

  const scrubFromEvent = (event: unknown) => {
    const timeUs = timeUsFromPointer(event, pxPerUs);
    if (timeUs == null) return;
    onScrub(timeUs);
  };
  const scrubResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 3,
        onPanResponderGrant: (event) => scrubFromEvent(event),
        onPanResponderMove: (event) => scrubFromEvent(event),
      }),
    [onScrub, pxPerUs]
  );
  const width = Math.max(320, duration * pxPerUs + 72);
  const selectedId = timeline.selectedClipIds[0] ?? null;
  const [waveforms, setWaveforms] = useState<Record<string, number[]>>({});
  const [trimBadge, setTrimBadge] = useState<string | null>(null);
  const [snapGuideUs, setSnapGuideUs] = useState<number | null>(null);
  const [trimming, setTrimming] = useState(false);
  const pinch = useRef({ distance: 0, zoom: timeline.zoom });
  const pinchResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (event) => event.nativeEvent.touches.length === 2,
        onMoveShouldSetPanResponder: (event) => event.nativeEvent.touches.length === 2,
        onPanResponderGrant: (event) => {
          const [first, second] = event.nativeEvent.touches;
          if (!first || !second) return;
          pinch.current = {
            distance: Math.hypot(first.pageX - second.pageX, first.pageY - second.pageY),
            zoom: timeline.zoom,
          };
        },
        onPanResponderMove: (event) => {
          const [first, second] = event.nativeEvent.touches;
          if (!first || !second || !onZoom) return;
          const distance = Math.hypot(first.pageX - second.pageX, first.pageY - second.pageY);
          onZoom(pinch.current.zoom * (distance / Math.max(1, pinch.current.distance)));
        },
      }),
    [onZoom, timeline.zoom]
  );

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    void (async () => {
      const next: Record<string, number[]> = {};
      for (const clip of timeline.clips) {
        const asset = clip.media_asset_id ? mediaById.get(clip.media_asset_id) : null;
        if (!asset || (asset.kind !== 'audio' && asset.kind !== 'video')) continue;
        try {
          if (asset.waveform_path) {
            const cached = await readWaveformCache(session.files, asset.waveform_path);
            if (cached?.peaks?.length) {
              next[clip.id] = cached.peaks;
              continue;
            }
          }
          if (asset.kind === 'audio') {
            next[clip.id] = await extractAndCacheWaveform(session.media, session.files, asset, timeline.projectId);
          }
        } catch {
          next[clip.id] = [];
        }
      }
      if (!cancelled) setWaveforms(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [session, timeline.clips, timeline.projectId, mediaById]);

  const ticks = useMemo(() => {
    const step = duration > 60_000_000 ? 10_000_000 : 5_000_000;
    const values: number[] = [];
    for (let time = 0; time <= duration; time += step) values.push(time);
    return values;
  }, [duration]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.panel }} {...pinchResponder.panHandlers}>
      <View testID="timeline-snap-row" style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, gap: 10 }}>
        <Pressable onPress={onAddMedia} accessibilityLabel="Sampul" style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.panelAlt }}>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 12 }}>Sampul</Text>
        </Pressable>
        <Pressable onPress={() => onAddTrack('audio')} accessibilityLabel="Tambah trek audio">
          <Text style={{ color: colors.text, fontWeight: '800' }}>♪</Text>
        </Pressable>
        <Pressable onPress={() => onAddTrack('text')} accessibilityLabel="Tambah trek teks">
          <Text style={{ color: colors.text, fontWeight: '800' }}>T</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Text style={{ color: colors.muted, fontSize: 12 }}>{timeline.snapping ? 'Snap aktif' : 'Snap mati'}</Text>
      </View>
      <ScrollView horizontal scrollEnabled={!trimming} style={{ flex: 1 }} contentContainerStyle={{ minWidth: width }}>
        <View style={{ width }}>
          <Pressable
            onPress={scrubFromEvent}
            style={{ height: 22, marginLeft: TRACK_GUTTER }}
            {...scrubResponder.panHandlers}
          >
            {ticks.map((time) => (
              <Text
                key={time}
                style={{ position: 'absolute', left: time * pxPerUs, color: colors.muted, fontSize: 10 }}
              >
                {formatDuration(time)}
              </Text>
            ))}
            {timeline.markers.map((marker) => (
              <View
                key={marker.id}
                style={{
                  position: 'absolute',
                  left: marker.timeUs * pxPerUs,
                  top: 0,
                  width: marker.label === BEAT_MARKER_LABEL ? 10 : 2,
                  height: 18,
                  backgroundColor: marker.label === BEAT_MARKER_LABEL ? 'transparent' : colors.accent,
                }}
              >
                {marker.label === BEAT_MARKER_LABEL ? <Text style={{ color: '#F59E0B', fontSize: 11 }}>⚑</Text> : null}
              </View>
            ))}
          </Pressable>
          {visibleTracks
            .map((track) => (
              <View key={track.id} style={{ flexDirection: 'row', alignItems: 'center', height: 64, marginBottom: 6 }}>
                <View style={{ width: TRACK_GUTTER, alignItems: 'center', gap: 2, paddingHorizontal: 2 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontSize: 10, fontWeight: '800' }}>
                    {trackShortLabel(track.kind)}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Pressable
                      onPress={() => onToggleTrack(track, 'muted')}
                      accessibilityLabel={track.muted ? `Nyalakan suara trek ${trackShortLabel(track.kind)}` : `Bisukan trek ${trackShortLabel(track.kind)}`}
                      hitSlop={6}
                    >
                      <AppIcon name={track.muted ? 'volume-mute' : 'volume-high'} size={16} color={colors.muted} />
                    </Pressable>
                    <Pressable
                      onPress={() => onToggleTrack(track, 'locked')}
                      accessibilityLabel={track.locked ? `Buka kunci trek ${trackShortLabel(track.kind)}` : `Kunci trek ${trackShortLabel(track.kind)}`}
                      hitSlop={6}
                    >
                      <AppIcon name={track.locked ? 'lock-closed' : 'lock-open'} size={16} color={colors.muted} />
                    </Pressable>
                  </View>
                </View>
                <Pressable
                  onPress={scrubFromEvent}
                  {...scrubResponder.panHandlers}
                  style={{
                    flex: 1,
                    height: 56,
                    backgroundColor: timeline.clips.some((clip) => clip.track_id === track.id) ? colors.panelAlt : 'rgba(28,35,45,0.45)',
                    borderRadius: 8,
                    borderWidth: timeline.clips.some((clip) => clip.track_id === track.id) ? 0 : 1,
                    borderColor: colors.line,
                  }}
                >
                  {timeline.clips
                    .filter((clip) => clip.track_id === track.id)
                    .map((clip) => {
                      const asset = clip.media_asset_id ? mediaById.get(clip.media_asset_id) : null;
                      const selected = clip.id === selectedId;
                      return (
                        <ClipBlock
                          key={clip.id}
                          left={clip.start_us * pxPerUs}
                          width={Math.max(28, clip.duration_us * pxPerUs)}
                          color={TRACK_COLORS[track.kind] ?? colors.clipVideo}
                          selected={selected}
                          label={clip.name}
                          duration={formatDuration(clip.duration_us)}
                          thumbnail={asset?.thumbnail_path ?? null}
                          peaks={waveforms[clip.id]}
                          kind={track.kind}
                          onPress={() => onSelect(clip.id)}
                          diamonds={clipKeyframeDiamonds(clip, keyframes)}
                          clipStartUs={clip.start_us}
                          clipDurationUs={clip.duration_us}
                          onTrimPreview={(edge, deltaPx) => {
                            const raw = trimTimeFromHandleDrag({
                              edge,
                              startUs: clip.start_us,
                              durationUs: clip.duration_us,
                              deltaPx,
                              pxPerUs,
                            });
                            const snapped = magneticSnap(timeline, raw, 120_000, clip.id);
                            setSnapGuideUs(snapped.guide?.timeUs ?? null);
                            setTrimBadge(formatTrimBadge(snapped.timeUs));
                            onTrimPreview?.(clip.id, edge, snapped.timeUs);
                          }}
                          onTrim={(edge, deltaPx) => {
                            const raw = trimTimeFromHandleDrag({
                              edge,
                              startUs: clip.start_us,
                              durationUs: clip.duration_us,
                              deltaPx,
                              pxPerUs,
                            });
                            const snapped = magneticSnap(timeline, raw, 120_000, clip.id);
                            setSnapGuideUs(null);
                            setTrimBadge(null);
                            setTrimming(false);
                            if (!Number.isFinite(snapped.timeUs)) return;
                            onTrim(clip.id, edge, snapped.timeUs);
                          }}
                          onTrimActive={setTrimming}
                          onReorder={(deltaPx) => {
                            if (!onReorder || track.id !== mainVideoTrackId) return;
                            const drop = clip.start_us + deltaPx / Math.max(pxPerUs, 1e-9);
                            const snapped = magneticSnap(timeline, drop, 120_000, clip.id);
                            setSnapGuideUs(snapped.guide?.timeUs ?? null);
                            onReorder(clip.id, snapped.timeUs);
                            setSnapGuideUs(null);
                          }}
                          onSeekKeyframe={onSeekKeyframe}
                          onRetimeKeyframe={(keyframeId, deltaPx) => {
                            const diamond = clipKeyframeDiamonds(clip, keyframes).find((item) => item.id === keyframeId);
                            if (!diamond || !onRetimeKeyframe) return;
                            onRetimeKeyframe(keyframeId, Math.max(0, diamond.localUs + deltaPx / Math.max(pxPerUs, 1e-9)));
                          }}
                        />
                      );
                    })}
                  {track.kind === 'video'
                    ? timeline.clips
                        .filter((clip) => clip.track_id === track.id)
                        .sort((a, b) => a.start_us - b.start_us)
                        .slice(0, -1)
                        .map((clip) => (
                          <View
                            key={`join-${clip.id}`}
                            pointerEvents="none"
                            style={{
                              position: 'absolute',
                              left: (clip.start_us + clip.duration_us) * pxPerUs - 9,
                              top: 18,
                              width: 18,
                              height: 18,
                              borderRadius: 3,
                              backgroundColor: '#FFFFFF',
                              alignItems: 'center',
                              justifyContent: 'center',
                              zIndex: 4,
                            }}
                          >
                            <Text style={{ color: '#111111', fontSize: 10, fontWeight: '900' }}>⋈</Text>
                          </View>
                        ))
                    : null}
                  {track.kind === 'video' && track.sort_index === Math.min(...timeline.tracks.filter((item) => item.kind === 'video').map((item) => item.sort_index)) ? (
                    <Pressable
                      onPress={onAddMedia}
                      style={{
                        position: 'absolute',
                        left: duration * pxPerUs + 8,
                        top: 8,
                        width: 32,
                        height: 32,
                        borderRadius: 16,
                        backgroundColor: colors.accent,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ color: colors.accentText, fontWeight: '800', fontSize: 18 }}>+</Text>
                    </Pressable>
                  ) : null}
                </Pressable>
              </View>
            ))}
          {snapGuideUs != null ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: TRACK_GUTTER + snapGuideUs * pxPerUs,
                width: 0,
                borderLeftWidth: 2,
                borderStyle: 'dotted',
                borderColor: '#7CFFB2',
              }}
            />
          ) : null}
          {trimBadge ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 8,
                left: TRACK_GUTTER + timeline.playheadUs * pxPerUs + 8,
                backgroundColor: 'rgba(0,0,0,0.78)',
                borderRadius: 8,
                paddingHorizontal: 8,
                paddingVertical: 4,
              }}
            >
              <Text style={{ color: '#fff', fontWeight: '800' }}>{trimBadge}</Text>
            </View>
          ) : null}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: TRACK_GUTTER + timeline.playheadUs * pxPerUs,
              width: 2,
              backgroundColor: '#FFFFFF',
            }}
          />
        </View>
      </ScrollView>
    </View>
  );
}

function ClipBlock({
  left,
  width,
  color,
  selected,
  label,
  duration,
  thumbnail,
  peaks,
  kind,
  onPress,
  onTrim,
  onTrimPreview,
  onTrimActive,
  onReorder,
  diamonds = [],
  clipStartUs = 0,
  clipDurationUs = 1,
  onSeekKeyframe,
  onRetimeKeyframe,
}: {
  left: number;
  width: number;
  color: string;
  selected: boolean;
  label: string;
  duration: string;
  thumbnail: string | null;
  peaks?: number[];
  kind: string;
  onPress: () => void;
  onTrim: (edge: 'in' | 'out', deltaPx: number) => void;
  onTrimPreview?: (edge: 'in' | 'out', deltaPx: number) => void;
  onTrimActive?: (active: boolean) => void;
  onReorder?: (deltaPx: number) => void;
  diamonds?: Array<{ id: string; localUs: number }>;
  clipStartUs?: number;
  clipDurationUs?: number;
  onSeekKeyframe?: (timeUs: number) => void;
  onRetimeKeyframe?: (keyframeId: string, deltaPx: number) => void;
}) {
  const dragStart = useRef(0);
  const reorderResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderGrant: (event) => {
        dragStart.current = Number.isFinite(event.nativeEvent.pageX) ? event.nativeEvent.pageX : 0;
      },
      onPanResponderRelease: (event) => {
        const pageX = event.nativeEvent.pageX;
        if (!Number.isFinite(pageX) || !onReorder) return;
        onReorder(pageX - dragStart.current);
      },
    })
  ).current;
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      style={{
        position: 'absolute',
        left,
        top: 4,
        width,
        height: 56,
        borderRadius: 6,
        overflow: 'hidden',
        backgroundColor: color,
        borderWidth: selected ? 2 : 0,
        borderColor: colors.accent,
      }}
    >
      {thumbnail ? (
        <Image
          source={{ uri: mediaDisplayUri(thumbnail) }}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
          resizeMode="cover"
        />
      ) : null}
      {peaks && peaks.length > 0 ? <Waveform peaks={peaks} /> : null}
      <View style={{ flex: 1, justifyContent: 'flex-end', paddingLeft: 16, paddingRight: 6, paddingBottom: 4 }}>
        <View style={{ alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: 'rgba(0,0,0,0.68)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
          <Text numberOfLines={1} style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>
            {kind === 'text' || Platform.OS === 'web' ? label : duration}
          </Text>
        </View>
      </View>
      <View {...(onReorder ? reorderResponder.panHandlers : {})} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
      {diamonds.map((diamond) => (
        <KeyframeDiamond
          key={diamond.id}
          left={Math.max(4, (diamond.localUs / Math.max(1, clipDurationUs)) * width - 9)}
          onPress={() => onSeekKeyframe?.(clipStartUs + diamond.localUs)}
          onDrag={(deltaPx) => onRetimeKeyframe?.(diamond.id, deltaPx)}
        />
      ))}
      {selected ? (
        <>
          <TrimHandle edge="in" onTrim={onTrim} onTrimPreview={onTrimPreview} onTrimActive={onTrimActive} />
          <TrimHandle edge="out" onTrim={onTrim} onTrimPreview={onTrimPreview} onTrimActive={onTrimActive} />
        </>
      ) : null}
    </Pressable>
  );
}

function pointerClientX(event: { nativeEvent?: { pageX?: number; clientX?: number }; pageX?: number; clientX?: number }): number | null {
  const value = event.nativeEvent?.clientX ?? event.nativeEvent?.pageX ?? event.clientX ?? event.pageX;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function TrimHandle({
  edge,
  onTrim,
  onTrimPreview,
  onTrimActive,
}: {
  edge: 'in' | 'out';
  onTrim: (edge: 'in' | 'out', deltaPx: number) => void;
  onTrimPreview?: (edge: 'in' | 'out', deltaPx: number) => void;
  onTrimActive?: (active: boolean) => void;
}) {
  const startX = useRef(0);
  const dragging = useRef(false);
  const nodeRef = useRef<HTMLElement | null>(null);
  const callbacks = useRef({ onTrim, onTrimPreview, onTrimActive });
  callbacks.current = { onTrim, onTrimPreview, onTrimActive };

  const finish = (clientX: number | null) => {
    if (!dragging.current) return;
    dragging.current = false;
    callbacks.current.onTrimActive?.(false);
    if (clientX == null || !Number.isFinite(startX.current)) return;
    callbacks.current.onTrim(edge, clientX - startX.current);
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (event) => {
          const pageX = pointerClientX(event);
          startX.current = pageX ?? 0;
          dragging.current = true;
          callbacks.current.onTrimActive?.(true);
        },
        onPanResponderMove: (event, gesture) => {
          const pageX = pointerClientX(event);
          const delta = pageX != null ? pageX - startX.current : gesture.dx;
          if (!Number.isFinite(delta)) return;
          callbacks.current.onTrimPreview?.(edge, delta);
        },
        onPanResponderRelease: (event, gesture) => {
          const pageX = pointerClientX(event);
          finish(pageX ?? startX.current + gesture.dx);
        },
        onPanResponderTerminate: (event, gesture) => {
          const pageX = pointerClientX(event);
          finish(pageX ?? startX.current + gesture.dx);
        },
      }),
    [edge]
  );

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = nodeRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;
    const down = (event: PointerEvent) => {
      event.preventDefault();
      event.stopPropagation();
      node.setPointerCapture?.(event.pointerId);
      startX.current = event.clientX;
      dragging.current = true;
      callbacks.current.onTrimActive?.(true);
    };
    const move = (event: PointerEvent) => {
      if (!dragging.current) return;
      event.preventDefault();
      callbacks.current.onTrimPreview?.(edge, event.clientX - startX.current);
    };
    const up = (event: PointerEvent) => {
      if (!dragging.current) return;
      event.preventDefault();
      finish(event.clientX);
    };
    node.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      node.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [edge]);

  return (
    <View
      ref={(node) => {
        nodeRef.current = (node as unknown as HTMLElement | null) ?? null;
      }}
      testID={edge === 'in' ? 'trim-handle-in' : 'trim-handle-out'}
      accessibilityLabel={edge === 'in' ? 'Pegangan pangkas awal' : 'Pegangan pangkas akhir'}
      {...(Platform.OS === 'web' ? {} : responder.panHandlers)}
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        width: 44,
        zIndex: 20,
        left: edge === 'in' ? 0 : undefined,
        right: edge === 'out' ? 0 : undefined,
        alignItems: edge === 'in' ? 'flex-start' : 'flex-end',
        justifyContent: 'center',
      }}
    >
      <View pointerEvents="none" style={{ width: 10, height: '100%', borderRadius: 4, backgroundColor: '#FFFFFF' }} />
    </View>
  );
}

function KeyframeDiamond({
  left,
  onPress,
  onDrag,
}: {
  left: number;
  onPress: () => void;
  onDrag: (deltaPx: number) => void;
}) {
  const startX = useRef(0);
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        startX.current = Number.isFinite(event.nativeEvent.pageX) ? event.nativeEvent.pageX : 0;
      },
      onPanResponderRelease: (event) => {
        const pageX = event.nativeEvent.pageX;
        const delta = Number.isFinite(pageX) ? pageX - startX.current : 0;
        if (Math.abs(delta) < 4) onPress();
        else onDrag(delta);
      },
    })
  ).current;
  return (
    <View
      {...responder.panHandlers}
      style={{
        position: 'absolute',
        top: 2,
        left: Math.max(4, left),
        width: 18,
        height: 18,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#FFE08A', fontSize: 14, fontWeight: '900' }}>◆</Text>
    </View>
  );
}

function Waveform({ peaks }: { peaks: number[] }) {
  const bars = peaks.filter((_, index) => index % Math.max(1, Math.floor(peaks.length / 32)) === 0).slice(0, 32);
  return (
    <View style={{ position: 'absolute', left: 4, right: 4, top: 6, bottom: 14, flexDirection: 'row', alignItems: 'flex-end', gap: 1 }}>
      {bars.map((peak, index) => (
        <View key={index} style={{ flex: 1, height: `${Math.max(8, Math.min(100, peak * 100))}%`, backgroundColor: '#14B8A6' }} />
      ))}
    </View>
  );
}

const chipStyle = {
  borderWidth: 1,
  borderColor: colors.line,
  borderRadius: 12,
  paddingHorizontal: 8,
  paddingVertical: 4,
} as const;

const chipText = { color: colors.text, fontSize: 11, fontWeight: '700' as const };

export function scrubTimeline(timeline: TimelineState, timeUs: number): TimelineState {
  return setPlayhead(timeline, timeUs);
}

export function applyTrim(timeline: TimelineState, clipId: string, edge: 'in' | 'out', timeUs: number): TimelineState {
  return trimClip(timeline, clipId, edge, timeUs);
}
