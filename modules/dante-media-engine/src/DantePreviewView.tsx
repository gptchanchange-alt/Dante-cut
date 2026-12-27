import { requireNativeViewManager } from 'expo-modules-core';
import { ComponentType } from 'react';

import { DantePreviewViewProps } from './DantePreviewView.types';

export type { DantePreviewViewProps };

const NativeView: ComponentType<DantePreviewViewProps> = requireNativeViewManager(
  'DanteMediaEngine',
  'DantePreviewView'
);

export default function DantePreviewView(props: DantePreviewViewProps) {
  return <NativeView {...props} />;
}
