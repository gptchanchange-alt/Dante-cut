import { Pressable, Text, View } from 'react-native';

import { colors } from './theme';

export function StepSlider<T extends string | number>({
  steps,
  value,
  onChange,
  format,
}: {
  steps: readonly T[];
  value: T;
  onChange: (value: T) => void;
  format?: (value: T) => string;
}) {
  const index = Math.max(0, steps.indexOf(value));
  const ratio = steps.length <= 1 ? 0 : index / (steps.length - 1);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ height: 28, justifyContent: 'center' }}>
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
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {steps.map((step) => (
          <Pressable key={String(step)} onPress={() => onChange(step)} hitSlop={8}>
            <Text style={{ color: step === value ? colors.accent : colors.muted, fontWeight: step === value ? '800' : '600', fontSize: 12 }}>
              {format ? format(step) : String(step)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
