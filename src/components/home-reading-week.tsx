import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { localDateKey, shiftDateKey } from '@/features/profile/reading-streak';
import { SurfaceScheme } from '@/hooks/use-theme';
import { Radii, Typography } from '@/theme';

const flame = require('../../assets/images/streak-flame-active.png');
const stars = require('../../assets/images/constellation-corner-stars.png');
const tapestry = require('../../assets/images/shelf-cabinet/banner-orbits.jpg');

export function ReadingSky() {
  return (
    <View pointerEvents="none" style={styles.sky}>
      <Image source={tapestry} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
      <View style={styles.shade} />
      <Image source={stars} style={styles.stars} contentFit="contain" accessible={false} />
      <Image source={stars} style={styles.lowerStars} contentFit="contain" accessible={false} />
    </View>
  );
}

const weekdays = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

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
    <SurfaceScheme.Provider value="dark">
      <View style={styles.panel}>
        <ReadingSky />
        <View style={styles.row}>
          <ThemedText accessibilityRole="header" style={styles.title}>Racha de lectura</ThemedText>
          {weeklyMinutes != null && (
            <ThemedText style={styles.badge}>✦  +{weeklyMinutes} min esta semana</ThemedText>
          )}
        </View>
        <View style={[styles.row, styles.streak]}>
          <View style={[styles.row, styles.streakTotal]}>
            <Image source={flame} style={styles.candle} contentFit="contain" accessible={false} />
            <ThemedText numberOfLines={1} adjustsFontSizeToFit style={[styles.count, phone && styles.phoneCount]}>
              {currentStreak} {currentStreak === 1 ? 'día' : 'días'}
            </ThemedText>
          </View>
          <View style={styles.week}>
            {weekdays.map((name, index) => {
              const date = shiftDateKey(monday, index);
              const read = active.has(date);
              const status = read ? 'con lectura' : date > today ? 'pendiente' : 'sin lectura';
              return (
                <View key={name} style={styles.day} accessible
                  accessibilityLabel={`${name}${date === today ? ', hoy' : ''}, ${status}`}>
                  <View style={[styles.circle, read && styles.lit]}>
                    {read && <Image source={flame} style={styles.flame} contentFit="contain" accessible={false} />}
                  </View>
                  <ThemedText style={[styles.initial, date === today && styles.today]}>
                    {index === 2 ? 'X' : name[0]}
                  </ThemedText>
                </View>
              );
            })}
          </View>
        </View>
        <Link href="/activity" asChild>
          <Pressable accessibilityRole="link" hitSlop={7} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <ThemedText type="smallBold" style={styles.label}>Ver progreso   ›</ThemedText>
          </Pressable>
        </Link>
      </View>
    </SurfaceScheme.Provider>
  );
}

const styles = StyleSheet.create({
  sky: { ...StyleSheet.absoluteFill, backgroundColor: '#151322' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: '#100C1866' },
  stars: { position: 'absolute', right: 2, top: 2, width: 82, height: 48, opacity: 0.75 },
  lowerStars: { position: 'absolute', bottom: 2, left: 2, width: 84, height: 46, transform: [{ rotate: '180deg' }] },
  panel: { gap: 5, paddingHorizontal: 12, paddingVertical: 10, borderRadius: Radii.large, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  title: { ...Typography.literary, flex: 1, fontSize: 15, lineHeight: 21, color: '#FFF3DE' },
  badge: { fontSize: 11, lineHeight: 16, maxWidth: '50%', color: '#FFE2A2', backgroundColor: '#1B1233',
    borderRadius: 20, borderWidth: 1, borderColor: '#E7B457', paddingHorizontal: 7, paddingVertical: 2 },
  candle: { width: 38, height: 44, transform: [{ scale: 1.35 }] },
  streak: { justifyContent: 'space-around', gap: 10 },
  streakTotal: { flexShrink: 1, minWidth: 0 },
  count: { ...Typography.literary, flexShrink: 1, minWidth: 0, fontSize: 28, lineHeight: 40, color: '#FFEBCF' },
  phoneCount: { fontSize: 23, lineHeight: 34 },
  week: { width: '57%', maxWidth: 244, flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: '12%', alignItems: 'center', gap: 2 },
  initial: { fontSize: 11, lineHeight: 14, color: '#D6C6E9' },
  today: { color: '#FFDA83', fontWeight: '700' },
  circle: { width: '100%', aspectRatio: 1, borderRadius: 30, borderWidth: 1.5, borderColor: '#795598', backgroundColor: '#211433' },
  lit: { borderColor: '#FFD879', backgroundColor: '#48317D', boxShadow: '0 0 7px #F7AE55' },
  flame: { width: '100%', height: '100%', transform: [{ scale: 1.2 }] },
  action: { alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 4, borderColor: '#EDBE66',
    borderWidth: 1, borderRadius: Radii.pill, backgroundColor: '#30204D' },
  label: { color: '#E9CFFF', fontSize: 13, lineHeight: 19 },
  pressed: { opacity: 0.7 },
});
