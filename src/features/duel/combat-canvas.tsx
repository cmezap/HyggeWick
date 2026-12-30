import { Canvas, Group, Image, Oval, Path, Skia, loadData, rect, vec, type SkImage } from '@shopify/react-native-skia';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useDerivedValue, useFrameCallback, useReducedMotion, useSharedValue, type FrameInfo, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { battleLayout, projectileFrame, type Attack, type Field } from './battle-layout';
import { turnDuration } from './game';
import { DuelSounds } from './duel-audio';
import { guardians, turnSounds } from './sound-events';
import { Impact } from './impact';
import { enemies } from './art';
import type { Effect } from './arena';
import { Glow } from './glow';
import { Magic } from './magic';
import { SpellTrial } from './spell-trial';
import type { Challenge } from './trials';

type Clock = SharedValue<number>;
export type StageProps = {
  width: number; height: number; level: number; portrait: boolean;
  elapsed: Clock; effect?: Effect; onFinish?: () => void;
  challenge?: Challenge; onReady?: () => void; onError?: () => void;
};

// The illustrations and each cell of the casting sheet share a 627px drawing space.
const cell = 627;
const center = vec(313, 313);
const square = rect(0, 0, cell, cell);
const parts = [
  'M0 0H158L160 172L227 235L185 261L195 327L232 389L214 487L172 627H0Z',
  'M0 340H151L183 394L149 440L197 561H0Z',
  'M120 627L159 496L311 457L452 437L521 433L533 506L375 627Z',
  'M0 0H627V168L368 190L308 193L220 188L0 186Z',
];
const rightWing = 'M484 0H627V627H460L416 485L450 388L425 324L443 276L396 230L478 165Z';
const cape = 'M0 370L185 376L220 398L249 509L201 575H0Z';
// Overlap the moving pieces under the body at their hinges.
const cutouts = [
  'M0 0H149L149 182L202 234L164 261L174 330L204 387L188 487L156 627H0Z',
  'M0 340H128L159 394L134 442L180 562H0Z',
  'M120 627L159 509L311 476L452 452L521 454L533 506L375 627Z',
  'M0 0H627V158L368 181L308 186L220 180L0 179Z',
];
const wingCut = 'M496 0H627V627H480L444 485L478 388L451 324L468 276L414 232L497 165Z';
const capeCut = 'M0 370L161 376L198 402L232 509L178 575H0Z';
const anchors = [vec(202, 310), vec(156, 436), vec(467, 474), vec(304, 190)];

