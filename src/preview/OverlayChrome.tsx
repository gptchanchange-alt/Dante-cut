import { Pressable, Text, View } from 'react-native';

export function OverlayChrome({
  visible,
  guideVertical,
  guideHorizontal,
  onDelete,
  onDuplicate,
  onRotate,
}: {
  visible: boolean;
  guideVertical: boolean;
  guideHorizontal: boolean;
  onDelete: () => void;
  onDuplicate: () => void;
  onRotate: () => void;
}) {
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
      {guideVertical ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: '50%', width: 1, backgroundColor: '#06B6D4' }} /> : null}
      {guideHorizontal ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 1, backgroundColor: '#06B6D4' }} /> : null}
      {visible ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: '18%', right: '18%', top: '22%', bottom: '22%', borderWidth: 2, borderColor: '#FFFFFF' }}>
          <Pressable onPress={onDelete} accessibilityLabel="Hapus overlay" style={handleStyle(-14, undefined, -14, undefined)}>
            <Text style={handleText}>×</Text>
          </Pressable>
          <Pressable onPress={onDuplicate} accessibilityLabel="Duplikat overlay" style={handleStyle(undefined, -14, -14, undefined)}>
            <Text style={handleText}>❐</Text>
          </Pressable>
          <Pressable onPress={onRotate} accessibilityLabel="Putar overlay" style={handleStyle(undefined, -14, undefined, -14)}>
            <Text style={handleText}>↻</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function handleStyle(top?: number, bottom?: number, left?: number, right?: number) {
  return {
    position: 'absolute' as const,
    top,
    bottom,
    left,
    right,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };
}

const handleText = { color: '#111111', fontWeight: '800' as const, fontSize: 14 };
