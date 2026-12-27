import { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import * as Font from 'expo-font';

import DanteMediaEngine from '../../modules/dante-media-engine';
import { useAppState } from '../app/AppState';
import { peakAndRms, normalizationGain, waveformPeaks } from '../audio/dsp';
import { readWaveformCache } from '../audio/waveformCache';
import { BlendMode, MaskKind, parseStudioJson, snapRotation, TextAnimation } from '../domain/studio';
import { formatTimecode } from '../domain/time';
import { ClipRecord, MediaAssetRecord, TrackRecord } from '../domain/types';
import { PreviewStage } from '../preview/PreviewStage';
import { useSafeAreaPadding } from '../ui/safeArea';
import {
  extractAndCacheWaveform,
  freezeFrameAtPlayhead,
  generateProxyForAsset,
  persistClipStudio,
  projectStorageRoot,
} from '../studio/studioActions';
import { AudioSettingsRecord, SubtitleRecord, TextLayerRecord } from '../studio/studioService';
import { mediaDisplayUri } from '../ui/mediaUri';
import { parseSrt, parseVtt, serializeSrt, serializeVtt } from '../subtitles/srtVtt';
import { TEXT_TEMPLATES } from '../text/animation';
import { addClip, groupSelected, setClipSpeed, splitClip, trimClip, updateClip } from '../timeline/engine';

import { STUDIO_TAB_ICONS } from '../ui/iconMap';
import { Button, Card, Field, Row, Subtitle, Title } from '../ui/primitives';
import { colors } from '../ui/theme';
import { ColorStudio } from './studio/ColorStudio';
import { EffectsStudio } from './studio/EffectsStudio';
import { MotionStudio } from './studio/MotionStudio';
import { TransitionStudio } from './studio/TransitionStudio';

type StudioTab = 'video' | 'photo' | 'audio' | 'text' | 'subtitle' | 'effects' | 'transition' | 'motion' | 'color';

const BLEND_MODES: BlendMode[] = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'add'];
const MASKS: MaskKind[] = ['none', 'rectangle', 'circle', 'linear'];
const ANIMS: TextAnimation[] = ['none', 'fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right', 'pop', 'typewriter'];
const BUILTIN_FONTS = ['sans-serif', 'serif', 'monospace'];