function Rest({ id, elapsed, image }: { id: number; elapsed: Clock; image: SkImage }) {
  const motion = useDerivedValue(() => {
    const ms = elapsed.value;
    if (id === 0) return [{ scaleX: .86 + .14 * Math.cos(ms / 185) }, { rotate: .052 * Math.sin(ms / 185) }];
    if (id === 1) return [{ rotate: .13 * Math.sin(ms / 420) }];
    if (id === 2) return [{ rotate: .047 * Math.sin(ms / 660) }];
    return [{ rotate: .1 * Math.sin(ms / 180) }, { scaleY: 1 + .05 * Math.sin(ms / 86) }];
  });
  const opposite = useDerivedValue(() => id === 0
    ? [{ scaleX: .86 + .14 * Math.cos(elapsed.value / 185) }, { rotate: -.052 * Math.sin(elapsed.value / 185) }]
    : [{ rotate: .058 * Math.sin(elapsed.value / 410) }]);
  const wink = useDerivedValue(() => interpolate(elapsed.value % 3350, [0, 3050, 3100, 3180, 3250, 3350], [0,0,1,1,0,0]));
  const page = useDerivedValue(() => [{ scaleX: Math.cos(Math.PI * Math.min(1, (elapsed.value % 2500) / 640)) }]);
  const pageAlpha = useDerivedValue(() => interpolate(elapsed.value % 2500, [0,90,540,640,2500],[0,1,1,0,0]));
  const pulse = useDerivedValue(() => .48 + .23 * Math.sin(elapsed.value / 176));
  const drawing = <Image image={image} x={0} y={0} width={cell} height={cell} />;
  const part = parts[id]!;
  const second = id === 0 ? rightWing : id === 3 ? cape : undefined;
  return <>
    <Group origin={anchors[id]} transform={motion}><Group clip={part}>{drawing}</Group></Group>
    {second && <Group origin={id === 0 ? vec(436, 310) : vec(216, 422)} transform={opposite}>
      <Group clip={second}>{drawing}</Group>
    </Group>}
    <Group clip={cutouts[id]} invertClip>{second ? <Group clip={id === 0 ? wingCut : capeCut} invertClip>{drawing}</Group> : drawing}</Group>
    {id === 0 && <>
      <Group opacity={pulse}><Glow x={355} y={310} radius={67} color="#ff4cf4" /></Group>
      {Array.from({length: 8}, (_,i) => <Dust key={i} elapsed={elapsed} i={i} />)}
    </>}
    {id === 1 && <Group opacity={wink}>
      <Path path="M293 291 Q320 307 361 304 L341 342 Q301 348 293 291 M410 289 L433 260 L437 286 L422 308 Z" color="#96ebcd" />
      <Path path="M300 313 Q328 337 346 319 M423 292 Q430 296 435 281" color="#141a38" style="stroke" strokeWidth={8} />
    </Group>}
    {id === 2 && [0, 1, 2].map(i => <Smoke key={i} i={i} elapsed={elapsed} />)}
    {id === 3 && <>
      <Group opacity={pulse}><Glow x={308} y={156} radius={99} color="#67cdff" /></Group>
      <Group transform={page} origin={vec(521,334)} opacity={pageAlpha}>
        <Path path="M521 335 Q524 280 571 257 L585 284 Q548 291 521 335" color="#fff4ca" />
        <Path path="M521 335 Q524 280 571 257" color="#f6ab66" style="stroke" strokeWidth={3} />
      </Group>
    </>}
  </>;
}

function Dust({ elapsed, i }: { elapsed: Clock; i: number }) {
  const phase = useDerivedValue(() => (elapsed.value / 1600 + i * .38197) % 1);
  const transform = useDerivedValue(() => [
    { translateX: 313 + (i % 2 ? 1 : -1) * (188 + i * 11 + 55 * Math.sin(phase.value * 3 + i)) },
    { translateY: 236 + 335 * phase.value }, { scale: Math.sin(phase.value * Math.PI) },
  ]);
  return <Group transform={transform}>
    <Path path="M0 -14 Q1 -1 10 0 Q1 1 0 14 Q-1 1 -10 0 Q-1 -1 0 -14" color="#ffe593" />
  </Group>;
}

function Smoke({ elapsed, i }: { elapsed: Clock; i: number }) {
  const t = useDerivedValue(() => ((elapsed.value + i * 260) % 3200) / 1400);
  const transform = useDerivedValue(() => [{ translateX: 124 - 91 * t.value + 10 * Math.sin(t.value * 7) },
    { translateY: 330 - 105 * t.value }, { scale: .3 + t.value }]);
  const alpha = useDerivedValue(() => Math.max(0, Math.sin(Math.PI * Math.min(1,t.value))) * .45);
  return <Group transform={transform} opacity={alpha}><Glow x={0} y={0} radius={38} color="#ffc789" /></Group>;
}

type ActorProps = Pick<StageProps, 'elapsed' | 'effect'> & {
  action: Clock;
  id: number; x: number; y: number; size: number; sheet?: SkImage; image: SkImage;
};

