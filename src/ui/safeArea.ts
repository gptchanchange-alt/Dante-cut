import { Platform, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const SYSTEM_BAR_COLOR = '#0B0F14';

export function topSafePadding(
  insetTop: number,
  os: typeof Platform.OS = Platform.OS,
  statusBarHeight: number | null | undefined = StatusBar.currentHeight
): number {
  const fallback = os === 'android' ? (statusBarHeight ?? 28) : os === 'web' ? 12 : 0;
  return Math.max(Number.isFinite(insetTop) ? insetTop : 0, fallback);
}

export function bottomSafePadding(insetBottom: number, os: typeof Platform.OS = Platform.OS): number {
  const fallback = os === 'android' ? 16 : os === 'web' ? 8 : 0;
  return Math.max(Number.isFinite(insetBottom) ? insetBottom : 0, fallback);
}

export function useSafeAreaPadding() {
  const insets = useSafeAreaInsets();
  return {
    top: topSafePadding(insets.top),
    bottom: bottomSafePadding(insets.bottom),
    left: Math.max(0, insets.left),
    right: Math.max(0, insets.right),
    insets,
  };
}
