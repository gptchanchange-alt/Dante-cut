import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import DanteMediaEngine from '../../modules/dante-media-engine';
import { useAppState } from '../app/AppState';
import { BEAT_MARKER_LABEL } from '../audio/beatMarkers';
import { BeatSensitivity, detectBeatPeaks } from '../audio/beats';
import { readWaveformCache } from '../audio/waveformCache';
import { COLOR_PRESETS, clampGrade } from '../color/grade';
import { BUNDLED_LUTS } from '../color/luts';
import { chromaColorForPreset, maskFpsForQuality } from '../background/cutout';
import { parseTrackingSamples, writeTrackingKeyframes } from '../tracking/apply';
import { BUNDLED_FONTS } from '../fonts/catalog';
import { ASR_HONESTY, vadCuesFromNative } from '../subtitles/vad';
import { HSL_HUES } from '../color/hsl';
import { parseStudioJson, snapRotation, TEXT_ANIMATION_PRESETS } from '../domain/studio';
import { ClipRecord } from '../domain/types';
import { EFFECT_DEFAULTS, EFFECT_KINDS, EffectKind } from '../effects/catalog';
import { importFromSaf } from '../media/importMedia';
import { mediaDisplayUri } from '../ui/mediaUri';
import {
  interpolateSpeedCurve,
  normalizeSpeedCurve,
  SPEED_CURVE_PRESETS,
  SpeedCurvePoint,
} from '../speed/curve';
import { defaultSticker, STICKERS, StickerId } from '../stickers/catalog';
import { StickerView } from '../stickers/StickerView';
import { parseSrt, parseVtt, serializeSrt, serializeVtt } from '../subtitles/srtVtt';
import { extractAndCacheWaveform, freezeFrameAtPlayhead, generateProxyForAsset, persistClipStudio } from '../studio/studioActions';
import { detachClipAudio, cutSilenceRanges } from '../timeline/commercialEdits';
import { detectSilenceFromPeaks, silenceRangesInsideClip } from '../audio/silenceCut';
import { noiseReductionFromJson } from '../audio/noiseReduction';
import { projectSizeForAspect } from '../export/aspect';
import { AudioSettingsRecord, TextLayerRecord } from '../studio/studioService';
import { persistClipSpeedCurve } from '../templates/apply';
import { addClip, addMarker, deleteClips, setClipSpeed, setClipSpeedCurve, sourceTimeUs, trimClip, updateClip } from '../timeline/engine';
import { TRANSITION_KINDS, TransitionKind, validateTransitionOverlap } from '../transitions/engine';
import { Field } from '../ui/primitives';
import { useSafeAreaPadding } from '../ui/safeArea';
import { Slider } from '../ui/Slider';
import { colors } from '../ui/theme';
import { EditorToolId } from './toolbar';

const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4];
const EFFECT_LABELS: Record<string, string> = {
  blur: 'Blur',
  sharpen: 'Tajam',
  glow: 'Glow',
  vignette: 'Vinyet',
  grain: 'Grain',
  glitch: 'Glitch',
  chromatic: 'Aberasi',
  pixelate: 'Piksel',
  beauty: 'Beauty',
};
const TRANSITION_LABELS: Record<string, string> = {
  fade: 'Pudar',
  dissolve: 'Larut',
  'cross-dissolve': 'Pudar Silang',
  wipe: 'Sapuan',
  slide: 'Geser Kiri',
  'slide-right': 'Geser Kanan',
  'slide-up': 'Geser Atas',
  'slide-down': 'Geser Bawah',
  zoom: 'Zoom Masuk',
  'zoom-out': 'Zoom Keluar',
  blur: 'Buram',
  spin: 'Putar',
  flash: 'Kilat Putih',
  'blur-slide': 'Buram Geser',
  glitch: 'Glitch',
  push: 'Dorong',
  curtain: 'Tirai',
  circle: 'Lingkaran',
  diagonal: 'Sapuan Diagonal',
  'film-burn': 'Bakar Film',
  'fade-black': 'Pudar Hitam',
  'gl-cube': 'Cube',
  'gl-doorway': 'Doorway',
  'gl-crosswarp': 'CrossWarp',
  'gl-ripple': 'Ripple',
  'gl-swirl': 'Swirl',
  'gl-bookflip': 'BookFlip',
  'gl-glitchmemories': 'GlitchMemories',
  'gl-pixelize': 'Pixelize',
  'gl-morph': 'Morph',
  'gl-wind': 'Wind',
  'gl-dreamyzoom': 'DreamyZoom',
  'gl-filmburn': 'FilmBurn',
  'gl-crosszoom': 'CrossZoom',
  'gl-polkadotscurtain': 'PolkaDotsCurtain',
  'gl-directionalwipe': 'DirectionalWipe',
  'gl-windowslices': 'WindowSlices',
  'gl-radialwipe': 'RadialWipe',
  'gl-pinwheel': 'Pinwheel',
  'gl-heartwipe': 'HeartWipe',
  'gl-bowtie': 'BowTie',
  'gl-gridflip': 'GridFlip',
  'gl-simplezoom': 'SimpleZoom',
  'gl-bounce': 'Bounce',
  'gl-mosaic': 'Mosaic',
  'gl-kaleidoscope': 'Kaleidoscope',
  'gl-swap': 'Swap',
  'gl-squeeze': 'Squeeze',
  'gl-fade': 'Fade GL',
  'gl-circleopen': 'CircleOpen',
  'gl-clockwipe': 'ClockWipe',
  'gl-waterdrop': 'WaterDrop',
  'gl-defocusblur': 'DefocusBlur',
  'gl-directionalwarp': 'DirectionalWarp',
  'gl-randomsquares': 'RandomSquares',
  'gl-hexagonalize': 'Hexagonalize',
  'gl-windowblinds': 'WindowBlinds',
  'gl-rotatescalefade': 'RotateScaleFade',
  'gl-colordistance': 'ColorDistance',
  'gl-multiplyblend': 'MultiplyBlend',
  'gl-doommelt': 'DoomMelt',
  'gl-flyeye': 'FlyEye',
  'gl-colorphase': 'ColorPhase',
  'gl-fadegrayscale': 'FadeGrayscale',
  'gl-dreamy': 'Dreamy',
};
const GRADE_LABELS: Array<[keyof ReturnType<typeof clampGrade>, string]> = [
  ['brightness', 'Kecerahan'],
  ['contrast', 'Kontras'],
  ['saturation', 'Saturasi'],
  ['exposure', 'Eksposur'],
  ['temperature', 'Suhu'],
  ['highlights', 'Sorotan'],
  ['shadows', 'Bayangan'],
];

