import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import type { BookReadingDay } from '@/features/profile/profile-repository';
import { Spacing } from '@/theme';

const plotBottom = 142;
const plotHeight = 100;
const inset = 28;
const goldStar = require('../../assets/images/constellation-star-gold.png');
const lavenderStar = require('../../assets/images/constellation-star-lavender.png');

export function ReadingConstellation({ days, viewportWidth }: { days: readonly BookReadingDay[]; viewportWidth: number }) {
  const theme = useTheme();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const visibleDays = days.slice(0, 14).reverse();
  const width = Math.max(viewportWidth, 180, visibleDays.length * 58);
  const peak = Math.max(1, ...visibleDays.map((day) => day.pages.length));
  const points = visibleDays.map((day, index) => ({
    day,
    x: visibleDays.length === 1 ? width / 2 : inset + (width - inset * 2) * index / (visibleDays.length - 1),
    y: plotBottom - day.pages.length / peak * plotHeight,
    date: new Date(`${day.date}T12:00:00`),
  }));
  const selected = points.find(({ day }) => day.date === selectedDate);

  if (!days.length) {
    return <ThemedText type="small" themeColor="textMuted">Tu primera estrella aparecerá cuando leas páginas nuevas de este libro.</ThemedText>;
  }

  return <>
    <ScrollView horizontal>
      <View style={[styles.plot, { width }]}>
        <View pointerEvents="none" style={[styles.baseline, { backgroundColor: theme.divider }]} />
        {points.slice(1).map((point, index) => {
          const previous = points[index];
          const dx = point.x - previous.x;
          const dy = point.y - previous.y;
          const length = Math.hypot(dx, dy);
          return <View key={point.day.date} pointerEvents="none" style={[styles.line, {
            width: length, left: (point.x + previous.x - length) / 2, top: (point.y + previous.y) / 2,
            backgroundColor: theme.accentLavender, transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
          }]} />;
        })}
        {points.map(({ day, x, y, date }) => {
          const isSelected = selectedDate === day.date;
          return <View key={day.date} pointerEvents="box-none" style={[styles.point, { left: x - inset, top: y - 22, bottom: 0 }]}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${day.pages.length} páginas registradas el ${date.toLocaleDateString('es-CO')}`}
              onPress={() => setSelectedDate(isSelected ? null : day.date)} style={styles.marker}>
              <ThemedText type="smallBold" themeColor={isSelected ? 'accent' : 'text'} style={styles.count}>{day.pages.length}</ThemedText>
              <Image source={isSelected ? lavenderStar : goldStar} contentFit="contain"
                style={styles.star} accessible={false} />
            </Pressable>
            <ThemedText type="small" themeColor="textMuted" style={styles.date}>
              {day.date.slice(8)}/{day.date.slice(5, 7)}
            </ThemedText>
          </View>;
        })}
      </View>
    </ScrollView>
    {selected ? <ThemedText type="small" themeColor="textSecondary">
      {selected.date.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })} · {selected.day.pages.length === 1 ? '1 página' : `${selected.day.pages.length} páginas`}
    </ThemedText> : null}
    <ThemedText type="small" themeColor="textMuted">
      {days.length > 14 ? 'Últimas 14 fechas con actividad. ' : ''}Cada página cuenta el día de su primera visita.
    </ThemedText>
  </>;
}

const styles = StyleSheet.create({
  plot: { height: plotBottom + 30 },
  baseline: { position: 'absolute', left: 0, right: 0, top: plotBottom, height: 1 },
  line: { position: 'absolute', height: 2, opacity: 0.6 },
  point: { position: 'absolute', width: inset * 2, alignItems: 'center', justifyContent: 'space-between' },
  marker: { height: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  star: { width: 24, height: 24 },
  count: { position: 'absolute', bottom: 35 },
  date: { fontVariant: ['tabular-nums'] },
});