export function StudioScreen() {
  const { session, currentProject, timeline, media, applyTimeline, replaceTimeline, refreshMedia, run } = useAppState();
  const [tab, setTab] = useState<StudioTab>('video');
  const [status, setStatus] = useState<string | null>(null);
  const mediaById = useMemo(() => new Map(media.map((asset) => [asset.id, asset])), [media]);
  const selected = timeline?.clips.find((clip) => timeline.selectedClipIds.includes(clip.id)) ?? timeline?.clips[0] ?? null;
  const selectedAsset = selected?.media_asset_id ? mediaById.get(selected.media_asset_id) ?? null : null;
  const studioState = parseStudioJson(selected?.studio_json);
  const safe = useSafeAreaPadding();

  if (!session || !currentProject || !timeline) {
    return (
      <View style={{ gap: 12 }}>
        <Title icon="color-wand">Studio</Title>
        <Subtitle>Open a project before using Video, Photo, Audio, Text, Subtitle, Effects, Transition, Motion, or Color Studio.</Subtitle>
      </View>
    );
  }

  const rate = { fpsNum: timeline.fpsNum, fpsDen: timeline.fpsDen };

  const patchStudio = (patch: Parameters<typeof persistClipStudio>[3]) => {
    if (!selected) return;
    void run(async () => {
      const next = await persistClipStudio(timeline, selected, session.studio, patch);
      await applyTimeline('studio', () => next);
    });
  };

  return (
    <ScrollView contentContainerStyle={{ gap: 12, paddingTop: safe.top + 8, paddingBottom: 40 + safe.bottom }}>
      <Title icon="color-wand">Studio</Title>
      <Subtitle>
        {currentProject.name} · {formatTimecode(timeline.playheadUs, rate)} · selected {selected?.name ?? 'none'}
      </Subtitle>
      <Row>
        {(['video', 'photo', 'audio', 'text', 'subtitle', 'effects', 'transition', 'motion', 'color'] as StudioTab[]).map((item) => (
          <Button
            key={item}
            label={item}
            icon={STUDIO_TAB_ICONS[item]}
            tone={tab === item ? 'primary' : 'secondary'}
            onPress={() => setTab(item)}
          />
        ))}
      </Row>
      <PreviewStage
        timeline={timeline}
        mediaById={mediaById}
        playing={false}
        studio={session.studio}
        onPlayhead={() => undefined}
      />
      {status ? <Subtitle>{status}</Subtitle> : null}
      {tab === 'video' ? (
        <VideoStudio
          selected={selected}
          selectedAsset={selectedAsset}
          studioState={studioState}
          media={media}
          onPatch={patchStudio}
          onSpeed={(speed) => selected && void run(() => applyTimeline('speed', (state) => setClipSpeed(state, selected.id, speed)))}
          onOpacity={(opacity) => selected && void run(() => applyTimeline('opacity', (state) => updateClip(state, selected.id, { opacity })))}
          onTrim={(edge) => selected && void run(() => applyTimeline('trim', (state) => trimClip(state, selected.id, edge, state.playheadUs)))}
          onSplit={() => selected && void run(() => applyTimeline('split', (state) => splitClip(state, selected.id, state.playheadUs)))}
          onFreeze={() =>
            selected && selectedAsset
              ? void run(async () => {
                  const next = await freezeFrameAtPlayhead({
                    timeline,
                    clip: selected,
                    asset: selectedAsset,
                    media: session.media,
                    files: session.files,
                    studio: session.studio,
                  });
                  await applyTimeline('freeze', () => next);
                  await refreshMedia();
                  setStatus('Freeze frame saved as a PNG image clip.');
                })
              : undefined
          }
          onExtract={(format) =>
            selectedAsset
              ? void run(async () => {
                  const output = session.files
                    .join(projectStorageRoot(session.files, currentProject.id), 'frames', `extract-${Date.now()}.${format === 'png' ? 'png' : 'jpg'}`)
                    .replace('file://', '');
                  const frame = await DanteMediaEngine.extractFrameAsync(
                    selectedAsset.uri,
                    output,
                    timeline.playheadUs,
                    format
                  );
                  await session.media.importAsset({
                    projectId: currentProject.id,
                    kind: 'image',
                    displayName: `frame.${frame.format === 'png' ? 'png' : 'jpg'}`,
                    uri: mediaDisplayUri(frame.outputPath),
                    probe: { width: frame.width, height: frame.height, mimeType: frame.format === 'png' ? 'image/png' : 'image/jpeg' },
                  });
                  await refreshMedia();
                  setStatus(`Extracted ${frame.width}×${frame.height} ${frame.format} frame.`);
                })
              : undefined
          }
          onReverseHook={() =>
            selectedAsset
              ? void run(async () => {
                  const dir = session.files
                    .join(projectStorageRoot(session.files, currentProject.id), 'reverse', selectedAsset.id)
                    .replace('file://', '');
                  const hook = await DanteMediaEngine.enqueueReverseTranscodeAsync(selectedAsset.uri, dir);
                  patchStudio({ reverse: true });
                  setStatus(`Reverse preview enabled. Native reverse export hook wrote ${hook.frameCount} frames to ${hook.manifestPath}.`);
                })
              : undefined
          }
          onProxy={() =>
            selectedAsset
              ? void run(async () => {
                  const uri = await generateProxyForAsset(session.media, session.files, selectedAsset, currentProject.id);
                  await refreshMedia();
                  setStatus(`Proxy ready at ${uri}`);
                })
              : undefined
          }
          onReplace={(assetId) =>
            selected
              ? void run(() => applyTimeline('replace clip', (state) => updateClip(state, selected.id, { media_asset_id: assetId })))
              : undefined
          }
          onKeyframe={() =>
            selected
              ? void run(async () => {
                  await session.studio.addKeyframe({
                    project_id: currentProject.id,
                    clip_id: selected.id,
                    effect_id: null,
                    property: 'opacity',
                    time_us: timeline.playheadUs,
                    value_json: JSON.stringify(selected.opacity),
                    interpolation: 'linear',
                  });
                  await session.projects.autosave(currentProject.id);
                  setStatus('Opacity keyframe stored at the playhead.');
                })
              : undefined
          }
        />
      ) : null}
      {tab === 'photo' ? (
        <PhotoStudio
          selected={selected}
          studioState={studioState}
          tracks={timeline.tracks}
          onPatch={patchStudio}
          onOpacity={(opacity) => selected && void run(() => applyTimeline('opacity', (state) => updateClip(state, selected.id, { opacity })))}
          onGroup={() => void run(() => applyTimeline('group layers', groupSelected))}
          onReorder={(trackId, direction) =>
            void run(() =>
              applyTimeline('layer order', (state) => {
                const index = state.tracks.findIndex((track) => track.id === trackId);
                const nextIndex = index + direction;
                if (index < 0 || nextIndex < 0 || nextIndex >= state.tracks.length) return state;
                const tracks = [...state.tracks];
                const [moved] = tracks.splice(index, 1);
                tracks.splice(nextIndex, 0, moved);
                return { ...state, tracks: tracks.map((track, sort) => ({ ...track, sort_index: sort })) };
              })
            )
          }
        />
      ) : null}
      {tab === 'audio' ? (
        <AudioStudio
          selected={selected}
          selectedAsset={selectedAsset}
          timelineClips={timeline.clips.filter((clip) => timeline.tracks.find((track) => track.id === clip.track_id)?.kind === 'audio')}
          onReload={() => undefined}
          sessionReady
          onAction={(label, work) => void run(async () => {
            const message = await work();
            if (message) setStatus(message);
          })}
          projectId={currentProject.id}
        />
      ) : null}
      {tab === 'text' ? <TextStudio projectId={currentProject.id} selectedClipId={selected?.id ?? null} /> : null}
      {tab === 'subtitle' ? <SubtitleStudio projectId={currentProject.id} sequenceId={timeline.sequenceId} playheadUs={timeline.playheadUs} /> : null}
      {tab === 'effects' ? <EffectsStudio clip={selected} /> : null}
      {tab === 'transition' ? <TransitionStudio clip={selected} /> : null}
      {tab === 'motion' ? <MotionStudio clip={selected} /> : null}
      {tab === 'color' ? <ColorStudio clip={selected} asset={selectedAsset} /> : null}
    </ScrollView>
  );
}

