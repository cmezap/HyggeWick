import { DarkTheme, DefaultTheme, ThemeProvider, usePathname } from 'expo-router';
import { useFonts } from 'expo-font';
import regularSymbolsFont from 'expo-symbols/androidWeights/regular';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, View, useColorScheme } from 'react-native';

import { ShelfWidgetProvider } from '@/components/shelf-widget';
import AppTabs from '@/components/app-tabs';
import { AppViewportProvider } from '@/components/app-viewport';
import { LaunchReady, LaunchScene } from '@/components/launch-scene';
import { getLibraryViewPreferences } from '@/features/library/book-repository';
import { invalidateLibraryFiles } from '@/features/library/document-storage';
import { preloadLibraryArtwork } from '@/features/library/library-artwork';
import { Colors } from '@/theme';
import { EditorialFontsReady } from '@/theme/typography';

void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const pathname = usePathname();
  const [fontsLoaded, fontError] = useFonts({
    Literata: require('../../assets/fonts/literata/Literata_600SemiBold.ttf'),
    DMSans: require('../../assets/fonts/dm-sans/DMSans_400Regular.ttf'),
    DMSansSemibold: require('../../assets/fonts/dm-sans/DMSans_600SemiBold.ttf'),
    ...(Platform.OS !== 'ios' ? { [regularSymbolsFont.name]: { uri: regularSymbolsFont.font } } : {}),
  });
  useEffect(() => {
    void preloadLibraryArtwork();
    void getLibraryViewPreferences().catch(() => {});
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') invalidateLibraryFiles();
    });
    return () => subscription.remove();
  }, []);
  const [launching, setLaunching] = useState(true);
  const [homeReady, setHomeReady] = useState(false);
  const markHomeReady = useCallback(() => setHomeReady(true), []);
  const finishLaunch = useCallback(() => setLaunching(false), []);

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <EditorialFontsReady.Provider value={fontsLoaded}>
        <View style={styles.root} onLayout={() => { void SplashScreen.hideAsync().catch(() => {}); }}>
          <View style={styles.root} pointerEvents={launching ? 'none' : 'auto'} accessibilityElementsHidden={launching}
            importantForAccessibility={launching ? 'no-hide-descendants' : 'auto'}>
            <LaunchReady.Provider value={markHomeReady}>
              <ShelfWidgetProvider ready={!launching}>
                <AppViewportProvider><AppTabs /></AppViewportProvider>
              </ShelfWidgetProvider>
            </LaunchReady.Provider>
          </View>
          {launching && <LaunchScene fontsReady={fontsLoaded || !!fontError}
            homeReady={pathname !== '/' || homeReady} onFinish={finishLaunch} />}
        </View>
      </EditorialFontsReady.Provider>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.dark.background },
});
