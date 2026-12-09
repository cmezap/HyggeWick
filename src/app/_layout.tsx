import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { EditorialFontsReady } from '@/theme/typography';

SplashScreen.preventAutoHideAsync();

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const [fontsLoaded] = useFonts({
    Literata: require('../../assets/fonts/literata/Literata_600SemiBold.ttf'),
    DMSans: require('../../assets/fonts/dm-sans/DMSans_400Regular.ttf'),
    DMSansSemibold: require('../../assets/fonts/dm-sans/DMSans_600SemiBold.ttf'),
  });
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <EditorialFontsReady.Provider value={fontsLoaded}>
        <AnimatedSplashOverlay />
        <AppTabs />
      </EditorialFontsReady.Provider>
    </ThemeProvider>
  );
}
