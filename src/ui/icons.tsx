import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';

import { IconName, statusIcon } from './iconMap';
import { colors } from './theme';

export function AppIcon({
  name,
  size = 18,
  color = colors.text,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  return <Ionicons name={name} size={size} color={color} />;
}

export function StatusBadge({ status }: { status: string }) {
  const icon = statusIcon(status);
  const tone =
    status === 'VERIFIED' || status === 'passed' || status === 'pass' || status === 'done'
      ? colors.accent
      : status === 'BLOCKED' || status === 'failed' || status === 'fail'
        ? colors.danger
        : status === 'IN PROGRESS' || status === 'open'
          ? colors.warning
          : colors.muted;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <AppIcon name={icon} size={16} color={tone} />
      <Text style={{ color: tone, fontWeight: '700', fontSize: 12 }}>{status}</Text>
    </View>
  );
}
