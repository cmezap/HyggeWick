import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRef } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText as Text } from '@/components/themed-text';
import { spellArt } from './art';
import { battleLayout } from './battle-layout';
import { chapters, health, intent, type Battle, type Spell } from './game';

const spells: Spell[] = ['Llama', 'Escudo', 'Destello'];
const gold = '#EAC27C';
const cream = '#FFF2D2';

function Life({ name, value, max, enemy = false }: {
  name: string; value: number; max: number; enemy?: boolean;
}) {
  return <View style={s.life} accessible accessibilityRole="progressbar" accessibilityLabel={'Vida de ' + name}
    accessibilityValue={{ min: 0, max, now: value }}>
    <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15} type="subtitle"
      style={[s.name, s.shadow, enemy && { textAlign: 'right' }]}>{name}</Text>
    <View style={s.frame}>
      <View style={s.gauge}>
        <LinearGradient colors={enemy ? ['#FFB882', '#DF4956', '#7F193E'] : ['#AEFFF0', '#23BBA8', '#075E70']}
          style={{ width: `${100 * value / max}%`, height: '100%', alignSelf: enemy ? 'flex-end' : 'flex-start' }} />
      </View>
      <Text allowFontScaling={false} type="smallBold" style={[s.hp, s.shadow]}>{value} / {max}</Text>
      <View style={[s.jewel, enemy ? { right: -4, backgroundColor: '#FF716E' } : { left: -4, backgroundColor: '#59F5E0' }]} />
    </View>
  </View>;
}

type Props = {
  battle: Battle; level: number; play: (spell: Spell) => void; disabled: boolean; hidden: boolean;
  onReady: () => void; onError: () => void;
};