function VideoStudio(props: {
  selected: ClipRecord | null;
  selectedAsset: MediaAssetRecord | null;
  studioState: ReturnType<typeof parseStudioJson>;
  media: MediaAssetRecord[];
  onPatch: (patch: Parameters<typeof persistClipStudio>[3]) => void;
  onSpeed: (speed: number) => void;
  onOpacity: (opacity: number) => void;
  onTrim: (edge: 'in' | 'out') => void;
  onSplit: () => void;
  onFreeze?: () => void;
  onExtract: (format: 'png' | 'jpeg') => void;
  onReverseHook?: () => void;
  onProxy?: () => void;
  onReplace: (assetId: string) => void;
  onKeyframe: () => void;
}) {
  const clip = props.selected;
  const studio = props.studioState;
  if (!clip) {
    return (
      <Card>
        <Subtitle>Select a clip on the timeline to edit video transforms.</Subtitle>
      </Card>
    );
  }
  return (
    <Card>
      <Subtitle>Video Studio</Subtitle>
      <Row>
        <Button label="Trim in" tone="secondary" onPress={() => props.onTrim('in')} />
        <Button label="Trim out" tone="secondary" onPress={() => props.onTrim('out')} />
        <Button label="Split" tone="secondary" onPress={props.onSplit} />
        <Button label="Rotate 90" tone="secondary" onPress={() => props.onPatch({ rotation: snapRotation(studio.rotation + 90) })} />
        <Button label="Fine +5°" tone="secondary" onPress={() => props.onPatch({ fineAngle: studio.fineAngle + 5 })} />
        <Button label="Flip H" tone="secondary" onPress={() => props.onPatch({ flipH: !studio.flipH })} />
        <Button label="Flip V" tone="secondary" onPress={() => props.onPatch({ flipV: !studio.flipV })} />
      </Row>
      <Row>
        <Button label="Crop inset" tone="secondary" onPress={() => props.onPatch({ crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } })} />
        <Button label="Reset crop" tone="secondary" onPress={() => props.onPatch({ crop: { x: 0, y: 0, w: 1, h: 1 } })} />
        <Button label="Scale 1.25" tone="secondary" onPress={() => props.onPatch({ scaleX: 1.25, scaleY: 1.25 })} />
        <Button label="Scale 0.75" tone="secondary" onPress={() => props.onPatch({ scaleX: 0.75, scaleY: 0.75 })} />
        <Button label="Pos left" tone="secondary" onPress={() => props.onPatch({ posX: Math.max(0, studio.posX - 0.05) })} />
        <Button label="Pos right" tone="secondary" onPress={() => props.onPatch({ posX: Math.min(1, studio.posX + 0.05) })} />
        <Button label="Pos up" tone="secondary" onPress={() => props.onPatch({ posY: Math.max(0, studio.posY - 0.05) })} />
        <Button label="Pos down" tone="secondary" onPress={() => props.onPatch({ posY: Math.min(1, studio.posY + 0.05) })} />
      </Row>
      <Row>
        {[0.25, 0.5, 1, 2, 4, 8].map((speed) => (
          <Button key={speed} label={`${speed}x`} tone="secondary" onPress={() => props.onSpeed(speed)} />
        ))}
        <Button label="Opacity 1" tone="secondary" onPress={() => props.onOpacity(1)} />
        <Button label="Opacity 0.5" tone="secondary" onPress={() => props.onOpacity(0.5)} />
        <Button label="Opacity 0" tone="secondary" onPress={() => props.onOpacity(0)} />
      </Row>
      <Row>
        <Button label={studio.reverse ? 'Reverse on' : 'Reverse off'} tone="secondary" onPress={() => props.onPatch({ reverse: !studio.reverse })} />
        <Button label="Build reverse export hook" tone="secondary" onPress={() => props.onReverseHook?.()} />
        <Button label="Freeze frame" onPress={() => props.onFreeze?.()} />
        <Button label="Extract PNG" tone="secondary" onPress={() => props.onExtract('png')} />
        <Button label="Extract JPEG" tone="secondary" onPress={() => props.onExtract('jpeg')} />
        <Button label="Generate proxy" tone="secondary" onPress={() => props.onProxy?.()} />
        <Button label="Add opacity keyframe" tone="secondary" onPress={props.onKeyframe} />
      </Row>
      <Row>
        <Button
          label={studio.chroma.enabled ? 'Chroma on' : 'Chroma off'}
          tone="secondary"
          onPress={() => props.onPatch({ chroma: { ...studio.chroma, enabled: !studio.chroma.enabled } })}
        />
        <Button label="Key green" tone="secondary" onPress={() => props.onPatch({ chroma: { ...studio.chroma, color: '#00FF00', enabled: true } })} />
        <Button label="Key blue" tone="secondary" onPress={() => props.onPatch({ chroma: { ...studio.chroma, color: '#0000FF', enabled: true } })} />
        <Button label="Similarity +" tone="secondary" onPress={() => props.onPatch({ chroma: { ...studio.chroma, similarity: Math.min(1, studio.chroma.similarity + 0.05) } })} />
        <Button label="Smoothness +" tone="secondary" onPress={() => props.onPatch({ chroma: { ...studio.chroma, smoothness: Math.min(1, studio.chroma.smoothness + 0.05) } })} />
        <Button label="Spill +" tone="secondary" onPress={() => props.onPatch({ chroma: { ...studio.chroma, spill: Math.min(1, studio.chroma.spill + 0.05) } })} />
      </Row>
      <Row>
        {MASKS.map((kind) => (
          <Button key={kind} label={`Mask ${kind}`} tone="secondary" onPress={() => props.onPatch({ mask: { ...studio.mask, kind } })} />
        ))}
        <Button label="Mask invert" tone="secondary" onPress={() => props.onPatch({ mask: { ...studio.mask, invert: !studio.mask.invert } })} />
        <Button label="Feather +" tone="secondary" onPress={() => props.onPatch({ mask: { ...studio.mask, feather: studio.mask.feather + 0.05 } })} />
      </Row>
      <Row>
        {BLEND_MODES.map((mode) => (
          <Button key={mode} label={mode} tone="secondary" onPress={() => props.onPatch({ blendMode: mode })} />
        ))}
        <Button label={studio.pip ? 'Gambar-dalam-Gambar (PiP) aktif' : 'Gambar-dalam-Gambar (PiP)'} tone="secondary" onPress={() => props.onPatch({ pip: !studio.pip })} />
        <Button
          label={studio.adjustmentLayer ? 'Adjustment on' : 'Adjustment layer'}
          tone="secondary"
          onPress={() => props.onPatch({ adjustmentLayer: !studio.adjustmentLayer })}
        />
      </Row>
      <Subtitle>
        Crop {studio.crop.x.toFixed(2)},{studio.crop.y.toFixed(2)} {studio.crop.w.toFixed(2)}×{studio.crop.h.toFixed(2)} · rot{' '}
        {studio.rotation + studio.fineAngle}° · scale {studio.scaleX.toFixed(2)} · opacity {clip.opacity.toFixed(2)} · speed {clip.speed}x
      </Subtitle>
      <ScrollView horizontal>
        <Row>
          {props.media.filter((asset) => asset.kind === 'video' || asset.kind === 'image').map((asset) => (
            <Button key={asset.id} label={`Replace with ${asset.display_name}`} tone="secondary" onPress={() => props.onReplace(asset.id)} />
          ))}
        </Row>
      </ScrollView>
    </Card>
  );
}

