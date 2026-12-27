import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { useAppState } from '../app/AppState';
import { formatTimecode, framesToUs } from '../domain/time';
import { TrackKind } from '../domain/types';
import { timeUsFromPointer } from '../editor/pointer';
import { PreviewStage } from '../preview/PreviewStage';
import { playbackEnded } from '../preview/previewSync';
import {
  addClip,
  addMarker,
  addTrack,
  copyClips,
  deleteClips,
  duplicateClips,
  groupSelected,
  insertClip,
  moveClip,
  pasteClips,
  reorderTrack,
  selectClips,
  sequenceDurationUs,
  setMagnetic,
  setPlayhead,
  setSnapping,
  setZoom,
  splitClip,
  trimClip,
  ungroupSelected,
  updateTrack,
} from '../timeline/engine';
import { Button, Card, Field, Row, Subtitle, Title } from '../ui/primitives';
import { useSafeAreaPadding } from '../ui/safeArea';
import { colors } from '../ui/theme';

const TRACK_COLORS: Record<TrackKind, string> = {
  video: colors.clipVideo,
  audio: colors.clipAudio,
  text: colors.clipText,
  image: colors.clipImage,
  overlay: colors.clipOverlay,
};

export function EditorScreen({ focus }: { focus: 'workspace' | 'timeline' }) {
  const {
    timeline,
    media,
    currentProject,
    clipboard,
    canUndo,
    canRedo,
    applyTimeline,
    replaceTimeline,
    undo,
    redo,
    setClipboard,
    run,
    session,
  } = useAppState();
  const [playing, setPlaying] = useState(false);
  const [trackName, setTrackName] = useState('');
  const [markerLabel, setMarkerLabel] = useState('Marker');
  const safe = useSafeAreaPadding();
  const mediaById = useMemo(() => new Map(media.map((asset) => [asset.id, asset])), [media]);
  const selected = timeline?.clips.find((clip) => timeline.selectedClipIds.includes(clip.id)) ?? null;
  const rate = { fpsNum: timeline?.fpsNum ?? 30, fpsDen: timeline?.fpsDen ?? 1 };

  useEffect(() => {
    if (!playing || !timeline) return;
    const timer = setInterval(() => {
      const nextTime = timeline.playheadUs + framesToUs(1, rate);
      if (playbackEnded({ ...timeline, playheadUs: nextTime }) || nextTime >= sequenceDurationUs(timeline)) {
        setPlaying(false);
        void replaceTimeline(setPlayhead(timeline, sequenceDurationUs(timeline)), false);
        return;
      }
      void replaceTimeline(setPlayhead(timeline, nextTime), false);
    }, Math.max(16, Math.round(1000 / (rate.fpsNum / rate.fpsDen))));
    return () => clearInterval(timer);
  }, [playing, timeline, rate, replaceTimeline]);

  if (!currentProject || !timeline) {
    return (
      <View style={{ gap: 12 }}>
        <Title icon={focus === 'timeline' ? 'reorder-three' : 'film'}>
          {focus === 'timeline' ? 'Timeline Editor' : 'Editing Workspace'}
        </Title>
        <Subtitle>Open or create a project before editing.</Subtitle>
      </View>
    );
  }

  const duration = Math.max(sequenceDurationUs(timeline), framesToUs(30, rate));
  const pxPerUs = timeline.zoom / 1_000_000;

  return (
    <ScrollView contentContainerStyle={{ gap: 12, paddingTop: safe.top + 8, paddingBottom: 40 + safe.bottom }}>
      <Title icon={focus === 'timeline' ? 'reorder-three' : 'film'}>
        {focus === 'timeline' ? 'Timeline Editor' : 'Editing Workspace'}
      </Title>
      <Subtitle>
        {currentProject.name} · {formatTimecode(timeline.playheadUs, rate)} · {timeline.tracks.length} tracks
      </Subtitle>

      {focus === 'workspace' ? (
        <Card>
          {session ? (
            <PreviewStage
              timeline={timeline}
              mediaById={mediaById}
              playing={playing}
              studio={session.studio}
              onPlayhead={(timeUs) => void replaceTimeline(setPlayhead(timeline, timeUs), false)}
            />
          ) : null}
          <Row>
            <Button
              label={playing ? 'Pause' : 'Play'}
              icon={playing ? 'pause' : 'play'}
              onPress={() => setPlaying((value) => !value)}
            />
            <Button
              label="Step -1f"
              icon="play-skip-back"
              tone="secondary"
              onPress={() =>
                void replaceTimeline(setPlayhead(timeline, Math.max(0, timeline.playheadUs - framesToUs(1, rate))), false)
              }
            />
            <Button
              label="Step +1f"
              icon="play-skip-forward"
              tone="secondary"
              onPress={() =>
                void replaceTimeline(
                  setPlayhead(timeline, Math.min(sequenceDurationUs(timeline), timeline.playheadUs + framesToUs(1, rate))),
                  false
                )
              }
            />
            <Button
              label="Jump to start"
              icon="play-skip-back"
              tone="secondary"
              onPress={() => void replaceTimeline(setPlayhead(timeline, 0), false)}
            />
            <Button label="Undo" icon="arrow-undo" tone="secondary" disabled={!canUndo} onPress={() => void run(undo)} />
            <Button label="Redo" icon="arrow-redo" tone="secondary" disabled={!canRedo} onPress={() => void run(redo)} />
          </Row>
        </Card>
      ) : (
        <Row>
          <Button
            label={playing ? 'Pause' : 'Play'}
            icon={playing ? 'pause' : 'play'}
            onPress={() => setPlaying((value) => !value)}
          />
          <Button
            label="Step -1f"
            icon="play-skip-back"
            tone="secondary"
            onPress={() =>
              void replaceTimeline(setPlayhead(timeline, Math.max(0, timeline.playheadUs - framesToUs(1, rate))), false)
            }
          />
          <Button
            label="Step +1f"
            icon="play-skip-forward"
            tone="secondary"
            onPress={() =>
              void replaceTimeline(
                setPlayhead(timeline, Math.min(sequenceDurationUs(timeline), timeline.playheadUs + framesToUs(1, rate))),
                false
              )
            }
          />
          <Button label="Undo" icon="arrow-undo" tone="secondary" disabled={!canUndo} onPress={() => void run(undo)} />
          <Button label="Redo" icon="arrow-redo" tone="secondary" disabled={!canRedo} onPress={() => void run(redo)} />
        </Row>
      )}

      <Card>
        <Subtitle>Playhead scrub</Subtitle>
        <ScrollView horizontal>
          <View style={{ width: Math.max(320, duration * pxPerUs), height: 36, justifyContent: 'center' }}>
            <Pressable
              onPress={(event) => {
                const timeUs = timeUsFromPointer(event, pxPerUs);
                if (timeUs == null) return;
                void replaceTimeline(setPlayhead(timeline, timeUs), false);
              }}
              style={{ height: 28, backgroundColor: colors.panelAlt, borderRadius: 8 }}
            >
              <View
                style={{
                  position: 'absolute',
                  left: timeline.playheadUs * pxPerUs,
                  width: 2,
                  height: 28,
                  backgroundColor: colors.accent,
                }}
              />
            </Pressable>
          </View>
        </ScrollView>
        <Row>
          <Button label="Zoom in" icon="expand" tone="secondary" onPress={() => void replaceTimeline(setZoom(timeline, timeline.zoom + 20), false)} />
          <Button label="Zoom out" icon="contract" tone="secondary" onPress={() => void replaceTimeline(setZoom(timeline, timeline.zoom - 20), false)} />
          <Button
            label={timeline.snapping ? 'Snap on' : 'Snap off'}
            icon="scan"
            tone="secondary"
            onPress={() => void replaceTimeline(setSnapping(timeline, !timeline.snapping), false)}
          />
          <Button
            label={timeline.magnetic ? 'Magnetic on' : 'Magnetic off'}
            icon="magnet"
            tone="secondary"
            onPress={() => void applyTimeline('magnetic', (state) => setMagnetic(state, !state.magnetic))}
          />
        </Row>
      </Card>

      <Card>
        <Subtitle>Timeline</Subtitle>
        <ScrollView horizontal>
          <View style={{ minWidth: Math.max(320, duration * pxPerUs) }}>
            {timeline.tracks
              .filter((track) => track.hidden === 0)
              .map((track) => (
                <View key={track.id} style={{ marginBottom: 8 }}>
                  <Text style={{ color: colors.muted, marginBottom: 4 }}>
                    {track.name} {track.locked ? '· locked' : ''} {track.muted ? '· muted' : ''}
                  </Text>
                  <View style={{ height: 44, backgroundColor: colors.panelAlt, borderRadius: 8 }}>
                    {timeline.clips
                      .filter((clip) => clip.track_id === track.id)
                      .map((clip) => (
                        <Pressable
                          key={clip.id}
                          onPress={() =>
                            void replaceTimeline(
                              selectClips(
                                timeline,
                                timeline.selectedClipIds.includes(clip.id)
                                  ? timeline.selectedClipIds.filter((id) => id !== clip.id)
                                  : [...timeline.selectedClipIds, clip.id]
                              ),
                              false
                            )
                          }
                          style={{
                            position: 'absolute',
                            left: clip.start_us * pxPerUs,
                            width: Math.max(24, clip.duration_us * pxPerUs),
                            top: 4,
                            bottom: 4,
                            borderRadius: 6,
                            backgroundColor: TRACK_COLORS[track.kind],
                            opacity: timeline.selectedClipIds.includes(clip.id) ? 1 : 0.75,
                            paddingHorizontal: 6,
                            justifyContent: 'center',
                          }}
                        >
                          <Text numberOfLines={1} style={{ color: '#fff', fontSize: 11 }}>
                            {clip.name}
                          </Text>
                        </Pressable>
                      ))}
                    <View
                      style={{
                        position: 'absolute',
                        left: timeline.playheadUs * pxPerUs,
                        width: 2,
                        top: 0,
                        bottom: 0,
                        backgroundColor: colors.accent,
                      }}
                    />
                  </View>
                </View>
              ))}
          </View>
        </ScrollView>
      </Card>

      <Card>
        <Subtitle>Clip tools</Subtitle>
        <Row>
          <Button
            label="Add selected media"
            disabled={media.length === 0}
            onPress={() =>
              void run(async () => {
                const asset = media[0];
                const track =
                  timeline.tracks.find((item) => item.kind === (asset.kind === 'audio' ? 'audio' : asset.kind === 'image' ? 'image' : 'video')) ??
                  timeline.tracks[0];
                await applyTimeline('add clip', (state) =>
                  addClip(state, {
                    trackId: track.id,
                    name: asset.display_name,
                    mediaAssetId: asset.id,
                    startUs: state.playheadUs,
                    durationUs: asset.duration_us ?? framesToUs(90, rate),
                  })
                );
                await session?.media.markUsed(asset.id);
              })
            }
          />
          <Button
            label="Split"
            icon="cut"
            tone="secondary"
            disabled={!selected}
            onPress={() =>
              selected &&
              void run(() => applyTimeline('split', (state) => splitClip(state, selected.id, state.playheadUs)))
            }
          />
          <Button
            label="Trim in"
            icon="crop"
            tone="secondary"
            disabled={!selected}
            onPress={() =>
              selected &&
              void run(() => applyTimeline('trim in', (state) => trimClip(state, selected.id, 'in', state.playheadUs)))
            }
          />
          <Button
            label="Trim out"
            icon="crop"
            tone="secondary"
            disabled={!selected}
            onPress={() =>
              selected &&
              void run(() => applyTimeline('trim out', (state) => trimClip(state, selected.id, 'out', state.playheadUs)))
            }
          />
          <Button
            label="Move to playhead"
            tone="secondary"
            disabled={!selected}
            onPress={() =>
              selected &&
              void run(() => applyTimeline('move', (state) => moveClip(state, selected.id, state.playheadUs)))
            }
          />
          <Button
            label="Delete"
            icon="trash"
            tone="danger"
            disabled={!selected}
            onPress={() =>
              selected && void run(() => applyTimeline('delete', (state) => deleteClips(state, [selected.id], false)))
            }
          />
          <Button
            label="Ripple delete"
            icon="trash"
            tone="danger"
            disabled={!selected}
            onPress={() =>
              selected && void run(() => applyTimeline('ripple delete', (state) => deleteClips(state, [selected.id], true)))
            }
          />
          <Button
            label="Duplicate"
            icon="duplicate"
            tone="secondary"
            disabled={!selected}
            onPress={() =>
              selected && void run(() => applyTimeline('duplicate', (state) => duplicateClips(state, [selected.id])))
            }
          />
          <Button
            label="Copy"
            icon="copy"
            tone="secondary"
            disabled={!selected}
            onPress={() => selected && setClipboard(copyClips(timeline, timeline.selectedClipIds))}
          />
          <Button
            label="Paste"
            icon="clipboard"
            tone="secondary"
            disabled={!clipboard}
            onPress={() =>
              clipboard && void run(() => applyTimeline('paste', (state) => pasteClips(state, clipboard, state.playheadUs)))
            }
          />
          <Button
            label="Insert at playhead"
            tone="secondary"
            disabled={media.length === 0}
            onPress={() =>
              void run(async () => {
                const asset = media[0];
                const track = timeline.tracks.find((item) => item.kind === 'video') ?? timeline.tracks[0];
                await applyTimeline('insert', (state) =>
                  insertClip(state, {
                    trackId: track.id,
                    name: asset.display_name,
                    mediaAssetId: asset.id,
                    durationUs: asset.duration_us ?? framesToUs(90, rate),
                    atUs: state.playheadUs,
                  })
                );
              })
            }
          />
          <Button
            label="Group"
            icon="albums"
            tone="secondary"
            disabled={timeline.selectedClipIds.length < 2}
            onPress={() => void run(() => applyTimeline('group', groupSelected))}
          />
          <Button
            label="Ungroup"
            tone="secondary"
            disabled={!selected?.group_id}
            onPress={() => void run(() => applyTimeline('ungroup', ungroupSelected))}
          />
        </Row>
        {media.length > 1 ? (
          <ScrollView horizontal>
            <Row>
              {media.map((asset) => (
                <Button
                  key={asset.id}
                  label={asset.display_name}
                  tone="secondary"
                  onPress={() =>
                    void run(async () => {
                      const track =
                        timeline.tracks.find((item) =>
                          asset.kind === 'audio' ? item.kind === 'audio' : asset.kind === 'image' ? item.kind === 'image' : item.kind === 'video'
                        ) ?? timeline.tracks[0];
                      await applyTimeline('add clip', (state) =>
                        addClip(state, {
                          trackId: track.id,
                          name: asset.display_name,
                          mediaAssetId: asset.id,
                          startUs: state.playheadUs,
                          durationUs: asset.duration_us ?? framesToUs(90, rate),
                        })
                      );
                    })
                  }
                />
              ))}
            </Row>
          </ScrollView>
        ) : null}
      </Card>

      <Card>
        <Subtitle>Tracks</Subtitle>
        <Row>
          {(['video', 'audio', 'text', 'image', 'overlay'] as TrackKind[]).map((kind) => (
            <Button
              key={kind}
              label={`Add ${kind}`}
              tone="secondary"
              onPress={() => void run(() => applyTimeline('add track', (state) => addTrack(state, kind)))}
            />
          ))}
        </Row>
        {timeline.tracks.map((track, index) => (
          <View key={track.id} style={{ gap: 8 }}>
            <Text style={{ color: colors.text }}>{track.name}</Text>
            <Row>
              <Button
                label={track.locked ? 'Unlock' : 'Lock'}
                icon={track.locked ? 'lock-open' : 'lock-closed'}
                tone="secondary"
                onPress={() =>
                  void run(() => applyTimeline('lock', (state) => updateTrack(state, track.id, { locked: track.locked ? 0 : 1 })))
                }
              />
              <Button
                label={track.hidden ? 'Show' : 'Hide'}
                icon={track.hidden ? 'eye' : 'eye-off'}
                tone="secondary"
                onPress={() =>
                  void run(() =>
                    applyTimeline('hide', (state) => updateTrack(state, track.id, { hidden: track.hidden ? 0 : 1 }))
                  )
                }
              />
              <Button
                label={track.muted ? 'Unmute' : 'Mute'}
                icon={track.muted ? 'volume-high' : 'volume-mute'}
                tone="secondary"
                onPress={() =>
                  void run(() => applyTimeline('mute', (state) => updateTrack(state, track.id, { muted: track.muted ? 0 : 1 })))
                }
              />
              <Button
                label="Move up"
                icon="chevron-up"
                tone="secondary"
                disabled={index === 0}
                onPress={() => void run(() => applyTimeline('reorder', (state) => reorderTrack(state, track.id, index - 1)))}
              />
              <Button
                label="Move down"
                icon="chevron-down"
                tone="secondary"
                disabled={index === timeline.tracks.length - 1}
                onPress={() => void run(() => applyTimeline('reorder', (state) => reorderTrack(state, track.id, index + 1)))}
              />
            </Row>
          </View>
        ))}
        <Field value={trackName} onChangeText={setTrackName} placeholder="Rename selected track or first track" />
        <Button
          label="Rename first track"
          tone="secondary"
          onPress={() =>
            void run(() =>
              applyTimeline('rename track', (state) =>
                updateTrack(state, state.tracks[0].id, { name: trackName || state.tracks[0].name })
              )
            )
          }
        />
      </Card>

      <Card>
        <Subtitle>Markers</Subtitle>
        <Field value={markerLabel} onChangeText={setMarkerLabel} placeholder="Marker label" />
        <Button
          label="Add marker at playhead"
          icon="pin"
          onPress={() => void run(() => applyTimeline('marker', (state) => addMarker(state, state.playheadUs, markerLabel)))}
        />
        {timeline.markers.map((marker) => (
          <Subtitle key={marker.id}>
            {formatTimecode(marker.timeUs, rate)} · {marker.label}
          </Subtitle>
        ))}
      </Card>
    </ScrollView>
  );
}
