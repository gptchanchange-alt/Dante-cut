import { useEffect, useMemo, useState } from 'react';
import { PermissionsAndroid, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import DanteMediaEngine from '../../modules/dante-media-engine';
import { useAppState } from '../app/AppState';
import {
  allowedFrameRates,
  allowedResolutions,
  capabilitiesFromCodecCatalog,
  DeviceExportCapabilities,
} from '../export/capabilities';
import { galleryDisplayName, QUALITY_BITRATES, ExportQuality } from '../export/gallery';
import { prepareExportJob, runExportJob, timelineDurationUs } from '../export/pipeline';
import { estimateExportBytes } from '../export/storage';
import { lowStorageWarning } from '../export/edgeCases';
import { canExportHdr10, ColorProfileId, resolveColorProfile } from '../export/hdr10';
import { AspectRatioId } from '../export/presets';
import { consumerExportError, formatFileSize } from '../ui/format';
import { useSafeAreaPadding } from '../ui/safeArea';
import { colors } from '../ui/theme';

export function ExportSheet({ onClose }: { onClose: () => void }) {
  const { session, currentProject, timeline, media } = useAppState();
  const safe = useSafeAreaPadding();
  const [capabilities, setCapabilities] = useState<DeviceExportCapabilities | null>(null);
  const [resolution, setResolution] = useState('1080p');
  const [fps, setFps] = useState(30);
  const [quality, setQuality] = useState<ExportQuality>('tinggi');
  const [colorProfile, setColorProfile] = useState<ColorProfileId>('sdr');
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<'setup' | 'running' | 'done' | 'error'>('setup');
  const [message, setMessage] = useState('');
  const [galleryUri, setGalleryUri] = useState<string | null>(null);
  const [availableBytes, setAvailableBytes] = useState(0);

  const durationUs = useMemo(() => (timeline ? timelineDurationUs(timeline) : 0), [timeline]);
  const videoBitrate = QUALITY_BITRATES[quality];
  const estimate = estimateExportBytes(Math.max(durationUs, 1), videoBitrate, 192_000);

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

  const resolutions = capabilities
    ? allowedResolutions(capabilities).filter((item) => item.id === '480p' || item.id === '720p' || item.id === '1080p' || item.id === '4k')
    : [
        { id: '480p', width: 854, height: 480 },
        { id: '720p', width: 1280, height: 720 },
        { id: '1080p', width: 1920, height: 1080 },
      ];
  const frameRates = capabilities ? allowedFrameRates(capabilities).filter((item) => item === 24 || item === 30 || item === 60) : [24, 30, 60];

  const start = async () => {
    if (!session || !currentProject || !timeline || !capabilities) {
      setPhase('error');
      setMessage('Ekspor belum siap. Buka proyek dan coba lagi.');
      return;
    }
    setPhase('running');
    setProgress(0);
    setMessage('Menyiapkan ekspor…');
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      try {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      } catch {
        // Export still runs; the progress notification may stay hidden until permission is granted.
      }
    }
    const preset = resolutions.find((item) => item.id === resolution) ?? resolutions[resolutions.length - 1];
    const aspect = (
      currentProject.width === currentProject.height
        ? '1:1'
        : Math.abs(currentProject.width / currentProject.height - 4 / 5) < 0.08
          ? '4:5'
          : Math.abs(currentProject.width / currentProject.height - 21 / 9) < 0.12
            ? '21:9'
            : currentProject.width > currentProject.height
              ? '16:9'
              : '9:16'
    ) as AspectRatioId;
    const longSide = Math.max(preset.width, preset.height);
    const shortSide = Math.min(preset.width, preset.height);
    const size =
      aspect === '9:16'
        ? { width: shortSide, height: longSide }
        : aspect === '1:1'
          ? { width: shortSide, height: shortSide }
          : aspect === '4:5'
            ? { width: shortSide, height: Math.round((shortSide * 5) / 4) }
            : aspect === '21:9'
              ? { width: longSide, height: Math.round((longSide * 9) / 21) }
              : { width: longSide, height: shortSide };
    const outputPath = session.files.join(session.files.root, 'dante-cut', 'exports', `${currentProject.id}-${Date.now()}.mp4`);
    await session.files.ensureDir(session.files.join(session.files.root, 'dante-cut', 'exports'));
    const resolved = resolveColorProfile(colorProfile, {
      h265: capabilities.h265,
      hdr10Hevc: Boolean(capabilities.hdr10Hevc),
      hdr10Hardware: Boolean(capabilities.hdr10Hardware),
    });
    const selection = {
      width: size.width,
      height: size.height,
      fps,
      videoCodec: resolved.videoCodec,
      container: 'mp4' as const,
      colorProfile: resolved.profile,
      videoBitrate,
      audioBitrate: 192_000,
    };
    const native = {
      start: (requestJson: string) => DanteMediaEngine.startExportAsync(requestJson),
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
      };
      const prepared = await prepareExportJob(payload);
      const finished = await runExportJob(payload, prepared.job.id, prepared.request);
      if (finished.status === 'cancelled') {
        setPhase('error');
        setMessage(consumerExportError('cancelled'));
        return;
      }
      const published = await DanteMediaEngine.publishVideoToGalleryAsync(
        finished.output_uri ?? outputPath,
        galleryDisplayName(currentProject.name)
      );
      setGalleryUri(published);
      setPhase('done');
      setProgress(1);
      setMessage(Platform.OS === 'web' ? 'Video siap diunduh.' : 'Video tersimpan di Galeri, folder Movies/DanteCut.');
    } catch (error) {
      setPhase('error');
      setMessage(consumerExportError(error instanceof Error ? error.message : String(error)));
    }
  };

  return (
    <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 12 + safe.bottom }}>
      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>Ekspor video</Text>
      {phase === 'setup' || phase === 'error' ? (
        <>
          <Text style={label}>Resolusi</Text>
          <Pills items={resolutions.map((item) => item.id)} value={resolution} onChange={setResolution} />
          <Text style={label}>Frame rate</Text>
          <Pills items={frameRates.map(String)} value={String(fps)} onChange={(value) => setFps(Number(value))} />
          <Text style={label}>Kualitas</Text>
          <Pills
            items={['rendah', 'sedang', 'tinggi']}
            labels={{ rendah: 'Rendah', sedang: 'Sedang', tinggi: 'Tinggi' }}
            value={quality}
            onChange={(value) => setQuality(value as ExportQuality)}
          />
          <Text style={label}>Profil Warna</Text>
          <Pills
            items={['sdr', 'hdr10']}
            labels={{ sdr: 'SDR (Kompatibel Semua HP)', hdr10: 'HDR 10-bit (HEVC)' }}
            value={colorProfile}
            disabledItems={
              capabilities && canExportHdr10({
                h265: capabilities.h265,
                hdr10Hevc: Boolean(capabilities.hdr10Hevc),
                hdr10Hardware: Boolean(capabilities.hdr10Hardware),
              })
                ? []
                : ['hdr10']
            }
            onChange={(value) => setColorProfile(value as ColorProfileId)}
          />
          {capabilities && !canExportHdr10({
            h265: capabilities.h265,
            hdr10Hevc: Boolean(capabilities.hdr10Hevc),
            hdr10Hardware: Boolean(capabilities.hdr10Hardware),
          }) ? (
            <Text style={{ color: colors.warning }}>Encoder HDR 10-bit tidak tersedia di perangkat ini</Text>
          ) : null}
          <Text style={{ color: colors.muted }}>
            {resolveColorProfile(colorProfile, {
              h265: Boolean(capabilities?.h265),
              hdr10Hevc: Boolean(capabilities?.hdr10Hevc),
              hdr10Hardware: Boolean(capabilities?.hdr10Hardware),
            }).reason}
          </Text>
          <Text style={{ color: colors.muted }}>
            Perkiraan {formatFileSize(estimate)} · ruang tersedia {formatFileSize(availableBytes)}
          </Text>
          {lowStorageWarning(availableBytes, estimate) ? (
            <Text style={{ color: colors.danger }}>{lowStorageWarning(availableBytes, estimate)}</Text>
          ) : null}
          {phase === 'error' ? <Text style={{ color: colors.danger }}>{message}</Text> : null}
          <Pressable onPress={() => void start()} style={primary}>
            <Text style={primaryText}>{phase === 'error' ? 'Coba Lagi' : `Ekspor Video (${Platform.OS === 'web' ? 'WebM' : 'MP4'})`}</Text>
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
          {galleryUri ? <Text style={{ color: colors.muted }}>Buka Galeri untuk melihat atau membagikan video.</Text> : null}
          <Pressable onPress={onClose} style={primary}>
            <Text style={primaryText}>Selesai</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

function Pills({
  items,
  value,
  onChange,
  labels,
  disabledItems,
}: {
  items: string[];
  value: string;
  onChange: (value: string) => void;
  labels?: Record<string, string>;
  disabledItems?: string[];
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map((item) => {
        const disabled = Boolean(disabledItems?.includes(item));
        return (
          <Pressable
            key={item}
            disabled={disabled}
            accessibilityState={{ disabled }}
            onPress={() => {
              if (!disabled) onChange(item);
            }}
            style={{
              borderRadius: 16,
              paddingHorizontal: 12,
              paddingVertical: 8,
              opacity: disabled ? 0.45 : 1,
              backgroundColor: value === item ? colors.accent : colors.panelAlt,
              borderWidth: disabled ? 1 : 0,
              borderColor: colors.line,
            }}
          >
            <Text style={{ color: value === item ? colors.accentText : colors.text, fontWeight: '700' }}>
              {labels?.[item] ?? item}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const label = { color: colors.muted, fontSize: 12 };
const primary = { backgroundColor: colors.accent, borderRadius: 12, padding: 14, alignItems: 'center' as const };
const primaryText = { color: colors.accentText, fontWeight: '800' as const };
