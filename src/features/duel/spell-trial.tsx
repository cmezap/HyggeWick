import { Canvas, Circle, Group, Path, RadialGradient, vec, usePathValue } from '@shopify/react-native-skia';
import { useCallback, useContext, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useDerivedValue, useFrameCallback, useReducedMotion,
  useSharedValue, type FrameInfo } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { ThemedText as Text } from '@/components/themed-text';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spellArt } from './art';
import { DuelSounds } from './duel-audio';
import { Glow } from './glow';
import { runeGrade, shieldCenter, shieldEdge, shieldGrade, trialDuration, type Challenge, type Point } from './trials';

export function SpellTrial({ challenge, width, height }: {
  challenge: Challenge; width: number; height: number;
}) {
  const { spell, rune, resolve } = challenge;
  const { play, stop } = useContext(DuelSounds);
  const shield = spell === 'Escudo';
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const safeWidth = width - insets.left - insets.right;
  const safeHeight = height - insets.top - insets.bottom;
  const small = safeHeight < 500;
  const cx = insets.left + safeWidth / 2;
  const cy = insets.top + safeHeight / 2 + (small ? 22 : 12);
  const size = Math.max(1, Math.min(safeWidth - 20, safeHeight - (small ? 70 : 174), 416) * .83);
  const left = cx - size / 2;
  const top = cy - size / 2;
  const track = Math.min(456, safeWidth * .81);
  const tint = spell === 'Llama' ? '#FF8D3A' : '#BF85FF';
  const done = useSharedValue(false);
  const elapsed = useSharedValue(0);
  const points = useSharedValue<Point[]>([]);
  const guide = useMemo(() => 'M' + rune.map(p => p.x + ' ' + p.y).join('L'), [rune]);
  const ink = usePathValue(builder => {
    'worklet';
    const path = points.value;
    if (!path.length) return;
    builder.moveTo(path[0].x, path[0].y);
    for (let i = 1; i < path.length; i++) builder.lineTo(path[i].x, path[i].y);
  });

  useFrameCallback(useCallback(({ timeSinceFirstFrame }: FrameInfo) => {
    'worklet';
    if (done.value) return;
    if (timeSinceFirstFrame < trialDuration &&
      ((elapsed.value < trialDuration - 800 && timeSinceFirstFrame >= trialDuration - 800) ||
       (elapsed.value < trialDuration - 400 && timeSinceFirstFrame >= trialDuration - 400))) {
      scheduleOnRN(play, 'tick');
    }
    elapsed.value = timeSinceFirstFrame;
    if (timeSinceFirstFrame >= trialDuration) {
      done.value = true;
      scheduleOnRN(resolve, 'miss');
    }
  }, [done, elapsed, resolve, play]));

  const position = useDerivedValue(() => {
    const phase = (elapsed.value / (reduced ? 1500 : 1000)) % 2;
    return 1 - Math.abs(1 - phase);
  });
  const marker = useAnimatedStyle(() => ({ transform: [{ translateX: position.value * track }] }));
  const timeLeft = useAnimatedStyle(() => ({ transform: [{ translateX: -track * elapsed.value / trialDuration }] }));
  const remaining = useDerivedValue(() => Math.max(0, 1 - elapsed.value / trialDuration));
  const tap = Gesture.Tap().onBegin(() => {
    if (done.value) return;
    done.value = true;
    scheduleOnRN(resolve, shieldGrade(position.value));
  });

  const finishStroke = (stroke: Point[]) => resolve(runeGrade(rune, stroke));
  const draw = Gesture.Pan().minDistance(0).maxPointers(1)
    .onBegin(({ x, y }) => {
      if (done.value) return;
      scheduleOnRN(play, 'draw');
      points.value = [{ x: (x - left) * 100 / size, y: (y - top) * 100 / size }];
    })
    .onUpdate(({ x, y }) => {
      if (done.value) return;
      const point = { x: (x - left) * 100 / size, y: (y - top) * 100 / size };
      const last = points.value[points.value.length - 1];
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < 1) return;
      points.modify(path => {
        'worklet';
        path.push(point);
        return path;
      });
    })
    .onEnd(({ x, y }, success) => {
      if (done.value || !success) return;
      done.value = true;
      scheduleOnRN(finishStroke, [...points.value, { x: (x - left) * 100 / size, y: (y - top) * 100 / size }]);
    })
    .onFinalize((_, success) => {
      if (!success) scheduleOnRN(stop, 'draw');
    });

  return <GestureDetector gesture={shield ? tap : draw}>
    <Animated.View style={s.overlay} collapsable={false}>
      <View style={[s.prompt, { top: shield ? cy - (small ? 105 : 152) : cy - size * .60 - (small ? 51 : 82),
        left: insets.left, width: safeWidth }]} pointerEvents="none">
        {!small && <Text type="subtitle" style={s.spell}>✦  {spell}  ✦</Text>}
        <Text type="smallBold" maxFontSizeMultiplier={1.15} style={s.label}>
          {shield ? 'Toca al llegar al centro' : 'Calca la runa de un solo trazo'} · 3 s
        </Text>
      </View>
      {shield ? <View style={[s.bar, { width: track, left: cx - track / 2, top: cy - 14 }]} pointerEvents="none">
        <View style={s.rim} />
        <LinearGradient colors={['#98485A', '#471B35', '#8D354C']} style={s.track} />
        <LinearGradient colors={['#DEC5FF', '#8051C2', '#462579']}
          style={[s.zone, { width: track * shieldEdge * 2 }]} />
        <LinearGradient colors={['#F2FFFF', '#50F9EB', '#157DA0']}
          style={[s.zone, { width: track * shieldCenter * 2 }]} />
        {[-1, 1].map(side => <View key={side} style={[s.cap, { left: track * (1 + side) / 2 - 9 }]} />)}
        <Animated.View style={[s.marker, marker]}>
          <Image source={spellArt.Escudo} style={s.crest} contentFit="contain" />
          <View style={s.tip} />
        </Animated.View>
        <View style={s.timer}><Animated.View style={[s.fill, timeLeft]} /></View>
        <Text type="smallBold" style={s.reward} maxFontSizeMultiplier={1.1}>Centro ✦ Bloqueo total y Destello</Text>
      </View> : <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Group transform={[{ translateX: left }, { translateY: top }, { scale: size / 100 }]}>
          <Circle cx={50} cy={50} r={59}>
            <RadialGradient c={vec(50,50)} r={60} colors={['#211930CA', '#120D20F0', '#392338EE']} />
          </Circle>
          <Group style="stroke" color="#FFDD8D">
            <Circle cx={50} cy={50} r={59} strokeWidth={.38} />
            <Circle cx={50} cy={50} r={51} strokeWidth={.38} />
            <Circle cx={50} cy={50} r={49.8} strokeWidth={.15} />
            <Path path="M50 -7 A57 57 0 0 1 50 107 A57 57 0 0 1 50 -7" strokeWidth={1.5}
              strokeCap="round" color="#FFDD8D" end={remaining} />
          </Group>
          {Array.from({ length: 32 }, (_, i) => <Group key={i} origin={vec(50,50)} transform={[{ rotate: Math.PI * i / 16 }]}>
            {i % 4 === 0 ? <Path path="M50 -6 L52 -3.5 L50 -1 L48 -3.5Z" color="#FFE4A7" /> :
              <Path path="M50 -4.6 V-2.6" color="#E9BA76AA" style="stroke" strokeWidth={.42} />}
          </Group>)}
          <Group style="stroke" strokeCap="round" strokeJoin="round">
            <Path path={guide} strokeWidth={10} color={tint + '2A'} />
            <Path path={guide} strokeWidth={5} color={tint + '70'} />
            <Path path={guide} strokeWidth={1.6} color="#FFE7BE" />
            <Path path={ink} strokeWidth={6} color="#60F6FF65" />
            <Path path={ink} strokeWidth={2.8} color="#80F9FF" />
            <Path path={ink} strokeWidth={1} color="#FFFFFF" />
          </Group>
          {rune.map((p, i) => <Group key={i} transform={[{ translateX: p.x }, { translateY: p.y }]}>
            {i === 0 || i === rune.length - 1 ? <>
              <Glow x={0} y={0} radius={8} color={tint} />
              <Circle cx={0} cy={0} r={4} style="stroke" strokeWidth={.5} color="#FFE4AE" />
              <Path path="M0 -4.8 L1.2 -1.2 L4.8 0 L1.2 1.2 L0 4.8 L-1.2 1.2 L-4.8 0 L-1.2 -1.2Z" color="#FFFCDB" />
            </> : <Path path="M0 -2.4 L2.4 0 L0 2.4 L-2.4 0Z" color="#FFF6D1" />}
          </Group>)}
        </Group>
      </Canvas>}
      {!small && !shield && <Text type="smallBold" pointerEvents="none" style={[s.label,
        { position: 'absolute', top: cy + size * .60 + 13, left: insets.left, width: safeWidth }]}>
        Empieza en cualquiera de las dos estrellas
      </Text>}
    </Animated.View>
  </GestureDetector>;
}