function PhotoStudio(props: {
  selected: ClipRecord | null;
  studioState: ReturnType<typeof parseStudioJson>;
  tracks: TrackRecord[];
  onPatch: (patch: Parameters<typeof persistClipStudio>[3]) => void;
  onOpacity: (opacity: number) => void;
  onGroup: () => void;
  onReorder: (trackId: string, direction: number) => void;
}) {
  const studio = props.studioState;
  if (!props.selected) {
    return (
      <Card>
        <Subtitle>Select an image or overlay clip to edit photo layers.</Subtitle>
      </Card>
    );
  }
  return (
    <Card>
      <Subtitle>Photo & Layer Studio</Subtitle>
      <Subtitle>Offline background removal is blocked until a local segmentation model is bundled. No control is shown for it.</Subtitle>
      <Row>
        <Button label="Crop inset" tone="secondary" onPress={() => props.onPatch({ crop: { x: 0.05, y: 0.05, w: 0.9, h: 0.9 } })} />
        <Button label="Rotate 90" tone="secondary" onPress={() => props.onPatch({ rotation: snapRotation(studio.rotation + 90) })} />
        <Button label="Scale up" tone="secondary" onPress={() => props.onPatch({ scaleX: studio.scaleX + 0.1, scaleY: studio.scaleY + 0.1 })} />
        <Button label="Opacity 0.7" tone="secondary" onPress={() => props.onOpacity(0.7)} />
        <Button label="Border +" tone="secondary" onPress={() => props.onPatch({ border: { ...studio.border, width: studio.border.width + 2, color: '#FFFFFF' } })} />
        <Button label="Radius +" tone="secondary" onPress={() => props.onPatch({ border: { ...studio.border, radius: studio.border.radius + 4 } })} />
        <Button
          label="Drop shadow"
          tone="secondary"
          onPress={() => props.onPatch({ shadow: { offsetX: 4, offsetY: 6, blur: 8, color: '#000000', opacity: 0.6 } })}
        />
      </Row>
      <Row>
        {MASKS.map((kind) => (
          <Button key={kind} label={`Mask ${kind}`} tone="secondary" onPress={() => props.onPatch({ mask: { ...studio.mask, kind } })} />
        ))}
        {BLEND_MODES.map((mode) => (
          <Button key={mode} label={mode} tone="secondary" onPress={() => props.onPatch({ blendMode: mode })} />
        ))}
        <Button label="Group selected layers" tone="secondary" onPress={props.onGroup} />
      </Row>
      {props.tracks.filter((track) => track.kind === 'image' || track.kind === 'overlay' || track.kind === 'video').map((track) => (
        <Row key={track.id}>
          <Text style={{ color: colors.text }}>{track.name}</Text>
          <Button label="Layer up" tone="secondary" onPress={() => props.onReorder(track.id, -1)} />
          <Button label="Layer down" tone="secondary" onPress={() => props.onReorder(track.id, 1)} />
        </Row>
      ))}
    </Card>
  );
}

