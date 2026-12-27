import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useCallback, useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, Easing, Extrapolation, interpolate, useAnimatedStyle,
  useFrameCallback, useReducedMotion, useSharedValue, withTiming, type FrameInfo, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { enemies } from '@/features/duel/art';
import { Colors } from '@/theme';
import { ThemedText } from './themed-text';

export const LaunchReady = createContext<() => void>(() => {});
const frames = [
  require('../../assets/images/launch/closed.png'),
  require('../../assets/images/launch/opening.png'),
  require('../../assets/images/launch/turning.png'),
  require('../../assets/images/launch/open.png'),
];
const star = require('../../assets/images/constellation-star-gold.png');
const glow = require('../../assets/images/logo-glow.png');
const wick = require('../../assets/images/hyggewick-empty-reading-journal.png');
const backdrop = require('../../assets/images/duel/hall.jpg');
const books = [
  require('../../assets/images/portadas/Portada2.png'),
  require('../../assets/images/portadas/Portada4.png'),
  require('../../assets/images/portadas/Portada6.png'),
  require('../../assets/images/portadas/Portada8.png'),
];

type Sprite = { id: string; image: number; x: number; y: number; size: number; delay: number; angle?: number };
const cast: Sprite[] = [
  { id: 'cover-2', image: books[0], x: .097, y: .175, size: .117, delay: 820, angle: -28 },
  { id: 'cover-4', image: books[1], x: .905, y: .163, size: .118, delay: 770, angle: 27 },
  { id: 'cover-6', image: books[2], x: .143, y: .422, size: .092, delay: 910, angle: 20 },
  { id: 'cover-8', image: books[3], x: .867, y: .416, size: .091, delay: 870, angle: -17 },
  { id: 'moth', image: enemies[0], x: .5, y: .106, size: .218, delay: 580 },
  { id: 'ghost', image: enemies[1], x: .274, y: .245, size: .25, delay: 660 },
  { id: 'dragon', image: enemies[2], x: .732, y: .25, size: .265, delay: 730 },
  { id: 'wick', image: wick, x: .5, y: .299, size: .279, delay: 520 },
];
const introMs = 1750;
const palette = Colors.dark;
type Motion = { time: SharedValue<number>; unit: number };

function Companion({ sprite, unit, time }: Motion & { sprite: Sprite }) {
  const { image, x, y, size, delay, angle = 0 } = sprite;
  const motion = useAnimatedStyle(() => {
    const t = Math.max(0, time.value - delay);
    const fraction = Math.min(1, t / 490);
    const remaining = Math.pow(1 - fraction, 3);
    const bob = Math.sin(t / 610 + x * 19);
    return {
      opacity: Math.min(1, t / 200),
      transform: [
        { translateX: (.5 - x) * unit * remaining },
        { translateY: ((.45 - y) * remaining + .009 * bob) * unit },
        { rotate: `${angle + bob * (angle ? 5 : 1.5)}deg` },
        { scale: 1 - .4 * remaining },
      ],
    };
  });
  return <Animated.View style={[{ position: 'absolute', width: size * unit, height: size * unit,
    left: (x - size / 2) * unit, top: (y - size / 2) * unit }, motion]}>
    {angle ? <View style={s.volume}>
      <LinearGradient colors={['#F5CC8A', '#987040', '#FFEDB8']} style={s.paper} />
      <Image source={image} style={s.cover} contentFit="cover" />
      <LinearGradient colors={['#13082A', '#E9B96799', '#170E3000']} style={s.spine}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />
    </View> : <Image source={image} style={StyleSheet.absoluteFill} contentFit="contain" />}
  </Animated.View>;
}