const s = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: '#08081098' },
  prompt: { position: 'absolute', alignItems: 'center', gap: 5 },
  spell: { color: '#FFE0A0', textShadowColor: '#000', textShadowRadius: 5 },
  label: { color: '#FFF5DE', textAlign: 'center', textShadowColor: '#000', textShadowRadius: 5 },
  bar: { position: 'absolute', alignItems: 'center', justifyContent: 'center', height: 28 },
  rim: { position: 'absolute', left: -6, right: -6, top: -6, bottom: -6, borderWidth: 2.5, borderColor: '#EEC577',
    borderRadius: 24, backgroundColor: '#23111F', boxShadow: '0 4px 14px #12091699' },
  track: { ...StyleSheet.absoluteFill, borderRadius: 16 },
  zone: { position: 'absolute', height: '100%', borderColor: '#FFF6DE', borderLeftWidth: 1.5, borderRightWidth: 1.5 },
  cap: { position: 'absolute', width: 18, height: 18, borderRadius: 3, borderWidth: 3, backgroundColor: '#5B2864',
    borderColor: '#FAD282', transform: [{ rotate: '45deg' }] },
  marker: { position: 'absolute', left: -3, width: 6, height: 45, borderRadius: 3, backgroundColor: '#FFFADF',
    borderWidth: 1, borderColor: '#562423', alignItems: 'center' },
  crest: { position: 'absolute', width: 48, height: 48, top: -38 },
  tip: { position: 'absolute', width: 11, height: 11, bottom: -4, backgroundColor: '#FFE498', transform: [{ rotate: '45deg' }] },
  timer: { position: 'absolute', bottom: -27, width: '100%', height: 4, backgroundColor: '#140C1F', borderRadius: 4, overflow: 'hidden' },
  fill: { flex: 1, backgroundColor: '#FFE49B' },
  reward: { position: 'absolute', top: 65, textAlign: 'center', color: '#FFF2CD', textShadowColor: '#000', textShadowRadius: 5 },
});
