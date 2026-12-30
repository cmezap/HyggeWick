import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { SurfaceScheme } from '@/hooks/use-theme';
import { Radii, Typography } from '@/theme';

const stars = require('../../assets/images/constellation-corner-stars.png');
const tapestries = {
  orbits: require('../../assets/images/shelf-cabinet/banner-orbits.jpg'),
  runes: require('../../assets/images/shelf-cabinet/banner-runes.jpg'),
};

export function ReadingSky({ background = 'orbits' }: { background?: keyof typeof tapestries }) {
  return (
    <View pointerEvents="none" style={styles.sky}>
      <Image source={tapestries[background]} style={StyleSheet.absoluteFill} contentFit="cover"
        contentPosition={background === 'runes' ? 'right' : 'center'} accessible={false} />
      <View style={styles.shade} />
      <Image source={stars} style={styles.stars} contentFit="contain" accessible={false} />
      <Image source={stars} style={styles.lowerStars} contentFit="contain" accessible={false} />
    </View>
  );
}

export function ReadingCard({ title, accessory, background, children }: {
  title: string;
  accessory: ReactNode;
  background: keyof typeof tapestries;
  children: ReactNode;
}) {
  return (
    <SurfaceScheme.Provider value="dark">
      <View style={styles.panel}>
        <ReadingSky background={background} />
        <View style={styles.header}>
          <ThemedText accessibilityRole="header" style={styles.title}>{title}</ThemedText>
          {accessory}
        </View>
        {children}
      </View>
    </SurfaceScheme.Provider>
  );
}

export const readingAction = StyleSheet.create({
  button: { alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 4, borderColor: '#EDBE66',
    borderWidth: 1, borderRadius: Radii.pill, backgroundColor: '#30204D' },
  label: { color: '#E9CFFF', fontSize: 13, lineHeight: 19 },
  pressed: { opacity: 0.7 },
});

const styles = StyleSheet.create({
  sky: { ...StyleSheet.absoluteFill, backgroundColor: '#151322' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: '#100C1866' },
  stars: { position: 'absolute', right: 2, top: 2, width: 82, height: 48, opacity: 0.75 },
  lowerStars: { position: 'absolute', bottom: 2, left: 2, width: 84, height: 46, transform: [{ rotate: '180deg' }] },
  panel: { gap: 5, paddingHorizontal: 12, paddingVertical: 10, borderRadius: Radii.large, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  title: { ...Typography.literary, flex: 1, fontSize: 15, lineHeight: 21, color: '#FFF3DE' },
});
