import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { Borders, Radii, Spacing } from '@/theme';

export function BookPageCountTip() {
  const theme = useTheme();
  return (
    <View style={[styles.tip, { backgroundColor: theme.surfaceSelected, borderColor: theme.borderSelected }]}>
      <SymbolView name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
        size={20} tintColor={theme.accent} accessible={false} />
      <View style={styles.copy}>
        <ThemedText type="smallBold" themeColor="accent">Dale forma a tu progreso</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Añade el total de páginas para calcular cuánto llevas leído. Registra páginas en tus sesiones para ver cómo avanza tu lectura en los gráficos.
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tip: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two, padding: Spacing.two,
    borderRadius: Radii.medium, borderWidth: Borders.subtle },
  copy: { flex: 1, minWidth: 0, gap: Spacing.one },
});