function AudioStudio(props: {
  selected: ClipRecord | null;
  selectedAsset: MediaAssetRecord | null;
  timelineClips: ClipRecord[];
  onReload: () => void;
  sessionReady: boolean;
  onAction: (label: string, work: () => Promise<string | void>) => void;
  projectId: string;
}) {
  const { session, timeline, media, applyTimeline, refreshMedia, currentProject } = useAppState();
  const [settings, setSettings] = useState<AudioSettingsRecord | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    if (!session || !props.selected) {
      setSettings(null);
      return;
    }
    void session.studio.getAudioSettings(props.projectId, props.selected.id).then(setSettings);
  }, [session, props.projectId, props.selected?.id]);

  useEffect(() => {
    if (!session || !props.selectedAsset?.waveform_path) {
      setPeaks([]);
      return;
    }
    void readWaveformCache(session.files, props.selectedAsset.waveform_path).then((cache) => setPeaks(cache?.peaks ?? []));
  }, [session, props.selectedAsset?.waveform_path]);

  if (!session || !timeline || !currentProject) return null;

  const save = (patch: Partial<AudioSettingsRecord>) => {
    if (!settings) return;
    props.onAction('audio', async () => {
      const next = { ...settings, ...patch };
      await session.studio.saveAudioSettings(next);
      await session.projects.autosave(currentProject.id);
      setSettings(next);
      return 'Audio settings saved.';
    });
  };

  return (
    <Card>
      <Subtitle>Audio Studio · 100% offline</Subtitle>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 64, gap: 1 }}>
        {(peaks.length ? peaks : waveformPeaks([], 48)).map((peak, index) => (
          <View key={index} style={{ flex: 1, height: Math.max(2, peak * 64), backgroundColor: colors.clipAudio }} />
        ))}
      </View>
      <Row>
        <Button
          label="Extract waveform"
          disabled={!props.selectedAsset}
          onPress={() =>
            props.selectedAsset &&
            props.onAction('waveform', async () => {
              const nextPeaks = await extractAndCacheWaveform(session.media, session.files, props.selectedAsset!, currentProject.id);
              setPeaks(nextPeaks);
              await refreshMedia();
              return `Cached ${nextPeaks.length} waveform peaks.`;
            })
          }
        />
        <Button
          label={recording ? 'Stop voice-over' : 'Record voice-over'}
          onPress={() =>
            props.onAction('voiceover', async () => {
              if (!recording) {
                await DanteMediaEngine.requestRecordAudioAsync();
                if (!DanteMediaEngine.hasRecordAudioPermission()) {
                  throw new Error('Microphone permission was not granted.');
                }
                const path = session.files
                  .join(projectStorageRoot(session.files, currentProject.id), 'voiceover', `vo-${Date.now()}.m4a`)
                  .replace('file://', '');
                await DanteMediaEngine.startVoiceOverAsync(path);
                setRecording(true);
                return 'Recording voice-over.';
              }
              const stopped = await DanteMediaEngine.stopVoiceOverAsync();
              setRecording(false);
              if (!stopped.outputPath) {
                throw new Error('Voice-over recorder did not return a file.');
              }
              const asset = await session.media.importAsset({
                projectId: currentProject.id,
                kind: 'audio',
                displayName: 'Voice-over.m4a',
                uri: mediaDisplayUri(stopped.outputPath),
                probe: { mimeType: 'audio/mp4' },
              });
              const track = timeline.tracks.find((item) => item.kind === 'audio') ?? timeline.tracks[0];
              await applyTimeline('voice-over clip', (state) =>
                addClip(state, {
                  trackId: track.id,
                  name: 'Voice-over',
                  mediaAssetId: asset.id,
                  startUs: state.playheadUs,
                  durationUs: 3_000_000,
                })
              );
              await refreshMedia();
              return 'Voice-over saved as a media asset and audio clip.';
            })
          }
        />
      </Row>
      {settings ? (
        <>
          <Row>
            <Button label="Gain +3 dB" tone="secondary" onPress={() => save({ gain_db: settings.gain_db + 3 })} />
            <Button label="Gain -3 dB" tone="secondary" onPress={() => save({ gain_db: settings.gain_db - 3 })} />
            <Button label="Volume 1" tone="secondary" onPress={() => props.selected && void applyTimeline('volume', (state) => updateClip(state, props.selected!.id, { volume: 1 }))} />
            <Button label="Volume 0.5" tone="secondary" onPress={() => props.selected && void applyTimeline('volume', (state) => updateClip(state, props.selected!.id, { volume: 0.5 }))} />
            <Button label={settings.muted ? 'Unmute' : 'Mute'} tone="secondary" onPress={() => save({ muted: settings.muted ? 0 : 1 })} />
            <Button label={settings.solo ? 'Unsolo' : 'Solo'} tone="secondary" onPress={() => save({ solo: settings.solo ? 0 : 1 })} />
            <Button label="Pan L" tone="secondary" onPress={() => save({ pan: -1 })} />
            <Button label="Pan C" tone="secondary" onPress={() => save({ pan: 0 })} />
            <Button label="Pan R" tone="secondary" onPress={() => save({ pan: 1 })} />
            <Button label={settings.mono ? 'Stereo' : 'Mono'} tone="secondary" onPress={() => save({ mono: settings.mono ? 0 : 1 })} />
          </Row>
          <Row>
            <Button label="Fade in 0.5s" tone="secondary" onPress={() => save({ fade_in_us: 500_000 })} />
            <Button label="Fade out 0.5s" tone="secondary" onPress={() => save({ fade_out_us: 500_000 })} />
            <Button label="Crossfade 0.4s" tone="secondary" onPress={() => save({ crossfade_us: 400_000 })} />
            <Button label="Trim in" tone="secondary" onPress={() => props.selected && void applyTimeline('audio trim', (state) => trimClip(state, props.selected!.id, 'in', state.playheadUs))} />
            <Button label="Split" tone="secondary" onPress={() => props.selected && void applyTimeline('audio split', (state) => splitClip(state, props.selected!.id, state.playheadUs))} />
            <Button label="Pitch +1" tone="secondary" onPress={() => save({ pitch: settings.pitch + 1 })} />
            <Button label="Pitch -1" tone="secondary" onPress={() => save({ pitch: settings.pitch - 1 })} />
            <Button label="Speed 1.25" tone="secondary" onPress={() => save({ speed: 1.25 })} />
            <Button label="Sync +50ms" tone="secondary" onPress={() => save({ sync_offset_us: settings.sync_offset_us + 50_000 })} />
          </Row>
          <Row>
            {[0, 1, 2, 3, 4].map((band) => (
              <Button
                key={band}
                label={`EQ${band + 1} +3`}
                tone="secondary"
                onPress={() => {
                  const eq = JSON.parse(settings.eq_json ?? '[0,0,0,0,0]') as number[];
                  eq[band] = (eq[band] ?? 0) + 3;
                  save({ eq_json: JSON.stringify(eq) });
                }}
              />
            ))}
            <Button label="Compressor 4:1" tone="secondary" onPress={() => save({ compressor_json: JSON.stringify({ thresholdDb: -18, ratio: 4, attackMs: 10, releaseMs: 80 }) })} />
            <Button label="Limiter -1 dB" tone="secondary" onPress={() => save({ limiter_json: JSON.stringify({ ceilingDb: -1 }) })} />
            <Button label="Noise gate -42" tone="secondary" onPress={() => save({ noise_json: JSON.stringify({ gateDb: -42 }) })} />
          </Row>
          <Row>
            <Button
              label="Normalize from peaks"
              tone="secondary"
              onPress={() =>
                props.onAction('normalize', async () => {
                  const samples = peaks.length ? peaks : [0];
                  const gain = normalizationGain(samples, 0.89);
                  const { peak, rms } = peakAndRms(samples);
                  save({ gain_db: 20 * Math.log10(Math.max(gain, 1e-9)), normalize: 1 });
                  return `Normalized from peak ${peak.toFixed(3)} RMS ${rms.toFixed(3)}.`;
                })
              }
            />
            <Button
              label="Duck under video"
              tone="secondary"
              onPress={() =>
                save({
                  duck_json: JSON.stringify({
                    enabled: true,
                    targetDb: -12,
                    attackMs: 80,
                    releaseMs: 240,
                    triggerTrackId: timeline.tracks.find((track) => track.kind === 'video')?.id ?? null,
                  }),
                })
              }
            />
            <Button
              label="Mark background music"
              tone="secondary"
              onPress={() => props.selected && void applyTimeline('bgm', (state) => updateClip(state, props.selected!.id, { name: `${props.selected!.name} (BGM)` }))}
            />
            <Button
              label="Group audio clips"
              tone="secondary"
              disabled={props.timelineClips.length < 2}
              onPress={() =>
                void applyTimeline('group audio', (state) =>
                  groupSelected({ ...state, selectedClipIds: props.timelineClips.map((clip) => clip.id) })
                )
              }
            />
          </Row>
          <Subtitle>
            Gain {settings.gain_db.toFixed(1)} dB · pan {settings.pan.toFixed(2)} · fade {settings.fade_in_us}/{settings.fade_out_us} · pitch {settings.pitch} · sync {settings.sync_offset_us} µs
          </Subtitle>
        </>
      ) : (
        <Subtitle>Select an audio clip to open mixer controls.</Subtitle>
      )}
      <Subtitle>{media.filter((asset) => asset.kind === 'audio').length} audio assets in the project library.</Subtitle>
    </Card>
  );
}

