import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { ThemedText as Text } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { shelfDecorationArt } from '@/components/shelf-decoration-art';
import { trophyIds } from '@/features/library/library-shelves';
import { useTheme } from '@/hooks/use-theme';
import { Radii, Spacing } from '@/theme';
import { Arena } from './arena';
import { enemies } from './art';
import { chapters } from './game';

const viewability = { itemVisiblePercentThreshold: 60 };
type Chapter = typeof chapters[number];

export function GuardianGallery({ level, active, action, begin }: {
  level: number; active: boolean; action?: string; begin: () => void;
}) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(Math.min(level, chapters.length - 1));
  const list = useRef<FlatList<Chapter>>(null);
  const chapter = chapters[index]!;
  const reward = shelfDecorationArt[trophyIds[index]!];
  const height = Math.max(175, Math.min(320, width * .48));
  const onVisible = useCallback(({ viewableItems }: { viewableItems: readonly { index?: number | null }[] }) => {
    const next = viewableItems[0]?.index;
    if (next != null) setIndex(next);
  }, []);

  function select(next: number) {
    const target = (next + chapters.length) % chapters.length;
    list.current?.scrollToIndex({ index: target, animated: !reduced && Math.abs(index - target) === 1 });
    setIndex(target);
  }

  return <View style={s.gallery}>
    <View style={[s.frame, { height }]} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && <FlatList key={width} ref={list} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        data={chapters} initialScrollIndex={index} initialNumToRender={3} windowSize={3}
        keyExtractor={item => item.name} extraData={index}
        viewabilityConfig={viewability} onViewableItemsChanged={onVisible}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ index: i }) => <View style={{ width, height }}>
          <Arena portrait level={i} active={active && index === i} />
          <LinearGradient pointerEvents="none" colors={['#08051870', 'transparent', '#08051899']}
            locations={[0, .44, 1]} style={StyleSheet.absoluteFill} />
        </View>} />}
      {[-1, 1].map(step => <Pressable key={step} accessibilityRole="button"
        accessibilityLabel={step < 0 ? 'Jefe anterior' : 'Jefe siguiente'} onPress={() => select(index + step)}
        style={({ pressed }) => [s.arrow, step < 0 ? { left: 10 } : { right: 10 }, pressed && s.pressed]}>
        <Text style={s.chevron}>{step < 0 ? '‹' : '›'}</Text>
      </Pressable>)}
      <Text type="smallBold" style={s.number}>{index + 1} / {chapters.length}</Text>
    </View>

    <View style={s.rail}>
      {chapters.map((entry, i) => <Pressable key={entry.name} accessibilityRole="button"
        accessibilityLabel={entry.name} accessibilityState={{ selected: i === index }} onPress={() => select(i)}
        style={({ pressed }) => [s.choice, pressed && s.pressed]}>
        <View style={[s.disc, { backgroundColor: i === index ? theme.surfaceSelected : theme.sidebar,
          borderColor: i === index ? theme.accent : theme.border, borderWidth: i === index ? 2 : 1 }]}>
          <Image source={enemies[i]} contentFit="contain" style={s.thumb} />
        </View>
      </Pressable>)}
    </View>

    <View style={s.description} accessibilityLiveRegion="polite">
      <Text type="smallBold" themeColor="accent" style={s.tag}>
        {chapter.place.toUpperCase()}  ·  {index < level ? 'VENCIDO' : index === level ? 'ACTUAL' : 'BLOQUEADO'}
      </Text>
      <Text type="subtitle" style={s.center}>{chapter.name}</Text>
      <Text themeColor="textSecondary" style={s.center}>{chapter.story}</Text>
    </View>
    <View style={[s.reward, { backgroundColor: theme.backgroundSecondary, borderColor: theme.border }]}>
      <Image source={reward.source} style={s.item} contentFit="contain" />
      <View style={s.label}>
        <Text type="small" themeColor="textSecondary">{index < level ? 'Recompensa obtenida' : 'Recompensa'}</Text>
        <Text type="smallBold" themeColor="accent">{reward.label}</Text>
      </View>
      {index === level && action && <Button size="small" title={action} onPress={begin} />}
    </View>
  </View>;
}

const s = StyleSheet.create({
  gallery: { gap: Spacing.three },
  frame: { overflow: 'hidden', borderRadius: Radii.large, justifyContent: 'center', backgroundColor: '#090619' },
  arrow: { position: 'absolute', width: 44, height: 44, borderRadius: 22, alignItems: 'center',
    justifyContent: 'center', backgroundColor: '#100B20C9', borderWidth: 1, borderColor: '#FFF0CE75' },
  chevron: { fontSize: 32, lineHeight: 36, color: '#FFF0CE', marginTop: -4 },
  number: { position: 'absolute', bottom: 10, right: 16, color: '#FFF0CE' },
  rail: { flexDirection: 'row', justifyContent: 'center' },
  choice: { flex: 1, maxWidth: 78, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  disc: { width: '92%', maxWidth: 58, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 99 },
  thumb: { width: '86%', height: '86%' },
  description: { alignItems: 'center', alignSelf: 'center', maxWidth: 580, gap: 6 },
  tag: { textAlign: 'center', letterSpacing: 1.3 },
  center: { textAlign: 'center' },
  reward: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, borderRadius: Radii.medium, padding: 12, borderWidth: 1 },
  item: { width: 62, height: 62 },
  label: { flexGrow: 1, flexShrink: 1, minWidth: 135, gap: 3 },
  pressed: { opacity: .75 },
});
