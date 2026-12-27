import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion,
  useFrameCallback, useSharedValue, type FrameInfo, type SharedValue } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import type { Grade, Spell } from './game';
import type { Challenge } from './trials';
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

export type Effect = { spell: Spell; grade: Grade; damage: number; received: number; counter: boolean; fallen: boolean };

export function Arena({ level, active, effect, portrait = false, challenge, onReady, onError, onFinish }: {
  level: number; active: boolean; effect?: Effect; portrait?: boolean;
  challenge?: Challenge; onReady?: () => void; onError?: () => void; onFinish?: () => void;
}) {
  const { source, color, speed } = scenes[level]!;
  const [height, setHeight] = useState(0);
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const drift = useSharedValue(0);
  const float = useSharedValue(0);
  const assets = useRef(new Set<string>());
  const loaded = useCallback((name: string) => {
    if (!onReady || assets.current.has(name)) return;
    assets.current.add(name);
    const required = ['hall', 'mist', 'canvas'];
    if (!portrait) required.push('candles');
    if (level === 0) required.push('stars');
    if (required.every(asset => assets.current.has(asset))) onReady();
  }, [level, onReady, portrait]);
  const canvasReady = useCallback(() => loaded('canvas'), [loaded]);
  // Keep the phase across pauses instead of starting a shorter loop from the last position.
  const elapsed = useSharedValue(0);
  const clock = useFrameCallback(useCallback(({ timeSincePreviousFrame }: FrameInfo) => {
    'worklet';
    const delta = Math.min(timeSincePreviousFrame ?? 0, 64);
    const ms = elapsed.value + delta;
    elapsed.value = ms;
    drift.value = (1 - Math.cos(Math.PI * ms / speed)) / 2;
    float.value = (1 - Math.cos(Math.PI * ms / (1300 + level * 115))) / 2;
  }, [elapsed, drift, float, speed, level]), false);

  useEffect(() => {
    clock.setActive(active && !reduced);
  }, [clock, active, reduced]);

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
  }} pointerEvents={challenge ? 'auto' : 'none'}>
    <Animated.Image source={source} resizeMode="cover" style={[styles.hall, hall]} onLoad={() => loaded('hall')} onError={onError} />
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#10071F44' }]} />
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color }, light]} />
    <Animated.Image source={require('../../../assets/images/library-clouds.png')} onLoad={() => loaded('mist')}
      onError={onError} resizeMode="stretch" style={[styles.mist, mist]} />
    {level === 0 ? <Animated.View style={[StyleSheet.absoluteFill, motes]}>
      {Array.from({ length: 18 }, (_, i) => <Animated.Image key={i}
        source={require('../../../assets/images/constellation-star-gold.png')}
        onLoad={i === 0 ? () => loaded('stars') : undefined} onError={onError}
        style={{ position: 'absolute', left: `${i * 37 % 97}%`, top: `${(i * 53 + 13) % 95}%`, width: i % 3 ? 7 : 15, height: 15 }} />)}
    </Animated.View> : !reduced && Array.from({ length: 16 }, (_, id) =>
      <Particle key={id} level={level} id={id} elapsed={elapsed} height={height} />)}
    {!portrait && <Animated.Image source={require('../../../assets/images/duel/candles.png')} resizeMode="contain"
      pointerEvents="none" onLoad={() => loaded('candles')} onError={onError} style={[styles.candles, candles]} />}
    {!portrait && <LinearGradient pointerEvents="none" style={StyleSheet.absoluteFill}
      colors={['#08040AEE', '#08040A00', '#08040A00', '#08040AE8']} locations={[0, .25, .69, 1]} />}
    {width > 0 && height > 0 && <Stage {...{ width, height, level, portrait, elapsed, effect, challenge, onError, onFinish }}
      onReady={canvasReady} />}
  </View>;
}

const styles = StyleSheet.create({
  stage: { flex: 1, overflow: 'hidden', backgroundColor: '#100a21' },
  hall: { position: 'absolute', top: 0, left: -12, width: '106%', height: '100%' },
  mist: { position: 'absolute', bottom: '12%', height: '52%', width: '125%', left: -50, opacity: .64 },
  candles: { position: 'absolute', width: '24%', height: '49%', right: '-5%', bottom: '-10%' },
});
