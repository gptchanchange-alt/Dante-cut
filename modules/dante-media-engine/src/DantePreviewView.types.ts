import { StyleProp, ViewStyle } from 'react-native';

import { PlaybackStatusEvent } from './DanteMediaEngine.types';

export type DantePreviewViewProps = {
  sourceUri?: string | null;
  paused?: boolean;
  seekToUs?: number;
  muted?: boolean;
  playbackSpeed?: number;
  pitch?: number;
  volume?: number;
  videoEffectsJson?: string;
  audioJson?: string;
  usingProxy?: boolean;
  reverse?: boolean;
  style?: StyleProp<ViewStyle>;
  onPlaybackStatus?: (event: { nativeEvent: PlaybackStatusEvent }) => void;
};
