import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, Platform, Pressable, ScrollView, Text, Vibration, View, useWindowDimensions } from 'react-native';

import { useAppState } from '../app/AppState';
import { framesToUs } from '../domain/time';
import { appendAssetsToTimeline } from '../editor/projectFlow';
import { ExportSheet } from '../editor/ExportSheet';
import { TimelineBoard } from '../editor/TimelineBoard';
import { EditorToolId, selectionKind, toolsForSelection } from '../editor/toolbar';
import { ToolSheet } from '../editor/ToolSheets';
import { importAssetsFromSaf } from '../media/importMedia';
import { playbackEnded } from '../preview/previewSync';
import { PreviewStage } from '../preview/PreviewStage';
import {
  activeVideoClip,
  addTrack,
  deleteClips,
  duplicateClips,
  selectClips,
  sequenceDurationUs,
  setPlayhead,
  setSnapping,
  setZoom,
  snapTimeUs,
  splitClip,
  trimClip,
  updateTrack,
} from '../timeline/engine';
import { parseStudioJson } from '../domain/studio';
import { detectAspectRatio, projectSizeForAspect } from '../export/aspect';
import { previewFrameSize } from '../export/frameGeometry';
import { reorderClipOnTrack } from '../timeline/gestures';
import { readWaveformCache } from '../audio/waveformCache';
import { KeyframeRecord } from '../studio/studioService';
import { generateProxyForAsset, persistClipStudio } from '../studio/studioActions';
import { shouldAutoProxy } from '../performance/proxy';
import { formatAspect, formatDuration, formatResolutionBadge } from '../ui/format';
import { AppIcon } from '../ui/icons';
import { useSafeAreaPadding } from '../ui/safeArea';
import { colors } from '../ui/theme';

