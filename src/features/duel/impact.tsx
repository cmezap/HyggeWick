import { StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, type SharedValue } from 'react-native-reanimated';
import { ThemedText as Text } from '@/components/themed-text';
import type { Effect } from './arena';
import type { Field } from './battle-layout';

export function Impact({ field, action, effect }: { field: Field; action: SharedValue<number>; effect: Effect }) {
  const reduced = useReducedMotion();
  const shield = effect.spell === 'Escudo';
  const missed = effect.grade === 'miss';
  const perfect = effect.grade === 'perfect';
  const label = missed ? '¡Fallido!' : shield ? (perfect ? '¡Bloqueo perfecto!' : 'Bloqueo parcial')
    : perfect ? '¡Súper eficaz!' : '¡Buen ataque!';
  const color = missed ? '#FF9589' : shield ? '#8CFFF9' : perfect ? '#FFDA78' : '#FFF0CA';
  const { hero, boss, top, compact } = field;
  const target = shield || missed ? hero : boss;
  const start = missed ? 0 : shield ? .18 : .28;
  const pop = useAnimatedStyle(() => {
    if (reduced) return { opacity: 1 };
    const t = (action.value - start) / (1 - start);
    return {
      opacity: interpolate(t, [0, .1, .85, 1], [0, 1, 1, 0], 'clamp'),
      transform: [
        { translateY: interpolate(t, [0, .21, 1], [9, -2, -12], 'clamp') },
        { scale: interpolate(t, [0, .16, .29, 1], [.65, 1.09, 1, 1], 'clamp') },
      ],
    };
  });
  const damage = useAnimatedStyle(() => ({
    opacity: reduced ? 1 : interpolate(action.value, [.79, .82, .96, 1], [0, 1, 1, 0], 'clamp'),
    transform: [{ translateY: reduced ? 0 : interpolate(action.value, [.79, 1], [12, -14], 'clamp') }],
  }));
  const x = target.x + (target === hero ? 1 : -1) * Math.max(0, 100 - (boss.x - hero.x) / 2);
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Animated.View style={[s.anchor, { left: x - 100, top: Math.max(top + 4, target.y - target.size * .53 - 50) }, pop]}>
      <View style={[s.bubble, { borderColor: color }]}>
        <View style={[s.tip, { borderColor: color }]} />
        <Text type="smallBold" allowFontScaling={false} style={[s.word, { color, fontSize: compact ? 14 : 16 }]}>
          {label}{effect.damage > 0 ? '  −' + effect.damage : ''}
        </Text>
      </View>
    </Animated.View>
    {!!effect.received && <Animated.View style={[s.loss, { left: hero.x - 40, top: hero.y - 8 }, damage]}>
      <Text type="subtitle" allowFontScaling={false} style={s.hit}>−{effect.received}</Text>
    </Animated.View>}
  </View>;
}

const s = StyleSheet.create({
  anchor: { position: 'absolute', width: 200, alignItems: 'center' },
  bubble: { backgroundColor: '#241424', borderWidth: 2, borderRadius: 22, paddingHorizontal: 13, paddingVertical: 7,
    boxShadow: '0 4px 10px #12091688' },
  tip: { width: 14, height: 14, backgroundColor: '#241424', position: 'absolute', bottom: -8,
    alignSelf: 'center', transform: [{ rotate: '45deg' }], borderBottomWidth: 2, borderRightWidth: 2 },
  word: { lineHeight: 22, textAlign: 'center' },
  loss: { position: 'absolute', width: 80, alignItems: 'center' },
  hit: { color: '#FFF6E7', fontSize: 24, textShadowColor: '#9C1D17', textShadowRadius: 5, textShadowOffset: { width: 0, height: 2 } },
});