export function ToolSheet({
  tool,
  clip,
  onApplied,
}: {
  tool: EditorToolId;
  clip: ClipRecord | null;
  onApplied: () => void;
}) {
  const { session, currentProject, timeline, media, applyTimeline, refreshMedia, refreshCurrentProject, run } = useAppState();
  const safe = useSafeAreaPadding();
  const [text, setText] = useState('Teks baru');
  const [layers, setLayers] = useState<TextLayerRecord[]>([]);
  const [audio, setAudio] = useState<AudioSettingsRecord | null>(null);
  const [recording, setRecording] = useState(false);
  const [speedTab, setSpeedTab] = useState<'normal' | 'kurva'>('normal');
  const [curvePoints, setCurvePoints] = useState<SpeedCurvePoint[]>(normalizeSpeedCurve([]));
  const [selectedPoint, setSelectedPoint] = useState(0);
  const [beatSensitivity, setBeatSensitivity] = useState<BeatSensitivity>('sedang');
  const [trackBox, setTrackBox] = useState({ x: 0.35, y: 0.3, w: 0.3, h: 0.3 });
  const [captionTab, setCaptionTab] = useState<'teks' | 'subtitle' | 'srt'>('teks');
  const [silenceThreshold, setSilenceThreshold] = useState(0.08);
  const [silenceMinUs, setSilenceMinUs] = useState(400_000);
  const studio = clip ? parseStudioJson(clip.studio_json) : null;

  useEffect(() => {
    setCurvePoints(normalizeSpeedCurve(studio?.speedCurve ?? []));
    setSelectedPoint(0);
  }, [clip?.id, clip?.studio_json]);

  useEffect(() => {
    if (tool === 'subtitle') setCaptionTab('subtitle');
    else if (tool === 'text' || tool === 'editText' || tool === 'style' || tool === 'animation') setCaptionTab('teks');
  }, [tool]);

  useEffect(() => {
    if (!session || !currentProject) return;
    void session.studio.listTextLayers(currentProject.id).then(setLayers);
    if (clip) {
      void session.studio.getAudioSettings(currentProject.id, clip.id).then(setAudio).catch(() => setAudio(null));
    }
  }, [session, currentProject?.id, clip?.id, timeline?.playheadUs]);

  if (!session || !currentProject || !timeline) {
    return <Text style={{ color: colors.muted }}>Buka proyek untuk mengedit.</Text>;
  }

  const patchStudio = (patch: Parameters<typeof persistClipStudio>[3]) =>
    run(async () => {
      if (!clip) return;
      const updated = await persistClipStudio(timeline, clip, session.studio, patch);
      await applyTimeline('studio', () => updated);
      onApplied();
    });

  const saveAudio = (patch: Partial<AudioSettingsRecord>) =>
    run(async () => {
      if (!clip || !audio) return;
      const next = { ...audio, ...patch };
      await session.studio.saveAudioSettings(next);
      setAudio(next);
      await session.projects.autosave(currentProject.id);
      onApplied();
    });

  return (
    <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 16 + safe.bottom }}>
      {tool === 'edit' || tool === 'trim' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Edit klip</Text>
          <RowButtons
            items={[
              ['Putar 90°', () => clip && void patchStudio({ rotation: snapRotation((studio?.rotation ?? 0) + 90) })],
              ['Balik H', () => clip && void patchStudio({ flipH: !studio?.flipH })],
              ['Balik V', () => clip && void patchStudio({ flipV: !studio?.flipV })],
              ['Pangkas', () => clip && void patchStudio({ crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } })],
              ['Reset pangkas', () => clip && void patchStudio({ crop: { x: 0, y: 0, w: 1, h: 1 } })],
              ['Putar Balik', () => clip && void patchStudio({ reverse: !studio?.reverse })],
              ['Pisahkan Audio', () => clip && void applyTimeline('detach audio', (state) => detachClipAudio(state, clip)).then(onApplied)],
              ['Stabil Mati', () => clip && void patchStudio({ stabilize: 'off' })],
              ['Stabil Standar', () => clip && void patchStudio({ stabilize: 'standar' })],
              ['Stabil Maksimal', () => clip && void patchStudio({ stabilize: 'maksimal' })],
              ['Bekukan Frame', () => clip && void run(async () => {
                const asset = media.find((item) => item.id === clip.media_asset_id);
                if (!asset) return;
                const next = await freezeFrameAtPlayhead({ timeline, clip, asset, media: session.media, files: session.files, studio: session.studio });
                await applyTimeline('freeze', () => next);
                await refreshMedia();
                onApplied();
              })],
            ]}
          />
          {clip ? (
            <>
              <Text style={label}>Posisi horizontal</Text>
              <Slider value={studio?.posX ?? 0.5} min={0} max={1} onChange={(value) => void patchStudio({ posX: value })} />
              <Text style={label}>Skala</Text>
              <Slider value={studio?.scaleX ?? 1} min={0.4} max={2.5} onChange={(value) => void patchStudio({ scaleX: value, scaleY: value })} />
              <Text style={label}>Putar halus</Text>
              <Slider value={studio?.fineAngle ?? 0} min={-45} max={45} onChange={(value) => void patchStudio({ fineAngle: value })} />
              <RowButtons
                items={[
                  ['Pangkas awal', () => void applyTimeline('trim in', (state) => trimClip(state, clip.id, 'in', state.playheadUs))],
                  ['Pangkas akhir', () => void applyTimeline('trim out', (state) => trimClip(state, clip.id, 'out', state.playheadUs))],
                  ['Hapus riak', () => void applyTimeline('ripple', (state) => deleteClips(state, [clip.id], true))],
                ]}
              />
            </>
          ) : (
            <Text style={hint}>Pilih klip di timeline untuk memangkas, memutar, atau membekukan frame.</Text>
          )}
        </View>
      ) : null}

      {tool === 'speed' && clip ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Kecepatan</Text>
          <RowButtons
            items={[
              ['Normal', () => setSpeedTab('normal')],
              ['Kurva', () => setSpeedTab('kurva')],
            ]}
          />
          {speedTab === 'normal' ? (
            <>
              <RowButtons
                items={SPEEDS.map((speed) => [
                  `${speed}x`,
                  () => void applyTimeline('speed', (state) => setClipSpeed(state, clip.id, speed)),
                ])}
              />
              <Slider
                value={Math.min(4, clip.speed)}
                min={0.25}
                max={4}
                onChange={(value) => void applyTimeline('speed', (state) => setClipSpeed(state, clip.id, Number(value.toFixed(2))))}
              />
              <RowButtons
                items={[
                  [
                    studio?.frameBlend === false ? 'Haluskan Slow-Mo (Frame Blending): Mati' : 'Haluskan Slow-Mo (Frame Blending): Nyala',
                    () => void patchStudio({ frameBlend: studio?.frameBlend === false }),
                  ],
                ]}
              />
            </>
          ) : (
            <>
              <RowButtons
                items={SPEED_CURVE_PRESETS.map((preset) => [
                  preset.name,
                  () =>
                    void run(async () => {
                      const points = normalizeSpeedCurve(preset.points);
                      setCurvePoints(points);
                      await applyTimeline('kurva kecepatan', (state) => setClipSpeedCurve(state, clip.id, points));
                      const updated = (await session.projects.loadTimeline(currentProject.id)).clips.find((item) => item.id === clip.id);
                      if (updated) {
                        await persistClipStudio(timeline, updated, session.studio, { speedCurve: points });
                        await persistClipSpeedCurve({
                          studio: session.studio,
                          projectId: currentProject.id,
                          clipId: clip.id,
                          durationUs: updated.duration_us,
                          points,
                        });
                      }
                      onApplied();
                    }),
                ])}
              />
              <SpeedCurvePlot points={curvePoints} selected={selectedPoint} onSelect={setSelectedPoint} />
              <Text style={label}>Waktu {Math.round((curvePoints[selectedPoint]?.t ?? 0) * 100)}%</Text>
              <Slider
                value={curvePoints[selectedPoint]?.t ?? 0}
                min={0}
                max={1}
                onChange={(value) => {
                  const next = curvePoints.map((point, index) => (index === selectedPoint ? { ...point, t: value } : point));
                  setCurvePoints(normalizeSpeedCurve(next));
                }}
              />
              <Text style={label}>Kecepatan {(curvePoints[selectedPoint]?.speed ?? 1).toFixed(2)}x</Text>
              <Slider
                value={curvePoints[selectedPoint]?.speed ?? 1}
                min={0.25}
                max={4}
                onChange={(value) => {
                  const next = curvePoints.map((point, index) => (index === selectedPoint ? { ...point, speed: value } : point));
                  setCurvePoints(normalizeSpeedCurve(next));
                }}
              />
              <RowButtons
                items={[
                  [
                    studio?.frameBlend === false ? 'Haluskan Slow-Mo (Frame Blending): Mati' : 'Haluskan Slow-Mo (Frame Blending): Nyala',
                    () => clip && void patchStudio({ frameBlend: studio?.frameBlend === false }),
                  ],
                  ['Tambah titik', () => setCurvePoints(normalizeSpeedCurve([...curvePoints, { t: 0.5, speed: 1.5 }]))],
                  ['Terapkan kurva', () => void run(async () => {
                    const points = normalizeSpeedCurve(curvePoints);
                    await applyTimeline('kurva kecepatan', (state) => setClipSpeedCurve(state, clip.id, points));
                    const updated = (await session.projects.loadTimeline(currentProject.id)).clips.find((item) => item.id === clip.id);
                    if (updated) {
                      await persistClipStudio(timeline, updated, session.studio, { speedCurve: points });
                      await persistClipSpeedCurve({
                        studio: session.studio,
                        projectId: currentProject.id,
                        clipId: clip.id,
                        durationUs: updated.duration_us,
                        points,
                      });
                    }
                    onApplied();
                  })],
                ]}
              />
            </>
          )}
        </View>
      ) : null}

      {tool === 'opacity' && clip ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Opasitas</Text>
          <Slider
            value={clip.opacity}
            min={0}
            max={1}
            onChange={(value) => void applyTimeline('opacity', (state) => updateClip(state, clip.id, { opacity: value }))}
          />
        </View>
      ) : null}

      {tool === 'volume' && clip ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Volume</Text>
          <Slider
            value={clip.volume}
            min={0}
            max={2}
            onChange={(value) => void applyTimeline('volume', (state) => updateClip(state, clip.id, { volume: value }))}
          />
          <RowButtons
            items={[
              ['Bisukan audio asli', () => void saveAudio({ muted: audio?.muted ? 0 : 1 })],
            ]}
          />
        </View>
      ) : null}

      {tool === 'audio' || tool === 'fade' || tool === 'sound' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Audio</Text>
          <RowButtons
            items={[
              ['Impor musik', () => void run(async () => {
                await importFromSaf(session.media, 'audio', currentProject.id);
                await refreshMedia();
                const assets = await session.media.list({ projectId: currentProject.id, sort: 'recent' });
                const asset = assets.find((item) => item.kind === 'audio');
                const track = timeline.tracks.find((item) => item.kind === 'audio') ?? timeline.tracks[0];
                if (!asset) return;
                await applyTimeline('add audio', (state) =>
                  addClip(state, {
                    trackId: track.id,
                    name: asset.display_name,
                    mediaAssetId: asset.id,
                    startUs: state.playheadUs,
                    durationUs: asset.duration_us ?? 3_000_000,
                  })
                );
                onApplied();
              })],
              [recording ? 'Stop rekaman' : 'Rekam suara', () => void run(async () => {
                if (!recording) {
                  if (!DanteMediaEngine.hasRecordAudioPermission()) {
                    await DanteMediaEngine.requestRecordAudioAsync();
                  }
                  const path = session.files.join(session.files.root, 'dante-cut', 'voice', `vo-${Date.now()}.m4a`);
                  await session.files.ensureDir(session.files.join(session.files.root, 'dante-cut', 'voice'));
                  await DanteMediaEngine.startVoiceOverAsync(path.replace('file://', ''));
                  setRecording(true);
                  return;
                }
                const result = await DanteMediaEngine.stopVoiceOverAsync();
                setRecording(false);
                if (!result.outputPath) return;
                const asset = await session.media.importAsset({
                  projectId: currentProject.id,
                  kind: 'audio',
                  displayName: 'Rekaman suara',
                  uri: mediaDisplayUri(result.outputPath),
                  probe: { durationUs: Math.max(500_000, result.durationHintMs * 1000), mimeType: 'audio/mp4' },
                });
                await refreshMedia();
                const track = timeline.tracks.find((item) => item.kind === 'audio') ?? timeline.tracks[0];
                await applyTimeline('voice-over', (state) =>
                  addClip(state, {
                    trackId: track.id,
                    name: asset.display_name,
                    mediaAssetId: asset.id,
                    startUs: state.playheadUs,
                    durationUs: asset.duration_us ?? 1_000_000,
                  })
                );
                onApplied();
              })],
            ]}
          />
          {clip && audio ? (
            <>
              <Text style={label}>Fade masuk</Text>
              <Slider value={audio.fade_in_us} min={0} max={2_000_000} onChange={(value) => void saveAudio({ fade_in_us: Math.round(value) })} />
              <Text style={label}>Fade keluar</Text>
              <Slider value={audio.fade_out_us} min={0} max={2_000_000} onChange={(value) => void saveAudio({ fade_out_us: Math.round(value) })} />
              <Text style={label}>Pembersih Bising</Text>
              <Slider
                value={noiseReductionFromJson(audio.noise_json)}
                min={0}
                max={1}
                onChange={(value) => void saveAudio({ noise_json: JSON.stringify({ gateDb: -48, reduction: value }) })}
              />
              <Text style={label}>Ambang hening</Text>
              <Slider value={silenceThreshold} min={0.02} max={0.3} onChange={setSilenceThreshold} />
              <Text style={label}>Durasi hening minimum</Text>
              <Slider value={silenceMinUs} min={200_000} max={1_500_000} onChange={(value) => setSilenceMinUs(Math.round(value))} />
              <RowButtons
                items={[
                  ['EQ vokal', () => void saveAudio({ eq_json: JSON.stringify([2, 1, 0, 1, 2]) })],
                  ['Kompresor', () => void saveAudio({ compressor_json: JSON.stringify({ thresholdDb: -18, ratio: 4, attackMs: 10, releaseMs: 80 }) })],
                  ['Noise gate', () => void saveAudio({ noise_json: JSON.stringify({ gateDb: -42, reduction: noiseReductionFromJson(audio.noise_json) }) })],
                  ['Potong Hening', () => clip && void run(async () => {
                    const asset = media.find((item) => item.id === clip.media_asset_id);
                    if (!asset) throw new Error('Klip tidak punya media.');
                    const peaks = asset.waveform_path
                      ? (await readWaveformCache(session.files, asset.waveform_path))?.peaks ?? []
                      : await extractAndCacheWaveform(session.media, session.files, asset, currentProject.id);
                    const ranges = silenceRangesInsideClip(
                      detectSilenceFromPeaks(peaks, asset.duration_us ?? clip.duration_us, silenceThreshold, silenceMinUs),
                      clip.start_us,
                      clip.duration_us,
                      clip.in_us
                    );
                    if (ranges.length === 0) throw new Error('Tidak ada bagian hening yang cukup panjang.');
                    await applyTimeline('silence', (state) => cutSilenceRanges(state, clip.id, ranges));
                    onApplied();
                  })],
                  ['Ducking', () => void saveAudio({ duck_json: JSON.stringify({ enabled: true, targetDb: -12, attackMs: 80, releaseMs: 240, triggerTrackId: null }) })],
                ]}
              />
            </>
          ) : (
            <Text style={hint}>Pilih klip audio untuk volume, fade, dan efek suara.</Text>
          )}
          <Text style={heading}>Penanda Ketukan</Text>
          <Text style={label}>Sensitivitas</Text>
          <RowButtons
            items={[
              ['Rendah', () => setBeatSensitivity('rendah')],
              ['Sedang', () => setBeatSensitivity('sedang')],
              ['Tinggi', () => setBeatSensitivity('tinggi')],
            ]}
          />
          <RowButtons
            items={[
              ['Otomatis (Lokal)', () => void run(async () => {
                const audioClip =
                  clip && timeline.tracks.find((track) => track.id === clip.track_id)?.kind === 'audio'
                    ? clip
                    : timeline.clips.find((item) => timeline.tracks.find((track) => track.id === item.track_id)?.kind === 'audio');
                if (!audioClip?.media_asset_id) throw new Error('Impor musik dulu untuk menandai ketukan');
                const asset = media.find((item) => item.id === audioClip.media_asset_id);
                if (!asset) throw new Error('File audio tidak ditemukan');
                let peaks: number[] = [];
                if (asset.waveform_path) {
                  peaks = (await readWaveformCache(session.files, asset.waveform_path))?.peaks ?? [];
                }
                if (peaks.length === 0) {
                  peaks = await extractAndCacheWaveform(session.media, session.files, asset, currentProject.id);
                  await refreshMedia();
                }
                const beats = detectBeatPeaks(peaks, audioClip.duration_us, beatSensitivity);
                await applyTimeline('ketukan otomatis', (state) => {
                  let next = state;
                  for (const beat of beats) {
                    next = addMarker(next, audioClip.start_us + beat, BEAT_MARKER_LABEL);
                  }
                  return next;
                });
                onApplied();
              })],
              ['Ketuk Manual', () => void applyTimeline('ketukan manual', (state) => addMarker(state, state.playheadUs, BEAT_MARKER_LABEL))],
            ]}
          />
          <Text style={hint}>
            {timeline.markers.filter((marker) => marker.label === BEAT_MARKER_LABEL).length} ketukan di timeline. Snap {timeline.snapping ? 'aktif' : 'mati'}.
          </Text>
        </View>
      ) : null}

      {tool === 'text' || tool === 'editText' || tool === 'style' || tool === 'animation' || tool === 'subtitle' ? (
        <View style={{ flexDirection: 'row', backgroundColor: colors.panelAlt, borderRadius: 12, padding: 4, gap: 4, marginBottom: 10 }}>
          {([
            ['teks', 'Teks'],
            ['subtitle', 'Subtitle Otomatis'],
            ['srt', 'SRT/VTT'],
          ] as Array<['teks' | 'subtitle' | 'srt', string]>).map(([id, title]) => (
            <Pressable
              key={id}
              onPress={() => setCaptionTab(id)}
              accessibilityLabel={title}
              style={{
                flex: 1,
                borderRadius: 10,
                paddingVertical: 8,
                paddingHorizontal: 4,
                alignItems: 'center',
                backgroundColor: captionTab === id ? colors.accent : 'transparent',
              }}
            >
              <Text numberOfLines={1} style={{ color: captionTab === id ? colors.accentText : colors.text, fontWeight: '800', fontSize: 11 }}>
                {title}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {(tool === 'text' || tool === 'editText' || tool === 'style' || tool === 'animation' || tool === 'subtitle') && captionTab === 'teks' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Teks</Text>
          <Field value={text} onChangeText={setText} placeholder="Tulis teks" />
          <RowButtons
            items={[
              ['Tambah teks', () => void run(async () => {
                const track = timeline.tracks.find((item) => item.kind === 'text') ?? timeline.tracks[0];
                const next = addClip(timeline, {
                  trackId: track.id,
                  name: text,
                  startUs: timeline.playheadUs,
                  durationUs: 3_000_000,
                });
                const created = next.clips.find((item) => item.id === next.selectedClipIds[0]);
                await applyTimeline('add text', () => next);
                await session.studio.upsertTextLayer({
                  project_id: currentProject.id,
                  clip_id: created?.id ?? null,
                  content: text,
                  font_family: 'sans-serif',
                  font_size: 28,
                  color: '#FFFFFF',
                  x: 0.5,
                  y: 0.75,
                  alignment: 'center',
                });
                setLayers(await session.studio.listTextLayers(currentProject.id));
                onApplied();
              })],
              ['Impor font', () => void run(async () => {
                await importFromSaf(session.media, 'font', currentProject.id);
                await refreshMedia();
              })],
            ]}
          />
          {layers.map((layer) => (
            <View key={layer.id} style={{ gap: 8 }}>
              <Text style={label}>{layer.content}</Text>
              <RowButtons
                items={[
                  ['Sans', () => void run(async () => { await session.studio.upsertTextLayer({ ...layer, font_family: 'sans-serif' }); onApplied(); })],
                  ['Serif', () => void run(async () => { await session.studio.upsertTextLayer({ ...layer, font_family: 'serif' }); onApplied(); })],
                  ...BUNDLED_FONTS.map((font) => [
                    font.name,
                    () => void run(async () => {
                      await session.studio.upsertTextLayer({ ...layer, font_family: font.family });
                      onApplied();
                    }),
                  ] as [string, () => void]),
                  ['Putih', () => void run(async () => { await session.studio.upsertTextLayer({ ...layer, color: '#FFFFFF' }); onApplied(); })],
                  ['Toska', () => void run(async () => { await session.studio.upsertTextLayer({ ...layer, color: '#7CDBD5' }); onApplied(); })],
                  ['Garis tepi', () => void run(async () => { await session.studio.upsertTextLayer({ ...layer, stroke_width: layer.stroke_width + 1, stroke_color: '#000000' }); onApplied(); })],
                  ['Bayangan', () => void run(async () => { await session.studio.upsertTextLayer({ ...layer, shadow_json: JSON.stringify({ offsetX: 2, offsetY: 2, blur: 4, color: '#000000' }) }); onApplied(); })],
                  ...TEXT_ANIMATION_PRESETS.map((preset) => [
                    preset.name,
                    () => void run(async () => {
                      await session.studio.upsertTextLayer({ ...layer, animation_in: preset.id, animation_out: 'pudar-halus' });
                      onApplied();
                    }),
                  ] as [string, () => void]),
                ]}
              />
              <Text style={label}>Ukuran</Text>
              <Slider
                value={layer.font_size}
                min={14}
                max={72}
                onChange={(value) => void run(async () => {
                  await session.studio.upsertTextLayer({ ...layer, font_size: Math.round(value) });
                  onApplied();
                })}
              />
            </View>
          ))}
          {tool === 'animation' && clip ? (
            <RowButtons
              items={[
                ['Keyframe posisi', () => void run(async () => {
                  await session.studio.addKeyframe({
                    project_id: currentProject.id,
                    clip_id: clip.id,
                    effect_id: null,
                    property: 'posX',
                    time_us: Math.max(0, timeline.playheadUs - clip.start_us),
                    value_json: JSON.stringify({ value: studio?.posX ?? 0.5 }),
                    interpolation: 'ease-in-out',
                    curve_json: JSON.stringify({ x1: 0.42, y1: 0, x2: 0.58, y2: 1 }),
                  });
                  onApplied();
                })],
                ['Keyframe skala', () => void run(async () => {
                  await session.studio.addKeyframe({
                    project_id: currentProject.id,
                    clip_id: clip.id,
                    effect_id: null,
                    property: 'scaleX',
                    time_us: Math.max(0, timeline.playheadUs - clip.start_us),
                    value_json: JSON.stringify({ value: studio?.scaleX ?? 1 }),
                    interpolation: 'cubic-bezier',
                    curve_json: JSON.stringify({ x1: 0.42, y1: 0, x2: 0.58, y2: 1 }),
                  });
                  onApplied();
                })],
                ['Keyframe opasitas', () => void run(async () => {
                  await session.studio.addKeyframe({
                    project_id: currentProject.id,
                    clip_id: clip.id,
                    effect_id: null,
                    property: 'opacity',
                    time_us: Math.max(0, timeline.playheadUs - clip.start_us),
                    value_json: JSON.stringify({ value: clip.opacity }),
                    interpolation: 'ease-in-out',
                  });
                  onApplied();
                })],
              ]}
            />
          ) : null}
        </View>
      ) : null}

      {(tool === 'text' || tool === 'editText' || tool === 'style' || tool === 'animation' || tool === 'subtitle') && captionTab === 'srt' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>SRT/VTT</Text>
          <RowButtons
            items={[
              ['Tambah subtitle', () => void run(async () => {
                await session.studio.upsertSubtitle({
                  project_id: currentProject.id,
                  sequence_id: timeline.sequenceId,
                  content: text || 'Subtitle',
                  start_us: timeline.playheadUs,
                  end_us: timeline.playheadUs + 2_000_000,
                });
                onApplied();
              })],
              ['Impor SRT/VTT', () => void run(async () => {
                const picked = await DanteMediaEngine.pickDocumentsAsync('text/*', false);
                if (picked.cancelled || !picked.documents[0]) return;
                const raw = await DanteMediaEngine.readDocumentAsync(picked.documents[0].uri);
                const cues = raw.includes('WEBVTT') ? parseVtt(raw) : parseSrt(raw);
                await session.studio.replaceSubtitles(
                  currentProject.id,
                  timeline.sequenceId,
                  cues.map((cue) => ({
                    start_us: cue.startUs,
                    end_us: cue.endUs,
                    content: cue.content,
                    style_json: '{}',
                    karaoke_json: JSON.stringify(cue.karaoke),
                  }))
                );
                onApplied();
              })],
              ['Ekspor SRT', () => void run(async () => {
                const rows = await session.studio.listSubtitles(currentProject.id);
                await DanteMediaEngine.createDocumentAsync(
                  `${currentProject.name}.srt`,
                  'application/x-subrip',
                  serializeSrt(rows.map((row) => ({ startUs: row.start_us, endUs: row.end_us, content: row.content, karaoke: [] })))
                );
              })],
              ['Ekspor VTT', () => void run(async () => {
                const rows = await session.studio.listSubtitles(currentProject.id);
                await DanteMediaEngine.createDocumentAsync(
                  `${currentProject.name}.vtt`,
                  'text/vtt',
                  serializeVtt(rows.map((row) => ({ startUs: row.start_us, endUs: row.end_us, content: row.content, karaoke: [] })))
                );
              })],
            ]}
          />
        </View>
      ) : null}

      {(tool === 'text' || tool === 'editText' || tool === 'style' || tool === 'animation' || tool === 'subtitle') && captionTab === 'subtitle' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Subtitle Otomatis</Text>
          <RowButtons
            items={[
              ['Auto-Potong Segmen Suara', () => void run(async () => {
                const asset = media.find((item) => item.kind === 'video' || item.kind === 'audio');
                if (!asset) throw new Error('Impor video atau audio dulu untuk mendeteksi segmen suara.');
                const raw = await DanteMediaEngine.detectSpeechSegmentsAsync(asset.uri);
                const cues = vadCuesFromNative(raw);
                if (cues.length === 0) throw new Error('Tidak ada segmen suara yang terdeteksi.');
                await session.studio.replaceSubtitles(
                  currentProject.id,
                  timeline.sequenceId,
                  cues.map((cue) => ({
                    start_us: cue.startUs,
                    end_us: cue.endUs,
                    content: cue.content || '',
                    style_json: '{}',
                    karaoke_json: '[]',
                  }))
                );
                onApplied();
              })],
              ['Subtitle Otomatis', () => void run(async () => {
                const asset = media.find((item) => item.kind === 'video' || item.kind === 'audio');
                if (!asset) throw new Error('Impor video atau audio dulu.');
                const raw = await DanteMediaEngine.transcribeOfflineAsync(asset.uri);
                const parsed = JSON.parse(raw) as { cues?: Array<{ startUs: number; endUs: number; content: string }>; message?: string; mode?: string };
                const cues = parsed.cues ?? [];
                if (cues.length === 0) throw new Error(parsed.message ?? 'Tidak ada ucapan yang terdeteksi.');
                await session.studio.replaceSubtitles(
                  currentProject.id,
                  timeline.sequenceId,
                  cues.map((cue) => ({
                    start_us: cue.startUs,
                    end_us: cue.endUs,
                    content: cue.content,
                    style_json: '{}',
                    karaoke_json: '[]',
                  }))
                );
                onApplied();
              })],
              ['Impor Whisper / Vosk', () => void run(async () => {
                const picked = await DanteMediaEngine.pickDocumentsAsync('*/*', false);
                if (picked.cancelled || !picked.documents[0]) return;
                const dest = `${session.files.root}/dante_cache/${currentProject.id}-vosk-model.zip`;
                const copied = await DanteMediaEngine.copyDocumentAsync(picked.documents[0].uri, dest);
                await DanteMediaEngine.importOfflineAsrModelAsync(copied);
                onApplied();
              })],
            ]}
          />
          <Text style={hint}>{ASR_HONESTY.message}</Text>
          <Text style={heading}>Panduan model offline</Text>
          {ASR_HONESTY.guide.map((line) => (
            <Text key={line} style={hint}>
              {line}
            </Text>
          ))}
          <Text style={hint}>Berkas yang dipilih: {ASR_HONESTY.recommendedEnglishZip} ({ASR_HONESTY.recommendedEnglishSize}).</Text>
        </View>
      ) : null}

      {tool === 'effects' && !clip ? (
        <Text style={hint}>Pilih klip di timeline untuk menambahkan efek.</Text>
      ) : null}

      {tool === 'effects' && clip ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Efek</Text>
          <RowButtons
            items={EFFECT_KINDS.filter((kind) => EFFECT_LABELS[kind]).map((kind) => [
              EFFECT_LABELS[kind],
              () => void run(async () => {
                await session.studio.addEffect(currentProject.id, clip.id, kind, EFFECT_DEFAULTS[kind as EffectKind], 0.7);
                await session.projects.autosave(currentProject.id);
                onApplied();
              }),
            ])}
          />
          <Text style={label}>Intensitas efek terakhir</Text>
          <Slider
            value={0.7}
            min={0}
            max={1}
            onChange={(value) => void run(async () => {
              const rows = (await session.studio.listEffects(currentProject.id, clip.id)).filter((row) => row.kind !== 'studio');
              const last = rows[rows.length - 1];
              if (!last) return;
              await session.studio.updateEffect(last.id, { intensity: value });
              onApplied();
            })}
          />
        </View>
      ) : null}

      {tool === 'transition' && clip ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Transisi</Text>
          <RowButtons
            items={TRANSITION_KINDS.filter((kind) => TRANSITION_LABELS[kind]).map((kind) => [
              TRANSITION_LABELS[kind],
              () => void run(async () => {
                const ordered = [...timeline.clips].sort((a, b) => a.start_us - b.start_us);
                const incoming = ordered.find((item) => item.start_us >= clip.start_us + clip.duration_us - 1 && item.id !== clip.id);
                if (!incoming) throw new Error('Tidak ada klip berikutnya untuk transisi');
                const spec = {
                  id: 'pending',
                  kind: kind as TransitionKind,
                  durationUs: 500_000,
                  fromClipId: clip.id,
                  toClipId: incoming.id,
                  cutUs: incoming.start_us,
                  params: { direction: 'left' as const, softness: 0.08 },
                };
                validateTransitionOverlap(spec, clip, incoming);
                await session.studio.addTransition({
                  project_id: currentProject.id,
                  sequence_id: timeline.sequenceId,
                  from_clip_id: clip.id,
                  to_clip_id: incoming.id,
                  kind,
                  duration_us: 500_000,
                  params_json: JSON.stringify(spec.params),
                });
                onApplied();
              }),
            ])}
          />
        </View>
      ) : null}

      {tool === 'color' && !clip ? (
        <Text style={hint}>Pilih klip di timeline untuk mengatur filter dan warna.</Text>
      ) : null}

      {tool === 'color' && clip && studio ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Filter & Warna</Text>
          <RowButtons
            items={COLOR_PRESETS.map((preset) => [
              preset.name,
              () => void patchStudio({ colorGrade: clampGrade({ ...studio.colorGrade, ...preset.grade }) }),
            ])}
          />
          {GRADE_LABELS.map(([key, title]) => (
            <View key={key} style={{ gap: 4 }}>
              <Text style={label}>{title}</Text>
              <Slider
                value={studio.colorGrade[key]}
                min={-1}
                max={1}
                onChange={(value) => void patchStudio({ colorGrade: clampGrade({ ...studio.colorGrade, [key]: value }) })}
              />
            </View>
          ))}
          <Text style={label}>HSL merah</Text>
          <Slider
            value={studio.hsl.red.saturation}
            min={-1}
            max={1}
            onChange={(value) =>
              void patchStudio({ hsl: { ...studio.hsl, red: { ...studio.hsl.red, saturation: value } } })
            }
          />
          <RowButtons
            items={[
              ['Roda lift', () => void patchStudio({ wheels: { ...studio.wheels, lift: { r: studio.wheels.lift.r + 0.04, g: studio.wheels.lift.g + 0.04, b: studio.wheels.lift.b + 0.04 } } })],
              ['Kurva RGB', () => void patchStudio({ curves: { ...studio.curves, master: [{ x: 0, y: 0 }, { x: 0.5, y: 0.58 }, { x: 1, y: 1 }] } })],
              ['Sebelum/sesudah', () => void patchStudio({ beforeAfter: !studio.beforeAfter })],
              ...BUNDLED_LUTS.map((lut) => [
                lut.name,
                () => void run(async () => {
                  const path = await DanteMediaEngine.copyBundledAssetAsync('luts', lut.file);
                  await patchStudio({ lutPath: path, lutIntensity: 1 });
                }),
              ] as [string, () => void]),
              ['Impor LUT', () => void run(async () => {
                await importFromSaf(session.media, 'lut', currentProject.id);
                await refreshMedia();
                const assets = await session.media.list({ projectId: currentProject.id, sort: 'recent' });
                const lut = assets.find((item) => item.kind === 'lut');
                if (!lut) return;
                await patchStudio({ lutPath: lut.uri, lutIntensity: 1 });
              })],
            ]}
          />
          <Text style={label}>Intensitas LUT</Text>
          <Slider value={studio.lutIntensity} min={0} max={1} onChange={(value) => void patchStudio({ lutIntensity: value })} />
          <Pressable
            onPressIn={() => void patchStudio({ beforeAfter: true })}
            onPressOut={() => void patchStudio({ beforeAfter: false })}
            style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10 }}
          >
            <Text style={{ color: colors.text, fontWeight: '700' }}>Bandingkan (tahan untuk sebelum)</Text>
          </Pressable>
          <Text style={hint}>HSL lain: {HSL_HUES.slice(1, 4).join(', ')}</Text>
        </View>
      ) : null}

      {tool === 'overlay' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Overlay</Text>
          <RowButtons
            items={[
              ['Tambah foto', () => void run(async () => {
                await importFromSaf(session.media, 'image', currentProject.id);
                await refreshMedia();
                const assets = await session.media.list({ projectId: currentProject.id, sort: 'recent' });
                const asset = assets.find((item) => item.kind === 'image');
                const track = timeline.tracks.find((item) => item.kind === 'overlay' || item.kind === 'image') ?? timeline.tracks[0];
                if (!asset) return;
                await applyTimeline('overlay', (state) =>
                  addClip(state, {
                    trackId: track.id,
                    name: asset.display_name,
                    mediaAssetId: asset.id,
                    startUs: state.playheadUs,
                    durationUs: 3_000_000,
                  })
                );
                onApplied();
              })],
              ['Gambar-dalam-Gambar (PiP)', () => clip && void patchStudio({ pip: !studio?.pip })],
              ['Normal', () => clip && void patchStudio({ blendMode: 'normal' })],
              ['Screen', () => clip && void patchStudio({ blendMode: 'screen' })],
              ['Overlay', () => clip && void patchStudio({ blendMode: 'overlay' })],
              ['Multiply', () => clip && void patchStudio({ blendMode: 'multiply' })],
              ['Lighten', () => clip && void patchStudio({ blendMode: 'lighten' })],
              ['Darken', () => clip && void patchStudio({ blendMode: 'darken' })],
              ['Soft Light', () => clip && void patchStudio({ blendMode: 'soft-light' })],
              ['Hard Light', () => clip && void patchStudio({ blendMode: 'hard-light' })],
              ['Color Dodge', () => clip && void patchStudio({ blendMode: 'color-dodge' })],
              ['Color Burn', () => clip && void patchStudio({ blendMode: 'color-burn' })],
              ['Linear Dodge (Add)', () => clip && void patchStudio({ blendMode: 'add' })],
              ['Difference', () => clip && void patchStudio({ blendMode: 'difference' })],
              ['Exclusion', () => clip && void patchStudio({ blendMode: 'exclusion' })],
              ['Hue', () => clip && void patchStudio({ blendMode: 'hue' })],
              ['Saturation', () => clip && void patchStudio({ blendMode: 'saturation' })],
              ['Luminosity', () => clip && void patchStudio({ blendMode: 'luminosity' })],
              ['Garis', () => clip && void patchStudio({ mask: { ...(studio?.mask ?? { kind: 'linear', x: 0.1, y: 0.1, w: 0.8, h: 0.8, feather: 0.1, invert: false, rotation: 0 }), kind: 'linear' } })],
              ['Lingkaran', () => clip && void patchStudio({ mask: { ...(studio?.mask ?? { kind: 'circle', x: 0.1, y: 0.1, w: 0.8, h: 0.8, feather: 0.1, invert: false, rotation: 0 }), kind: 'circle' } })],
              ['Persegi', () => clip && void patchStudio({ mask: { ...(studio?.mask ?? { kind: 'rectangle', x: 0.1, y: 0.1, w: 0.8, h: 0.8, feather: 0.1, invert: false, rotation: 0 }), kind: 'rectangle' } })],
              ['Cermin', () => clip && void patchStudio({ mask: { ...(studio?.mask ?? { kind: 'mirror', x: 0.1, y: 0.1, w: 0.8, h: 0.8, feather: 0.1, invert: false, rotation: 0 }), kind: 'mirror' } })],
              ['Balik Mask', () => clip && studio && void patchStudio({ mask: { ...studio.mask, invert: !studio.mask.invert } })],
            ]}
          />
          {clip && studio && studio.mask.kind !== 'none' ? (
            <>
              <Text style={label}>Haluskan Tepi</Text>
              <Slider value={studio.mask.feather} min={0} max={0.4} onChange={(value) => void patchStudio({ mask: { ...studio.mask, feather: value } })} />
              <Text style={label}>Putar Mask</Text>
              <Slider value={studio.mask.rotation} min={-180} max={180} onChange={(value) => void patchStudio({ mask: { ...studio.mask, rotation: value } })} />
              <Text style={label}>Skala Mask</Text>
              <Slider value={studio.mask.w} min={0.1} max={1} onChange={(value) => void patchStudio({ mask: { ...studio.mask, w: value, h: value } })} />
            </>
          ) : null}
          <RowButtons
            items={[
              ['Keyframe Mask', () => clip && studio && void run(async () => {
                const localUs = Math.max(0, timeline.playheadUs - clip.start_us);
                await session.studio.addKeyframe({
                  project_id: currentProject.id,
                  clip_id: clip.id,
                  effect_id: null,
                  property: 'maskX',
                  time_us: localUs,
                  value_json: JSON.stringify({ value: studio.mask.x }),
                  interpolation: 'linear',
                });
                onApplied();
              })],
            ]}
          />
          <Text style={heading}>Stiker & Grafis</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {STICKERS.map((sticker) => (
              <Pressable
                key={sticker.id}
                onPress={() =>
                  void run(async () => {
                    const track = timeline.tracks.find((item) => item.kind === 'overlay') ?? timeline.tracks[0];
                    const next = addClip(timeline, {
                      trackId: track.id,
                      name: sticker.name,
                      startUs: timeline.playheadUs,
                      durationUs: 3_000_000,
                    });
                    const created = next.clips.find((item) => item.id === next.selectedClipIds[0]);
                    if (created) {
                      const patched = session.studio.patchClipStudio(created, { sticker: defaultSticker(sticker.id as StickerId) });
                      const withStudio = {
                        ...next,
                        clips: next.clips.map((item) => (item.id === created.id ? patched : item)),
                      };
                      await session.studio.upsertEffect(currentProject.id, created.id, 'studio', parseStudioJson(patched.studio_json) as unknown as Record<string, unknown>);
                      await applyTimeline('stiker', () => withStudio);
                    }
                    onApplied();
                  })
                }
                style={{
                  width: 92,
                  minHeight: 88,
                  alignItems: 'center',
                  gap: 4,
                  backgroundColor: sticker.id === 'watermark-off' ? '#2A2418' : colors.panelAlt,
                  borderRadius: 12,
                  padding: 8,
                  overflow: 'hidden',
                  borderWidth: sticker.id === 'watermark-off' ? 1 : 0,
                  borderColor: '#F4C27A',
                }}
              >
                <View style={{ width: 76, height: 46, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                  <StickerView id={sticker.id} size={28} compact />
                </View>
                <Text numberOfLines={2} style={{ color: colors.text, fontSize: 11, fontWeight: '700', textAlign: 'center' }}>{sticker.name}</Text>
              </Pressable>
            ))}
          </View>
          {studio?.sticker && clip ? (
            <>
              <Text style={label}>Skala stiker</Text>
              <Slider value={studio.sticker.scale} min={0.4} max={2.5} onChange={(value) => void patchStudio({ sticker: { ...studio.sticker!, scale: value } })} />
              <Text style={label}>Putar stiker</Text>
              <Slider value={studio.sticker.rotation} min={-180} max={180} onChange={(value) => void patchStudio({ sticker: { ...studio.sticker!, rotation: value } })} />
            </>
          ) : (
            <Text style={hint}>Ketuk stiker, lalu geser, ubah skala, atau putar di pratinjau.</Text>
          )}
        </View>
      ) : null}

      {tool === 'cutout' && !clip ? (
        <Text style={hint}>Pilih klip video di timeline untuk memotong latar.</Text>
      ) : null}

      {tool === 'cutout' && clip && studio ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Hapus Latar</Text>
          <RowButtons
            items={[
              ['Hapus Latar', () => void run(async () => {
                const asset = media.find((item) => item.id === clip.media_asset_id);
                if (!asset) return;
                if (asset.kind === 'video') {
                  const maskDir = `${session.files.root}/dante_cache/masks/${clip.id}`;
                  const writtenDir = await DanteMediaEngine.generateSubjectMaskSequenceAsync(
                    asset.uri,
                    maskDir.replace('file://', ''),
                    clip.in_us,
                    Math.max(1, clip.out_us - clip.in_us),
                    maskFpsForQuality(studio.backgroundRemoval.maskQuality)
                  );
                  await patchStudio({
                    backgroundRemoval: {
                      ...studio.backgroundRemoval,
                      enabled: true,
                      mode: studio.backgroundRemoval.mode,
                      maskDir: writtenDir,
                      maskFps: maskFpsForQuality(studio.backgroundRemoval.maskQuality),
                      maskPath: `${writtenDir}/mask_0000.png`,
                    },
                  });
                  return;
                }
                const maskPath = `${session.files.root}/dante_cache/masks/${clip.id}-mask.png`;
                const written = await DanteMediaEngine.generateSubjectMaskAsync(asset.uri, sourceTimeUs(clip, timeline.playheadUs), maskPath.replace('file://', ''));
                await patchStudio({
                  backgroundRemoval: {
                    ...studio.backgroundRemoval,
                    enabled: true,
                    mode: studio.backgroundRemoval.mode,
                    maskPath: written,
                  },
                });
              })],
              ['Latar transparan', () => void patchStudio({ backgroundRemoval: { ...studio.backgroundRemoval, enabled: true, mode: 'transparent' } })],
              ['Warna solid', () => void patchStudio({ backgroundRemoval: { ...studio.backgroundRemoval, enabled: true, mode: 'solid' } })],
              ['Latar buram', () => void patchStudio({ backgroundRemoval: { ...studio.backgroundRemoval, enabled: true, mode: 'blur' } })],
              ['Matikan potong latar', () => void patchStudio({ backgroundRemoval: { ...studio.backgroundRemoval, enabled: false } })],
              ['Standar (15 fps)', () => void patchStudio({ backgroundRemoval: { ...studio.backgroundRemoval, maskQuality: 'standar', maskFps: 15 } })],
              ['Halus (24 fps)', () => void patchStudio({ backgroundRemoval: { ...studio.backgroundRemoval, maskQuality: 'halus', maskFps: 24 } })],
            ]}
          />
          <Text style={label}>Kehalusan tepi potong latar</Text>
          <Slider
            value={studio.backgroundRemoval.feather ?? 0.12}
            min={0.02}
            max={0.45}
            onChange={(value) => void patchStudio({ backgroundRemoval: { ...studio.backgroundRemoval, feather: value } })}
          />
          <Text style={label}>Chroma Key</Text>
          <RowButtons
            items={[
              ['Hijau', () => void patchStudio({ chroma: { ...studio.chroma, enabled: true, color: chromaColorForPreset('hijau') } })],
              ['Biru', () => void patchStudio({ chroma: { ...studio.chroma, enabled: true, color: chromaColorForPreset('biru') } })],
              ['Kustom', () => void patchStudio({ chroma: { ...studio.chroma, enabled: true, color: studio.chroma.color || '#FF00FF' } })],
              ['Magenta', () => void patchStudio({ chroma: { ...studio.chroma, enabled: true, color: '#FF00FF' } })],
              ['Kuning', () => void patchStudio({ chroma: { ...studio.chroma, enabled: true, color: '#FFFF00' } })],
              ['Matikan chroma', () => void patchStudio({ chroma: { ...studio.chroma, enabled: false } })],
            ]}
          />
          <Text style={label}>Toleransi</Text>
          <Slider value={studio.chroma.similarity} min={0} max={1} onChange={(value) => void patchStudio({ chroma: { ...studio.chroma, similarity: value } })} />
          <Text style={label}>Kehalusan Tepi</Text>
          <Slider value={studio.chroma.smoothness} min={0} max={1} onChange={(value) => void patchStudio({ chroma: { ...studio.chroma, smoothness: value } })} />
          <Text style={label}>Kurangi Pantulan Warna</Text>
          <Slider value={studio.chroma.spill} min={0} max={1} onChange={(value) => void patchStudio({ chroma: { ...studio.chroma, spill: value } })} />
          <Text style={label}>Bulu tepi chroma</Text>
          <Slider value={studio.chroma.feather ?? 0} min={0} max={1} onChange={(value) => void patchStudio({ chroma: { ...studio.chroma, feather: value } })} />
          <Text style={label}>Ciutkan / lebarkan tepi</Text>
          <Slider value={(studio.chroma.choke ?? 0) + 1} min={0} max={2} onChange={(value) => void patchStudio({ chroma: { ...studio.chroma, choke: value - 1 } })} />
          <RowButtons
            items={[
              [studio.chroma.showMatte ? 'Matte: nyala' : 'Tampilkan matte', () => void patchStudio({ chroma: { ...studio.chroma, showMatte: !studio.chroma.showMatte } })],
            ]}
          />
        </View>
      ) : null}

      {tool === 'track' && !clip ? (
        <Text style={hint}>Pilih klip video di timeline untuk melacak objek.</Text>
      ) : null}

      {tool === 'track' && clip ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Pelacakan Objek Offline</Text>
          <Text style={hint}>Letakkan kotak target di subjek, lalu lacak. Posisi ditulis sebagai keyframe pada teks, stiker, atau overlay.</Text>
          <Text style={label}>Kotak X</Text>
          <Slider value={trackBox.x} min={0} max={0.9} onChange={(value) => setTrackBox((box) => ({ ...box, x: value }))} />
          <Text style={label}>Kotak Y</Text>
          <Slider value={trackBox.y} min={0} max={0.9} onChange={(value) => setTrackBox((box) => ({ ...box, y: value }))} />
          <Text style={label}>Lebar kotak</Text>
          <Slider value={trackBox.w} min={0.08} max={0.6} onChange={(value) => setTrackBox((box) => ({ ...box, w: value }))} />
          <Text style={label}>Tinggi kotak</Text>
          <Slider value={trackBox.h} min={0.08} max={0.6} onChange={(value) => setTrackBox((box) => ({ ...box, h: value }))} />
          <RowButtons
            items={[
              ['Lacak ke teks', () => void run(async () => {
                const asset = media.find((item) => item.id === clip.media_asset_id);
                if (!asset) throw new Error('Pilih klip video untuk dilacak.');
                const layer = layers.find((item) => item.clip_id) ?? layers[0];
                if (!layer?.clip_id) throw new Error('Tambah teks dulu, lalu lacak objek ke teks itu.');
                const raw = await DanteMediaEngine.trackObjectAsync(asset.uri, clip.in_us, Math.max(1, clip.out_us - clip.in_us), trackBox.x, trackBox.y, trackBox.w, trackBox.h);
                await writeTrackingKeyframes({
                  studio: session.studio,
                  projectId: currentProject.id,
                  clipId: layer.clip_id,
                  samples: parseTrackingSamples(raw),
                  clipStartUs: clip.in_us,
                });
                onApplied();
              })],
              ['Lacak ke stiker', () => void run(async () => {
                const asset = media.find((item) => item.id === clip.media_asset_id);
                if (!asset) throw new Error('Pilih klip video untuk dilacak.');
                const stickerClip = timeline.clips.find((item) => parseStudioJson(item.studio_json).sticker);
                if (!stickerClip) throw new Error('Tambah stiker dulu, lalu lacak objek ke stiker itu.');
                const raw = await DanteMediaEngine.trackObjectAsync(asset.uri, clip.in_us, Math.max(1, clip.out_us - clip.in_us), trackBox.x, trackBox.y, trackBox.w, trackBox.h);
                await writeTrackingKeyframes({
                  studio: session.studio,
                  projectId: currentProject.id,
                  clipId: stickerClip.id,
                  samples: parseTrackingSamples(raw),
                  clipStartUs: clip.in_us,
                });
                onApplied();
              })],
              ['Lacak ke overlay', () => void run(async () => {
                const asset = media.find((item) => item.id === clip.media_asset_id);
                if (!asset) throw new Error('Pilih klip video untuk dilacak.');
                const overlayTrack = timeline.tracks.find((track) => track.kind === 'overlay' || track.kind === 'image');
                const overlayClip = timeline.clips.find((item) => item.track_id === overlayTrack?.id);
                if (!overlayClip) throw new Error('Tambah overlay dulu, lalu lacak objek ke overlay itu.');
                const raw = await DanteMediaEngine.trackObjectAsync(asset.uri, clip.in_us, Math.max(1, clip.out_us - clip.in_us), trackBox.x, trackBox.y, trackBox.w, trackBox.h);
                await writeTrackingKeyframes({
                  studio: session.studio,
                  projectId: currentProject.id,
                  clipId: overlayClip.id,
                  samples: parseTrackingSamples(raw),
                  clipStartUs: clip.in_us,
                });
                onApplied();
              })],
            ]}
          />
        </View>
      ) : null}

      {tool === 'proxy' && clip ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Proxy</Text>
          <RowButtons
            items={[
              ['Buat Proxy', () => void run(async () => {
                const asset = media.find((item) => item.id === clip.media_asset_id);
                if (!asset) return;
                await generateProxyForAsset(session.media, session.files, asset, currentProject.id, 540);
                await refreshMedia();
                onApplied();
              })],
            ]}
          />
          <Text style={hint}>Pratinjau memakai proxy lokal jika tersedia. Ekspor selalu membaca berkas asli resolusi penuh.</Text>
        </View>
      ) : null}

      {tool === 'ratio' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Rasio</Text>
          <RowButtons
            items={[
              ['16:9', () => void run(async () => { await session.projects.updateProjectSettings(currentProject.id, { width: 1920, height: 1080 }); await refreshCurrentProject(); onApplied(); })],
              ['9:16', () => void run(async () => { await session.projects.updateProjectSettings(currentProject.id, { width: 1080, height: 1920 }); await refreshCurrentProject(); onApplied(); })],
              ['1:1', () => void run(async () => { await session.projects.updateProjectSettings(currentProject.id, { width: 1080, height: 1080 }); await refreshCurrentProject(); onApplied(); })],
              ['4:3', () => void run(async () => { await session.projects.updateProjectSettings(currentProject.id, projectSizeForAspect('4:3')); await refreshCurrentProject(); onApplied(); })],
              ['3:4', () => void run(async () => { await session.projects.updateProjectSettings(currentProject.id, projectSizeForAspect('3:4')); await refreshCurrentProject(); onApplied(); })],
              ['4:5', () => void run(async () => { await session.projects.updateProjectSettings(currentProject.id, { width: 1080, height: 1350 }); await refreshCurrentProject(); onApplied(); })],
              ['21:9', () => void run(async () => { await session.projects.updateProjectSettings(currentProject.id, projectSizeForAspect('21:9')); await refreshCurrentProject(); onApplied(); })],
            ]}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}

