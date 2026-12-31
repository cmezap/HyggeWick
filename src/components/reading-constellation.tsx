import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { cancelAnimation, Easing, Extrapolation, interpolate, useAnimatedStyle, useReducedMotion,
  useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { type BookReadingTimeDay } from '@/features/library/book-repository';
import type { BookReadingDay } from '@/features/profile/profile-repository';
import { useTheme } from '@/hooks/use-theme';
import { Spacing } from '@/theme';

const plotTop = 28;
const plotHeight = 108;
const plotBottom = plotTop + plotHeight;
export const constellationHeight = plotBottom + 34;
const axisWidth = 46;
const goldStar = require('../../assets/images/constellation-star-gold.png');
const lavenderStar = require('../../assets/images/constellation-star-lavender.png');
const sessionBlue = '#9CE4FF';
const sessionLine = '#43B4ED';
const pageGold = '#F1CC80';
const pageLine = '#DAAA61';
const ticks = [0, 0.5, 1];
const formatMinutes = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
type ReadingPoint = { id: string; date: string; value: number; kind: 'pages' | 'time' };
type PlotPoint = ReadingPoint & { x: number; y: number; column: number };

const axisFraction = (kind: ReadingPoint['kind'], fraction: number) => kind === 'time' ? 1 - fraction : fraction;

function ConstellationLine({ from, to, color, timeline }: {
  from: PlotPoint; to: PlotPoint; color: string; timeline: SharedValue<number>;
}) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  const start = from.column + 0.27;
  const end = to.column;
  const reveal = useAnimatedStyle(() => {
    const fraction = interpolate(timeline.value, [start, end], [0, 1], Extrapolation.CLAMP);
    return { opacity: fraction > 0 ? 0.66 : 0, transform: [{ scaleX: Math.max(0.001, fraction) }] };
  });

  return <View pointerEvents="none" style={[styles.lineTrack, {
    width: length, left: from.x, top: from.y - 1, transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
  }]}>
    <Animated.View style={[styles.lineFill, { backgroundColor: color }, reveal]} />
  </View>;
}

function ConstellationStar({ point, selected, timeline }: {
  point: PlotPoint; selected: boolean; timeline: SharedValue<number>;
}) {
  const { column, kind } = point;
  const pop = useAnimatedStyle(() => {
    const elapsed = timeline.value - column;
    return {
      opacity: interpolate(elapsed, [0, 0.12], [0, 1], Extrapolation.CLAMP),
      transform: [{ scale: interpolate(elapsed, [0, 0.24, 0.43, 0.64], [0.91, 1.38, 0.96, 1], Extrapolation.CLAMP) }],
    };
  });
  const glow = useAnimatedStyle(() => {
    const elapsed = timeline.value - column;
    return { opacity: interpolate(elapsed, [0, 0.2, 0.78], [0, 0.8, 0], Extrapolation.CLAMP),
      transform: [{ scale: interpolate(elapsed, [0, 0.78], [0.92, 1.6], Extrapolation.CLAMP) }] };
  });
  const source = kind === 'pages' ? goldStar : lavenderStar;
  const tint = kind === 'time' ? sessionBlue : undefined;

  return <View pointerEvents="none" style={[styles.marker, { top: point.y - 16 }]}>
    <Animated.View style={[styles.glow, glow]}>
      <Image source={source} tintColor={tint} contentFit="contain" style={StyleSheet.absoluteFill} accessible={false} />
    </Animated.View>
    <Animated.View style={pop}>
      <Image source={source} tintColor={tint} contentFit="contain"
        style={[styles.star, kind === 'time' && styles.timeStar, selected && styles.selectedStar]} accessible={false} />
    </Animated.View>
  </View>;
}

