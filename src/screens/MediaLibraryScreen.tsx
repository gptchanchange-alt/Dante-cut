import { useMemo, useState } from 'react';
import { Image, ScrollView, Text } from 'react-native';

import DanteMediaEngine from '../../modules/dante-media-engine';
import { useAppState } from '../app/AppState';
import { MediaKind } from '../domain/types';
import { importFromSaf, relinkFromSaf } from '../media/importMedia';
import { AppIcon } from '../ui/icons';
import { Button, Card, Field, Row, Subtitle, Title } from '../ui/primitives';
import { formatFileSize } from '../ui/format';
import { mediaDisplayUri } from '../ui/mediaUri';
import { useSafeAreaPadding } from '../ui/safeArea';
import { colors } from '../ui/theme';

const KINDS: MediaKind[] = ['video', 'audio', 'image', 'font', 'lut'];
const KIND_LABEL: Record<MediaKind, string> = {
  video: 'Video',
  audio: 'Audio',
  image: 'Gambar',
  font: 'Font',
  lut: 'LUT',
};

export function MediaLibraryScreen() {
  const { session, media, currentProject, refreshMedia, run } = useAppState();
  const safe = useSafeAreaPadding();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'recent' | 'name' | 'duration' | 'size'>('recent');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [kind, setKind] = useState<MediaKind | 'all'>('all');

  const visible = useMemo(() => {
    return media
      .filter((asset) => (kind === 'all' ? true : asset.kind === kind))
      .filter((asset) => (favoritesOnly ? asset.favorite === 1 : true))
      .filter((asset) => asset.display_name.toLowerCase().includes(search.trim().toLowerCase()))
      .sort((a, b) => {
        if (sort === 'name') return a.display_name.localeCompare(b.display_name);
        if (sort === 'duration') return (b.duration_us ?? 0) - (a.duration_us ?? 0);
        if (sort === 'size') return (b.file_size ?? 0) - (a.file_size ?? 0);
        return (b.last_used_at ?? b.created_at).localeCompare(a.last_used_at ?? a.created_at);
      });
  }, [media, kind, favoritesOnly, search, sort]);

  if (!session) return null;

  return (
    <ScrollView contentContainerStyle={{ gap: 12, paddingTop: 8, paddingBottom: 16, paddingHorizontal: 16 }}>
      <Title icon="images">Pustaka</Title>
      <Subtitle>
        Impor memakai URI Storage Access Framework asli. Dante Cut tidak menimpa atau menghapus berkas pengguna.
      </Subtitle>
      <Row>
        {KINDS.map((item) => (
          <Button
            key={item}
            label={`Impor ${KIND_LABEL[item]}`}
            onPress={() =>
              void run(async () => {
                await importFromSaf(session.media, item, currentProject?.id ?? null);
                await refreshMedia();
              })
            }
          />
        ))}
      </Row>
      <Field value={search} onChangeText={setSearch} placeholder="Cari media" />
      <Row>
        <Button label="Terbaru" tone={sort === 'recent' ? 'primary' : 'secondary'} onPress={() => setSort('recent')} />
        <Button label="Nama" tone={sort === 'name' ? 'primary' : 'secondary'} onPress={() => setSort('name')} />
        <Button label="Durasi" tone={sort === 'duration' ? 'primary' : 'secondary'} onPress={() => setSort('duration')} />
        <Button label="Ukuran" tone={sort === 'size' ? 'primary' : 'secondary'} onPress={() => setSort('size')} />
        <Button
          label={favoritesOnly ? 'Favorit aktif' : 'Favorit'}
          tone="secondary"
          onPress={() => setFavoritesOnly((value) => !value)}
        />
        <Button label="Semua jenis" tone={kind === 'all' ? 'primary' : 'secondary'} onPress={() => setKind('all')} />
        {KINDS.map((item) => (
          <Button key={item} label={KIND_LABEL[item]} tone={kind === item ? 'primary' : 'secondary'} onPress={() => setKind(item)} />
        ))}
      </Row>
      {visible.map((asset) => (
        <Card key={asset.id}>
          <Row>
            {asset.thumbnail_path ? (
              <Image source={{ uri: mediaDisplayUri(asset.thumbnail_path) }} style={{ width: 72, height: 48, borderRadius: 6 }} />
            ) : null}
            <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>{asset.display_name}</Text>
          </Row>
          <Subtitle>
            {KIND_LABEL[asset.kind]} · {asset.width ?? '-'}×{asset.height ?? '-'} · {asset.codec ?? 'tanpa codec'} · {formatFileSize(asset.file_size)}
          </Subtitle>
          {asset.missing ? (
            <Row>
              <AppIcon name="warning" size={16} color={colors.warning} />
              <Subtitle>Media hilang. Tautkan ulang berkas asli; Dante Cut tidak menimpa berkas pengguna.</Subtitle>
            </Row>
          ) : null}
          <Row>
            <Button
              label={asset.favorite ? 'Hapus favorit' : 'Favorit'}
              tone="secondary"
              onPress={() =>
                void run(async () => {
                  await session.media.toggleFavorite(asset.id);
                  await refreshMedia();
                })
              }
            />
            <Button
              label="Ganti"
              tone="secondary"
              onPress={() =>
                void run(async () => {
                  const replacement = await relinkFromSaf();
                  if (!replacement) return;
                  const metadata = await DanteMediaEngine.probeAssetAsync(replacement.uri);
                  await session.media.replaceAsset(asset.id, replacement.uri, replacement.displayName, {
                    durationUs: metadata.durationUs,
                    width: metadata.width,
                    height: metadata.height,
                    frameRate: metadata.frameRate,
                    codec: metadata.codec,
                    audioChannels: metadata.audioChannels,
                    sampleRate: metadata.sampleRate,
                    fileSize: metadata.fileSize,
                    mimeType: metadata.mimeType,
                  });
                  await refreshMedia();
                })
              }
            />
          </Row>
        </Card>
      ))}
      {visible.length === 0 ? <Subtitle>Tidak ada media yang cocok dengan filter ini.</Subtitle> : null}
    </ScrollView>
  );
}
