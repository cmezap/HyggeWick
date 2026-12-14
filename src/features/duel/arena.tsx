import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedStyle, useReducedMotion,
  useFrameCallback, useSharedValue, withTiming, type FrameInfo, type SharedValue } from 'react-native-reanimated';
import type { Spell } from './game';

export const enemies = [
  require('../../../assets/images/duel/moth.png'),
  require('../../../assets/images/duel/ghost.png'),
  require('../../../assets/images/duel/dragon.png'),
  require('../../../assets/images/duel/fox.png'),
  require('../../../assets/images/duel/owl.png'),
  require('../../../assets/images/duel/beetle.png'),
  require('../../../assets/images/duel/cat.png'),
];

const scenes = [
  { source: require('../../../assets/images/duel/hall.jpg'), color: '#FFDE90', speed: 6500, lift: 11 },
  { source: require('../../../assets/images/duel/tower.jpg'), color: '#93FFDF', speed: 5400, lift: 15 },
  { source: require('../../../assets/images/duel/hearth.jpg'), color: '#FFB040', speed: 7200, lift: 3 },
  { source: require('../../../assets/images/duel/grove.jpg'), color: '#FF7428', speed: 4800, lift: 4 },
  { source: require('../../../assets/images/duel/lake.jpg'), color: '#D5F6FF', speed: 6000, lift: 9 },
  { source: require('../../../assets/images/duel/workshop.jpg'), color: '#FFDE7D', speed: 8100, lift: 3 },
  { source: require('../../../assets/images/duel/cosmos.jpg'), color: '#EDC6FF', speed: 5700, lift: 7 },
];

function Particle({ level, id, elapsed, height }: {
  level: number; id: number; elapsed: SharedValue<number>; height: number;
}) {
  const color = scenes[level]!.color;
  const leaf = level === 3;
  const size = leaf ? 10 : level === 1 ? 7 : 3 + id % 3;
  const motion = useAnimatedStyle(() => {
    const t = elapsed.value;
    const phase = (t / ((level === 2 ? 2200 : 5000) + (id % 5) * 450) + id * .38197) % 1;
    const flicker = Math.sin(phase * Math.PI);
    const wave = Math.sin(t / 950 + id * 3);
    const fall = level === 3 || level === 4;
    const x = level === 6 ? phase * 180 : level === 5 ? wave * 6 : wave * (level === 3 ? 50 : 17);
    const y = level === 6 ? phase * 64 : level === 5 ? Math.cos(t / 800 + id) * 15
      : (fall ? phase : 1 - phase) * height;
    return { opacity: flicker * (level === 1 ? .65 : .92), transform: [
      { translateX: x }, { translateY: y }, { rotate: `${level === 6 ? 20 : wave * 110}deg` },
    ] };
  });
  return <Animated.View style={[{
    position: 'absolute', left: `${id * 37 % 98}%`, top: level >= 5 ? `${id * 19 % 86}%` : 0,
    width: level === 6 ? 24 : size, height: level === 6 ? 1 : leaf ? 5 : size,
    borderRadius: leaf ? 1 : 8, borderTopLeftRadius: 8, borderBottomRightRadius: 8,
    backgroundColor: color,
  }, motion]} />;
}

export type Effect = { spell: Spell; counter: boolean };
export const turnDuration = 970;

