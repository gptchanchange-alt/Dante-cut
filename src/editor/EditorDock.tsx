import { Pressable, ScrollView, Text, View } from 'react-native';

import { AppIcon } from '../ui/icons';
import { IconName } from '../ui/iconMap';
import { colors } from '../ui/theme';
import { DOCK_ACTIONS, DockCategoryId, MAIN_DOCK } from './dockCatalog';

export function EditorDock({
  category,
  onCategory,
  onAction,
}: {
  category: DockCategoryId | null;
  onCategory: (id: DockCategoryId | null) => void;
  onAction: (id: string) => void;
}) {
  const actions = category ? DOCK_ACTIONS[category] : [];
  return (
    <View style={{ backgroundColor: '#0E0E12', borderTopWidth: 1, borderTopColor: colors.line }}>
      {category ? (
        <View style={{ borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, marginBottom: 6 }}>
            <Text style={{ color: colors.text, fontWeight: '800', flex: 1 }}>{MAIN_DOCK.find((item) => item.id === category)?.label}</Text>
            <Pressable onPress={() => onCategory(null)} accessibilityLabel="Tutup menu">
              <AppIcon name="close" size={18} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8, gap: 2, alignItems: 'center' }}>
            {actions.map((action, index) => (
              <View key={action.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
                {index > 0 && index % 6 === 0 ? <View style={{ width: 1, height: 28, backgroundColor: colors.line, marginHorizontal: 6 }} /> : null}
                <Pressable
                  onPress={() => onAction(action.id)}
                  accessibilityLabel={action.label}
                  style={{ width: 88, minHeight: 68, alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 4 }}
                >
                  <AppIcon name={action.icon as IconName} size={20} color={colors.text} />
                  <Text
                    numberOfLines={2}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                    style={{ color: colors.text, fontSize: 11, fontWeight: '700', textAlign: 'center', width: 84, lineHeight: 13 }}
                  >
                    {action.label}
                  </Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 6, alignItems: 'center' }}>
        {MAIN_DOCK.map((item) => {
          const active = category === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => onCategory(active ? null : item.id)}
              accessibilityLabel={item.label}
              style={{ width: 72, minHeight: 62, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 2 }}
            >
              <AppIcon name={item.icon as IconName} size={20} color={active ? colors.accent : colors.text} />
              <Text
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={{ color: active ? colors.accent : colors.text, fontSize: 10, fontWeight: '800', width: 68, textAlign: 'center', lineHeight: 12 }}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
