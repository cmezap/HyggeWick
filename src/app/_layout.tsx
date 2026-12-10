import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { useFonts } from 'expo-font';
import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { ActivityIndicator, StyleSheet, View, useColorScheme } from 'react-native';

import AppTabs from '@/components/app-tabs';
import { AppViewportProvider } from '@/components/app-viewport';
import { Colors, Spacing } from '@/theme';
import { EditorialFontsReady } from '@/theme/typography';

void SplashScreen.preventAutoHideAsync().catch(() => {});

const launchArtwork = require('../../assets/images/Hyggewick_icon.png');

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const [fontsLoaded, fontError] = useFonts({
    Literata: require('../../assets/fonts/literata/Literata_600SemiBold.ttf'),
    DMSans: require('../../assets/fonts/dm-sans/DMSans_400Regular.ttf'),
    DMSansSemibold: require('../../assets/fonts/dm-sans/DMSans_600SemiBold.ttf'),
  });
  const waitingForFonts = !fontsLoaded && !fontError;

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <EditorialFontsReady.Provider value={fontsLoaded}>
        <View style={styles.root} onLayout={() => { void SplashScreen.hideAsync().catch(() => {}); }}>
          <View style={styles.root} importantForAccessibility={waitingForFonts ? 'no-hide-descendants' : 'auto'}>
            <AppViewportProvider><AppTabs /></AppViewportProvider>
          </View>
          {waitingForFonts ? (
            <View style={styles.launch} accessibilityLabel="Cargando HyggeWick" accessible>
              <Image source={launchArtwork} style={styles.artwork} contentFit="contain" accessible={false} />
              <ActivityIndicator style={styles.indicator} color={Colors.dark.accent} />
            </View>
          ) : null}
        </View>
      </EditorialFontsReady.Provider>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  launch: { ...StyleSheet.absoluteFill, backgroundColor: Colors.dark.background, alignItems: 'center', justifyContent: 'center' },
  artwork: { width: 136, height: 136 },
  indicator: { position: 'absolute', top: '50%', marginTop: 68 + Spacing.three },
});
