import { useMemo, useState } from 'react';
import { Image, ScrollView, Text } from 'react-native';

import DanteMediaEngine from '../../modules/dante-media-engine';
import { useAppState } from '../app/AppState';
import { MediaKind } from '../domain/types';
import { importFromSaf, relinkFromSaf } from '../media/importMedia';
import { AppIcon } from '../ui/icons';
import { Button, Card, Field, Row, Subtitle, Title } from '../ui/primitives';
import { mediaDisplayUri } from '../ui/mediaUri';
import { useSafeAreaPadding } from '../ui/safeArea';
import { colors } from '../ui/theme';

const KINDS: MediaKind[] = ['video', 'audio', 'image', 'font', 'lut'];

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
    <ScrollView contentContainerStyle={{ gap: 12, paddingTop: safe.top + 8, paddingBottom: 32 + safe.bottom }}>
      <Title icon="images">Media Library</Title>
      <Subtitle>
        Imports keep the original Storage Access Framework URI. Dante Cut never copies over or deletes
        user files.
      </Subtitle>
      <Row>
        {KINDS.map((item) => (
          <Button
            key={item}
            label={`Import ${item}`}
            onPress={() =>
              void run(async () => {
                await importFromSaf(session.media, item, currentProject?.id ?? null);
                await refreshMedia();
              })
            }
          />
        ))}
      </Row>
      <Field value={search} onChangeText={setSearch} placeholder="Search media" />
      <Row>
        <Button label="Recent" tone={sort === 'recent' ? 'primary' : 'secondary'} onPress={() => setSort('recent')} />
        <Button label="Name" tone={sort === 'name' ? 'primary' : 'secondary'} onPress={() => setSort('name')} />
        <Button label="Duration" tone={sort === 'duration' ? 'primary' : 'secondary'} onPress={() => setSort('duration')} />
        <Button label="Size" tone={sort === 'size' ? 'primary' : 'secondary'} onPress={() => setSort('size')} />
        <Button
          label={favoritesOnly ? 'Favorites on' : 'Favorites'}
          tone="secondary"
          onPress={() => setFavoritesOnly((value) => !value)}
        />
        <Button label="All kinds" tone={kind === 'all' ? 'primary' : 'secondary'} onPress={() => setKind('all')} />
        {KINDS.map((item) => (
          <Button key={item} label={item} tone={kind === item ? 'primary' : 'secondary'} onPress={() => setKind(item)} />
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
            {asset.kind} · {asset.width ?? '-'}×{asset.height ?? '-'} · {asset.duration_us ?? 0} µs ·{' '}
            {asset.codec ?? 'n/a'} · {asset.file_size ?? 0} bytes
          </Subtitle>
          {asset.missing ? (
            <Row>
              <AppIcon name="warning" size={16} color={colors.warning} />
              <Subtitle>Missing media. Relink the original file; Dante Cut never overwrites user originals.</Subtitle>
            </Row>
          ) : null}
          <Row>
            <Button
              label={asset.favorite ? 'Unfavorite' : 'Favorite'}
              tone="secondary"
              onPress={() =>
                void run(async () => {
                  await session.media.toggleFavorite(asset.id);
                  await refreshMedia();
                })
              }
            />
            <Button
              label="Replace"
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
      {visible.length === 0 ? <Subtitle>No media matches the current filters.</Subtitle> : null}
    </ScrollView>
  );
}
