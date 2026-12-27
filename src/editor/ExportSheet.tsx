import { useEffect, useMemo, useState } from 'react';
import { PermissionsAndroid, Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';

import DanteMediaEngine from '../../modules/dante-media-engine';
import { useAppState } from '../app/AppState';
import { capabilitiesFromCodecCatalog, DeviceExportCapabilities } from '../export/capabilities';
import {
  BITRATE_STEPS_MBPS,
  DEFAULT_EXPORT_SETTINGS,
  dimensionsForResolution,
  FPS_STEPS,
  gifFpsFromSlider,
  recommendedBitrateMbps,
  RESOLUTION_HELPERS,
  RESOLUTION_STEPS,
  snapBitrateStep,
} from '../export/exportSettings';
import { estimateGifHeuristicBytes, estimateVideoBytes, formatEstimateSize } from '../export/estimate';
import { galleryDisplayName } from '../export/gallery';
import { prepareExportJob, runExportJob, timelineDurationUs } from '../export/pipeline';
import { lowStorageWarning } from '../export/edgeCases';
import { consumerExportError, formatFileSize } from '../ui/format';
import { useSafeAreaPadding } from '../ui/safeArea';
import { StepSlider } from '../ui/StepSlider';
import { colors } from '../ui/theme';

export function ExportSheet({ onClose }: { onClose: () => void }) {
  const { session, currentProject, timeline, media } = useAppState();
  const safe = useSafeAreaPadding();
  const [capabilities, setCapabilities] = useState<DeviceExportCapabilities | null>(null);
  const [settings, setSettings] = useState(DEFAULT_EXPORT_SETTINGS);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<'setup' | 'running' | 'done' | 'error'>('setup');
  const [message, setMessage] = useState('');
  const [galleryUri, setGalleryUri] = useState<string | null>(null);
  const [availableBytes, setAvailableBytes] = useState(0);

  const durationUs = useMemo(() => (timeline ? timelineDurationUs(timeline) : 0), [timeline]);
  const durationSec = Math.max(0.001, durationUs / 1_000_000);
  const size = currentProject
    ? dimensionsForResolution(settings.resolution, currentProject.width, currentProject.height)
    : { width: 1920, height: 1080 };
  const recommended = recommendedBitrateMbps(size.width, size.height, settings.fps, settings.codec);
  const gifInfo = gifFpsFromSlider(settings.fps);
  const hasAudio = Boolean(timeline?.tracks.some((track) => track.kind === 'audio' && track.muted === 0));
  const estimateBytes =
    settings.mode === 'gif'
      ? estimateGifHeuristicBytes({
          durationSec,
          fps: gifInfo.fps,
          width: size.width,
          height: size.height,
          colors: settings.gifColors,
          dither: settings.gifDither,
        })
      : estimateVideoBytes(durationSec, settings.bitrateMbps * 1_000_000, hasAudio ? 192_000 : 0);
  const encoderTooSmall =
    Boolean(capabilities) &&
    (Math.max(size.width, size.height) > Math.max(capabilities!.maxWidth, capabilities!.maxHeight) ||
      Math.min(size.width, size.height) > Math.min(capabilities!.maxWidth, capabilities!.maxHeight));
  const fourKBlocked = settings.resolution === '4K' && encoderTooSmall;

  useEffect(() => {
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
      try {
        setCapabilities(capabilitiesFromCodecCatalog(DanteMediaEngine.listCodecs(true)));
      } catch {
        setCapabilities(null);
      }
    }
    if (session) {
      try {
        setAvailableBytes(DanteMediaEngine.getStorageSnapshot(session.files.root).availableBytes);
      } catch {
        setAvailableBytes(0);
      }
    }
  }, [session]);

  useEffect(() => {
    setSettings((current) => ({ ...current, bitrateMbps: snapBitrateStep(recommended) === recommended ? recommended : current.bitrateMbps || recommended }));
  }, [recommended]);

  const start = async () => {
    if (!session || !currentProject || !timeline || !capabilities) {
      setPhase('error');
      setMessage('Ekspor belum siap. Buka proyek dan coba lagi.');
      return;
    }
    if (fourKBlocked) {
      setPhase('error');
      setMessage('4K tidak didukung encoder perangkat ini');
      return;
    }
    setPhase('running');
    setProgress(0);
    setMessage('Menyiapkan ekspor…');
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      try {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      } catch {
        // Export still runs if the notification permission is denied.
      }
    }
    const ext = settings.mode === 'gif' ? 'gif' : 'mp4';
    const outputPath = session.files.join(session.files.root, 'dante-cut', 'exports', `${currentProject.id}-${Date.now()}.${ext}`);
    await session.files.ensureDir(session.files.join(session.files.root, 'dante-cut', 'exports'));
    const selection = {
      width: size.width,
      height: size.height,
      fps: settings.mode === 'gif' ? gifInfo.fps : settings.fps,
      videoCodec: settings.codec,
      container: 'mp4' as const,
      colorProfile: 'sdr' as const,
      videoBitrate: settings.bitrateMbps * 1_000_000,
      audioBitrate: 192_000,
    };
    const native = {
      start: (requestJson: string) =>
        settings.mode === 'gif' ? DanteMediaEngine.startGifExportAsync(requestJson) : DanteMediaEngine.startExportAsync(requestJson),
      poll: async () => {
        const snapshot = await DanteMediaEngine.pollExportAsync();
        setProgress(snapshot.progress);
        return snapshot;
      },
      cancel: () => DanteMediaEngine.cancelExportAsync(),
      recover: (requestJson: string) => DanteMediaEngine.recoverExportSegmentsAsync(requestJson),
    };
    try {
      const payload = {
        exports: session.exports,
        projectId: currentProject.id,
        presetId: null,
        timeline,
        media,
        effects: await session.studio.listEffects(currentProject.id),
        audioSettings: await session.studio.listAudioSettings(currentProject.id),
        textLayers: await session.studio.listTextLayers(currentProject.id),
        subtitles: await session.studio.listSubtitles(currentProject.id),
        keyframes: await session.studio.listProjectKeyframes(currentProject.id),
        transitions: await session.studio.listTransitions(currentProject.id),
        drawingJson: await session.settings.get(`drawing_${currentProject.id}`, ''),
        selection,
        capabilities,
        availableBytes: DanteMediaEngine.getStorageSnapshot(session.files.root).availableBytes,
        outputPath,
        native,
        opticalFlow: settings.opticalFlow,
        watermark: settings.watermark,
        mode: settings.mode,
        gifColors: settings.gifColors,
        gifDither: settings.gifDither,
      };
      const prepared = await prepareExportJob(payload);
      const request = {
        ...prepared.request,
        opticalFlow: settings.opticalFlow,
        watermark: settings.watermark,
        mode: settings.mode,
        gifColors: settings.gifColors,
        gifDither: settings.gifDither,
      };
      const finished = await runExportJob(payload, prepared.job.id, request);
      if (finished.status === 'cancelled') {
        setPhase('error');
        setMessage(consumerExportError('cancelled'));
        return;
      }
      const published =
        settings.mode === 'gif'
          ? await DanteMediaEngine.publishGifToGalleryAsync(
              finished.output_uri ?? outputPath,
              galleryDisplayName(currentProject.name).replace(/\.mp4$/i, '.gif')
            )
          : await DanteMediaEngine.publishVideoToGalleryAsync(finished.output_uri ?? outputPath, galleryDisplayName(currentProject.name));
      setGalleryUri(published);
      setPhase('done');
      setProgress(1);
      setMessage(settings.mode === 'gif' ? 'GIF tersimpan di Galeri.' : Platform.OS === 'web' ? 'Video siap diunduh.' : 'Video tersimpan di Galeri, folder Movies/DanteCut.');
    } catch (error) {
      setPhase('error');
      setMessage(consumerExportError(error instanceof Error ? error.message : String(error)));
    }
  };

  return (
    <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 12 + safe.bottom }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>Ekspor</Text>
        <Pressable onPress={onClose} accessibilityLabel="Tutup">
          <Text style={{ color: colors.muted, fontSize: 20 }}>✕</Text>
        </Pressable>
      </View>
      {phase === 'setup' || phase === 'error' ? (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['video', 'gif'] as const).map((mode) => (
              <Pressable
                key={mode}
                onPress={() => setSettings((current) => ({ ...current, mode }))}
                style={{
                  flex: 1,
                  borderRadius: 12,
                  padding: 10,
                  alignItems: 'center',
                  backgroundColor: settings.mode === mode ? colors.accent : colors.panelAlt,
                }}
              >
                <Text style={{ color: settings.mode === mode ? colors.accentText : colors.text, fontWeight: '800' }}>
                  {mode === 'video' ? 'Video' : 'GIF'}
                </Text>
              </Pressable>
            ))}
          </View>
          <RowLabel label="Resolusi" value={settings.resolution} />
          <StepSlider steps={RESOLUTION_STEPS} value={settings.resolution} onChange={(resolution) => setSettings((current) => ({ ...current, resolution }))} />
          <Text style={{ color: colors.muted }}>{RESOLUTION_HELPERS[settings.resolution]}</Text>
          {fourKBlocked ? <Text style={{ color: colors.warning }}>⚠ 4K tidak didukung encoder perangkat ini</Text> : null}
          <RowLabel label="Tingkat bingkai" value={`${settings.fps} fps`} />
          <StepSlider steps={FPS_STEPS} value={settings.fps as (typeof FPS_STEPS)[number]} onChange={(fps) => setSettings((current) => ({ ...current, fps }))} format={(fps) => String(fps)} />
          {settings.mode === 'video' ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: colors.text, fontWeight: '700' }}>Aliran optik</Text>
              <Switch value={settings.opticalFlow} onValueChange={(opticalFlow) => setSettings((current) => ({ ...current, opticalFlow }))} />
            </View>
          ) : (
            <>
              <RowLabel label="Kualitas GIF" value={`${settings.gifColors} warna`} />
              <StepSlider
                steps={[128, 256] as const}
                value={settings.gifColors}
                onChange={(gifColors) => setSettings((current) => ({ ...current, gifColors }))}
              />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>Dithering</Text>
                <Switch value={settings.gifDither} onValueChange={(gifDither) => setSettings((current) => ({ ...current, gifDither }))} />
              </View>
              {gifInfo.note ? <Text style={{ color: colors.muted }}>{gifInfo.note}</Text> : null}
            </>
          )}
          {settings.mode === 'video' ? (
            <>
              <RowLabel label="Bitrate (Mbps)" value={`${settings.bitrateMbps} Mbps`} />
              <StepSlider
                steps={BITRATE_STEPS_MBPS}
                value={(BITRATE_STEPS_MBPS as readonly number[]).includes(settings.bitrateMbps) ? (settings.bitrateMbps as (typeof BITRATE_STEPS_MBPS)[number]) : snapBitrateStep(settings.bitrateMbps)}
                onChange={(bitrateMbps) => setSettings((current) => ({ ...current, bitrateMbps }))}
              />
              <Text style={{ color: colors.muted }}>{`Mbps yang direkomendasikan untuk video ini (${recommended})`}</Text>
            </>
          ) : null}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>Tanda air</Text>
            <Text style={{ color: colors.muted }}>{settings.watermark.kind === 'none' ? 'Tidak ada' : 'Kustom'} ›</Text>
          </View>
          <Text style={{ color: colors.muted }}>
            Perkiraan ukuran file: {formatEstimateSize(estimateBytes)} · ruang tersedia {formatFileSize(availableBytes)}
          </Text>
          {lowStorageWarning(availableBytes, estimateBytes) ? (
            <Text style={{ color: colors.danger }}>{lowStorageWarning(availableBytes, estimateBytes)}</Text>
          ) : null}
          {phase === 'error' ? <Text style={{ color: colors.danger }}>{message}</Text> : null}
          <Pressable onPress={() => void start()} disabled={fourKBlocked} style={[primary, fourKBlocked ? { opacity: 0.45 } : null]}>
            <Text style={primaryText}>{phase === 'error' ? 'Coba Lagi' : 'Ekspor'}</Text>
          </Pressable>
        </>
      ) : null}
      {phase === 'running' ? (
        <View style={{ gap: 10 }}>
          <Text style={{ color: colors.text, fontSize: 28, fontWeight: '800' }}>{Math.round(progress * 100)}%</Text>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.line }}>
            <View style={{ width: `${Math.round(progress * 100)}%`, height: 8, borderRadius: 4, backgroundColor: colors.accent }} />
          </View>
          <Pressable
            onPress={() => void DanteMediaEngine.cancelExportAsync()}
            style={{ borderWidth: 1, borderColor: colors.danger, borderRadius: 12, padding: 12, alignItems: 'center' }}
          >
            <Text style={{ color: colors.danger, fontWeight: '700' }}>Batalkan</Text>
          </Pressable>
        </View>
      ) : null}
      {phase === 'done' ? (
        <View style={{ gap: 10 }}>
          <Text style={{ color: colors.accent, fontWeight: '700' }}>{message}</Text>
          {galleryUri ? <Text style={{ color: colors.muted }}>Buka Galeri untuk melihat atau membagikan hasil.</Text> : null}
          <Pressable onPress={onClose} style={primary}>
            <Text style={primaryText}>Selesai</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

function RowLabel({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
      <Text style={{ color: colors.text, fontWeight: '800' }}>{value}</Text>
    </View>
  );
}

const primary = { backgroundColor: colors.accent, borderRadius: 12, padding: 14, alignItems: 'center' as const };
const primaryText = { color: colors.accentText, fontWeight: '800' as const };