export function EditorWorkspace() {
  const {
    timeline,
    media,
    currentProject,
    canUndo,
    canRedo,
    applyTimeline,
    replaceTimeline,
    undo,
    redo,
    setRoute,
    run,
    session,
    openProject,
    refreshMedia,
  } = useAppState();
  const [playing, setPlaying] = useState(false);
  const [tool, setTool] = useState<EditorToolId | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [keyframes, setKeyframes] = useState<KeyframeRecord[]>([]);
  const [vuLevels, setVuLevels] = useState<Record<string, number>>({});
  const mediaById = useMemo(() => new Map(media.map((asset) => [asset.id, asset])), [media]);
  const selected = timeline?.clips.find((clip) => timeline.selectedClipIds.includes(clip.id)) ?? null;
  const selectedTrack = timeline?.tracks.find((track) => track.id === selected?.track_id) ?? null;
  const tools = toolsForSelection(selectionKind(selected, selectedTrack?.kind));
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const [previewViewport, setPreviewViewport] = useState({ width: 0, height: 0 });
  const desktop = viewportWidth > 768;
  const compactHeader = viewportWidth < 420;
  const safe = useSafeAreaPadding();
  const autoSelectedProject = useRef<string | null>(null);
  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;

  useEffect(() => {
    if (!session || !currentProject || !timeline) return;
    void session.studio.listProjectKeyframes(currentProject.id).then(setKeyframes);
  }, [session, currentProject?.id, timeline?.clips.length, revision]);

  useEffect(() => {
    if (!session || !timeline) return;
    let cancelled = false;
    void (async () => {
      const next: Record<string, number> = {};
      for (const track of timeline.tracks) {
        const clip = timeline.clips.find(
          (item) => item.track_id === track.id && timeline.playheadUs >= item.start_us && timeline.playheadUs < item.start_us + item.duration_us
        );
        if (!clip) {
          next[track.id] = 0;
          continue;
        }
        const asset = clip.media_asset_id ? mediaById.get(clip.media_asset_id) : null;
        let level = clip.volume;
        if (asset?.waveform_path) {
          const cached = await readWaveformCache(session.files, asset.waveform_path);
          if (cached?.peaks?.length) {
            const index = Math.min(
              cached.peaks.length - 1,
              Math.floor(((timeline.playheadUs - clip.start_us) / Math.max(1, clip.duration_us)) * cached.peaks.length)
            );
            level = (cached.peaks[index] ?? 0) * clip.volume;
          }
        }
        next[track.id] = track.muted ? 0 : Math.max(0, Math.min(1, level));
      }
      if (!cancelled) setVuLevels(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [session, timeline, mediaById, playing]);

  useEffect(() => {
    if (!timeline) return;
    if (autoSelectedProject.current === timeline.projectId) return;
    autoSelectedProject.current = timeline.projectId;
    if (timeline.selectedClipIds.length > 0 || timeline.clips.length === 0) return;
    const clip = activeVideoClip(timeline) ?? timeline.clips[0];
    void replaceTimeline(selectClips(timeline, [clip.id]), false);
  }, [timeline, replaceTimeline]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (exportOpen) {
        setExportOpen(false);
        return true;
      }
      if (tool) {
        setTool(null);
        return true;
      }
      setRoute('home');
      return true;
    });
    return () => sub.remove();
  }, [exportOpen, tool, setRoute]);

  useEffect(() => {
    if (!playing) return;
    const fps = (timelineRef.current?.fpsNum ?? 30) / (timelineRef.current?.fpsDen ?? 1);
    const timer = setInterval(() => {
      const current = timelineRef.current;
      if (!current) return;
      if (!Number.isFinite(current.playheadUs)) {
        void replaceTimeline(setPlayhead(current, 0), false);
        return;
      }
      const nextTime = current.playheadUs + framesToUs(1, { fpsNum: current.fpsNum, fpsDen: current.fpsDen });
      if (playbackEnded({ ...current, playheadUs: nextTime }) || nextTime >= sequenceDurationUs(current)) {
        setPlaying(false);
        void replaceTimeline(setPlayhead(current, sequenceDurationUs(current)), false);
        return;
      }
      void replaceTimeline(setPlayhead(current, nextTime), false);
    }, Math.max(16, Math.round(1000 / fps)));
    return () => clearInterval(timer);
  }, [playing, replaceTimeline]);

  if (!currentProject || !timeline || !session) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingTop: safe.top, paddingBottom: safe.bottom }}>
        <Text style={{ color: colors.text }}>Buka proyek untuk mulai mengedit.</Text>
        <Pressable onPress={() => setRoute('home')}>
          <Text style={{ color: colors.accent, fontWeight: '700' }}>Kembali ke Beranda</Text>
        </Pressable>
      </View>
    );
  }

  const duration = sequenceDurationUs(timeline);

  const addMedia = () =>
    run(async () => {
      const assets = await importAssetsFromSaf(session.media, 'visual', currentProject.id);
      if (assets.length === 0) return;
      const autoProxy = (await session.settings.get('auto_proxy', 'on')) !== 'off';
      const proxyHeight = Number(await session.settings.get('proxy_height', '540')) || 540;
      for (const asset of assets) {
        if (asset.kind === 'video' && shouldAutoProxy({ width: asset.width, height: asset.height, frameRate: asset.frame_rate, autoProxy })) {
          try {
            await generateProxyForAsset(session.media, session.files, asset, currentProject.id, proxyHeight);
          } catch {
            // Preview continues with the original file if proxy generation fails.
          }
        }
      }
      await refreshMedia();
      const hadVideo = (timeline?.clips.length ?? 0) > 0;
      await applyTimeline('add media', (state) => appendAssetsToTimeline(state, assets, 'video'));
      const firstVideo = assets.find((asset) => asset.kind === 'video' && asset.width && asset.height);
      if (!hadVideo && firstVideo?.width && firstVideo.height) {
        const size = projectSizeForAspect(detectAspectRatio(firstVideo.width, firstVideo.height));
        await session.projects.updateProjectSettings(currentProject.id, size);
      }
      if (assets[0]?.thumbnail_path) {
        await session.projects.updateProjectSettings(currentProject.id, { thumbnail_path: assets[0].thumbnail_path });
      }
      await openProject(currentProject.id);
      setRevision((value) => value + 1);
    });

  const onTool = (id: EditorToolId) => {
    const clip = selected ?? (timeline ? activeVideoClip(timeline) : null);
    if (id === 'split' && clip) {
      Vibration.vibrate(12);
      void applyTimeline('split', (state) => splitClip(state, clip.id, snapTimeUs(state, state.playheadUs)));
      return;
    }
    if (id === 'duplicate' && clip) {
      void applyTimeline('duplicate', (state) => duplicateClips(state, [clip.id]));
      return;
    }
    if (id === 'delete' && clip) {
      void applyTimeline('delete', (state) => deleteClips(state, [clip.id], true));
      return;
    }
    setTool(id);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View
        style={{
          paddingTop: safe.top,
          minHeight: 52 + safe.top,
          paddingHorizontal: compactHeader ? 8 : 10,
          paddingBottom: 6,
          flexDirection: 'row',
          alignItems: 'center',
          gap: compactHeader ? 6 : 8,
        }}
      >
        <Pressable onPress={() => setRoute('home')} accessibilityLabel="Kembali" hitSlop={8}>
          <AppIcon name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Pressable
          style={{ flex: 1, minWidth: 0 }}
          onPress={() =>
            Alert.prompt?.('Ubah nama', currentProject.name, (value) => {
              if (!value) return;
              void run(async () => {
                await session.projects.renameProject(currentProject.id, value);
                await openProject(currentProject.id);
              });
            }) ??
            Alert.alert('Ubah nama', 'Gunakan menu proyek di Beranda untuk mengubah nama.')
          }
        >
          <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '800' }}>
            {currentProject.name}
          </Text>
        </Pressable>
        <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 8, paddingHorizontal: compactHeader ? 6 : 8, paddingVertical: 2 }}>
          <Text style={{ color: colors.muted, fontSize: compactHeader ? 10 : 11 }}>
            {compactHeader
              ? formatResolutionBadge(currentProject.width, currentProject.height, currentProject.fps_num, currentProject.fps_den).split(' • ')[0]
              : formatResolutionBadge(currentProject.width, currentProject.height, currentProject.fps_num, currentProject.fps_den)}
          </Text>
        </View>
        <Pressable
          disabled={!canUndo}
          onPress={() => void undo()}
          accessibilityLabel="Urungkan"
          accessibilityHint="Urungkan perubahan terakhir"
          style={{ opacity: canUndo ? 1 : 0.4, alignItems: 'center', minWidth: compactHeader ? 28 : 36 }}
        >
          <AppIcon name="arrow-undo" size={20} color={colors.text} />
          {compactHeader ? null : <Text style={{ color: colors.muted, fontSize: 9, fontWeight: '700' }}>Urungkan</Text>}
        </Pressable>
        <Pressable
          disabled={!canRedo}
          onPress={() => void redo()}
          accessibilityLabel="Ulangi"
          accessibilityHint="Ulangi perubahan yang dibatalkan"
          style={{ opacity: canRedo ? 1 : 0.4, alignItems: 'center', minWidth: compactHeader ? 28 : 32 }}
        >
          <AppIcon name="arrow-redo" size={20} color={colors.text} />
          {compactHeader ? null : <Text style={{ color: colors.muted, fontSize: 9, fontWeight: '700' }}>Ulangi</Text>}
        </Pressable>
        <Pressable
          onPress={() => setExportOpen(true)}
          style={{ backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: compactHeader ? 8 : 10, paddingVertical: 6, flexDirection: 'row', gap: 4, alignItems: 'center' }}
        >
          <AppIcon name="arrow-up" size={16} color={colors.accentText} />
          <Text style={{ color: colors.accentText, fontWeight: '800' }}>Ekspor</Text>
        </Pressable>
      </View>

      <View
        style={{
          flex: desktop ? 0.62 : 0.44,
          minHeight: desktop ? 320 : 180,
          alignItems: 'center',
          backgroundColor: '#000',
          overflow: 'hidden',
        }}
      >
        <View
          style={{ width: '100%', maxWidth: desktop ? 980 : undefined, flex: 1, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }}
          onLayout={(event) => {
            const width = Math.round(event.nativeEvent.layout.width);
            const height = Math.round(event.nativeEvent.layout.height);
            setPreviewViewport((current) => (current.width === width && current.height === height ? current : { width, height }));
          }}
        >
        <View
          testID="preview-frame"
          accessibilityLabel={`Pratinjau ${formatAspect(currentProject.width, currentProject.height)}`}
          style={{
            width: previewFrameSize(
              previewViewport.width || viewportWidth,
              previewViewport.height || Math.max(180, Math.round(viewportHeight * 0.36)),
              currentProject.width,
              currentProject.height
            ).width,
            height: previewFrameSize(
              previewViewport.width || viewportWidth,
              previewViewport.height || Math.max(180, Math.round(viewportHeight * 0.36)),
              currentProject.width,
              currentProject.height
            ).height,
            maxWidth: '100%',
            maxHeight: '100%',
            backgroundColor: '#000',
            overflow: 'hidden',
          }}
        >
        <PreviewStage
          timeline={timeline}
          mediaById={mediaById}
          playing={playing}
          studio={session.studio}
          revision={revision}
          fill
          onPlayhead={(timeUs) => {
            const current = timelineRef.current;
            if (!current) return;
            void replaceTimeline(setPlayhead(current, timeUs), false);
          }}
          onMoveText={(layerId, x, y) =>
            void run(async () => {
              const layers = await session.studio.listTextLayers(currentProject.id);
              const layer = layers.find((item) => item.id === layerId);
              if (!layer) return;
              await session.studio.upsertTextLayer({ ...layer, x, y });
              setRevision((value) => value + 1);
            })
          }
          onMoveSticker={(clipId, patch) =>
            void run(async () => {
              const clip = timeline.clips.find((item) => item.id === clipId);
              if (!clip) return;
              const studio = parseStudioJson(clip.studio_json);
              if (!studio.sticker) return;
              const updated = await persistClipStudio(timeline, clip, session.studio, {
                sticker: { ...studio.sticker, ...patch },
              });
              await applyTimeline('stiker', () => updated);
              setRevision((value) => value + 1);
            })
          }
        />
        </View>
        </View>
      </View>

      <View
        testID="transport-bar"
        style={{
          minHeight: 52,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 12,
          gap: 12,
          backgroundColor: colors.panel,
          zIndex: 8,
          borderTopWidth: 1,
          borderTopColor: colors.line,
        }}
      >
          <Pressable
            onPress={() => setPlaying((value) => !value)}
            accessibilityLabel={playing ? 'Jeda' : 'Putar'}
            testID="transport-play"
            style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <AppIcon name={playing ? 'pause' : 'play'} size={22} color={colors.accent} />
          </Pressable>
          <Text style={{ color: colors.text, fontWeight: '700' }}>
            {formatDuration(timeline.playheadUs)} / {formatDuration(duration)}
          </Text>
          <View style={{ flex: 1 }} />
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 18 }}>
            {timeline.tracks.filter((track) => track.kind === 'video' || track.kind === 'audio').map((track) => (
              <View key={track.id} style={{ width: 6, height: 18, backgroundColor: colors.line, borderRadius: 2, justifyContent: 'flex-end' }}>
                <View style={{ height: Math.max(2, (vuLevels[track.id] ?? 0) * 18), backgroundColor: playing ? colors.accent : colors.muted, borderRadius: 2 }} />
              </View>
            ))}
          </View>
          <Text style={{ color: colors.muted }}>{formatAspect(currentProject.width, currentProject.height)}</Text>
          <Pressable onPress={() => void replaceTimeline(setZoom(timeline, timeline.zoom - 16), false)}>
            <Text style={{ color: colors.text, fontSize: 18 }}>−</Text>
          </Pressable>
          <Pressable onPress={() => void replaceTimeline(setZoom(timeline, timeline.zoom + 16), false)}>
            <Text style={{ color: colors.text, fontSize: 18 }}>+</Text>
          </Pressable>
          <Pressable onPress={() => void replaceTimeline(setSnapping(timeline, !timeline.snapping), false)}>
            <AppIcon name="scan" size={18} color={timeline.snapping ? colors.accent : colors.muted} />
          </Pressable>
      </View>

      {!tool && !exportOpen ? (
        <View style={{ flex: desktop ? 0.42 : Platform.OS === 'web' ? 0.48 : 0.38 }}>
          <TimelineBoard
            timeline={timeline}
            mediaById={mediaById}
            onSelect={(clipId) => {
              const selectedClip = clipId ? timeline.clips.find((clip) => clip.id === clipId) : null;
              let next = selectClips(timeline, clipId ? [clipId] : []);
              if (selectedClip) {
                const endUs = selectedClip.start_us + selectedClip.duration_us;
                if (
                  !Number.isFinite(next.playheadUs) ||
                  next.playheadUs < selectedClip.start_us ||
                  next.playheadUs > endUs
                ) {
                  next = setPlayhead(next, selectedClip.start_us);
                }
              }
              void replaceTimeline(next, false);
            }}
            onScrub={(timeUs) => {
              if (timeline.snapping) Vibration.vibrate(8);
              void replaceTimeline(setPlayhead(timeline, timeUs, true), false);
            }}
            onZoom={(zoom) => void replaceTimeline(setZoom(timeline, zoom), false)}
            keyframes={keyframes}
            onTrimPreview={(_clipId, _edge, timeUs) => {
              const current = timelineRef.current;
              if (!current) return;
              void replaceTimeline(setPlayhead(current, timeUs), false);
            }}
            onTrim={(clipId, edge, timeUs) => void applyTimeline('trim', (state) => trimClip(state, clipId, edge, timeUs))}
            onReorder={(clipId, dropStartUs) => void applyTimeline('reorder', (state) => reorderClipOnTrack(state, clipId, dropStartUs))}
            onSeekKeyframe={(timeUs) => {
              const current = timelineRef.current;
              if (!current) return;
              void replaceTimeline(setPlayhead(current, timeUs), false);
            }}
            onRetimeKeyframe={(keyframeId, localUs) =>
              void run(async () => {
                await session.studio.updateKeyframe(keyframeId, { time_us: Math.round(localUs) });
                setKeyframes(await session.studio.listProjectKeyframes(currentProject.id));
                setRevision((value) => value + 1);
              })
            }
            onAddMedia={() => void addMedia()}
            onAddTrack={(kind) => void applyTimeline('add track', (state) => addTrack(state, kind))}
            onToggleTrack={(track, field) =>
              void applyTimeline(field, (state) => updateTrack(state, track.id, { [field]: track[field] ? 0 : 1 }))
            }
          />
        </View>
      ) : (
        <View style={{ flex: desktop ? 0.42 : Platform.OS === 'web' ? 0.48 : 0.38, backgroundColor: colors.panel, borderTopWidth: 1, borderTopColor: colors.line, paddingBottom: safe.bottom }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 }}>
            <Pressable onPress={() => { setTool(null); setExportOpen(false); }} accessibilityLabel="Tutup">
              <AppIcon name="close" size={22} color={colors.text} />
            </Pressable>
            <Text style={{ flex: 1, textAlign: 'center', color: colors.text, fontWeight: '800' }}>
              {exportOpen ? 'Ekspor' : tools.find((item) => item.id === tool)?.label ?? 'Alat'}
            </Text>
            <Pressable onPress={() => { setTool(null); setExportOpen(false); setRevision((value) => value + 1); }} accessibilityLabel="Selesai">
              <AppIcon name="checkmark" size={22} color={colors.accent} />
            </Pressable>
          </View>
          <View style={{ flex: 1, paddingHorizontal: 12 }}>
            {exportOpen ? <ExportSheet onClose={() => setExportOpen(false)} /> : tool ? <ToolSheet tool={tool} clip={selected} onApplied={() => setRevision((value) => value + 1)} /> : null}
          </View>
        </View>
      )}

      {!tool && !exportOpen ? (
        <ScrollView
          horizontal
          style={{ maxHeight: 78 + safe.bottom, backgroundColor: colors.panel }}
          contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: safe.bottom, alignItems: 'center', gap: 4 }}
        >
          {tools.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => onTool(item.id)}
              accessibilityLabel={item.label}
              style={{ width: 76, minWidth: 76, alignItems: 'center', gap: 4, paddingVertical: 8 }}
            >
              <AppIcon name={item.icon as never} size={20} color={colors.text} />
              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 11, fontWeight: '700', width: 72, textAlign: 'center' }}>
                {item.shortLabel ?? item.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}
