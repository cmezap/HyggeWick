import { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { ThemedText as Text } from '@/components/themed-text';
import { Surface } from '@/components/ui';
import { formatReadingTime } from '@/features/library/book-repository';
import { localDateKey, shiftDateKey } from '@/features/profile/reading-streak';
import { useTheme } from '@/hooks/use-theme';
import { Spacing } from '@/theme';

const shortMonth = new Intl.DateTimeFormat('es', { month: 'short' });
const fullDate = new Intl.DateTimeFormat('es', { dateStyle: 'long' });
const cell = 12;
const stride = cell + 3;

export function ReadingActivityCalendar({ days }: { days: readonly { date: string; seconds: number }[] }) {
  const theme = useTheme();
  const today = localDateKey();
  const [selected, setSelected] = useState<string>();
  const scroll = useRef<ScrollViewInstance>(null);
  const { weeks, durations } = useMemo(() => {
    const first = shiftDateKey(today, -364);
    const weekday = (new Date(first + 'T12:00:00').getDay() + 6) % 7;
    return {
      durations: new Map(days.map(day => [day.date, day.seconds])),
      weeks: Array.from({ length: 53 }, (_, week) =>
        Array.from({ length: 7 }, (_, day) => shiftDateKey(first, week * 7 + day - weekday))),
    };
  }, [days, today]);
  const colors = [theme.surfaceSelected, theme.accentLavender + '55', theme.accentLavender + 'AA', theme.accentLavender, theme.accent];
  const describe = (date: string) => fullDate.format(new Date(date + 'T12:00:00')) + ' · ' +
    (durations.get(date) ? formatReadingTime(durations.get(date)!) : 'Sin tiempo registrado');

  return <Surface variant="elevated" style={s.panel}>
    <Text type="subtitle" accessibilityRole="header">Calendario de lectura</Text>
    <ScrollView horizontal ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
      <View>
        <View style={s.months}>{weeks.map((week, index) => {
          const date = week[0]!;
          if (index > 0 && date.slice(0, 7) === weeks[index - 1]![0]!.slice(0, 7)) return null;
          return <Text key={date} type="small" themeColor="textMuted" style={[s.month, { left: index * stride }]}>
            {shortMonth.format(new Date(date + 'T12:00:00')).replace('.', '')}
          </Text>;
        })}</View>
        <View style={s.weeks}>{weeks.map(week => <View key={week[0]} style={s.week}>
          {week.map(date => {
            if (date > today || date < shiftDateKey(today, -364)) return <View key={date} style={s.cell} />;
            const seconds = durations.get(date) ?? 0;
            const level = seconds === 0 ? 0 : seconds < 600 ? 1 : seconds < 1800 ? 2 : seconds < 3600 ? 3 : 4;
            return <Pressable key={date} accessibilityRole="button" accessibilityLabel={describe(date)}
              accessibilityState={{ selected: date === selected }} onPress={() => setSelected(date)}
              style={[s.cell, { backgroundColor: colors[level] },
                date === (selected ?? today) && { borderColor: theme.text, borderWidth: 1 }]} />;
          })}
        </View>)}</View>
      </View>
    </ScrollView>
    <View style={s.legend}>
      <Text type="small" themeColor="textMuted">Menos</Text>
      {colors.map((color, index) => <View key={index} style={[s.cell, { backgroundColor: color }]} />)}
      <Text type="small" themeColor="textMuted">Más</Text>
    </View>
    <Text type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">{describe(selected ?? today)}</Text>
  </Surface>;
}

const s = StyleSheet.create({
  panel: { gap: Spacing.two },
  months: { height: 22 },
  month: { position: 'absolute', fontSize: 11 },
  weeks: { flexDirection: 'row', gap: 3 },
  week: { gap: 3 },
  cell: { width: cell, height: cell, borderRadius: 3 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, alignSelf: 'flex-end' },
});
