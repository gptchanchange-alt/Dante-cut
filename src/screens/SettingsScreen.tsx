import { ReactNode, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Paths } from '../storage/paths';

import DanteMediaEngine from '../../modules/dante-media-engine';
import { useAppState } from '../app/AppState';
import { importProjectArchive } from '../portability/actions';
import { formatFileSize } from '../ui/format';
import { AppIcon } from '../ui/icons';
import { useSafeAreaPadding } from '../ui/safeArea';
import { colors } from '../ui/theme';
import { DasScreen } from './DasScreen';

const AUTOSAVE = [
  { label: '15 detik', value: '15000' },
  { label: '30 detik', value: '30000' },
  { label: '1 menit', value: '60000' },
];
const CACHE = [
  { label: '256 MB', value: String(256 * 1000 * 1000) },
  { label: '512 MB', value: String(512 * 1000 * 1000) },
  { label: '1 GB', value: String(1000 * 1000 * 1000) },
];

export function SettingsScreen({ embedded = false }: { embedded?: boolean }) {
  const { session, setRoute, refreshProjects, openProject, run } = useAppState();
  const [autosave, setAutosave] = useState('15000');
  const [cacheLimit, setCacheLimit] = useState(String(256 * 1024 * 1024));
  const [resolution, setResolution] = useState('1080p');
  const [autoProxy, setAutoProxy] = useState('on');
  const [proxyHeight, setProxyHeight] = useState('540');
  const [usedBytes, setUsedBytes] = useState(0);
  const [devOpen, setDevOpen] = useState(false);
  const [note, setNote] = useState('');
  const [toast, setToast] = useState('');
  const { width } = useWindowDimensions();
  const desktop = width > 768;
  const safe = useSafeAreaPadding();

  const refreshCache = async () => {
    if (!session) return;
    const cacheRoot = Paths.cache.uri.replace(/\/$/, '').replace('file://', '');
    const dirs = [
      `${cacheRoot}/dante_cache/thumbnails`,
      `${cacheRoot}/dante_cache/waveforms`,
      `${cacheRoot}/dante_cache/proxies`,
      `${cacheRoot}/dante_cache/masks`,
    ];
    try {
      const stats = await DanteMediaEngine.manageCachesAsync(JSON.stringify(dirs), Number(cacheLimit) || 256 * 1000 * 1000);
      setUsedBytes(stats.totalBytes);
    } catch {
      setUsedBytes(0);
    }
  };

  useEffect(() => {
    if (!session) return;
    void session.settings.get('autosave_interval_ms', '15000').then(setAutosave);
    void session.settings.get('cache_limit_bytes', String(256 * 1000 * 1000)).then(setCacheLimit);
    void session.settings.get('default_resolution', '1080p').then(setResolution);
    void session.settings.get('auto_proxy', 'on').then(setAutoProxy);
    void session.settings.get('proxy_height', '540').then(setProxyHeight);
    void refreshCache();
  }, [session]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: embedded ? 0 : safe.top + 8, alignItems: desktop ? 'center' : 'stretch' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: desktop ? 760 : undefined }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, marginBottom: 12, gap: 10 }}>
        {embedded ? null : (
          <Pressable onPress={() => setRoute('home')}>
            <AppIcon name="arrow-back" size={22} color={colors.text} />
          </Pressable>
        )}
        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 22 }}>Pengaturan</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 + safe.bottom, gap: 16 }}>
        <Section title="Simpan Otomatis">
          <Pills items={AUTOSAVE} value={autosave} onChange={(value) => {
            setAutosave(value);
            void session?.settings.set('autosave_interval_ms', value);
          }} />
        </Section>
        <Section title="Batas Cache">
          <Pills items={CACHE} value={cacheLimit} onChange={(value) => {
            setCacheLimit(value);
            void session?.settings.set('cache_limit_bytes', value);
          }} />
        </Section>
        <Section title="Resolusi Default">
          <Pills
            items={[
              { label: '720p', value: '720p' },
              { label: '1080p', value: '1080p' },
            ]}
            value={resolution}
            onChange={(value) => {
              setResolution(value);
              void session?.settings.set('default_resolution', value);
            }}
          />
        </Section>
        <Section title="Proxy Otomatis (Video >1080p / 60fps)">
          <Pills
            items={[
              { label: 'Aktif', value: 'on' },
              { label: 'Mati', value: 'off' },
            ]}
            value={autoProxy}
            onChange={(value) => {
              setAutoProxy(value);
              void session?.settings.set('auto_proxy', value);
            }}
          />
          <Pills
            items={[
              { label: '540p', value: '540' },
              { label: '720p', value: '720' },
            ]}
            value={proxyHeight}
            onChange={(value) => {
              setProxyHeight(value);
              void session?.settings.set('proxy_height', value);
            }}
          />
        </Section>
        <Pressable
          onPress={() =>
            void run(async () => {
              if (!session) return;
              const imported = await importProjectArchive(session);
              if (!imported) return;
              await refreshProjects();
              await openProject(imported.projectId);
              setNote(imported.missing > 0 ? 'Cadangan diimpor. Beberapa media perlu ditautkan ulang.' : 'Cadangan proyek berhasil diimpor.');
              setRoute('editor');
            })
          }
          style={button}
        >
          <Text style={buttonText}>Impor Cadangan Proyek (.dcpz)</Text>
        </Pressable>
        <Pressable
          onPress={() =>
            void run(async () => {
              if (!session) return;
              const cacheRoot = Paths.cache.uri.replace(/\/$/, '').replace('file://', '');
              const dirs = [
                `${cacheRoot}/dante_cache/thumbnails`,
                `${cacheRoot}/dante_cache/waveforms`,
                `${cacheRoot}/dante_cache/proxies`,
                `${cacheRoot}/dante_cache/masks`,
              ];
              await DanteMediaEngine.manageCachesAsync(JSON.stringify(dirs), 0);
              await refreshCache();
              setToast('Cache berhasil dibersihkan');
              setTimeout(() => setToast(''), 2400);
            })
          }
          style={button}
        >
          <Text style={buttonText}>Bersihkan Cache · terpakai {formatFileSize(usedBytes)}</Text>
        </Pressable>
        {note ? <Text style={{ color: colors.accent }}>{note}</Text> : null}

        <Pressable onPress={() => setDevOpen((value) => !value)} style={{ paddingVertical: 8 }}>
          <Text style={{ color: colors.muted, fontWeight: '700' }}>{devOpen ? 'Tutup Info Pengembang' : 'Info Pengembang'}</Text>
        </Pressable>
        {devOpen ? <DasScreen /> : null}
      </ScrollView>
      </View>
      {toast ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 24,
            right: 24,
            bottom: 28,
            alignItems: 'center',
          }}
        >
          <View style={{ backgroundColor: colors.panel, borderColor: colors.accent, borderWidth: 1, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, maxWidth: 420 }}>
            <Text style={{ color: colors.text, fontWeight: '800', textAlign: 'center' }}>{toast}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.text, fontWeight: '800' }}>{title}</Text>
      {children}
    </View>
  );
}

function Pills({
  items,
  value,
  onChange,
}: {
  items: Array<{ label: string; value: string }>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map((item) => (
        <Pressable
          key={item.value}
          onPress={() => onChange(item.value)}
          style={{
            borderRadius: 16,
            paddingHorizontal: 12,
            paddingVertical: 8,
            backgroundColor: value === item.value ? colors.accent : colors.panelAlt,
          }}
        >
          <Text style={{ color: value === item.value ? colors.accentText : colors.text, fontWeight: '700' }}>{item.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const button = {
  backgroundColor: colors.panel,
  borderRadius: 12,
  padding: 14,
  borderWidth: 1,
  borderColor: colors.line,
} as const;
const buttonText = { color: colors.text, fontWeight: '700' as const };
