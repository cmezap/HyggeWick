import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';

import { LaunchScene } from '@/components/launch-scene';
import { shelfDecorationArt } from '@/components/shelf-decoration-art';
import { ThemedText as Text } from '@/components/themed-text';
import { trophyIds } from '@/features/library/library-shelves';
import { Spacing } from '@/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BattleHud, GoldAction } from './battle-hud';

import type { Effect } from './arena';
import { DuelSounds, useDuelAudio } from './duel-audio';
import { cast, enter, type Grade, type Quest, type Spell } from './game';
import { loadQuest, saveQuest } from './repository';
import { runes, type Challenge } from './trials';

const Arena = lazy(async () => ({ default: (await import('./arena')).Arena }));

type Props = { exit: () => void; onError: (message: string) => void };
type Turn = { effect: Effect; next: Quest; report: string };

export function DuelSession({ exit, onError }: Props) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [hudReady, setHudReady] = useState(false);
  const [quest, setQuest] = useState<Quest>();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const battle = quest?.battle;
  const fighting = !loading && !!battle?.hp && !!battle.enemy;
  const sounds = useDuelAudio(quest && (battle ? quest.level : quest.level - 1), fighting);
  const { play: sound, stop } = sounds;
  const [challenge, setChallenge] = useState<Challenge>();
  const [busy, setBusy] = useState(false);
  const [effect, setEffect] = useState<Effect>();
  const [report, setReport] = useState('');
  const mounted = useRef(false);
  const revision = useRef(0);
  const pending = useRef<Turn | null>(null);
  const locked = useRef(false);
  const reader = useRef(false);
  const markReady = useCallback(() => setReady(true), []);
  const finishLoading = useCallback(() => {
    setLoading(false);
    sound('open');
  }, [sound]);
  const failLoad = useCallback(() => {
    if (mounted.current) onError('No se pudo cargar el duelo completo. Puedes volver a intentarlo sin gastar chispas.');
  }, [onError]);

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    const updateReader = (enabled: boolean) => { reader.current = enabled; };
    // React Native Web reports a screen reader unconditionally.
    if (Platform.OS !== 'web') void AccessibilityInfo.isScreenReaderEnabled().then(updateReader);
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', updateReader);
    loadQuest().then(saved => {
      if (cancelled) return;
      if (!saved.quest.battle) {
        exit();
        return;
      }
      revision.current = saved.revision;
      setQuest(saved.quest);
    }).catch(() => { if (!cancelled) failLoad(); });
    return () => {
      cancelled = true;
      mounted.current = false;
      subscription.remove();
    };
  }, [exit, failLoad]);

  const victory = quest && !quest.battle && shelfDecorationArt[trophyIds[quest.level - 1]];
  useEffect(() => {
    if (!victory) return;
    sound('victory');
    const prize = setTimeout(() => sound('reward'), 1350);
    return () => clearTimeout(prize);
  }, [victory, sound]);

  const finishTurn = useCallback(() => {
    if (!mounted.current || !pending.current) return;
    const turn = pending.current;
    pending.current = null;
    if (turn.effect.fallen) sound('defeat');
    setQuest(turn.next);
    setReport(turn.report);
    setEffect(undefined);
    setBusy(false);
    locked.current = false;
  }, [sound]);

  async function commit(next: Quest, turn?: Turn) {
    setBusy(true);
    setChallenge(undefined);
    try {
      await saveQuest(next, revision.current);
      if (!mounted.current) return;
      revision.current++;
      if (turn) {
        pending.current = turn;
        setEffect(turn.effect);
      } else {
        setQuest(next);
        sound('open');
        setReport('');
        setBusy(false);
        locked.current = false;
      }
    } catch {
      if (mounted.current) onError('No se pudo guardar el turno. Recarga la partida para continuar.');
    }
  }

  function play(spell: Spell) {
    if (locked.current || loading || !quest?.battle?.hp) return;
    locked.current = true;
    sound('button');
    const { level, battle } = quest;
    const rune = runes[(level + battle.turn + Number(spell === 'Destello')) % runes.length];
    function resolve(grade: Grade) {
      if (!mounted.current) return;
      stop('draw');
      const next = cast({ level, battle }, spell, grade);
      const damage = battle.enemy - (next.battle?.enemy ?? 0);
      const received = battle.hp - (next.battle?.hp ?? battle.hp);
      const effect = { spell, grade, damage, received, counter: !!next.battle, fallen: next.battle?.hp === 0 };
      const result = grade === 'miss' ? spell + ' falló.'
        : spell === 'Escudo' ? (grade === 'perfect' ? '¡Bloqueo perfecto! Destello listo.' : 'Bloqueo parcial.')
        : (grade === 'perfect' ? '¡Efectivo! ' : '') + spell + ' causó ' + damage + ' de daño.';
      void commit(next, { effect, next, report: result + (received ? ' Recibiste ' + received + ' de daño.' : '') });
    }
    if (reader.current) resolve(spell === 'Escudo' ? 'perfect' : 'normal');
    else setChallenge({ spell, rune, resolve });
  }

  const level = quest?.level ?? 0;
  const blocked = busy || !!challenge || loading;
  return <DuelSounds.Provider value={sounds}>
    <View style={s.root} pointerEvents={loading ? 'none' : 'auto'} accessibilityElementsHidden={loading}
      importantForAccessibility={loading ? 'no-hide-descendants' : 'auto'}>
      {quest && <Suspense fallback={null}>
        <Arena level={battle ? level : level - 1} active={fighting && !challenge} challenge={challenge}
          effect={effect} onFinish={finishTurn} onReady={markReady} onError={failLoad} />
      </Suspense>}
      {battle && <BattleHud battle={battle} level={level} disabled={blocked}
        hidden={!!challenge || !battle.hp} play={play} onReady={() => setHudReady(true)} onError={failLoad} />}
      {quest && !battle?.hp && <ScrollView style={s.curtain} bounces={false}
        contentContainerStyle={[s.ending, { paddingTop: insets.top + 56, paddingBottom: insets.bottom + 20 }]}>
        {victory ? <>
          <Text type="smallBold" style={s.tag}>✦  CAPÍTULO COMPLETADO  ✦</Text>
          <Text type="title" style={s.center}>¡Has vencido!</Text>
          <Image source={victory.source} contentFit="contain" style={{ width: '100%', height: Math.min(270, height * .29) }} />
          <Text type="subtitle" style={s.center}>{victory.label}</Text>
          <Text style={s.center}>Encontrarás tu premio en Biblioteca → Estantes → Decorar.</Text>
          <GoldAction label="Volver a Progreso" onPress={exit} />
        </> : <>
          <Text type="subtitle" style={s.center}>Tu llama descansa</Text>
          <Text style={s.center}>Usa Escudo cuando el rival prepare su ataque más fuerte.</Text>
          <GoldAction label="Reintentar gratis" disabled={blocked} onPress={() => {
            if (locked.current) return;
            locked.current = true;
            stop('defeat');
            sound('button');
            void commit(enter(quest, 0));
          }} />
        </>}
      </ScrollView>}
      {sounds.muted !== null && !challenge && <Pressable accessibilityRole="switch"
        accessibilityLabel="Música y efectos del duelo" accessibilityState={{ checked: !sounds.muted }}
        onPress={sounds.toggle} style={({ pressed }) => [s.audio,
          { left: insets.left + 9, top: insets.top + 6, opacity: pressed ? .65 : 1 }]}>
        <SymbolView size={22} tintColor="#FFE0A1" name={sounds.muted
          ? { ios: 'speaker.slash.fill', android: 'volume_off', web: 'volume_off' }
          : { ios: 'speaker.wave.2.fill', android: 'volume_up', web: 'volume_up' }} />
      </Pressable>}
      <Text accessibilityLiveRegion="polite" style={s.announcement}>{report}</Text>
    </View>
    {loading && <LaunchScene dismissible fontsReady homeReady={ready && hudReady} onFinish={finishLoading} onTimeout={failLoad} />}
  </DuelSounds.Provider>;
}

const s = StyleSheet.create({
  root: { flex: 1 },
  audio: { position: 'absolute', alignItems: 'center', justifyContent: 'center', width: 44, height: 44,
    borderRadius: 22, backgroundColor: '#160F1ED9', borderColor: '#DBAC62', borderWidth: 1.5 },
  announcement: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: .01 },
  curtain: { ...StyleSheet.absoluteFill, backgroundColor: '#100B16C9' },
  ending: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three, paddingHorizontal: Spacing.four },
  tag: { color: '#F9CB83', letterSpacing: 1.3 },
  center: { textAlign: 'center', maxWidth: 420, color: '#FFF3D8' },
});