function TextStudio({ projectId, selectedClipId }: { projectId: string; selectedClipId: string | null }) {
  const { session, media, refreshMedia, run } = useAppState();
  const [layers, setLayers] = useState<TextLayerRecord[]>([]);
  const [content, setContent] = useState('Title');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = layers.find((layer) => layer.id === selectedId) ?? layers[0] ?? null;

  const reload = async () => {
    if (!session) return;
    setLayers(await session.studio.listTextLayers(projectId));
  };

  useEffect(() => {
    void reload();
  }, [session, projectId]);

  if (!session) return null;

  const save = (patch: Partial<TextLayerRecord>) => {
    if (!selected) return;
    void run(async () => {
      await session.studio.upsertTextLayer({ ...selected, ...patch, project_id: projectId, content: patch.content ?? selected.content });
      await session.projects.autosave(projectId);
      await reload();
    });
  };

  return (
    <Card>
      <Subtitle>Text Studio</Subtitle>
      <Field value={content} onChangeText={setContent} placeholder="Text content" />
      <Row>
        <Button
          label="Add text layer"
          onPress={() =>
            void run(async () => {
              const layer = await session.studio.upsertTextLayer({
                project_id: projectId,
                clip_id: selectedClipId,
                content,
              });
              setSelectedId(layer.id);
              await session.projects.autosave(projectId);
              await reload();
            })
          }
        />
        {TEXT_TEMPLATES.map((template) => (
          <Button
            key={template.id}
            label={template.name}
            tone="secondary"
            onPress={() =>
              void run(async () => {
                const layer = await session.studio.upsertTextLayer({
                  project_id: projectId,
                  clip_id: selectedClipId,
                  content: template.name,
                  font_size: template.font_size,
                  font_weight: template.font_weight,
                  color: template.color,
                  animation_in: template.animation_in,
                  template_id: template.id,
                });
                setSelectedId(layer.id);
                await reload();
              })
            }
          />
        ))}
      </Row>
      {layers.map((layer) => (
        <Button key={layer.id} label={layer.content} tone={selected?.id === layer.id ? 'primary' : 'secondary'} onPress={() => setSelectedId(layer.id)} />
      ))}
      {selected ? (
        <>
          <Row>
            {BUILTIN_FONTS.map((font) => (
              <Button key={font} label={font} tone="secondary" onPress={() => save({ font_family: font })} />
            ))}
            <Button
              label="Import TTF/OTF"
              tone="secondary"
              onPress={() =>
                void run(async () => {
                  const picked = await DanteMediaEngine.pickDocumentsAsync('*/*', false);
                  if (picked.cancelled || !picked.documents[0]) return;
                  const document = picked.documents[0];
                  const dest = session.files.join(session.files.root, 'dante-cut', 'fonts', document.displayName ?? 'font.ttf').replace('file://', '');
                  const copied = await DanteMediaEngine.copyDocumentAsync(document.uri, dest);
                  await Font.loadAsync({ [document.displayName ?? 'CustomFont']: mediaDisplayUri(copied) });
                  await session.media.importAsset({
                    projectId,
                    kind: 'font',
                    displayName: document.displayName ?? 'font.ttf',
                    uri: mediaDisplayUri(copied),
                  });
                  save({ font_family: document.displayName ?? 'CustomFont', font_uri: mediaDisplayUri(copied) });
                  await refreshMedia();
                })
              }
            />
          </Row>
          <Row>
            <Button label="Size +" tone="secondary" onPress={() => save({ font_size: selected.font_size + 4 })} />
            <Button label="Weight 700" tone="secondary" onPress={() => save({ font_weight: '700' })} />
            <Button label="White" tone="secondary" onPress={() => save({ color: '#FFFFFF' })} />
            <Button label="Accent" tone="secondary" onPress={() => save({ color: '#7CDBD5' })} />
            <Button label="Stroke" tone="secondary" onPress={() => save({ stroke_width: selected.stroke_width + 1, stroke_color: '#000000' })} />
            <Button label="Shadow" tone="secondary" onPress={() => save({ shadow_json: JSON.stringify({ offsetX: 2, offsetY: 2, blur: 4, color: '#000000' }) })} />
            <Button
              label="Background box"
              tone="secondary"
              onPress={() => save({ background_json: JSON.stringify({ color: '#000000', opacity: 0.55, padding: 8, radius: 6 }) })}
            />
          </Row>
          <Row>
            <Button label="Align left" tone="secondary" onPress={() => save({ alignment: 'left' })} />
            <Button label="Align center" tone="secondary" onPress={() => save({ alignment: 'center' })} />
            <Button label="Align right" tone="secondary" onPress={() => save({ alignment: 'right' })} />
            <Button label="Tracking +" tone="secondary" onPress={() => save({ letter_spacing: selected.letter_spacing + 1 })} />
            <Button label="Leading +" tone="secondary" onPress={() => save({ line_spacing: selected.line_spacing + 0.1 })} />
            <Button label="X +" tone="secondary" onPress={() => save({ x: Math.min(1, selected.x + 0.05) })} />
            <Button label="Y +" tone="secondary" onPress={() => save({ y: Math.min(1, selected.y + 0.05) })} />
            <Button label="Rotate +" tone="secondary" onPress={() => save({ rotation: selected.rotation + 5 })} />
            <Button label="Scale +" tone="secondary" onPress={() => save({ scale: selected.scale + 0.1 })} />
          </Row>
          <Row>
            {ANIMS.map((animation) => (
              <Button key={`in-${animation}`} label={`In ${animation}`} tone="secondary" onPress={() => save({ animation_in: animation })} />
            ))}
          </Row>
          <Row>
            {ANIMS.map((animation) => (
              <Button key={`out-${animation}`} label={`Out ${animation}`} tone="secondary" onPress={() => save({ animation_out: animation })} />
            ))}
            <Button label="Delete layer" tone="danger" onPress={() => void run(async () => {
              await session.studio.deleteTextLayer(selected.id);
              await reload();
            })} />
          </Row>
        </>
      ) : null}
      <Subtitle>{media.filter((asset) => asset.kind === 'font').length} imported fonts.</Subtitle>
    </Card>
  );
}

