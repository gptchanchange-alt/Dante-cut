import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import DanteMediaEngine from '../../modules/dante-media-engine';
import { useAppState } from '../app/AppState';
import { BEAT_MARKER_LABEL } from '../audio/beatMarkers';
import { detectBeatPeaks } from '../audio/beats';
import { encodeWavPcm16, SFX_LIBRARY, SfxId, synthesizeSfx } from '../audio/sfx';
import { VOICE_FX, VoiceFxId } from '../audio/voiceFx';
import { autoLevelGrade, grayWorldGrade } from '../color/autoAdjust';
import { DEFAULT_COLOR_GRADE } from '../color/grade';
import { parseStudioJson } from '../domain/studio';
import { ClipRecord } from '../domain/types';
import { appendStroke, clearStrokes, DrawingDocument, parseDrawing, serializeDrawing, undoStroke } from '../drawing/strokes';
import { RATIO_PRESETS } from './dockCatalog';
import { importAssetsFromSaf } from '../media/importMedia';
import { persistClipStudio } from '../studio/studioActions';
import { addClip, addMarker, addTrack, deleteClips, duplicateClips, updateClip } from '../timeline/engine';
import { detachClipAudio } from '../timeline/commercialEdits';
import { applyQualityPatch, DEFAULT_QUALITY, QualityToolId } from '../video/qualityTools';
import { colors } from '../ui/theme';