function RowButtons({ items }: { items: Array<[string, () => void]> }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map(([title, onPress]) => (
        <Pressable
          key={title}
          onPress={onPress}
          style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 }}
        >
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{title}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function SpeedCurvePlot({
  points,
  selected,
  onSelect,
}: {
  points: SpeedCurvePoint[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  const samples = Array.from({ length: 24 }, (_, index) => interpolateSpeedCurve(points, index / 23));
  return (
    <View style={{ height: 92, backgroundColor: colors.panelAlt, borderRadius: 12, padding: 8, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
      {samples.map((speed, index) => (
        <View key={index} style={{ flex: 1, height: `${Math.max(8, ((speed - 0.25) / 3.75) * 100)}%`, backgroundColor: colors.accent, borderRadius: 2 }} />
      ))}
      {points.map((point, index) => (
        <Pressable
          key={`${point.t}-${index}`}
          onPress={() => onSelect(index)}
          style={{
            position: 'absolute',
            left: `${point.t * 100}%`,
            bottom: `${((point.speed - 0.25) / 3.75) * 100}%`,
            width: 14,
            height: 14,
            marginLeft: -7,
            borderRadius: 7,
            backgroundColor: index === selected ? '#FFFFFF' : colors.warning,
          }}
        />
      ))}
    </View>
  );
}

const heading = { color: colors.text, fontWeight: '800' as const, fontSize: 16 };
const label = { color: colors.muted, fontSize: 12 };
const hint = { color: colors.muted, fontSize: 13 };
