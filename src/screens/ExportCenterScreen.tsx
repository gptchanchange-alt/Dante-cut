import { useEffect, useMemo, useState } from 'react';
import { ScrollView } from 'react-native';

import DanteMediaEngine from '../../modules/dante-media-engine';
import { useAppState } from '../app/AppState';
import {
  allowedCodecs,
  allowedContainers,
  allowedFrameRates,
  allowedResolutions,
  capabilitiesFromCodecCatalog,
  DeviceExportCapabilities,
  RESOLUTION_PRESETS,
} from '../export/capabilities';
import { ExportPresetRecord, RenderJobRecord } from '../export/exportService';
import { prepareExportJob, runExportJob } from '../export/pipeline';
import { SOCIAL_PRESETS, dimensionsForAspect, AspectRatioId } from '../export/presets';
import { RESTART_POLICY } from '../export/recovery';
import { estimateExportBytes } from '../export/storage';
import { Button, Card, Field, Row, Subtitle, Title } from '../ui/primitives';
import { useSafeAreaPadding } from '../ui/safeArea';

export function ExportCenterScreen() {
  const { session, currentProject, timeline, media, run } = useAppState();
  const safe = useSafeAreaPadding();
  const [presets, setPresets] = useState<ExportPresetRecord[]>([]);
  const [jobs, setJobs] = useState<RenderJobRecord[]>([]);
  const [capabilities, setCapabilities] = useState<DeviceExportCapabilities | null>(null);
  const [width, setWidth] = useState('1920');
  const [height, setHeight] = useState('1080');
  const [fps, setFps] = useState('30');
  const [videoBitrate, setVideoBitrate] = useState('12000000');
  const [audioBitrate, setAudioBitrate] = useState('192000');
  const [codec, setCodec] = useState<'video/avc' | 'video/hevc'>('video/avc');
  const [container, setContainer] = useState<'mp4' | 'mov'>('mp4');
  const [aspect, setAspect] = useState<AspectRatioId>('16:9');
  const [status, setStatus] = useState('Export has not started');
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  const durationUs = useMemo(
    () => timeline?.clips.reduce((max, clip) => Math.max(max, clip.start_us + clip.duration_us), 0) ?? 0,
    [timeline]
  );

  useEffect(() => {
    if (!session || !currentProject) return;
    void session.exports.listPresets(currentProject.id).then((rows) => {
      setPresets(rows);
      const preset = rows[0];
      if (!preset) return;
      setWidth(String(preset.width));
      setHeight(String(preset.height));
      setFps(String(preset.fps_num));
      setVideoBitrate(String(preset.bitrate ?? 12_000_000));
      setAudioBitrate(String(preset.audio_bitrate ?? 192_000));
      setCodec(preset.video_codec === 'video/hevc' ? 'video/hevc' : 'video/avc');
      setContainer(preset.container === 'mov' ? 'mov' : 'mp4');
      setAspect((preset.aspect as AspectRatioId) ?? '16:9');
    });
    void session.exports.listJobs(currentProject.id).then(setJobs);
    try {
      const native = DanteMediaEngine.getExportCapabilities();
      setCapabilities({
        h264: native.h264,
        h265: native.h265,
        aac: native.aac,
        mov: native.mov,
        maxWidth: native.maxWidth,
        maxHeight: native.maxHeight,
        frameRates: native.frameRates,
        hardwareEncode: native.hardwareEncode,
        cpuFallback: native.cpuFallback,
        hdr10Hevc: native.hdr10Hevc,
        hdr10Hardware: native.hdr10Hardware,
      });
    } catch {
      setCapabilities(capabilitiesFromCodecCatalog(DanteMediaEngine.listCodecs(true)));
    }
  }, [session, currentProject]);

  const applySocial = (id: string) => {
    const preset = SOCIAL_PRESETS.find((item) => item.id === id);
    if (!preset) return;
    setWidth(String(preset.width));
    setHeight(String(preset.height));
    setFps(String(preset.fps));
    setVideoBitrate(String(preset.videoBitrate));
    setAudioBitrate(String(preset.audioBitrate));
    setAspect(preset.aspect);
    setContainer('mp4');
  };

  return (
    <ScrollView contentContainerStyle={{ gap: 12, paddingTop: safe.top + 8, paddingBottom: 32 + safe.bottom }}>
      <Title icon="download">Export Center</Title>
      <Subtitle>
        Native Media3 Transformer writes MP4 using only codecs, resolutions, and frame rates reported by
        MediaCodecList. Retry always restarts from the beginning ({RESTART_POLICY}).
      </Subtitle>
      {!currentProject || !session || !timeline ? <Subtitle>Open a project to export.</Subtitle> : null}
      {capabilities ? (
        <Card>
          <Subtitle>
            Device encoders: H.264 {capabilities.h264 ? 'yes' : 'no'} · H.265 {capabilities.h265 ? 'yes' : 'no'} ·
            max {capabilities.maxWidth}×{capabilities.maxHeight} · fps {capabilities.frameRates.join(', ')}
          </Subtitle>
          <Subtitle>
            MOV {capabilities.mov ? 'supported' : 'unavailable: Media3 muxer writes MP4 only'} · CPU fallback{' '}
            {capabilities.cpuFallback ? 'available' : 'unavailable'}
          </Subtitle>
          <Subtitle>
            Allowed resolutions:{' '}
            {allowedResolutions(capabilities)
              .map((item) => item.id)
              .join(', ') || 'none'}
          </Subtitle>
        </Card>
      ) : null}
      {currentProject && session && timeline ? (
        <>
          <Card>
            <Subtitle>Social presets</Subtitle>
            <Row>
              {SOCIAL_PRESETS.map((preset) => (
                <Button key={preset.id} label={preset.name} tone="secondary" onPress={() => applySocial(preset.id)} />
              ))}
            </Row>
            <Subtitle>Aspect ratio</Subtitle>
            <Row>
              {(['16:9', '9:16', '1:1', '4:5', 'custom'] as AspectRatioId[]).map((item) => (
                <Button
                  key={item}
                  label={item}
                  tone="secondary"
                  onPress={() => {
                    setAspect(item);
                    if (item !== 'custom') {
                      const size = dimensionsForAspect(item, Math.max(Number(width) || 1920, Number(height) || 1080));
                      setWidth(String(size.width));
                      setHeight(String(size.height));
                    }
                  }}
                />
              ))}
            </Row>
            <Row>
              <Field value={width} onChangeText={setWidth} keyboardType="numeric" placeholder="Width" style={{ flex: 1 }} />
              <Field value={height} onChangeText={setHeight} keyboardType="numeric" placeholder="Height" style={{ flex: 1 }} />
              <Field value={fps} onChangeText={setFps} keyboardType="numeric" placeholder="FPS" style={{ flex: 1 }} />
            </Row>
            <Field value={videoBitrate} onChangeText={setVideoBitrate} keyboardType="numeric" placeholder="Video bitrate" />
            <Field value={audioBitrate} onChangeText={setAudioBitrate} keyboardType="numeric" placeholder="Audio bitrate" />
            <Row>
              {(capabilities ? allowedCodecs(capabilities) : (['video/avc'] as const)).map((item) => (
                <Button key={item} label={item === 'video/hevc' ? 'H.265' : 'H.264'} tone="secondary" onPress={() => setCodec(item)} />
              ))}
              {(capabilities ? allowedContainers(capabilities) : (['mp4'] as const)).map((item) => (
                <Button key={item} label={item.toUpperCase()} tone="secondary" onPress={() => setContainer(item)} />
              ))}
              {(capabilities ? allowedFrameRates(capabilities) : [30]).map((item) => (
                <Button key={item} label={`${item} fps`} tone="secondary" onPress={() => setFps(String(item))} />
              ))}
            </Row>
            <Row>
              {(capabilities ? allowedResolutions(capabilities) : RESOLUTION_PRESETS.slice(0, 3)).map((item) => (
                <Button
                  key={item.id}
                  label={item.id}
                  tone="secondary"
                  onPress={() => {
                    const size = dimensionsForAspect(aspect === 'custom' ? '16:9' : aspect, Math.max(item.width, item.height));
                    if (aspect === '16:9') {
                      setWidth(String(item.width));
                      setHeight(String(item.height));
                    } else {
                      setWidth(String(size.width));
                      setHeight(String(size.height));
                    }
                  }}
                />
              ))}
            </Row>
            <Subtitle>
              Estimated size {estimateExportBytes(Math.max(durationUs, 1), Number(videoBitrate) || 0, Number(audioBitrate) || 0)}{' '}
              bytes
            </Subtitle>
            <Button
              label="Save custom preset"
              tone="secondary"
              onPress={() =>
                void run(async () => {
                  await session.exports.createPreset(currentProject.id, {
                    name: `Custom ${width}x${height}`,
                    width: Number(width) || 1920,
                    height: Number(height) || 1080,
                    fps_num: Number(fps) || 30,
                    fps_den: 1,
                    video_codec: codec,
                    audio_codec: 'audio/mp4a-latm',
                    bitrate: Number(videoBitrate) || 12_000_000,
                    container,
                    audio_bitrate: Number(audioBitrate) || 192_000,
                    aspect,
                    social_preset: null,
                  });
                  setPresets(await session.exports.listPresets(currentProject.id));
                })
              }
            />
            <Button
              label="Start export"
              icon="download"
              onPress={() =>
                void run(async () => {
                  if (!capabilities) throw new Error('Device export capabilities are not available');
                  const storage = DanteMediaEngine.getStorageSnapshot(session.files.root);
                  const outputPath = session.files.join(
                    session.files.root,
                    'dante-cut',
                    'exports',
                    `${currentProject.id}-${Date.now()}.${container}`
                  );
                  await session.files.ensureDir(session.files.join(session.files.root, 'dante-cut', 'exports'));
                  const selection = {
                    width: Number(width) || 1920,
                    height: Number(height) || 1080,
                    fps: Number(fps) || 30,
                    videoCodec: codec,
                    container,
                    videoBitrate: Number(videoBitrate) || 12_000_000,
                    audioBitrate: Number(audioBitrate) || 192_000,
                  };
                  const prepared = await prepareExportJob({
                    exports: session.exports,
                    projectId: currentProject.id,
                    presetId: presets[0]?.id ?? null,
                    timeline,
                    media,
                    effects: await session.studio.listEffects(currentProject.id),
                    audioSettings: await session.studio.listAudioSettings(currentProject.id),
                    textLayers: await session.studio.listTextLayers(currentProject.id),
                    subtitles: await session.studio.listSubtitles(currentProject.id),
                    keyframes: await session.studio.listProjectKeyframes(currentProject.id),
                    transitions: await session.studio.listTransitions(currentProject.id),
                    selection,
                    capabilities,
                    availableBytes: storage.availableBytes,
                    outputPath,
                    native: {
                      start: (requestJson) => DanteMediaEngine.startExportAsync(requestJson),
                      poll: () => DanteMediaEngine.pollExportAsync(),
                      cancel: () => DanteMediaEngine.cancelExportAsync(),
                      recover: (requestJson: string) => DanteMediaEngine.recoverExportSegmentsAsync(requestJson),
                    },
                  });
                  setActiveJobId(prepared.job.id);
                  setStatus(`Queued ${prepared.job.id}. Transformer restart policy: ${RESTART_POLICY}`);
                  const finished = await runExportJob(
                    {
                      exports: session.exports,
                      projectId: currentProject.id,
                      presetId: presets[0]?.id ?? null,
                      timeline,
                      media,
                      effects: await session.studio.listEffects(currentProject.id),
                      audioSettings: await session.studio.listAudioSettings(currentProject.id),
                      textLayers: await session.studio.listTextLayers(currentProject.id),
                      subtitles: await session.studio.listSubtitles(currentProject.id),
                      keyframes: await session.studio.listProjectKeyframes(currentProject.id),
                      transitions: await session.studio.listTransitions(currentProject.id),
                      selection,
                      capabilities,
                      availableBytes: storage.availableBytes,
                      outputPath,
                      native: {
                        start: (requestJson) => DanteMediaEngine.startExportAsync(requestJson),
                        poll: () => DanteMediaEngine.pollExportAsync(),
                        cancel: () => DanteMediaEngine.cancelExportAsync(),
                      recover: (requestJson: string) => DanteMediaEngine.recoverExportSegmentsAsync(requestJson),
                      },
                    },
                    prepared.job.id,
                    prepared.request
                  );
                  setJobs(await session.exports.listJobs(currentProject.id));
                  setStatus(`${finished.status} · ${finished.output_uri ?? outputPath}`);
                })
              }
            />
            <Button
              label="Cancel export"
              icon="close-circle"
              tone="danger"
              disabled={!activeJobId}
              onPress={() =>
                void run(async () => {
                  await DanteMediaEngine.cancelExportAsync();
                  if (activeJobId) await session.exports.cancelJob(activeJobId);
                  setJobs(await session.exports.listJobs(currentProject.id));
                  setStatus('Export cancelled. Temporary output was removed.');
                })
              }
            />
            <Subtitle>{status}</Subtitle>
          </Card>
          <Card>
            <Subtitle>Saved presets</Subtitle>
            {presets.map((preset) => (
              <Subtitle key={preset.id}>
                {preset.name} · {preset.width}×{preset.height} · {preset.video_codec} · {preset.container}
              </Subtitle>
            ))}
          </Card>
          <Card>
            <Subtitle>Export queue and history</Subtitle>
            {jobs.map((job) => (
              <Subtitle key={job.id}>
                {job.status} · {(job.progress * 100).toFixed(0)}% · {job.output_uri ?? 'no output'}
                {job.error_message ? ` · ${job.error_message}` : ''}
              </Subtitle>
            ))}
          </Card>
        </>
      ) : null}
    </ScrollView>
  );
}