export function BattleHud({ battle, level, disabled, hidden, play, onReady, onError }: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { compact, icon, inline } = battleLayout(width, height, insets);
  const loaded = useRef(new Set<Spell>());
  const chapter = chapters[level];
  const attack = intent(level, battle.turn);
  const turn = <View style={s.turn}>
    <Text allowFontScaling={false} type="smallBold" style={s.turnText}>Turno {battle.turn + 1}  ·  Ataque rival <Text
      allowFontScaling={false} type="smallBold" style={{ color: attack >= 20 ? '#FF9786' : cream }}>{attack}</Text></Text>
  </View>;
  return <View pointerEvents={hidden || disabled ? 'none' : 'box-none'} accessibilityElementsHidden={hidden}
    importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
    style={[StyleSheet.absoluteFill, { opacity: hidden ? 0 : 1, left: insets.left, right: insets.right,
      top: insets.top, bottom: insets.bottom }]}>
    <View style={s.top}>
      <View style={s.row}>
        <Life name="HyggeWick" value={battle.hp} max={health} />
        {inline ? turn : <Text style={[s.star, s.shadow]}>✦</Text>}
        <Life name={chapter.name} value={battle.enemy} max={chapter.hp} enemy />
      </View>
      {!inline && turn}
    </View>
    <View style={[s.rail, { bottom: compact ? 2 : 12, width: icon * 3.85 }]}>
      <LinearGradient pointerEvents="none" colors={['#F2CA7400', gold, '#FFF4C0', gold, '#F2CA7400']}
        start={{ x: 0, y: .5 }} end={{ x: 1, y: .5 }} style={[s.rule, { top: icon / 2 }]} />
      {spells.map(spell => {
        const locked = spell === 'Destello' && !battle.charged;
        return <Pressable key={spell} accessibilityRole="button" accessibilityLabel={spell}
          accessibilityHint={locked ? 'Bloquea en el centro para cargar Destello' : spell === 'Escudo'
            ? 'Toca cuando el marcador esté en el centro' : 'Calca la runa en tres segundos'}
          accessibilityState={{ disabled: disabled || locked }} disabled={disabled || locked}
          onPress={() => play(spell)} style={({ pressed }) => [s.button, pressed && { transform: [{ scale: .93 }] }]}>
          <View style={{ width: icon, height: icon }}>
            <View style={[s.socket, !locked && { boxShadow: '0 0 14px 1px ' +
              (spell === 'Escudo' ? '#3CDAF590' : spell === 'Llama' ? '#FF813980' : '#F49AFFCA') }]} />
            <Image source={spellArt[spell]} contentFit="contain" style={[StyleSheet.absoluteFill, locked && { opacity: .49 }]}
              onError={onError} onLoad={() => {
                if (loaded.current.has(spell)) return;
                loaded.current.add(spell);
                if (loaded.current.size === spells.length) onReady();
              }} />
            {locked && <View style={s.lockBadge}><View style={s.loop} /><View style={s.lock} /></View>}
          </View>
          <Text type="subtitle" allowFontScaling={false} style={[s.spell, s.shadow,
            { fontSize: compact ? 13 : 16, color: locked ? '#D0C5BD' : cream }]}>{spell}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}

export function GoldAction({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.cta, (pressed || disabled) && { opacity: .65 }]}>
    <LinearGradient colors={['#FFEAAE', '#EDB65F', '#BF783E']} style={s.ctaFill}>
      <Text type="smallBold" style={{ color: '#341C26' }}>✦   {label}   ✦</Text>
    </LinearGradient>
  </Pressable>;
}

const s = StyleSheet.create({
  shadow: { textShadowColor: '#100717', textShadowRadius: 4, textShadowOffset: { width: 0, height: 2 } },
  top: { marginHorizontal: 16, paddingTop: 6, gap: 9 },
  row: { flexDirection: 'row', paddingHorizontal: 46, alignItems: 'center', justifyContent: 'center', gap: 9 },
  star: { color: gold, fontSize: 20, marginTop: 16 },
  life: { flex: 1, minWidth: 0, maxWidth: 410, gap: 3 },
  name: { color: cream, fontSize: 16, lineHeight: 22 },
  frame: { justifyContent: 'center', height: 19, borderRadius: 12, borderWidth: 1.5,
    backgroundColor: '#1B1022', borderColor: gold, padding: 1.5 },
  jewel: { position: 'absolute', width: 12, height: 12, transform: [{ rotate: '45deg' }], borderWidth: 2,
    borderColor: '#FFE8AB', borderRadius: 2 },
  gauge: { overflow: 'hidden', flex: 1, borderRadius: 9, backgroundColor: '#321C30' },
  hp: { position: 'absolute', alignSelf: 'center', color: '#FFFFFF', fontSize: 12, lineHeight: 16 },
  turn: { backgroundColor: '#140F1BD9', alignSelf: 'center', borderColor: '#BA8D54', borderWidth: 1,
    borderRadius: 16, paddingHorizontal: 13, paddingVertical: 2 },
  turnText: { fontSize: 13, color: gold },
  rail: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center' },
  rule: { height: 3, position: 'absolute', width: '100%', borderBottomWidth: 1, borderColor: '#6F4120' },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  socket: { position: 'absolute', left: '8%', top: '8%', width: '84%', height: '84%', borderRadius: 100, backgroundColor: '#120B19' },
  spell: { lineHeight: 22, marginTop: -3 },
  lockBadge: { position: 'absolute', right: '8%', bottom: '6%', width: 24, height: 24, borderRadius: 12,
    borderColor: gold, borderWidth: 1, backgroundColor: '#251831', alignItems: 'center', justifyContent: 'center' },
  loop: { width: 8, height: 7, borderColor: gold, borderWidth: 1.5, borderRadius: 5, marginBottom: -2 },
  lock: { backgroundColor: gold, width: 11, height: 8, borderRadius: 2 },
  cta: { borderWidth: 1, borderColor: gold, padding: 3, borderRadius: 30, backgroundColor: '#201321' },
  ctaFill: { paddingVertical: 12, paddingHorizontal: 22, borderRadius: 25 },
});
