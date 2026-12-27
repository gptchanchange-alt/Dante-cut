import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { EditorWorkspace } from '../screens/EditorWorkspace';
import { HomeScreen } from '../screens/HomeScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { SYSTEM_BAR_COLOR, useSafeAreaPadding } from '../ui/safeArea';
import { colors } from '../ui/theme';
import { AppStateProvider, useAppState } from './AppState';

function CurrentScreen() {
  const { route } = useAppState();
  if (route === 'editor') return <EditorWorkspace />;
  if (route === 'settings') return <SettingsScreen />;
  return <HomeScreen />;
}

function Shell() {
  const { ready, error, route } = useAppState();
  const safe = useSafeAreaPadding();
  const [fontsLoaded] = useFonts({
    ...Ionicons.font,
    Montserrat: require('../../assets/fonts/Montserrat.ttf'),
    Poppins: require('../../assets/fonts/Poppins-Regular.ttf'),
    BebasNeue: require('../../assets/fonts/BebasNeue-Regular.ttf'),
    PlayfairDisplay: require('../../assets/fonts/PlayfairDisplay.ttf'),
    Oswald: require('../../assets/fonts/Oswald.ttf'),
    Inter: require('../../assets/fonts/Inter.ttf'),
    RobotoMono: require('../../assets/fonts/RobotoMono.ttf'),
    PlusJakartaSans: require('../../assets/fonts/PlusJakartaSans.ttf'),
    Bangers: require('../../assets/fonts/Bangers-Regular.ttf'),
    Pacifico: require('../../assets/fonts/Pacifico-Regular.ttf'),
  });

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.body.style.backgroundColor = SYSTEM_BAR_COLOR;
    }
  }, []);

  if (!ready || !fontsLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', paddingTop: safe.top, paddingBottom: safe.bottom }}>
        <ActivityIndicator color={colors.accent} />
        {error ? <Text style={{ color: colors.danger, marginTop: 12 }}>{error}</Text> : null}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style="light" />
      {error ? (
        <Text style={{ color: colors.danger, paddingHorizontal: 16, paddingTop: route === 'editor' ? 4 : safe.top + 8 }}>{error}</Text>
      ) : null}
      <CurrentScreen />
    </View>
  );
}

export default function AppRoot() {
  return (
    <SafeAreaProvider>
      <AppStateProvider>
        <Shell />
      </AppStateProvider>
    </SafeAreaProvider>
  );
}