function BookFrame({ index, unit, time, onLoad }: Motion & { index: number; onLoad: () => void }) {
  const start = [0, 325, 445, 570][index];
  const end = [325, 445, 570, Infinity][index];
  const width = [.218, .208, .307, .377][index] * unit;
  const height = [.224, .24, .217, .209][index] * unit;
  const motion = useAnimatedStyle(() => {
    const t = time.value;
    const y = interpolate(t, [0, 230, 325, 580, 760], [.33, .27, .27, .49, .48], Extrapolation.CLAMP);
    return {
      opacity: t < start ? 0 : Math.max(0, 1 - Math.max(0, t - end) / 46),
      transform: [
        { translateY: unit * (y + .005 * Math.sin(t / 420)) },
        { scale: interpolate(t, [0, 240, 570, 690, 880], [.89, 1, 1, 1.05, 1], Extrapolation.CLAMP) },
      ],
    };
  });
  return <Animated.View style={[{ position: 'absolute', width, height, top: -height / 2, left: (unit - width) / 2 }, motion]}>
    <Image source={frames[index]} style={StyleSheet.absoluteFill} contentFit="contain" onLoadEnd={onLoad} />
  </Animated.View>;
}

function Spark({ time, unit, index }: Motion & { index: number }) {
  const size = unit * (index % 4 ? .016 : .038);
  const motion = useAnimatedStyle(() => {
    const age = time.value - 415 - index * 53;
    const cycle = 1250 + index % 5 * 185;
    const p = Math.max(0, age % cycle) / cycle;
    const x = ((index * 29 % 41) / 40 - .5) * Math.sin(p * 2.34);
    return { opacity: Math.sin(p * Math.PI), transform: [
      { translateX: x * unit }, { translateY: -unit * p * (.3 + .045 * (index % 6)) },
      { rotate: `${p * 100}deg` },
    ] };
  });
  return <Animated.Image source={star} style={[{ position: 'absolute', left: (unit - size) / 2,
    top: unit * .45, width: size, height: size }, motion]} />;
}

type LaunchProps = {
  fontsReady: boolean; homeReady: boolean; onFinish: () => void; onTimeout?: () => void; dismissible?: boolean;
};