function Actor({ elapsed, action, effect, id, x, y, size, sheet, image }: ActorProps) {
  const hero = id === 3;
  const unharmed = hero ? effect?.spell === 'Escudo' && effect.grade === 'perfect'
    : effect?.spell === 'Escudo' || effect?.grade === 'miss';
  const fallen = hero ? !!effect?.fallen : !!effect && !effect.counter;
  const hitAt = hero ? .81 : .35;
  const pose = useDerivedValue(() => {
    const t = action.value;
    return effect && (hero ? t > .08 && t < .32 : !!effect?.counter && t > .54 && t < .79) ? 1 : 0;
  });
  const rest = useDerivedValue(() => 1 - pose.value);
  const fade = useDerivedValue(() => fallen ? interpolate(action.value - hitAt, [0,.05,.185],[1,1,.14],'clamp') : 1);
  const charge = useDerivedValue(() => effect?.counter ? interpolate(action.value,[0,.43,.53,.64,.76,1],[0,0,.9,1,0,0]) : 0);
  const movement = useDerivedValue(() => {
    const ms = elapsed.value;
    const t = action.value;
    const air = Math.sin(ms / (hero ? 492 : id === 1 ? 405 : 535));
    const recoil = unharmed ? 0 : interpolate(t-hitAt, [0,.032,.064,.1,.14],[0,51,-16,7,0],'clamp');
    const cast = hero ? interpolate(t,[0,.07,.14,.3,1],[0,-25,44,0,0])
      : interpolate(t,[0,.48,.55,.63,.79,1],[0,0,-19,38,0,0]) * Number(!!effect?.counter);
    const drop = fallen ? interpolate(t-hitAt,[0,.18],[0,1],'clamp') : 0;
    const breath = id === 2 ? .026 * air + .07 * charge.value : 0;
    return [{ translateX: (hero ? 1 : -1) * (cast - recoil) },
      { translateY: (id === 2 ? -240 * breath : air * (id === 1 ? 33 : 18)) + drop * 123 },
      { rotate: (hero ? -1 : 1) * (.0016 * recoil + drop * .34) },
      { scaleY: 1 + breath - drop * .29 }, { scaleX: 1 + breath * .43 }];
  });
  return <Group transform={[{ translateX: x-size/2 }, { translateY: y-size/2 }, { scale: size / cell }]}>
    <Group transform={movement} origin={center} opacity={fade}>
      <Group opacity={sheet ? rest : 1}><Rest id={id} image={image} elapsed={elapsed} /></Group>
      {sheet && <Group clip={square} opacity={pose}>
        <Image image={sheet} width={1254} height={1254} x={id === 0 || id === 2 ? -cell : 0} y={id === 1 || id === 2 ? -cell : 0} />
      </Group>}
      {id === 2 && <Group opacity={charge}>
        <Glow x={216} y={431} radius={163} color="#ff7811" />
        <Glow x={100} y={239} radius={91} color="#ffad13" />
      </Group>}
    </Group>
  </Group>;
}

async function decode(source: number) {
  const image = await loadData(source, data => Skia.Image.MakeImageFromEncoded(data));
  if (!image) throw Error('Imagen de combate inválida');
  return image;
}

// Keep both sprites mounted above the canvas, including before the very first cast.
function SpellProjectile({ spell, field, action, effect, onLoad, onError }: {
  spell: Attack; field: Field; action: Clock; effect?: Effect; onLoad: () => void; onError?: () => void;
}) {
  const grade = effect?.spell === spell ? effect.grade : undefined;
  const source = spell === 'Llama' ? require('../../../assets/images/duel/fireball.png')
    : require('../../../assets/images/constellation-star-lavender.png');
  const motion = useAnimatedStyle(() => {
    if (!grade) return { opacity: 0 };
    const frame = projectileFrame(action.value, field, grade, spell);
    return {
      opacity: frame.opacity,
      transform: [
        { translateX: frame.x - 64 }, { translateY: frame.y - 64 },
        { rotate: `${frame.angle}rad` }, { scale: frame.size / 128 },
        { scaleY: spell === 'Llama' ? 1 + Math.sin(action.value * 110) * .09 : 1 },
      ],
    };
  });
  return <Animated.Image source={source}
    onLoad={onLoad} onError={onError} fadeDuration={0} resizeMode="contain" pointerEvents="none" accessible={false}
    style={[{ position: 'absolute', left: 0, top: 0, width: 128, height: 128 }, motion]} />;
}

