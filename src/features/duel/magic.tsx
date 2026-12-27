import { Circle, Group, Path, RadialGradient, vec } from '@shopify/react-native-skia';
import { interpolate, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import type { Effect } from './arena';
import type { Field } from './battle-layout';
import { Glow } from './glow';

type Clock = SharedValue<number>;
type Point = { x: number; y: number };
type Flight = { action: Clock; from: Point; to: Point; kind: number; color: string; radius: number };
const star = 'M0 -1 Q.1 -.12 .77 0 Q.1 .12 0 1 Q-.1 .12 -.77 0 Q-.1 -.12 0 -1Z';
const flame = 'M1 0 C1 -1 -.45 -.42 -1.8 -.8 Q-1.4 -.34 -1 -.25 Q-2.1 -.16 -2.6 -.44 C-1.7 .42 .63 1.42 1 0Z';
const rune = 'M0 -1 L.866 .5 L-.866 .5 Z M0 1 L-.866 -.5 L.866 -.5 Z';

function Missile({ action, from, to, kind, color, radius, i }: Flight & { i: number }) {
  const page = kind === 1;
  const scales = kind === 0;
  const start = .59;
  const end = .81;
  const delay = i * (page ? .014 : scales ? .005 : .009);
  const travel = useDerivedValue(() => (action.value - start - delay) / (end - start));
  const opacity = useDerivedValue(() => interpolate(travel.value,[0,.1,.89,1.03],[0,1,1,0],'clamp'));
  const transform = useDerivedValue(() => {
    const t = travel.value;
    const phase = i * 2.4 + t * 8;
    const arc = Math.sin(Math.PI * t);
    const spread = scales ? 2.1 : page ? 2.55 : .55;
    const x = from.x + (to.x - from.x) * t + (scales ? Math.cos(phase) * arc * radius : 0);
    const y = from.y + (to.y - from.y) * t + radius * arc * (spread * Math.sin(phase) - (kind === 2 ? 0 : .78));
    const scale = page ? .76 : scales ? .47 + .22 * Math.sin(phase) : 1 - i * .074;
    return [{ translateX: x }, { translateY: y },
      { rotate: page || scales ? phase : Math.atan2(to.y-from.y, to.x-from.x) + .18 * Math.sin(phase) },
      { scale: radius * scale }];
  });
  return <Group opacity={opacity} transform={transform}>
    <Group opacity={page || scales ? .59 : i === 0 ? .82 : .13}><Glow x={0} y={0} radius={2.3} color={color} /></Group>
    {page ? <>
      <Path path="M-.66 -.98 Q0 -.76 .65 -1 L.75 .87 Q0 1.22 -.57 .89Z" color="#fff3cf" />
      <Path path="M-.4 -.48L.38 -.51 M-.37 -.1L.41 -.16 M-.31 .28L.19 .26" color="#92613d" style="stroke" strokeWidth={.1} />
    </> : scales ? <Path path={star} color={i % 2 ? '#fffbc1' : '#ffbee6'} /> :
      <><Path path={flame} color={color} /><Group transform={[{ scale: .62 }]}><Path path={flame} color="#fff7c9" /></Group></>}
  </Group>;
}

function Burst({ action, to, kind, color, radius }: Flight) {
  const time = useDerivedValue(() => (action.value - (kind >= 3 ? .345 : .805)) / .18);
  const alpha = useDerivedValue(() => interpolate(time.value,[0,.13,.46,1],[0,1,.77,0],'clamp'));
  const transform = useDerivedValue(() => [{ translateX: to.x }, { translateY: to.y },
    { scale: radius * (1 + 3.3 * Math.sqrt(Math.max(0, time.value))) }, { rotate: time.value * .35 }]);
  return <Group transform={transform} opacity={alpha}>
    <Glow x={0} y={0} radius={1.35} color={color} />
    <Circle cx={0} cy={0} r={.75} style="stroke" color={color} strokeWidth={.032} />
    {Array.from({length: 11}, (_,i) => <Group key={i} transform={[{ rotate: i * 2.39996 }, { translateY: .71 + i % 3 * .18 }, { scale: i % 2 ? .18 : .28 }]}>
      <Path path={star} color="#fff8cf" />
    </Group>)}
  </Group>;
}

function Volley(props: Flight) {
  const count = props.kind === 1 ? 5 : props.kind === 0 ? 14 : 9;
  return <>
    {Array.from({length: count}, (_,i) => <Missile key={i} {...props} i={count-i-1} />)}
    <Burst {...props} />
  </>;
}

export function Magic({ effect, level, field, action }: {
  effect: Effect; level: number; field: Field; action: Clock;
}) {
  const missed = effect.grade === 'miss';
  const perfect = effect.grade === 'perfect';
  const shield = effect.spell === 'Escudo';
  const flash = effect.spell === 'Destello';
  const ward = useDerivedValue(() => interpolate(action.value, [0,.14,.76,.82,1],[0,.86,.72,1,0]));
  const turn = useDerivedValue(() => [{ rotate: action.value * 1.65 }]);
  const { hero, boss, book } = field;
  const size = hero.size;
  const enemy = boss.size;
  const radius = Math.min(size, enemy) * .096;
  const source = vec(boss.x - enemy * [.06,.39,.39][level]!,boss.y - enemy * [0,.12,.12][level]!);
  const power = radius * (flash ? 1.38 : 1) * (perfect ? 1.2 : 1);
  return <>
    {shield && !missed && <Group opacity={ward} transform={[{ translateX: hero.x },{ translateY: hero.y },{ scale: size * .48 }]}>
      <Circle cx={0} cy={0} r={1}>
        <RadialGradient c={vec(0,0)} r={1} colors={['#369cec08','#63e8fc33','#bfffffbf']} />
      </Circle>
      <Group transform={turn} style="stroke" strokeWidth={.018} color="#c4fbff">
        <Circle cx={0} cy={0} r={.94} />
        <Path path={rune} />
      </Group>
    </Group>}
    {!shield && !missed && <Burst action={action} from={book} to={boss} radius={power}
      color={flash ? '#DB85FF' : '#FF912C'} kind={3} />}
    {effect.counter && <Volley action={action} from={source} to={vec(hero.x + size * (shield && perfect ? .45 : .07),hero.y - size * .08)}
      radius={radius} color={['#ffad48','#57f6d9','#ff681a'][level]!} kind={level} />}
  </>;
}
