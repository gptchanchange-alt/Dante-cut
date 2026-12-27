import { Text, View } from 'react-native';

import { StickerId, stickerById } from './catalog';

export function StickerView({
  id,
  size = 72,
  color = '#7CDBD5',
  compact = false,
}: {
  id: StickerId | string;
  size?: number;
  color?: string;
  compact?: boolean;
}) {
  const sticker = stickerById(id);
  if (sticker.id === 'panah') {
    return (
      <View style={{ width: size, height: size * 0.42, justifyContent: 'center' }}>
        <View style={{ height: size * 0.16, backgroundColor: color, width: size * 0.62, borderRadius: 4 }} />
        <View
          style={{
            position: 'absolute',
            right: 0,
            width: 0,
            height: 0,
            borderTopWidth: size * 0.2,
            borderBottomWidth: size * 0.2,
            borderLeftWidth: size * 0.32,
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
            borderLeftColor: color,
          }}
        />
      </View>
    );
  }
  if (sticker.id === 'lencana') {
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#F4C27A', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#0B0D10', fontWeight: '800', fontSize: size * 0.22 }}>BARU</Text>
      </View>
    );
  }
  if (sticker.id === 'lower-third') {
    return (
      <View style={{ width: compact ? size * 1.4 : size * 2.2, maxWidth: '100%', height: size * 0.55, backgroundColor: 'rgba(11,13,16,0.78)', borderLeftWidth: 4, borderLeftColor: color, justifyContent: 'center', paddingHorizontal: compact ? 4 : 10, overflow: 'hidden' }}>
        <Text numberOfLines={1} style={{ color: '#FFFFFF', fontWeight: '800', fontSize: compact ? 9 : size * 0.22 }}>NAMA</Text>
      </View>
    );
  }
  if (sticker.id === 'bingkai-rec') {
    return (
      <View style={{ width: compact ? size * 1.35 : size * 1.6, maxWidth: '100%', height: compact ? size * 0.85 : size, borderWidth: 2, borderColor: '#FF5A5A', borderRadius: 8, padding: compact ? 3 : 6, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF5A5A' }} />
          <Text style={{ color: '#FF5A5A', fontWeight: '800', fontSize: compact ? 9 : 14 }}>REC</Text>
        </View>
      </View>
    );
  }
  if (sticker.id === 'lingkaran') {
    return <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 4, borderColor: color }} />;
  }
  if (sticker.id === 'kotak') {
    return <View style={{ width: size, height: size, borderWidth: 4, borderColor: color, borderRadius: 8 }} />;
  }
  if (sticker.id === 'gelembung') {
    return (
      <View style={{ width: compact ? size * 1.35 : size * 1.5, maxWidth: '100%', minHeight: size * 0.7, borderRadius: 12, backgroundColor: color, padding: compact ? 3 : 8, overflow: 'hidden', justifyContent: 'center' }}>
        <Text numberOfLines={1} style={{ color: '#0B0D10', fontWeight: '700', fontSize: compact ? 8 : 14 }}>Catatan</Text>
      </View>
    );
  }
  if (sticker.id === 'bintang') {
    return <Text style={{ color, fontSize: size * 0.8, fontWeight: '800' }}>★</Text>;
  }
  if (sticker.id === 'kilau') {
    return <Text style={{ color, fontSize: size * 0.7, fontWeight: '800' }}>✦</Text>;
  }
  if (sticker.id === 'subscribe' || sticker.id === 'follow' || sticker.id === 'like' || sticker.id === 'share') {
    return (
      <View style={{ minWidth: compact ? size * 1.3 : size * 1.8, maxWidth: '100%', height: size * 0.55, borderRadius: 18, backgroundColor: sticker.id === 'subscribe' ? '#FF3B30' : color, alignItems: 'center', justifyContent: 'center', paddingHorizontal: compact ? 4 : 10, overflow: 'hidden' }}>
        <Text numberOfLines={1} style={{ color: sticker.id === 'subscribe' ? '#FFFFFF' : '#0B0D10', fontWeight: '800', fontSize: compact ? 7 : 12 }}>{sticker.name.toUpperCase()}</Text>
      </View>
    );
  }
  if (sticker.id === 'pita' || sticker.id === 'garis-bawah') {
    const barWidth = compact ? size * 1.35 : size * 2.2;
    return (
      <View
        style={{
          width: barWidth,
          maxWidth: '100%',
          height: size * 0.42,
          backgroundColor: 'rgba(11,13,16,0.88)',
          borderLeftWidth: 4,
          borderLeftColor: color,
          justifyContent: 'center',
          paddingHorizontal: compact ? 4 : 10,
          overflow: 'hidden',
        }}
      >
        <Text numberOfLines={1} style={{ color: '#FFFFFF', fontWeight: '800', fontSize: compact ? Math.max(8, size * 0.22) : size * 0.2 }}>
          {sticker.name}
        </Text>
      </View>
    );
  }
  if (sticker.id === 'watermark-off') {
    return (
      <View
        style={{
          minWidth: compact ? size * 1.35 : size * 1.7,
          maxWidth: '100%',
          height: size * 0.72,
          borderRadius: 8,
          backgroundColor: '#F4C27A',
          borderWidth: 2,
          borderColor: '#FFFFFF',
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 4,
          overflow: 'hidden',
        }}
      >
        <Text numberOfLines={1} style={{ color: '#0B0D10', fontWeight: '800', fontSize: compact ? 8 : size * 0.16 }}>
          TANPA
        </Text>
      </View>
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: 12, backgroundColor: 'rgba(11,13,16,0.72)', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color, fontSize: size * 0.38, fontWeight: '800' }}>{sticker.glyph}</Text>
    </View>
  );
}