export default function CombatCanvas(props: StageProps) {
  const { width: w, height: h, level, portrait, elapsed, effect, challenge, onReady, onError, onFinish } = props;
  const field = battleLayout(w, h, useSafeAreaInsets());
  const reduced = useReducedMotion();
  const action = useSharedValue(0);
  const { play } = useContext(DuelSounds);
  const sounds = useMemo(() => effect ? turnSounds(level, effect) : [], [effect, level]);
  // Start only after the canvas has committed this spell. Never skip the flight after a slow frame.
  const clock = useFrameCallback(useCallback(({ timeSincePreviousFrame }: FrameInfo) => {
    'worklet';
    if (action.value >= 1) return;
    const delta = Math.min(timeSincePreviousFrame ?? 0, 40);
    const before = action.value;
    action.value = Math.min(1, before + delta / turnDuration);
    for (const { at, cue } of sounds) {
      if (before < at && at <= action.value) scheduleOnRN(play, cue);
    }
    if (action.value === 1 && onFinish) scheduleOnRN(onFinish);
  }, [action, onFinish, sounds, play]), false);
  useEffect(() => {
    if (!effect) {
      action.value = 0;
      return;
    }
    if (reduced) {
      // Use the shorter, static result screen without layering all the flight sounds.
      play(effect.grade === 'miss' ? 'miss' : effect.spell === 'Escudo' ? 'shield'
        : effect.grade === 'perfect' ? 'perfect' : 'good');
      const impact = setTimeout(() => {
        if (!effect.counter) play(`${guardians[level]}-fall`);
        else play(effect.received ? 'hurt' : 'block');
      }, 500);
      const notice = setTimeout(() => onFinish?.(), 1050);
      return () => { clearTimeout(impact); clearTimeout(notice); };
    }
    clock.setActive(true);
    return () => clock.setActive(false);
  }, [effect, reduced, clock, action, onFinish, level, play]);
  const [images, setImages] = useState<SkImage[]>();
  const [flameReady, setFlameReady] = useState(false);
  const [flashReady, setFlashReady] = useState(false);
  const markFlameReady = useCallback(() => setFlameReady(true), []);
  const markFlashReady = useCallback(() => setFlashReady(true), []);
  useEffect(() => {
    let current = true;
    const sources = portrait ? [enemies[level]] : [enemies[level],
      require('../../../assets/images/duel/wick.png'), require('../../../assets/images/duel/casting.png')];
    Promise.all(sources.map(decode)).then(result => {
      if (current) setImages(result);
    }).catch(() => { if (current) onError?.(); });
    return () => { current = false; };
  }, [level, portrait, onError]);

  useEffect(() => {
    if (!images || (!portrait && (!flameReady || !flashReady)) || !onReady) return;
    const frame = requestAnimationFrame(onReady);
    return () => cancelAnimationFrame(frame);
  }, [images, portrait, flameReady, flashReady, onReady]);
  const [boss, hero, sheet] = images ?? [];
  const shared = { action, elapsed, effect: reduced ? undefined : effect, sheet };
  const foe = portrait ? { x: w * .5, y: h * .49, size: Math.min(w * .66, h * .84) } : field.boss;
  return <>
    {images && <Canvas style={StyleSheet.absoluteFill}>
      {(portrait ? [foe] : [foe, field.hero]).map(({ x, y, size }, i) =>
        <Oval key={i} x={x - size * .31} y={y + size * .43} width={size * .62} height={size * .09} color="#12082066" />)}
      <Actor {...shared} image={boss} key={level} id={level} {...foe} />
      {!portrait && <Actor {...shared} image={hero} id={3} {...field.hero} />}
      {!portrait && effect && !reduced && <Magic action={action} effect={effect} level={level} field={field} />}
    </Canvas>}
    {!portrait && <SpellProjectile spell="Llama" field={field} action={action} effect={shared.effect}
      onLoad={markFlameReady} onError={onError} />}
    {!portrait && <SpellProjectile spell="Destello" field={field} action={action} effect={shared.effect}
      onLoad={markFlashReady} onError={onError} />}
    {effect && <Impact action={action} field={field} effect={effect} />}
    {challenge && <SpellTrial challenge={challenge} width={w} height={h} />}
  </>;
}
