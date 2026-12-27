import { useRef } from 'react';
import { LayoutChangeEvent, PanResponder, View } from 'react-native';

import { pointerOffsetX } from '../editor/pointer';
import { colors } from './theme';

export function Slider({
  value,
  min,
  max,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const widthRef = useRef(1);
  const ratio = (Math.min(max, Math.max(min, value)) - min) / Math.max(0.0001, max - min);

  const update = (event: unknown) => {
    const locationX = pointerOffsetX(event);
    if (locationX == null || widthRef.current <= 0) return;
    const next = min + (Math.min(widthRef.current, Math.max(0, locationX)) / widthRef.current) * (max - min);
    if (!Number.isFinite(next)) return;
    onChange(next);
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => update(event),
      onPanResponderMove: (event) => update(event),
    })
  ).current;

  return (
    <View
      onLayout={(event: LayoutChangeEvent) => {
        widthRef.current = Math.max(1, event.nativeEvent.layout.width);
      }}
      style={{ height: 28, justifyContent: 'center' }}
      {...responder.panHandlers}
    >
      <View style={{ height: 4, borderRadius: 2, backgroundColor: colors.line }}>
        <View style={{ width: `${ratio * 100}%`, height: 4, borderRadius: 2, backgroundColor: colors.accent }} />
      </View>
      <View
        style={{
          position: 'absolute',
          left: `${ratio * 100}%`,
          marginLeft: -8,
          width: 16,
          height: 16,
          borderRadius: 8,
          backgroundColor: colors.accent,
        }}
      />
    </View>
  );
}
