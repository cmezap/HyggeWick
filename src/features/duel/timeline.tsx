import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ReadingConstellation } from '@/components/reading-constellation';
import { ThemedText as Text } from '@/components/themed-text';
import { Button, ProgressBar, Surface } from '@/components/ui';
import { readingPeriods } from './reading-periods';
import { localDateKey } from '@/features/profile/reading-streak';
import { Spacing } from '@/theme';
import type { Progress } from './repository';

export function Timeline({ data }: { data: Progress }) {
  const [period, setPeriod] = useState<7 | 28>(7);
  const [width, setWidth] = useState(0);
  const [detail, setDetail] = useState<string>();
  const groups = readingPeriods(localDateKey(), period, data.days, data.visits);
  const minutes = Math.floor(groups.reduce((sum, day) => sum + day.seconds, 0) / 60);
  const goal = period * data.goals.minutes;

  return <Surface variant="subtle" style={s.surface}>
    <View style={s.row}>
      <Text type="subtitle">Constelación de lectura</Text>
      <View style={s.row}>
        {([7, 28] as const).map(n => <Button key={n} size="small" title={`${n} días`}
          accessibilityState={{ selected: period === n }} variant={period === n ? 'secondary' : 'ghost'}
          onPress={() => { if (period !== n) { setDetail(undefined); setPeriod(n); } }} />)}
      </View>
    </View>
    <View onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && <ReadingConstellation key={period} visible days={groups} timeDays={groups}
        fit onDetail={setDetail} ranges={period === 28 ? groups : undefined} viewportWidth={width} />}
    </View>
    <Text type="small" themeColor={detail ? 'accent' : 'textSecondary'} accessibilityLiveRegion="polite"
      numberOfLines={2} adjustsFontSizeToFit style={s.caption}>
      {detail ?? (period === 28 ? 'Totales cada 5 días · El último punto reúne 3 días.' : 'Toca una estrella para ver las páginas y los minutos de ese día.')}
    </Text>
    {data.goals.unit === 'minutes' ? <>
      <Text type="small" numberOfLines={1} adjustsFontSizeToFit themeColor="textSecondary">Meta de {period} días · {minutes} de {goal} min · {Math.floor(100 * minutes / goal)} %</Text>
      <ProgressBar value={minutes} max={goal} accessibilityLabel="Meta de lectura" size="medium" />
    </> : <Text type="small" themeColor="textSecondary">{minutes} min de lectura en los últimos {period} días</Text>}
  </Surface>;
}

const s = StyleSheet.create({
  caption: { height: 40, lineHeight: 20 },
  surface: { flexGrow: 1.6, flexShrink: 1, minWidth: 0, gap: Spacing.two, padding: Spacing.three },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
});
