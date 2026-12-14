import { StyleSheet, View } from 'react-native';
import { ThemedText as Text } from '@/components/themed-text';
import type { ReadingOverview } from '@/features/library/book-repository';
import { useTheme } from '@/hooks/use-theme';
import { Spacing } from '@/theme';
import type { Progress } from './repository';

export function LibrarySummary({ overview, favorites, data, wide }: {
  overview: ReadingOverview; favorites: number; data: Progress; wide: boolean;
}) {
  const theme = useTheme();
  const best = data.activity.bestStreak;
  const metrics = [
    ['Pendientes', overview.pendingBooks], ['Leyendo', overview.readingBooks],
    ['Terminados', overview.finishedBooks], ['Frases guardadas', data.phrases],
    ['Notas', data.notes], ['Marcadores', data.bookmarks],
    ['Mejor racha', best + (best === 1 ? ' día' : ' días')], ['Favoritos', favorites],
  ] as const;
  return <View style={styles.summary}>
    <View style={styles.heading}>
      <Text type="subtitle">Tu biblioteca</Text>
      <Text type="smallBold" themeColor="accent">{overview.totalBooks} {overview.totalBooks === 1 ? 'libro' : 'libros'}</Text>
    </View>
    <View style={styles.metrics}>
      {metrics.map(([label, value], i) => <View key={label} style={[styles.metric, {
        width: wide ? '25%' : '50%', borderColor: theme.divider,
      }]}>
        <Text type="subtitle" themeColor={i < 4 ? 'accent' : 'text'}>{value}</Text>
        <Text type="small" themeColor="textSecondary">{label}</Text>
      </View>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  summary: { gap: Spacing.three },
  heading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.two },
  metrics: { flexDirection: 'row', flexWrap: 'wrap' },
  metric: { gap: Spacing.one, borderTopWidth: 1, padding: Spacing.two },
});