export function ReadingConstellation({ days, timeDays, viewportWidth, visible, fit = false, ranges, onDetail }: {
  days: readonly (BookReadingDay | { date: string; count: number })[];
  fit?: boolean;
  onDetail?: (detail: string | undefined) => void;
  ranges?: readonly { date: string; end: string }[];
  timeDays: readonly BookReadingTimeDay[];
  viewportWidth: number;
  visible: boolean;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const timeline = useSharedValue(reducedMotion ? 14 : 0);
  const animatedDays = useRef(0);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const dates = [...new Set([...days.map((day) => day.date), ...timeDays.map((day) => day.date)])].sort().slice(-14);
  const dateCount = dates.length;
  useEffect(() => {
    if (reducedMotion || dateCount < animatedDays.current) {
      animatedDays.current = dateCount;
      timeline.value = dateCount;
      return;
    }
    if (!visible || dateCount === animatedDays.current) return;
    const added = dateCount - animatedDays.current;
    animatedDays.current = dateCount;
    timeline.value = withTiming(dateCount, { duration: Math.min(2400, added * 280), easing: Easing.linear });
  }, [dateCount, reducedMotion, timeline, visible]);
  useEffect(() => () => { cancelAnimation(timeline); animatedDays.current = 0; }, [timeline]);
  const entries = dates.flatMap<ReadingPoint>((date) => {
    const pages = days.find((day) => day.date === date);
    const time = timeDays.find((day) => day.date === date);
    return [
      ...(pages ? [{ id: date, date, value: 'count' in pages ? pages.count : pages.pages.length, kind: 'pages' as const }] : []),
      ...(time ? [{ id: `time-${date}`, date, value: time.seconds, kind: 'time' as const }] : []),
    ];
  });
  const scale = {
    pages: Math.ceil(Math.max(1, ...entries.filter((point) => point.kind === 'pages').map((point) => point.value)) / 2) * 2,
    time: Math.ceil(Math.max(1, ...entries.filter((point) => point.kind === 'time').map((point) => point.value)) / 60) * 60,
  };
  const width = fit ? viewportWidth : Math.max(viewportWidth, axisWidth * 2 + dates.length * 44);
  const graphWidth = Math.max(0, width - axisWidth * 2);
  const columnWidth = graphWidth / Math.max(1, dates.length);
  const points = entries.map((point) => {
    const column = dates.indexOf(point.date);
    return { ...point, column, x: axisWidth + columnWidth * (column + 0.5),
      y: plotBottom - plotHeight * axisFraction(point.kind, point.value / scale[point.kind]) };
  });
  const selected = points.filter((point) => point.date === selectedDate);
  const formatDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long' });
  const describeDate = (date: string) => {
    const end = ranges?.find(range => range.date === date)?.end;
    return end ? `${formatDate(date)} – ${formatDate(end)}` : formatDate(date);
  };
  const describe = (point: ReadingPoint) => point.kind === 'pages'
    ? `${point.value} ${point.value === 1 ? 'página nueva' : 'páginas nuevas'}`
    : `${formatMinutes.format(point.value / 60)} min de lectura`;

  return <View style={styles.section}>
    {!points.length ? <ThemedText type="small" themeColor="textMuted">
      Tu primera estrella aparecerá cuando leas este libro.
    </ThemedText> : <ScrollView horizontal scrollEnabled={!fit} showsHorizontalScrollIndicator={!fit}>
      <View style={[styles.plot, { width }]}>
        {ticks.map((tick) => {
          const y = plotBottom - tick * plotHeight;
          return <View key={tick} pointerEvents="none" style={[styles.gridRow, { top: y - 9 }]}>
            <ThemedText type="small" style={[styles.axisLabel, { color: pageGold }]}>{days.length ? scale.pages * tick : '–'}</ThemedText>
            <View style={[styles.gridLine, { backgroundColor: theme.divider }]} />
            <ThemedText type="small" style={[styles.axisLabel, { color: sessionBlue }]}>{timeDays.length ? formatMinutes.format(scale.time * axisFraction('time', tick) / 60) : '–'}</ThemedText>
          </View>;
        })}
        {(['pages', 'time'] as const).map((kind) => {
          const series = points.filter((point) => point.kind === kind);
          return series.slice(1).map((point, index) => <ConstellationLine key={point.id}
            from={series[index]} to={point} color={kind === 'time' ? sessionLine : pageLine} timeline={timeline} />);
        })}
        {dates.map((date, index) => {
          const group = points.filter((point) => point.date === date);
          const isSelected = date === selectedDate;
          return <Pressable key={date} accessibilityRole="button" accessibilityState={{ selected: isSelected }}
            accessibilityLabel={`${describeDate(date)}, ${group.map(describe).join(', ')}`} onPress={() => {
              setSelectedDate(isSelected ? null : date);
              onDetail?.(isSelected ? undefined : [describeDate(date), ...group.map(describe)].join(' · '));
            }}
            style={[styles.column, { left: axisWidth + columnWidth * index, width: columnWidth }]}>
            {group.map((point) => <ConstellationStar key={point.id} point={point} selected={isSelected} timeline={timeline} />)}
            <ThemedText type="small" themeColor={isSelected ? 'text' : 'textMuted'} style={styles.date} numberOfLines={1} adjustsFontSizeToFit>
              {columnWidth < 43 ? date.slice(8) : `${date.slice(8)}/${date.slice(5, 7)}`}
            </ThemedText>
          </Pressable>;
        })}
        <ThemedText type="smallBold" accessibilityLabel="Páginas nuevas" style={[styles.pagesUnit, { color: pageGold }]}>págs.</ThemedText>
        <ThemedText type="smallBold" accessibilityLabel="Minutos de lectura" style={[styles.timeUnit, { color: sessionBlue }]}>min</ThemedText>
      </View>
    </ScrollView>}
    {!onDetail && selectedDate && selected.length ? <View style={styles.detail} accessibilityLiveRegion="polite">
      <ThemedText type="smallBold">{describeDate(selectedDate)}</ThemedText>
      {selected.map((point) => <ThemedText key={point.id} type="small" themeColor="textSecondary">
        {describe(point)}
      </ThemedText>)}
    </View> : null}
    {!timeDays.length ? <ThemedText type="small" themeColor="textMuted">
      El tiempo de lectura por día aparecerá con las próximas lecturas.
    </ThemedText> : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  plot: { height: constellationHeight },
  gridRow: { position: 'absolute', left: 0, right: 0, height: 18, flexDirection: 'row', alignItems: 'center' },
  axisLabel: { width: axisWidth, textAlign: 'center', fontVariant: ['tabular-nums'] },
  gridLine: { flex: 1, height: StyleSheet.hairlineWidth },
  lineTrack: { position: 'absolute', height: 2, transformOrigin: 'left center' },
  lineFill: { flex: 1, transformOrigin: 'left center' },
  column: { position: 'absolute', top: 0, bottom: 0 },
  marker: { position: 'absolute', left: 0, right: 0, height: 32, alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', width: 33, height: 33 },
  star: { width: 26, height: 26 },
  timeStar: { width: 18, height: 18 },
  selectedStar: { transform: [{ scale: 1.18 }] },
  date: { position: 'absolute', left: 0, right: 0, bottom: 2, textAlign: 'center', fontVariant: ['tabular-nums'] },
  pagesUnit: { position: 'absolute', left: 0, bottom: 2, width: axisWidth, textAlign: 'center' },
  timeUnit: { position: 'absolute', right: 0, bottom: 2, width: axisWidth, textAlign: 'center' },
  detail: { gap: Spacing.one },
});
