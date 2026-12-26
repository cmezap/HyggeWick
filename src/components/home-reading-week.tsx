import { Link } from 'expo-router';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { useAppViewport } from '@/components/app-viewport';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { localDateKey, shiftDateKey } from '@/features/profile/reading-streak';
import { Radii, Spacing, Typography } from '@/theme';

const weekdays = ['do', 'lu', 'ma', 'mi', 'ju', 'vi', 'sá'];
const fullDate = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
const activeFlame = require('../../assets/images/streak-flame-active.png');
const inactiveFlame = require('../../assets/images/streak-flame-inactive.png');
const bestStreakCandle = require('../../assets/images/streak-best-candle.png');

export function HomeReadingWeek({ activeDays, bestStreak }: {
  activeDays: readonly string[];
  bestStreak: number;
}) {
  const theme = useTheme();
  const { compactPortrait } = useAppViewport();
  const today = localDateKey();
  const active = new Set(activeDays);
  const days = Array.from({ length: 7 }, (_, index) => {
    const key = shiftDateKey(today, index - 6);
    const date = new Date(`${key}T12:00:00`);
    return { key, label: weekdays[date.getDay()], description: fullDate.format(date), read: active.has(key), today: key === today };
  });
  const count = days.filter((day) => day.read).length;
  const bestStreakLabel = `${bestStreak} ${bestStreak === 1 ? 'día' : 'días'}`;

  return (
    <View style={[styles.panel, { backgroundColor: theme.readingWeekSurface, borderColor: theme.border }]}>
      <ThemedText accessibilityRole="header" type="subtitle" style={[styles.heading, compactPortrait && styles.phoneHeading]}>Tu semana de lectura</ThemedText>
      <View style={styles.summary}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.dayCount}>{count} de 7 días con lectura</ThemedText>
        <View accessible accessibilityLabel={`Racha máxima, ${bestStreakLabel}`}
          style={[styles.bestStreak, { backgroundColor: theme.surfaceElevated }]}>
          <Image source={bestStreakCandle} contentFit="contain" style={styles.candle} accessible={false} />
          <View style={styles.bestStreakCopy}>
            <ThemedText type="small" themeColor="accentLavender">Racha máxima</ThemedText>
            <ThemedText type="smallBold">{bestStreakLabel}</ThemedText>
          </View>
        </View>
      </View>
      <View style={[styles.week, compactPortrait && styles.phoneWeek]}>
        {days.map((day) => (
          <View key={day.key} accessible accessibilityLabel={`${day.today ? 'Hoy, ' : ''}${day.description}, ${day.read ? 'con lectura' : 'sin lectura'}`}
            style={styles.day}>
            <ThemedText type={day.today ? 'smallBold' : 'small'}>{day.label}</ThemedText>
            <View style={[styles.flameFrame, day.today && { borderColor: theme.accentLavender }]}>
              <Image source={day.read ? activeFlame : inactiveFlame} contentFit="contain" style={styles.flame} accessible={false} />
            </View>
          </View>
        ))}
      </View>
      <View style={styles.footer}>
        <Link href="/activity" asChild>
          <Button title="Ver progreso" variant="ghost" size="small"
            style={StyleSheet.flatten([styles.action, compactPortrait && styles.phoneAction, { backgroundColor: theme.surfaceElevated }])} />
        </Link>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { minWidth: 0, gap: Spacing.two + Spacing.one, paddingVertical: Spacing.three, borderRadius: Radii.large, borderWidth: StyleSheet.hairlineWidth },
  heading: { ...Typography.subtitle, marginHorizontal: Spacing.three },
  phoneHeading: { fontSize: 19, lineHeight: 26 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginHorizontal: Spacing.three },
  dayCount: { flex: 1, minWidth: 0 },
  bestStreak: { maxWidth: '58%', flexDirection: 'row', alignItems: 'center', gap: Spacing.one, borderRadius: Radii.medium, paddingVertical: Spacing.one, paddingRight: Spacing.two },
  bestStreakCopy: { flexShrink: 1, minWidth: 0 },
  candle: { width: 28, height: 28 },
  week: { flexDirection: 'row', width: '80%', alignSelf: 'center', justifyContent: 'space-between', gap: Spacing.one },
  phoneWeek: { width: '92%' },
  day: { flex: 1, minWidth: 0, maxWidth: 34, alignItems: 'center', gap: Spacing.one },
  flameFrame: { width: '100%', aspectRatio: 1, justifyContent: 'center', borderWidth: 1, borderColor: 'transparent', borderRadius: Radii.pill },
  flame: { width: '100%', height: '100%' },
  footer: { marginHorizontal: Spacing.three },
  action: { alignSelf: 'flex-start' },
  phoneAction: { borderRadius: Radii.pill, paddingHorizontal: Spacing.three + Spacing.one },
});
