import { useRouter, type ErrorBoundaryProps } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText as Text } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { DuelSession } from '@/features/duel/duel-session';
import { SurfaceScheme } from '@/hooks/use-theme';
import { Colors, Spacing } from '@/theme';

export default function DuelScreen() {
  const focused = useIsFocused();
  return focused ? <Duel /> : null;
}

// A failed dynamic import (including CanvasKit on web) throws through Suspense.
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const focused = useIsFocused();
  return focused ? <Duel retry={retry} /> : null;
}

function Duel({ retry }: { retry?: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [error, setError] = useState(retry ? 'No se pudo abrir el escenario del duelo.' : '');
  const exit = useCallback(() => router.replace('/activity'), [router]);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      exit();
      return true;
    });
    return () => back.remove();
  }, [exit]);

  return <SurfaceScheme.Provider value="dark">
    <GestureHandlerRootView style={s.root}>
      {error ? <View style={s.error}>
        <Text accessibilityRole="alert" style={s.message}>{error}</Text>
        <Button title="Recargar partida" onPress={retry ?? (() => setError(''))} />
        <Button title="Volver a Progreso" variant="secondary" onPress={exit} />
      </View> : <DuelSession exit={exit} onError={setError} />}
      <Pressable accessibilityRole="button" accessibilityLabel="Salir del duelo y volver a Progreso"
        onPress={exit} style={({ pressed }) => [s.close, { top: insets.top + 6, right: insets.right + 9 }, pressed && { opacity: .65 }]}>
        <Text style={s.cross} allowFontScaling={false}>×</Text>
      </Pressable>
    </GestureHandlerRootView>
  </SurfaceScheme.Provider>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.dark.background },
  close: { position: 'absolute', alignItems: 'center', justifyContent: 'center',
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#160F1ED9', borderColor: '#DBAC62', borderWidth: 1.5 },
  cross: { fontSize: 29, lineHeight: 33, color: '#FFE0A1' },
  error: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  message: { textAlign: 'center' },
});
