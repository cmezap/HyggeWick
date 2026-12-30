import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ReadingCard, readingAction } from '@/components/reading-card';
import { ThemedText } from '@/components/themed-text';
import { localDateKey, shiftDateKey } from '@/features/profile/reading-streak';
import { Typography } from '@/theme';

const flame = require('../../assets/images/streak-flame-active.png');
const idleFlame = require('../../assets/images/streak-flame-inactive.png');

const weekdays = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export function StreakCircle({ date, read, today }: { date: string; read: boolean; today: boolean }) {
  return <View style={[styles.circle, read && styles.lit, today && styles.todayRing]}>
    {read ? <Image source={flame} style={styles.flame} contentFit="contain" accessible={false} /> :
      <ThemedText numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}
        style={[styles.date, today && styles.today]}>{Number(date.slice(-2))}</ThemedText>}
  </View>;
}

export function HomeReadingWeek({ currentStreak, weeklyMinutes, activeDays, phone }: {
  phone: boolean;
  activeDays: readonly string[];
  currentStreak: number;
  weeklyMinutes: number | null;
}) {
  const now = new Date();
  const today = localDateKey(now);
  const monday = shiftDateKey(today, -((now.getDay() + 6) % 7));
  const active = new Set(activeDays);

  return (
    <ReadingCard title="Racha de lectura" background="orbits"
      accessory={weeklyMinutes != null && (
        <ThemedText style={styles.badge}>✦  +{weeklyMinutes} min esta semana</ThemedText>
      )}>
      <View style={[styles.row, styles.streak]}>
        <View style={[styles.row, styles.streakTotal]}>
          <Image source={active.has(today) ? flame : idleFlame} style={styles.candle} contentFit="contain" accessible={false} />
          <ThemedText numberOfLines={1} adjustsFontSizeToFit style={[styles.count, phone && styles.phoneCount]}>
            {currentStreak} {currentStreak === 1 ? 'día' : 'días'}
          </ThemedText>
        </View>
        <View style={styles.week}>
          {weekdays.map((name, index) => {
            const date = shiftDateKey(monday, index);
            const day = Number(date.slice(-2));
            const read = active.has(date);
            const status = read ? 'con lectura' : date > today ? 'pendiente' : 'sin lectura';
            return (
              <View key={name} style={styles.day} accessible
                accessibilityLabel={`${name} ${day}${date === today ? ', hoy' : ''}, ${status}`}>
                <StreakCircle date={date} read={read} today={date === today} />
                <ThemedText style={[styles.initial, date === today && styles.today]}>
                  {index === 2 ? 'X' : name[0]}
                </ThemedText>
              </View>
            );
          })}
        </View>
      </View>
      <Link href="/activity" asChild>
        <Pressable accessibilityRole="link" hitSlop={7} style={({ pressed }) => [readingAction.button, pressed && readingAction.pressed]}>
          <ThemedText type="smallBold" style={readingAction.label}>Ver progreso   ›</ThemedText>
        </Pressable>
      </Link>
    </ReadingCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  badge: { fontSize: 11, lineHeight: 16, maxWidth: '50%', color: '#FFE2A2', backgroundColor: '#1B1233',
    borderRadius: 20, borderWidth: 1, borderColor: '#E7B457', paddingHorizontal: 7, paddingVertical: 2 },
  candle: { width: 38, height: 44, transform: [{ scale: 1.35 }] },
  streak: { justifyContent: 'space-around', gap: 10 },
  streakTotal: { flexShrink: 1, minWidth: 0 },
  count: { ...Typography.literary, flexShrink: 1, minWidth: 0, fontSize: 28, lineHeight: 40, color: '#FFEBCF' },
  phoneCount: { fontSize: 23, lineHeight: 34 },
  week: { width: '64%', maxWidth: 264, flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: '13%', alignItems: 'center', gap: 2 },
  initial: { fontSize: 11, lineHeight: 14, color: '#D6C6E9' },
  today: { color: '#FFDA83', fontWeight: '700' },
  circle: { width: '100%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center',
    borderRadius: 30, borderWidth: 1.5, borderColor: '#795598', backgroundColor: '#211433' },
  date: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: '#F1E6FF', fontVariant: ['tabular-nums'] },
  lit: { borderColor: '#75D3FF', backgroundColor: '#172A52', boxShadow: '0 0 7px #3FA4FF88' },
  todayRing: { borderColor: '#FFDA83' },
  flame: { width: '100%', height: '100%', transform: [{ scale: 1.2 }] },
});
