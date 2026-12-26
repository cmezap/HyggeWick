import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion,
  useFrameCallback, useSharedValue, withTiming, type FrameInfo, type SharedValue } from 'react-native-reanimated';
import type { Spell } from './game';
import Stage from './stage';

const scenes = [
  { source: require('../../../assets/images/duel/hall.jpg'), color: '#FFDE90', speed: 6500 },
  { source: require('../../../assets/images/duel/tower.jpg'), color: '#93FFDF', speed: 5400 },
  { source: require('../../../assets/images/duel/hearth.jpg'), color: '#FFB040', speed: 7200 },
];

function Particle({ level, id, elapsed, height }: {
  level: number; id: number; elapsed: SharedValue<number>; height: number;
}) {
  const color = scenes[level]!.color;
  const size = level === 1 ? 7 : 3 + id % 3;
  const motion = useAnimatedStyle(() => {
    const t = elapsed.value;
    const phase = (t / ((level === 2 ? 2200 : 5000) + (id % 5) * 450) + id * .38197) % 1;
    const flicker = Math.sin(phase * Math.PI);
    const wave = Math.sin(t / 950 + id * 3);
    const x = wave * 17;
    const y = (1 - phase) * height;
    return { opacity: flicker * (level === 1 ? .65 : .92), transform: [
      { translateX: x }, { translateY: y }, { rotate: `${wave * 110}deg` },
    ] };
  });
  return <Animated.View style={[{
    position: 'absolute', left: `${id * 37 % 98}%`, top: 0,
    width: size, height: size, borderRadius: 8, backgroundColor: color,
  }, motion]} />;
}

export type Effect = { spell: Spell; counter: boolean; fallen: boolean };
export const turnDuration = 1650;

export function Arena({ level, active, effect, portrait = false }: {
  level: number; active: boolean; effect?: Effect; portrait?: boolean;
}) {
  const { source, color, speed } = scenes[level]!;
  const [height, setHeight] = useState(0);
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const drift = useSharedValue(0);
  const float = useSharedValue(0);
  const action = useSharedValue(1);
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
    if (!effect || reduced) {
      action.value = 1;
      return;
    }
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
    </Animated.View> : active && Array.from({ length: 16 }, (_, id) =>
      <Particle key={id} level={level} id={id} elapsed={elapsed} height={height} />)}
    <View style={[styles.shadow, portrait ? { left: '38%', bottom: '1%' } : { left: '61%', bottom: '18%' }]} />
    {!portrait && <View style={[styles.shadow, { left: '11%', bottom: '-4%' }]} />}
    {width > 0 && height > 0 && <Stage {...{ width, height, level, portrait, elapsed, action }}
      effect={reduced ? undefined : effect} />}
    {!portrait && <Animated.Image source={require('../../../assets/images/duel/candles.png')} resizeMode="contain" style={[styles.candles, candles]} />}
  </View>;
}

const styles = StyleSheet.create({
  stage: { flex: 1, overflow: 'hidden', backgroundColor: '#100a21' },
  hall: { position: 'absolute', top: 0, left: -12, width: '106%', height: '100%' },
  mist: { position: 'absolute', bottom: '12%', height: '52%', width: '125%', left: -50, opacity: .64 },
  candles: { position: 'absolute', width: '24%', height: '49%', right: '-6%', bottom: '-12%' },
  shadow: { position: 'absolute', width: '24%', height: '19%', backgroundColor: '#100a2177', borderRadius: 999, transform: [{ scaleY: .25 }] },
});