export function StudioActionSheet({
  action,
  clip,
  drawing,
  onDrawing,
  onDrawMode,
  onApplied,
}: {
  action: string;
  clip: ClipRecord | null;
  drawing: DrawingDocument;
  onDrawing: (doc: DrawingDocument) => void;
  onDrawMode: (enabled: boolean) => void;
  onApplied: () => void;
}) {
  const { session, currentProject, timeline, media, applyTimeline, refreshCurrentProject, refreshMedia, run } = useAppState();
  const [brush, setBrush] = useState(8);
  const [color, setColor] = useState('#FFFFFF');
  if (!session || !currentProject || !timeline) return null;

  const patch = (next: Parameters<typeof persistClipStudio>[3]) =>
    run(async () => {
      if (!clip) throw new Error('Pilih klip dulu.');
      const updated = await persistClipStudio(timeline, clip, session.studio, next);
      await applyTimeline('studio', () => updated);
      onApplied();
    });

  const saveDrawing = (doc: DrawingDocument) =>
    run(async () => {
      await session.settings.set(`drawing_${currentProject.id}`, serializeDrawing(doc));
      onDrawing(doc);
      onApplied();
    });

  return (
    <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 16 }}>
      {action === 'draw' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Menggambar</Text>
          <Row
            items={[
              ['Mulai', () => onDrawMode(true)],
              ['Selesai', () => onDrawMode(false)],
              ['Urungkan', () => void saveDrawing(undoStroke(drawing))],
              ['Hapus', () => void saveDrawing(clearStrokes())],
            ]}
          />
          <Text style={label}>Ukuran kuas {brush}</Text>
          <Row items={[['Kecil', () => setBrush(4)], ['Sedang', () => setBrush(8)], ['Besar', () => setBrush(16)]]} />
          <Row items={[['Putih', () => setColor('#FFFFFF')], ['Cyan', () => setColor('#06B6D4')], ['Kuning', () => setColor('#F59E0B')], ['Merah', () => setColor('#EF4444')]]} />
          <Text style={hint}>{drawing.strokes.length} goresan tersimpan. Warna aktif {color}, ukuran {brush}.</Text>
          <Pressable
            onPress={() =>
              void saveDrawing(
                appendStroke(drawing, {
                  id: `dot-${Date.now()}`,
                  color,
                  size: brush,
                  points: [
                    { x: 0.45, y: 0.45 },
                    { x: 0.55, y: 0.55 },
                  ],
                })
              )
            }
          >
            <Text style={{ color: colors.accent, fontWeight: '800' }}>Tambah goresan contoh di tengah</Text>
          </Pressable>
        </View>
      ) : null}

      {action === 'sfx' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Efek suara</Text>
          <Row
            items={SFX_LIBRARY.map((item) => [
              item.label,
              () =>
                void run(async () => {
                  const wav = encodeWavPcm16(synthesizeSfx(item.id as SfxId));
                  const dir = session.files.join(session.files.root, 'dante-cut', 'sfx');
                  await session.files.ensureDir(dir);
                  const path = session.files.join(dir, `${item.id}-${Date.now()}.wav`);
                  if (session.files.writeBytes) await session.files.writeBytes(path, wav);
                  else await session.files.writeText(path, '');
                  const asset = await session.media.importAsset({
                    projectId: currentProject.id,
                    kind: 'audio',
                    displayName: item.label,
                    uri: path.startsWith('file:') ? path : `file://${path}`,
                    probe: { durationUs: 800_000, mimeType: 'audio/wav' },
                  });
                  await refreshMedia();
                  let track = timeline.tracks.find((entry) => entry.kind === 'audio');
                  await applyTimeline('sfx', (state) => {
                    let next = state;
                    if (!track) {
                      next = addTrack(next, 'audio');
                      track = next.tracks.find((entry) => entry.kind === 'audio');
                    }
                    if (!track) return next;
                    return addClip(next, {
                      trackId: track.id,
                      name: item.label,
                      mediaAssetId: asset.id,
                      startUs: next.playheadUs,
                      durationUs: 800_000,
                    });
                  });
                  onApplied();
                }),
            ])}
          />
        </View>
      ) : null}

      {action === 'beats' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Irama</Text>
          <Row
            items={[
              [
                'Deteksi ketukan',
                () =>
                  void run(async () => {
                    const audioClip =
                      clip && timeline.tracks.find((track) => track.id === clip.track_id)?.kind === 'audio'
                        ? clip
                        : timeline.clips.find((item) => timeline.tracks.find((track) => track.id === item.track_id)?.kind === 'audio');
                    if (!audioClip?.media_asset_id) throw new Error('Impor musik dulu untuk menandai ketukan.');
                    const asset = media.find((item) => item.id === audioClip.media_asset_id);
                    if (!asset) throw new Error('File audio tidak ditemukan.');
                    const peaks = (await DanteMediaEngine.extractWaveformAsync(asset.uri, `${session.files.root}/beat-${asset.id}.json`, 240)).peaks;
                    const beats = detectBeatPeaks(peaks, audioClip.duration_us, 'sedang');
                    await applyTimeline('irama', (state) => beats.reduce((next, beat) => addMarker(next, audioClip.start_us + beat, BEAT_MARKER_LABEL), state));
                    onApplied();
                  }),
              ],
              ['Tandai di playhead', () => void applyTimeline('ketukan', (state) => addMarker(state, state.playheadUs, BEAT_MARKER_LABEL)).then(onApplied)],
            ]}
          />
        </View>
      ) : null}

      {action === 'replace' ? (
        <Row
          items={[
            [
              'Ganti media klip',
              () =>
                void run(async () => {
                  if (!clip) throw new Error('Pilih klip dulu.');
                  const assets = await importAssetsFromSaf(session.media, 'visual', currentProject.id);
                  if (!assets[0]) return;
                  await refreshMedia();
                  await applyTimeline('ganti', (state) => updateClip(state, clip.id, { media_asset_id: assets[0].id, name: assets[0].display_name }));
                  onApplied();
                }),
            ],
          ]}
        />
      ) : null}

      {action === 'retouch' ? <Action title="Retouch" onPress={() => void patch({ retouch: 0.45 })} /> : null}
      {action === 'motionBlur' ? <Action title="Gerakan samar" onPress={() => void patch({ motionBlur: 0.4 })} /> : null}
      {action === 'relight' ? <Action title="Tambah cahaya" onPress={() => void patch({ relight: 0.4 })} /> : null}
      {action === 'stabilize' ? <Action title="Stabilkan standar" onPress={() => void patch({ stabilize: 'standar' })} /> : null}
      {action === 'reverse' ? <Action title="Putar mundur" onPress={() => void patch({ reverse: !parseStudioJson(clip?.studio_json).reverse })} /> : null}
      {action === 'mask' ? <Action title="Tutupi persegi" onPress={() => void patch({ mask: { kind: 'rectangle', x: 0.15, y: 0.15, w: 0.7, h: 0.7, feather: 0.08, invert: false, rotation: 0 } })} /> : null}
      {action === 'transform' ? <Action title="Perbesar 110%" onPress={() => void patch({ scaleX: 1.1, scaleY: 1.1 })} /> : null}
      {action === 'reframe' ? <Action title="Pusatkan bingkai" onPress={() => void patch({ posX: 0.5, posY: 0.5, crop: { x: 0.05, y: 0.05, w: 0.9, h: 0.9 } })} /> : null}
      {action === 'blend' ? <Action title="Mode campuran layar" onPress={() => void patch({ blendMode: 'screen' })} /> : null}
      {action === 'overlayMove' ? <Action title="Jadikan overlay" onPress={() => void patch({ pip: true, scaleX: 0.45, scaleY: 0.45, posX: 0.78, posY: 0.22 })} /> : null}

      {action === 'quality' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Kualitas video</Text>
          <Row
            items={([
              ['Otomatis', 'auto'],
              ['Tingkatkan', 'enhance'],
              ['Kurangi noise', 'denoise'],
              ['Aliran optik', 'optical'],
              ['Super resolusi', 'superres'],
              ['Hilangkan kedip', 'deflicker'],
            ] as Array<[string, QualityToolId]>).map(([title, tool]) => [
              title,
              () => {
                const current = clip ? parseStudioJson(clip.studio_json) : null;
                const next = applyQualityPatch(
                  {
                    ...DEFAULT_QUALITY,
                    enhance: current?.qualityEnhance ?? 0,
                    denoise: current?.qualityDenoise ?? 0,
                    superRes: current?.qualitySuperRes ?? false,
                    deflicker: current?.qualityDeflicker ?? 0,
                    opticalFlow: current?.opticalFlow ?? false,
                  },
                  tool
                );
                void patch({
                  qualityEnhance: next.enhance,
                  qualityDenoise: next.denoise,
                  qualitySuperRes: next.superRes,
                  qualityDeflicker: next.deflicker,
                  opticalFlow: next.opticalFlow,
                  frameBlend: next.opticalFlow || current?.frameBlend,
                });
              },
            ])}
          />
        </View>
      ) : null}

      {action === 'adjust' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Sesuaikan</Text>
          <Row
            items={[
              ['Pintar', () => void patch({ colorGrade: autoLevelGrade([0.18, 0.32, 0.5, 0.7, 0.84]) })],
              ['Imbangan putih', () => void patch({ colorGrade: grayWorldGrade(0.55, 0.5, 0.42) })],
              ['Reset', () => void patch({ colorGrade: { ...DEFAULT_COLOR_GRADE } })],
            ]}
          />
        </View>
      ) : null}

      {action === 'voiceFx' || action === 'clarity' || action === 'vocal' || action === 'denoiseAudio' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Efek audio</Text>
          <Row
            items={(Object.keys(VOICE_FX) as VoiceFxId[]).map((id) => [
              VOICE_FX[id].label,
              () =>
                void run(async () => {
                  if (!clip) throw new Error('Pilih klip dulu.');
                  const current = await session.studio.getAudioSettings(currentProject.id, clip.id);
                  const fx = VOICE_FX[id].settings;
                  await session.studio.saveAudioSettings({
                    ...current,
                    pitch: fx.pitch,
                    eq_json: JSON.stringify([fx.bass, fx.mid, fx.treble]),
                    compressor_json: JSON.stringify({ thresholdDb: -18, ratio: 1 + fx.compression * 6, attackMs: 10, releaseMs: 80 }),
                    noise_json: JSON.stringify({ gateDb: -46, reduction: fx.noiseReduction }),
                  });
                  onApplied();
                }),
            ])}
          />
        </View>
      ) : null}

      {action === 'extract' || action === 'unlink' ? (
        <Action
          title={action === 'extract' ? 'Ekstrak audio' : 'Putuskan tautan'}
          onPress={() =>
            void run(async () => {
              if (!clip) throw new Error('Pilih klip dulu.');
              await applyTimeline('pisah audio', (state) => detachClipAudio(state, clip));
              onApplied();
            })
          }
        />
      ) : null}

      {action === 'importAudio' || action === 'record' ? (
        <Action
          title={action === 'record' ? 'Rekam suara' : 'Impor suara'}
          onPress={() =>
            void run(async () => {
              if (action === 'record') {
                const granted = await DanteMediaEngine.requestRecordAudioAsync();
                if (!granted) throw new Error('Izin mikrofon diperlukan.');
                const path = session.files.join(session.files.root, 'dante-cut', `voice-${Date.now()}.m4a`);
                await DanteMediaEngine.startVoiceOverAsync(path);
                await new Promise((resolve) => setTimeout(resolve, 2500));
                const recorded = await DanteMediaEngine.stopVoiceOverAsync();
                if (!recorded.outputPath) throw new Error('Rekaman gagal disimpan.');
                const asset = await session.media.importAsset({
                  projectId: currentProject.id,
                  kind: 'audio',
                  displayName: 'Rekaman',
                  uri: recorded.outputPath,
                  probe: { durationUs: Math.max(500_000, recorded.durationHintMs * 1000), mimeType: 'audio/mp4' },
                });
                await refreshMedia();
                let track = timeline.tracks.find((entry) => entry.kind === 'audio');
                await applyTimeline('rekam', (state) => {
                  let next = state;
                  if (!track) {
                    next = addTrack(next, 'audio');
                    track = next.tracks.find((entry) => entry.kind === 'audio');
                  }
                  if (!track) return next;
                  return addClip(next, { trackId: track.id, name: 'Rekaman', mediaAssetId: asset.id, startUs: next.playheadUs, durationUs: asset.duration_us ?? 2_000_000 });
                });
                onApplied();
                return;
              }
              const assets = await importAssetsFromSaf(session.media, 'audio', currentProject.id);
              await refreshMedia();
              if (!assets[0]) return;
              let track = timeline.tracks.find((entry) => entry.kind === 'audio');
              await applyTimeline('impor audio', (state) => {
                let next = state;
                if (!track) {
                  next = addTrack(next, 'audio');
                  track = next.tracks.find((entry) => entry.kind === 'audio');
                }
                if (!track) return next;
                return addClip(next, {
                  trackId: track.id,
                  name: assets[0].display_name,
                  mediaAssetId: assets[0].id,
                  startUs: next.playheadUs,
                  durationUs: assets[0].duration_us ?? 3_000_000,
                });
              });
              onApplied();
            })
          }
        />
      ) : null}

      {action === 'tts' ? (
        <Action
          title="Ucapkan teks terpilih"
          onPress={() =>
            void run(async () => {
              const layers = await session.studio.listTextLayers(currentProject.id);
              const text = layers[0]?.content || 'Dante Cut';
              if (typeof speechSynthesis !== 'undefined') {
                speechSynthesis.speak(new SpeechSynthesisUtterance(text));
              }
              onApplied();
            })
          }
        />
      ) : null}

      {action === 'addText' || action === 'textTemplate' || action === 'textFx' ? (
        <Action
          title="Tambahkan teks"
          onPress={() =>
            void run(async () => {
              let track = timeline.tracks.find((entry) => entry.kind === 'text');
              let clipId: string | null = null;
              await applyTimeline('teks', (state) => {
                let next = state;
                if (!track) {
                  next = addTrack(next, 'text');
                  track = next.tracks.find((entry) => entry.kind === 'text');
                }
                if (!track) return next;
                next = addClip(next, { trackId: track.id, name: 'Teks', startUs: next.playheadUs, durationUs: 3_000_000 });
                clipId = next.selectedClipIds[0] ?? null;
                return next;
              });
              await session.studio.upsertTextLayer({
                project_id: currentProject.id,
                clip_id: clipId,
                content: action === 'textTemplate' ? 'Judul Dante Cut' : 'Teks baru',
                font_size: 42,
                animation_in: action === 'textFx' ? 'pudar-halus' : 'none',
              });
              onApplied();
            })
          }
        />
      ) : null}

      {action === 'addCaption' || action === 'autoCaption' || action === 'captionTemplate' || action === 'lyrics' || action === 'importCaption' ? (
        <Action
          title="Tambah keterangan"
          onPress={() =>
            void run(async () => {
              await session.studio.upsertSubtitle({
                project_id: currentProject.id,
                sequence_id: timeline.sequenceId,
                content: action === 'lyrics' ? 'Lirik' : 'Keterangan baru',
                start_us: timeline.playheadUs,
                end_us: timeline.playheadUs + 2_000_000,
              });
              onApplied();
            })
          }
        />
      ) : null}

      {action === 'ratio' ? (
        <View style={{ gap: 10 }}>
          <Text style={heading}>Rasio aspek</Text>
          <Row
            items={RATIO_PRESETS.filter((item) => item.width > 0).map((item) => [
              item.label,
              () =>
                void run(async () => {
                  await session.projects.updateProjectSettings(currentProject.id, { width: item.width, height: item.height });
                  await refreshCurrentProject();
                  onApplied();
                }),
            ])}
          />
        </View>
      ) : null}

      {action === 'duplicate' ? (
        <Action title="Duplikat klip" onPress={() => clip && void applyTimeline('duplikat', (state) => duplicateClips(state, [clip.id])).then(onApplied)} />
      ) : null}
      {action === 'delete' ? (
        <Action title="Hapus klip" onPress={() => clip && void applyTimeline('hapus', (state) => deleteClips(state, [clip.id], true)).then(onApplied)} />
      ) : null}
    </ScrollView>
  );
}

function Action({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ backgroundColor: colors.panelAlt, borderRadius: 12, padding: 12 }}>
      <Text style={{ color: colors.text, fontWeight: '800' }}>{title}</Text>
    </Pressable>
  );
}

function Row({ items }: { items: Array<[string, () => void]> }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map(([title, onPress]) => (
        <Pressable key={title} onPress={onPress} style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }}>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{title}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const heading = { color: colors.text, fontWeight: '800' as const, fontSize: 16 };
const label = { color: colors.muted, fontWeight: '700' as const };
const hint = { color: colors.muted, fontSize: 12 };