function SubtitleStudio({ projectId, sequenceId, playheadUs }: { projectId: string; sequenceId: string; playheadUs: number }) {
  const { session, run } = useAppState();
  const [cues, setCues] = useState<SubtitleRecord[]>([]);
  const [content, setContent] = useState('Subtitle');
  const reload = async () => {
    if (!session) return;
    setCues(await session.studio.listSubtitles(projectId));
  };
  useEffect(() => {
    void reload();
  }, [session, projectId]);
  if (!session) return null;
  return (
    <Card>
      <Subtitle>Subtitle Studio</Subtitle>
      <Subtitle>Offline ASR is blocked until a local whisper.cpp model is integrated. No speech-recognition button is shown.</Subtitle>
      <Field value={content} onChangeText={setContent} placeholder="Subtitle text" />
      <Row>
        <Button
          label="Add cue at playhead"
          onPress={() =>
            void run(async () => {
              await session.studio.upsertSubtitle({
                project_id: projectId,
                sequence_id: sequenceId,
                content,
                start_us: playheadUs,
                end_us: playheadUs + 2_000_000,
                karaoke_json: JSON.stringify(
                  content.split(/\s+/).filter(Boolean).map((text, index, words) => ({
                    text,
                    startUs: playheadUs + Math.round((2_000_000 / Math.max(1, words.length)) * index),
                    endUs: playheadUs + Math.round((2_000_000 / Math.max(1, words.length)) * (index + 1)),
                  }))
                ),
              });
              await session.projects.autosave(projectId);
              await reload();
            })
          }
        />
        <Button
          label="Import SRT/VTT"
          tone="secondary"
          onPress={() =>
            void run(async () => {
              const picked = await DanteMediaEngine.pickDocumentsAsync('*/*', false);
              if (picked.cancelled || !picked.documents[0]) return;
              const raw = await DanteMediaEngine.readDocumentAsync(picked.documents[0].uri);
              const parsed = raw.includes('WEBVTT') ? parseVtt(raw) : parseSrt(raw);
              await session.studio.replaceSubtitles(
                projectId,
                sequenceId,
                parsed.map((cue) => ({
                  start_us: cue.startUs,
                  end_us: cue.endUs,
                  content: cue.content,
                  style_json: JSON.stringify({ color: '#FFFFFF', highlight: '#7CDBD5', fontSize: 18 }),
                  karaoke_json: JSON.stringify(cue.karaoke),
                }))
              );
              await session.projects.autosave(projectId);
              await reload();
            })
          }
        />
        <Button
          label="Export SRT"
          tone="secondary"
          onPress={() =>
            void run(async () => {
              const payload = serializeSrt(
                cues.map((cue) => ({
                  startUs: cue.start_us,
                  endUs: cue.end_us,
                  content: cue.content,
                  karaoke: JSON.parse(cue.karaoke_json || '[]'),
                }))
              );
              await DanteMediaEngine.createDocumentAsync('subtitles.srt', 'application/x-subrip', payload);
            })
          }
        />
        <Button
          label="Export VTT"
          tone="secondary"
          onPress={() =>
            void run(async () => {
              const payload = serializeVtt(
                cues.map((cue) => ({
                  startUs: cue.start_us,
                  endUs: cue.end_us,
                  content: cue.content,
                  karaoke: JSON.parse(cue.karaoke_json || '[]'),
                }))
              );
              await DanteMediaEngine.createDocumentAsync('subtitles.vtt', 'text/vtt', payload);
            })
          }
        />
      </Row>
      {cues.map((cue) => (
        <View key={cue.id} style={{ gap: 6 }}>
          <Subtitle>
            {cue.start_us}–{cue.end_us}: {cue.content}
          </Subtitle>
          <Row>
            <Button label="Start -0.2s" tone="secondary" onPress={() => void run(async () => {
              await session.studio.upsertSubtitle({ ...cue, start_us: Math.max(0, cue.start_us - 200_000) });
              await reload();
            })} />
            <Button label="End +0.2s" tone="secondary" onPress={() => void run(async () => {
              await session.studio.upsertSubtitle({ ...cue, end_us: cue.end_us + 200_000 });
              await reload();
            })} />
            <Button label="Highlight style" tone="secondary" onPress={() => void run(async () => {
              await session.studio.upsertSubtitle({
                ...cue,
                style_json: JSON.stringify({ color: '#FFFFFF', highlight: '#FFD180', fontSize: 20 }),
              });
              await reload();
            })} />
            <Button label="Delete" tone="danger" onPress={() => void run(async () => {
              await session.studio.deleteSubtitle(cue.id);
              await reload();
            })} />
          </Row>
        </View>
      ))}
    </Card>
  );
}