export function Arena({ level, active, effect, portrait = false }: {
  level: number; active: boolean; effect?: Effect; portrait?: boolean;
}) {
  const { source, color, speed, lift } = scenes[level]!;
  const [height, setHeight] = useState(0);
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const drift = useSharedValue(0);
  const float = useSharedValue(0);
  const action = useSharedValue(1);
  const shield = effect?.spell === 'Escudo';
  const strong = effect?.spell === 'Destello';
  const counter = !!effect?.counter;

  // Keep the phase across pauses instead of starting a shorter loop from the last position.
  const elapsed = useSharedValue(0);
  const clock = useFrameCallback(useCallback(({ timeSincePreviousFrame }: FrameInfo) => {
    'worklet';
    const ms = elapsed.value + Math.min(timeSincePreviousFrame ?? 0, 64);
    elapsed.value = ms;
    drift.value = (1 - Math.cos(Math.PI * ms / speed)) / 2;
    float.value = (1 - Math.cos(Math.PI * ms / (1300 + level * 115))) / 2;
  }, [elapsed, drift, float, speed, level]), false);

  useEffect(() => {
    clock.setActive(active && !reduced);
  }, [clock, active, reduced]);

  useEffect(() => {
    if (!effect || reduced) return;
    action.value = 0;
    action.value = withTiming(1, { duration: turnDuration, easing: Easing.linear });
    return () => cancelAnimation(action);
  }, [action, effect, reduced]);

  const hall = useAnimatedStyle(() => ({ transform: [{ translateX: drift.value * 10 }] }));
  const mist = useAnimatedStyle(() => ({ transform: [{ translateX: drift.value * 44 }] }));
  const candles = useAnimatedStyle(() => ({ transform: [{ translateX: drift.value * 23 }] }));
  const motes = useAnimatedStyle(() => ({
    opacity: 0.45 + float.value * 0.55,
    transform: [{ translateY: -drift.value * 42 }, { translateX: drift.value * 28 }],
  }));
  const hero = useAnimatedStyle(() => ({ transform: [
    { translateY: -float.value * 7 },
    { translateX: interpolate(action.value, [0, .14, .32, .76, .81, .86, 1],
      [0, shield ? -4 : 17, 0, 0, counter && !shield ? -11 : 0, 0, 0]) },
  ] }));
  const boss = useAnimatedStyle(() => ({ transform: [
    { translateY: float.value * lift },
    { translateX: interpolate(action.value, [0, .31, .36, .41, .49, .6, .8, 1],
      [0, 0, shield ? 0 : 14, shield ? 0 : -5, 0, counter ? -17 : 0, 0, 0]) },
  ] }));
  const spell = useAnimatedStyle(() => ({
    opacity: shield ? 0 : interpolate(action.value, [0, .1, .34, .45, 1], [0, 1, 1, 0, 0]),
    transform: [{ translateX: width * interpolate(action.value, [0, .1, .34, 1], [0, 0, .41, .41]) },
      { translateY: interpolate(action.value, [0, .2, .34, 1], [0, -54, -25, -25]) },
      { scale: interpolate(action.value, [0, .31, .4, 1], [1, strong ? 2 : 1, strong ? 4 : 2, 1]) }],
  }));
  const reply = useAnimatedStyle(() => ({
    opacity: counter ? interpolate(action.value, [0, .54, .62, .8, .9, 1], [0, 0, 1, 1, 0, 0]) : 0,
    transform: [{ translateX: width * interpolate(action.value, [0, .6, .8, 1], [.41, .41, 0, 0]) }],
  }));
  const ward = useAnimatedStyle(() => ({
    opacity: shield ? interpolate(action.value, [0, .2, .84, 1], [0, 1, 1, 0]) : 0,
  }));

  const light = useAnimatedStyle(() => ({
    opacity: level === 2 ? .08 + Math.abs(Math.sin(elapsed.value / 210)) * .1 : .03 + float.value * .07,
  }));
  return <View style={styles.stage} onLayout={event => {
    setWidth(event.nativeEvent.layout.width);
    setHeight(event.nativeEvent.layout.height);
  }} pointerEvents="none">
    <Animated.Image source={source} style={[styles.hall, hall]} />
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#10071F44' }]} />
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color }, light]} />
    <Animated.Image source={require('../../../assets/images/library-clouds.png')} resizeMode="stretch" style={[styles.mist, mist]} />
    {level === 0 ? <Animated.View style={[StyleSheet.absoluteFill, motes]}>
      {Array.from({ length: 18 }, (_, i) => <Animated.Image key={i}
        source={require('../../../assets/images/constellation-star-gold.png')}
        style={{ position: 'absolute', left: `${i * 37 % 97}%`, top: `${(i * 53 + 13) % 95}%`, width: i % 3 ? 7 : 15, height: 15 }} />)}
    </Animated.View> : active && Array.from({ length: level === 6 ? 6 : 16 }, (_, id) =>
      <Particle key={id} level={level} id={id} elapsed={elapsed} height={height} />)}
    <View style={[styles.shadow, portrait ? { left: '38%', bottom: '1%' } : { left: '61%', bottom: '18%' }]} />
    <Animated.Image source={enemies[level]} resizeMode="contain" style={[portrait ? styles.portrait : styles.boss, boss]} />
    {!portrait && <>
      <View style={[styles.shadow, { left: '11%', bottom: '-4%' }]} />
      <Animated.Image source={require('../../../assets/images/duel/wick.png')} resizeMode="contain" style={[styles.hero, hero]} />
      <Animated.View style={[styles.ward, ward]} />
      <Animated.Image source={require('../../../assets/images/streak-flame-active.png')} resizeMode="contain" style={[styles.bolt, spell]} />
      <Animated.Image source={require('../../../assets/images/constellation-star-gold.png')} style={[styles.bolt, reply]} />
      {level < 3 && <Animated.Image source={require('../../../assets/images/duel/candles.png')} resizeMode="contain" style={[styles.candles, candles]} />}
    </>}
  </View>;
}

const styles = StyleSheet.create({
  stage: { flex: 1, overflow: 'hidden', backgroundColor: '#100a21' },
  hall: { position: 'absolute', top: 0, left: -12, width: '106%', height: '100%' },
  mist: { position: 'absolute', bottom: '12%', height: '52%', width: '125%', left: -50, opacity: .64 },
  candles: { position: 'absolute', width: '24%', height: '49%', right: '-6%', bottom: '-12%' },
  hero: { position: 'absolute', width: '41%', height: '81%', left: '3%', bottom: '3%' },
  portrait: { position: 'absolute', width: '66%', height: '84%', left: '17%', top: '6%' },
  boss: { position: 'absolute', width: '42%', height: '69%', right: '6%', top: '4%' },
  shadow: { position: 'absolute', width: '24%', height: '19%', backgroundColor: '#100a2177', borderRadius: 999, transform: [{ scaleY: .25 }] },
  bolt: { position: 'absolute', width: 48, height: 48, left: '31%', top: '38%' },
  ward: { position: 'absolute', left: '4%', width: '42%', bottom: '2%', height: '89%',
    borderRadius: 999, backgroundColor: '#80eaff44', borderWidth: 3, borderColor: '#9cfaff' },
});
