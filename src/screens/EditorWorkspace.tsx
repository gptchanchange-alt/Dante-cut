import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, Text, Vibration, View, useWindowDimensions } from 'react-native';

import { useAppState } from '../app/AppState';
import { framesToUs } from '../domain/time';
import { appendAssetsToTimeline } from '../editor/projectFlow';
import { ExportSheet } from '../editor/ExportSheet';
import { TimelineBoard } from '../editor/TimelineBoard';
import { EditorToolId } from '../editor/toolbar';
import { ToolSheet } from '../editor/ToolSheets';
import { EditorDock } from '../editor/EditorDock';
import { StudioActionSheet } from '../editor/StudioActionSheet';
import { DockCategoryId } from '../editor/dockCatalog';
import { snapToCanvasCenter } from '../editor/canvasSnap';
import { DrawingDocument, parseDrawing, serializeDrawing, appendStroke } from '../drawing/strokes';
import { OverlayChrome } from '../preview/OverlayChrome';
import { DrawingLayer } from '../preview/DrawingLayer';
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
  const [dock, setDock] = useState<DockCategoryId | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [resolutionOpen, setResolutionOpen] = useState(false);
  const [drawing, setDrawing] = useState<DrawingDocument>({ strokes: [] });
  const [drawMode, setDrawMode] = useState(false);
  const [drawColor] = useState('#FFFFFF');
  const [drawSize] = useState(8);
  const [guide, setGuide] = useState({ vertical: false, horizontal: false });
  const [previewCanvas, setPreviewCanvas] = useState({ width: 1, height: 1 });
  const [revision, setRevision] = useState(0);
  const [keyframes, setKeyframes] = useState<KeyframeRecord[]>([]);
  const [vuLevels, setVuLevels] = useState<Record<string, number>>({});
  const mediaById = useMemo(() => new Map(media.map((asset) => [asset.id, asset])), [media]);
  const selected = timeline?.clips.find((clip) => timeline.selectedClipIds.includes(clip.id)) ?? null;
  const selectedTrack = timeline?.tracks.find((track) => track.id === selected?.track_id) ?? null;
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const [previewViewport, setPreviewViewport] = useState({ width: 0, height: 0 });
  const desktop = viewportWidth > 768;
  const safe = useSafeAreaPadding();
  const autoSelectedProject = useRef<string | null>(null);
  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;

  useEffect(() => {
    if (!session || !currentProject || !timeline) return;
    void session.studio.listProjectKeyframes(currentProject.id).then(setKeyframes);
    void session.settings.get(`drawing_${currentProject.id}`, '').then((raw) => setDrawing(parseDrawing(raw)));
  }, [session, currentProject?.id, timeline?.clips.length, revision]);

  useEffect(() => {
    if (!session || !currentProject) return;
    void session.settings.get(`pending_tool_${currentProject.id}`, '').then((pending) => {
      if (!pending) return;
      void session.settings.set(`pending_tool_${currentProject.id}`, '');
      if (pending === 'cutout') setTool('cutout');
      else if (pending === 'subtitle') setTool('subtitle');
      else if (pending === 'lut') setTool('color');
      else if (pending === 'proxy') setTool('proxy');
      else if (pending === 'stabilize') setAction('stabilize');
      else if (pending === 'splitAudio') setAction('extract');
      else if (pending === 'silence') setTool('audio');
      else if (pending === 'autocut') setTool('audio');
      else if (pending === 'cover') {
        const clip = timeline?.clips.find((item) => item.media_asset_id);
        const asset = clip?.media_asset_id ? media.find((item) => item.id === clip.media_asset_id) : null;
        if (asset?.thumbnail_path) {
          void session.projects.updateProjectSettings(currentProject.id, { thumbnail_path: asset.thumbnail_path });
        }
      } else setAction(pending);
    });
  }, [session, currentProject?.id]);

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
      if (tool || action) {
        setTool(null);
        setAction(null);
        return true;
      }
      if (dock) {
        setDock(null);
        return true;
      }
      setRoute('home');
      return true;
    });
    return () => sub.remove();
  }, [exportOpen, tool, action, dock, setRoute]);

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

  const sheetToolFor = (id: string): EditorToolId | null => {
    const map: Record<string, EditorToolId> = {
      volume: 'volume',
      animation: 'animation',
      effects: 'effects',
      speed: 'speed',
      trim: 'trim',
      opacity: 'opacity',
      cutout: 'cutout',
      chroma: 'cutout',
      opticalFlow: 'effects',
      track: 'track',
      transition: 'transition',
      filter: 'color',
      lut: 'color',
      overlay: 'overlay',
      addOverlay: 'overlay',
      sticker: 'overlay',
      freeze: 'edit',
      proxy: 'proxy',
    };
    return map[id] ?? null;
  };

  const onDockAction = (id: string) => {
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
    const mapped = sheetToolFor(id);
    if (mapped) {
      setTool(mapped);
      setAction(null);
      return;
    }
    setAction(id);
    setTool(null);
  };

  const resolutionLabel = formatResolutionBadge(currentProject.width, currentProject.height, currentProject.fps_num, currentProject.fps_den).replace(' • ', ' ');

  return (
    <View style={{ flex: 1, backgroundColor: '#0A0A0D' }}>
      {fullscreen ? null : (
      <View
        style={{
          paddingTop: safe.top,
          minHeight: 52 + safe.top,
          paddingHorizontal: 12,
          paddingBottom: 6,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <Pressable onPress={() => setRoute('home')} accessibilityLabel="Kembali" hitSlop={8} style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.text, fontSize: 26, fontWeight: '500' }}>×</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable
          onPress={() => setResolutionOpen((value) => !value)}
          accessibilityLabel={resolutionLabel}
          style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 }}
        >
          <Text style={{ color: colors.text, fontSize: 12, fontWeight: '800' }}>{resolutionLabel} ▾</Text>
        </Pressable>
        <Pressable
          onPress={() => setExportOpen(true)}
          accessibilityLabel="Ekspor"
          style={{ backgroundColor: '#06B6D4', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 }}
        >
          <Text style={{ color: '#041016', fontWeight: '800' }}>Ekspor</Text>
        </Pressable>
      </View>
      )}
      {resolutionOpen ? (
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, paddingHorizontal: 12, paddingBottom: 8 }}>
          {([['1080p 30fps', 1920, 1080, 30], ['4K 30fps', 3840, 2160, 30]] as Array<[string, number, number, number]>).map(([label, width, height, fps]) => (
            <Pressable
              key={label}
              onPress={() =>
                void run(async () => {
                  await session.projects.updateProjectSettings(currentProject.id, { width, height, fps_num: fps, fps_den: 1 });
                  await openProject(currentProject.id);
                  setResolutionOpen(false);
                })
              }
              style={{ borderRadius: 999, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 10, paddingVertical: 6 }}
            >
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 12 }}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View
        style={{
          flex: fullscreen ? 1 : desktop ? 0.62 : 0.44,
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
          onLayout={(event) => {
            setPreviewCanvas({
              width: Math.max(1, event.nativeEvent.layout.width),
              height: Math.max(1, event.nativeEvent.layout.height),
            });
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
              const snapped = snapToCanvasCenter(x, y);
              setGuide({ vertical: snapped.guide.vertical, horizontal: snapped.guide.horizontal });
              const layers = await session.studio.listTextLayers(currentProject.id);
              const layer = layers.find((item) => item.id === layerId);
              if (!layer) return;
              await session.studio.upsertTextLayer({ ...layer, x: snapped.x, y: snapped.y });
              setRevision((value) => value + 1);
            })
          }
          onMoveSticker={(clipId, patch) =>
            void run(async () => {
              const clip = timeline.clips.find((item) => item.id === clipId);
              if (!clip) return;
              const studio = parseStudioJson(clip.studio_json);
              if (!studio.sticker) return;
              const snapped = snapToCanvasCenter(patch.x ?? studio.sticker.x, patch.y ?? studio.sticker.y);
              setGuide({ vertical: snapped.guide.vertical, horizontal: snapped.guide.horizontal });
              const updated = await persistClipStudio(timeline, clip, session.studio, {
                sticker: { ...studio.sticker, ...patch, x: snapped.x, y: snapped.y },
              });
              await applyTimeline('stiker', () => updated);
              setRevision((value) => value + 1);
            })
          }
        />
        <DrawingLayer
          drawing={drawing}
          enabled={drawMode}
          color={drawColor}
          size={drawSize}
          canvas={previewCanvas}
          onStroke={(stroke) => {
            const next = appendStroke(drawing, stroke);
            setDrawing(next);
            void session.settings.set(`drawing_${currentProject.id}`, serializeDrawing(next));
          }}
        />
        <OverlayChrome
          visible={Boolean(selected && (selectedTrack?.kind === 'overlay' || selectedTrack?.kind === 'text' || parseStudioJson(selected.studio_json).sticker || parseStudioJson(selected.studio_json).pip))}
          guideVertical={guide.vertical}
          guideHorizontal={guide.horizontal}
          onDelete={() => selected && void applyTimeline('hapus overlay', (state) => deleteClips(state, [selected.id], true))}
          onDuplicate={() => selected && void applyTimeline('duplikat overlay', (state) => duplicateClips(state, [selected.id]))}
          onRotate={() =>
            selected &&
            void run(async () => {
              const studio = parseStudioJson(selected.studio_json);
              const updated = await persistClipStudio(timeline, selected, session.studio, {
                rotation: studio.rotation + 15,
                sticker: studio.sticker ? { ...studio.sticker, rotation: studio.sticker.rotation + 15 } : studio.sticker,
              });
              await applyTimeline('putar overlay', () => updated);
              setRevision((value) => value + 1);
            })
          }
        />
        </View>
        </View>
      </View>

      {fullscreen ? null : (
      <View
        testID="transport-bar"
        style={{
          minHeight: 52,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 12,
          gap: 10,
          backgroundColor: '#0E0E12',
          zIndex: 8,
          borderTopWidth: 1,
          borderTopColor: colors.line,
        }}
      >
          <Pressable onPress={() => setFullscreen(true)} accessibilityLabel="Layar penuh" style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
            <AppIcon name="expand" size={18} color={colors.text} />
          </Pressable>
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={() => setPlaying((value) => !value)}
            accessibilityLabel={playing ? 'Jeda' : 'Putar'}
            testID="transport-play"
            style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <AppIcon name={playing ? 'pause' : 'play'} size={22} color={colors.text} />
          </Pressable>
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={() =>
              void run(async () => {
                if (!selected) return;
                await session.studio.addKeyframe({
                  project_id: currentProject.id,
                  clip_id: selected.id,
                  effect_id: null,
                  property: 'posX',
                  time_us: Math.max(0, timeline.playheadUs - selected.start_us),
                  value_json: JSON.stringify(parseStudioJson(selected.studio_json).posX),
                  interpolation: 'linear',
                });
                setKeyframes(await session.studio.listProjectKeyframes(currentProject.id));
              })
            }
            accessibilityLabel="Tambah keyframe"
          >
            <Text style={{ color: colors.text, fontSize: 18 }}>◇+</Text>
          </Pressable>
          <Pressable disabled={!canUndo} onPress={() => void undo()} accessibilityLabel="Urungkan" style={{ opacity: canUndo ? 1 : 0.4 }}>
            <AppIcon name="arrow-undo" size={18} color={colors.text} />
          </Pressable>
          <Pressable disabled={!canRedo} onPress={() => void redo()} accessibilityLabel="Ulangi" style={{ opacity: canRedo ? 1 : 0.4 }}>
            <AppIcon name="arrow-redo" size={18} color={colors.text} />
          </Pressable>
          <Text style={{ color: colors.muted, fontSize: 12, minWidth: 78, textAlign: 'right' }}>
            {formatDuration(timeline.playheadUs)}
          </Text>
      </View>
      )}
      {fullscreen ? (
        <Pressable onPress={() => setFullscreen(false)} style={{ position: 'absolute', top: safe.top + 8, left: 12, zIndex: 20 }}>
          <AppIcon name="contract" size={22} color="#fff" />
        </Pressable>
      ) : null}

      {!tool && !action && !exportOpen && !fullscreen ? (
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
        <View style={{ flex: desktop ? 0.42 : 0.42, backgroundColor: colors.panel, borderTopWidth: 1, borderTopColor: colors.line, paddingBottom: safe.bottom }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 }}>
            <Pressable onPress={() => { setTool(null); setAction(null); setExportOpen(false); }} accessibilityLabel="Tutup">
              <AppIcon name="close" size={22} color={colors.text} />
            </Pressable>
            <Text style={{ flex: 1, textAlign: 'center', color: colors.text, fontWeight: '800' }}>
              {exportOpen ? 'Ekspor' : action ?? 'Alat'}
            </Text>
            <Pressable onPress={() => { setTool(null); setAction(null); setExportOpen(false); setRevision((value) => value + 1); }} accessibilityLabel="Selesai">
              <AppIcon name="checkmark" size={22} color={colors.accent} />
            </Pressable>
          </View>
          <View style={{ flex: 1, paddingHorizontal: 12 }}>
            {exportOpen ? (
              <ExportSheet onClose={() => setExportOpen(false)} />
            ) : tool ? (
              <ToolSheet tool={tool} clip={selected} onApplied={() => setRevision((value) => value + 1)} />
            ) : action ? (
              <StudioActionSheet
                action={action}
                clip={selected}
                drawing={drawing}
                onDrawing={setDrawing}
                onDrawMode={setDrawMode}
                onApplied={() => setRevision((value) => value + 1)}
              />
            ) : null}
          </View>
        </View>
      )}

      {!tool && !action && !exportOpen && !fullscreen ? (
        <View style={{ paddingBottom: safe.bottom }}>
          <EditorDock category={dock} onCategory={setDock} onAction={onDockAction} />
        </View>
      ) : null}
    </View>
  );
}