export function LaunchScene({ fontsReady, homeReady, onFinish, onTimeout, dismissible = false }: LaunchProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const safeHeight = height - insets.top - insets.bottom;
  const unit = Math.max(1, Math.min(width - insets.left - insets.right, (safeHeight - 94) / .6, 1024));
  const [loaded, setLoaded] = useState(0);
  const [finishedIntro, setFinishedIntro] = useState(reduced);
  const onLoad = useCallback(() => setLoaded(n => Math.min(frames.length, n + 1)), []);
  const ready = loaded === frames.length && fontsReady && homeReady && finishedIntro;
  const time = useSharedValue(reduced ? introMs : 0);
  const progress = useSharedValue(0);
  const exiting = useSharedValue(0);
  const markIntro = useCallback(() => setFinishedIntro(true), []);
  const clock = useFrameCallback(useCallback(({ timeSincePreviousFrame }: FrameInfo) => {
    'worklet';
    const previous = time.value;
    time.value += Math.min(64, timeSincePreviousFrame ?? 0);
    if (previous < introMs && time.value >= introMs) scheduleOnRN(markIntro);
  }, [time, markIntro]), false);

  useEffect(() => {
    clock.setActive(!reduced && loaded === frames.length);
  }, [clock, loaded, reduced]);

  useEffect(() => {
    const target = .18 * loaded / frames.length + (fontsReady ? .08 : 0) + (homeReady ? .24 : 0);
    progress.value = withTiming(target, { duration: 260 });
  }, [fontsReady, homeReady, loaded, progress]);

  useEffect(() => {
    // Never trap the user behind the artwork if a native image or a repository stalls.
    const fallback = setTimeout(onTimeout ?? onFinish, 8000);
    return () => clearTimeout(fallback);
  }, [onFinish, onTimeout]);

  useEffect(() => {
    if (!ready) return;
    exiting.value = withTiming(1, { duration: 380, easing: Easing.linear }, done => {
      if (done) scheduleOnRN(onFinish);
    });
    return () => cancelAnimation(exiting);
  }, [ready, exiting, onFinish]);

  const fade = useAnimatedStyle(() => ({
    opacity: interpolate(exiting.value, [0, .36, 1], [1, 1, 0]),
  }));
  const light = useAnimatedStyle(() => ({
    opacity: interpolate(time.value, [0, 305, 570, 950], [0, 0, 1, .72], Extrapolation.CLAMP)
      * (.9 + .1 * Math.sin(time.value / 300)),
  }));
  const shine = useAnimatedStyle(() => ({
    opacity: interpolate(time.value, [0, 380, 580, 1100], [0, 0, 1, .66], Extrapolation.CLAMP)
      * (.85 + .15 * Math.sin(time.value / 235)),
    transform: [{ scale: 1 + .12 * Math.sin(time.value / 250) }],
  }));
  const barWidth = Math.max(1, Math.min(340, width * .63));
  const bar = useAnimatedStyle(() => {
    const value = Math.min(1, progress.value + .5 * Math.min(1, time.value / introMs) + exiting.value * .5);
    return { transform: [{ translateX: (value - 1) * barWidth }] };
  });
  return <Animated.View style={[s.screen, fade, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
    accessibilityViewIsModal={!dismissible} accessible accessibilityRole="progressbar" accessibilityLabel="Abriendo HyggeWick">
    <Image source={backdrop} style={[StyleSheet.absoluteFill, { opacity: .54 }]} contentFit="cover" />
    <LinearGradient colors={['#01010BD9', '#10072A55', '#01010BF5']} style={StyleSheet.absoluteFill} />
    <View style={{ width: unit, height: unit * .6 }}>
      <Animated.Image source={glow} resizeMode="stretch" tintColor="#B377FF" style={[s.aura, light]} />
      {cast.map(sprite => <Companion key={sprite.id} sprite={sprite} unit={unit} time={time} />)}
      <Animated.Image source={glow} resizeMode="stretch" tintColor="#FFC46F" style={[s.fire, light]} />
      {frames.map((_, index) => <BookFrame key={index} index={index} unit={unit} time={time} onLoad={onLoad} />)}
      <Animated.Image source={glow} tintColor="#FFE385" resizeMode="stretch" style={[s.shine, shine]} />
      <Animated.Image source={star} style={[s.flare, shine]} />
      {Array.from({ length: 24 }, (_, index) => <Spark key={index} index={index} unit={unit} time={time} />)}
    </View>
    <ThemedText type="title" style={[s.wordmark, { fontSize: Math.min(36, width * .081) }]}>HyggeWick</ThemedText>
    <View style={s.trackRow}>
      <Image source={star} style={s.star} />
      <View style={[s.track, { width: barWidth }]}>
        <Animated.View style={[StyleSheet.absoluteFill, bar]}>
          <LinearGradient colors={['#9060DB', palette.accentLavender, '#FFE3A4']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      </View>
      <Image source={star} style={s.star} />
    </View>
  </Animated.View>;
}

const s = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.background },
  wordmark: { color: palette.text, lineHeight: 48 },
  aura: { position: 'absolute', top: '-8%', left: '5%', width: '90%', height: '110%' },
  fire: { position: 'absolute', top: '47%', left: '20%', width: '60%', height: '50%' },
  volume: { width: '68%', height: '100%', alignSelf: 'center', borderRadius: 4, backgroundColor: '#432B55' },
  paper: { position: 'absolute', top: '3%', right: 0, bottom: 1, width: '96%', borderRadius: 3 },
  cover: { width: '94%', height: '96%', borderRadius: 3, borderColor: '#E0B978AA', borderWidth: 1 },
  spine: { position: 'absolute', width: '13%', top: 0, bottom: '4%', left: 0, borderRadius: 2 },
  shine: { position: 'absolute', left: '31%', width: '38%', top: '54%', height: '32%' },
  flare: { position: 'absolute', left: '45%', width: '10%', top: '65%', height: '17%' },
  trackRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  track: { height: 6, borderRadius: 6, backgroundColor: palette.progressTrack, overflow: 'hidden' },
  star: { width: 22, height: 22 },
});
