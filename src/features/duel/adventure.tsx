import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused } from 'expo-router/react-navigation';
import { useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText as Text } from '@/components/themed-text';
import { Button, ProgressBar, Surface } from '@/components/ui';
import { shelfDecorationArt } from '@/components/shelf-decoration-art';
import { formatReadingTime } from '@/features/library/book-repository';
import { trophyIds } from '@/features/library/library-shelves';
import { useTheme } from '@/hooks/use-theme';
import { Radii, Spacing } from '@/theme';

import { GuardianGallery } from './guardian-gallery';
import { Arena, turnDuration, type Effect } from './arena';
import { balance, cast, chapters, cost, enter, health, intent, testSparks, type Quest, type Spell } from './game';
import { saveQuest, type Progress } from './repository';
import { Timeline } from './timeline';

type Panel = 'gallery' | 'guide' | 'battle' | 'win' | null;
const spells: Spell[] = ['Llama', 'Escudo', 'Destello'];
const prizes = trophyIds.map(id => shelfDecorationArt[id]);

export function Adventure({ data, wide, reload, read }: {
  data: Progress; wide: boolean; reload: () => void; read: () => void;
}) {
  const theme = useTheme();
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const [quest, setQuest] = useState(data.quest);
  const revision = useRef(data.revision);
  const lock = useRef(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [effect, setEffect] = useState<Effect>();
  const [report, setReport] = useState('');
  const { level, battle } = quest;
  const complete = level === chapters.length;
  const index = Math.min(level, chapters.length - 1);
  const chapter = chapters[index]!;
  const reward = prizes[index]!;
  const credit = data.earned + testSparks;
  const sparks = balance(credit, quest);
  const available = !complete && (!!battle || sparks >= cost);

  function close() {
    if (lock.current) return;
    setPanel(null);
    setEffect(undefined);
    setReport('');
  }

  async function commit(next: Quest, spell?: Spell) {
    if (lock.current || failed) return;
    lock.current = true;
    setBusy(true);
    try {
      if (next !== quest) {
        await saveQuest(next, revision.current);
        revision.current++;
      }
      if (spell && battle) {
        setEffect({ spell, counter: !!next.battle, fallen: next.battle?.hp === 0 });
        if (!reduced) await new Promise(resolve => setTimeout(resolve, turnDuration));
        setReport(!next.battle ? '¡Has vencido!' : spell === 'Escudo' ? 'Bloqueaste el ataque. Destello listo.'
          : `${spell} causó ${battle.enemy - (next.battle?.enemy ?? 0)} de daño. Recibiste ${intent(level, battle.turn)}.`);
      } else {
        setEffect(undefined);
        setReport('');
      }
      setQuest(next);
      setPanel(next.battle ? 'battle' : 'win');
    } catch {
      setFailed(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const error = failed && <View style={s.group}>
    <Text themeColor="error" accessibilityRole="alert">No se pudo guardar la partida.</Text>
    <Button title="Recargar partida" size="small" onPress={reload} />
  </View>;
  const duelTitle = battle ? (battle.hp ? 'Retomar duelo' : 'Reintentar gratis') : available ? `Iniciar duelo  ·  ✦ ${cost}` : 'Ir a leer';
  const begin = () => void commit(enter(quest, credit));
  const arenaHeight = Math.max(176, Math.min(375, height * .39, width * .56));
  const victory = prizes[level - 1];

  return <>
    <View style={s.between}>
      <Text type="title">Progreso</Text>
      <Button size="small" variant="secondary" title={`✦  ${sparks} ${sparks === 1 ? 'chispa' : 'chispas'}  ⓘ`}
        onPress={() => setPanel('guide')} />
    </View>
    <View style={[s.banner, { borderColor: theme.border, backgroundColor: theme.sidebar }, wide && s.horizontal]}>
      <View style={wide ? { flex: 1.55, minHeight: 300 } : { height: Math.min(310, width * .55) }}>
        <Arena active={focused && panel !== 'battle' && panel !== 'gallery'} level={index} />
        <LinearGradient pointerEvents="none" colors={[theme.sidebar, theme.sidebar + '00']} locations={[0, .16]}
          start={wide ? { x: 0, y: .5 } : { x: .5, y: 1 }} end={wide ? { x: 1, y: .5 } : { x: .5, y: 0 }}
          style={StyleSheet.absoluteFill} />
      </View>
      <View style={[s.copy, wide && { flex: 1 }]}>
        <Text type="smallBold" themeColor="accent" style={s.tag}>
          {complete ? '✦  AVENTURA COMPLETADA' : `✦  CAPÍTULO 0${level + 1}  ·  ${chapter.place.toUpperCase()}`}
        </Text>
        <Text type="subtitle">{complete ? 'La biblioteca vuelve a brillar' : chapter.name}</Text>
        <Text themeColor="textSecondary">{complete ? 'Tus premios te esperan en Biblioteca → Estantes → Decorar.' : chapter.story}</Text>
        {!available && !complete && <Text type="smallBold" themeColor="accent">
          {sparks} de {cost} chispas · {Math.ceil((600 - data.seconds % 600) / 60)} min para la siguiente
        </Text>}
        <View style={s.group}>
          {complete ? <Button title="Ver colección" onPress={() => setPanel('gallery')} /> :
            <Button disabled={busy || failed} onPress={available ? begin : read}
              title={duelTitle} />}
          <Button title="Cómo jugar" variant="ghost" size="small" onPress={() => setPanel('guide')} />
        </View>
      </View>
    </View>
    {!panel && error}
    <View style={s.highlights}>
      {[
        { icon: require('../../../assets/images/streak-flame-active.png'), label: 'Racha actual',
          value: data.activity.currentStreak + (data.activity.currentStreak === 1 ? ' día' : ' días') },
        { icon: require('../../../assets/images/shelf-decor/magical-companions/giratiempo.png'),
          label: 'Tiempo de lectura', value: formatReadingTime(data.seconds, true) },
        { icon: require('../../../assets/images/hyggewick-magic-quill.png'), label: 'Páginas nuevas', value: data.activity.pagesRead },
        { icon: require('../../../assets/images/hyggewick-star-medallion.png'), label: 'Días de lectura', value: data.activity.activeDays.length },
      ].map(({ icon, label, value }, i) => <View key={label} style={[s.highlight, {
        width: wide ? '25%' : '50%', borderLeftWidth: i % (wide ? 4 : 2) ? 1 : 0, borderColor: theme.divider,
      }]}>
        {(wide || width > 480) && <Image source={icon} contentFit="contain" style={{ width: 44, height: 48 }} />}
        <View style={{ flexShrink: 1 }}>
          <Text type="subtitle">{value}</Text>
          <Text type="small" themeColor="textSecondary">{label}</Text>
        </View>
      </View>)}
    </View>
    <View style={[s.panels, wide && { flexDirection: 'row' }]}>
      <View style={wide && { flex: 1.55, minWidth: 0 }}><Timeline data={data} /></View>
      <Surface variant="subtle" style={[s.reward, wide && { flex: 1 }]}>
        <Text type="subtitle">{complete ? 'Colección completa' : 'Próxima recompensa'}</Text>
        <View style={s.prize}>
          <View style={s.description}>
            <Text type="smallBold" themeColor="accentLavender">{reward.label}</Text>
            <Text type="small" themeColor="textSecondary">{complete ? 'Ya puedes decorar tus estantes.' : 'Vence al jefe para desbloquear este adorno en tu biblioteca.'}</Text>
          </View>
          <Image source={reward.source} contentFit="contain" style={s.image} />
        </View>
        <View style={[s.between, { borderTopWidth: 1, borderColor: theme.divider, paddingTop: Spacing.two }]}>
          <Text type="small">{level} de {chapters.length} jefes vencidos</Text>
          <Button title="Ver jefes" variant="ghost" size="small" onPress={() => setPanel('gallery')} />
        </View>
      </Surface>
    </View>

    <Modal transparent visible={!!panel} animationType={reduced ? 'none' : 'fade'} onRequestClose={close}
      supportedOrientations={['portrait', 'landscape']}>
      <View style={[s.scrim, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8,
        paddingHorizontal: Math.max(10, insets.left, insets.right) }]}>
        <ScrollView style={[s.modal, { backgroundColor: theme.navigation, borderColor: theme.border }]}
          contentContainerStyle={s.body} bounces={false}>
          <View style={[s.between, { flexWrap: 'nowrap' }]}>
            <Text type="subtitle" style={s.title}>{panel === 'battle' ? chapter.name :
              panel === 'win' ? '¡Capítulo completado!' : panel === 'guide' ? 'Cómo jugar' : 'Guardianes de la biblioteca'}</Text>
            <Button size="small" title={panel === 'battle' ? 'Pausar' : 'Cerrar'} variant="secondary" disabled={busy} onPress={close} />
          </View>
          {error}
          {panel === 'gallery' && <GuardianGallery level={level} active={focused}
            action={available && !busy && !failed ? duelTitle : undefined} begin={begin} />}
          {panel === 'guide' && <>
            {testSparks > 0 && <Text type="smallBold" themeColor="accent">Saldo inicial de prueba · {testSparks} chispas</Text>}
            <Text>Ganas una chispa por cada 10 minutos de lectura acumulada. Si leíste ayer, los primeros 10 minutos de hoy te dan una chispa extra.</Text>
            <Text themeColor="textSecondary">Abrir un duelo cuesta {cost} chispas. Pausar y reintentar es gratis. Usa Escudo ante los ataques fuertes para cargar Destello. Tu racha está a salvo.</Text>
            <Button title="Ver jefes" variant="secondary" onPress={() => setPanel('gallery')} />
          </>}
          {panel === 'win' && victory && <>
            <Image source={victory.source} contentFit="contain" style={{ height: arenaHeight * .7 }} />
            <Text type="subtitle" themeColor="accent">{victory.label}</Text>
            <Text>Encontrarás tu premio en Biblioteca → Estantes → Decorar.</Text>
            <Button title={complete ? 'Volver a Progreso' : 'Ver siguiente capítulo'} onPress={close} />
          </>}
          {panel === 'battle' && battle && <>
            <View style={{ height: arenaHeight, borderRadius: Radii.medium, overflow: 'hidden' }}>
              <Arena level={level} active={focused} effect={effect} />
            </View>
            <View style={s.prize}>
              <Meter name="HyggeWick" value={battle.hp} max={health} />
              <Meter name="Jefe" value={battle.enemy} max={chapter.hp} />
            </View>
            {!!report && <Text type="small" accessibilityLiveRegion="polite">{report}</Text>}
            {battle.hp ? <>
              <Text themeColor="accent" type="smallBold">Turno {battle.turn + 1} · Próximo ataque del jefe · {intent(level, battle.turn)} de daño</Text>
              <View style={s.group}>
                {spells.map((spell, i) => <Button key={spell} style={s.action}
                  variant={i === 0 || (i === 2 && battle.charged) ? 'primary' : 'secondary'}
                  disabled={failed || busy || (i === 2 && !battle.charged)} size="small"
                  title={spell} onPress={() => void commit(cast(quest, spell), spell)} />)}
              </View>
              <Text type="small" themeColor="textSecondary">Llama causa 12 de daño. Escudo bloquea y carga Destello, que causa 24.</Text>
            </> : <>
              <Text>Tu llama descansa. Prueba a bloquear el ataque más fuerte.</Text>
              <Button title="Reintentar gratis" disabled={failed || busy} onPress={begin} />
            </>}
          </>}
        </ScrollView>
      </View>
    </Modal>
  </>;
}

function Meter({ name, value, max }: { name: string; value: number; max: number }) {
  return <View style={s.description}>
    <Text type="smallBold">{name} · {value}/{max}</Text>
    <ProgressBar value={value} max={max} accessibilityLabel={`Vida de ${name}`} size="medium" />
  </View>;
}

const s = StyleSheet.create({
  highlights: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.three },
  highlight: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center', paddingHorizontal: Spacing.two },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  group: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  banner: { borderRadius: Radii.large, overflow: 'hidden', borderWidth: 1 },
  horizontal: { flexDirection: 'row-reverse' },
  copy: { padding: Spacing.four, gap: 12, justifyContent: 'center' },
  tag: { letterSpacing: 1.2 },
  panels: { gap: Spacing.three },
  reward: { flexGrow: 1, flexBasis: 'auto', flexShrink: 1, gap: Spacing.three, justifyContent: 'space-between', padding: Spacing.three },
  prize: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  description: { flex: 1, gap: 6 },
  image: { width: '37%', height: 125 },
  scrim: { flex: 1, backgroundColor: '#01010bd9', alignItems: 'center', justifyContent: 'center' },
  modal: { width: '100%', maxWidth: 900, flexGrow: 0, borderRadius: Radii.large, borderWidth: 1 },
  body: { gap: 14, padding: Spacing.three },
  title: { flexGrow: 1, flexShrink: 1 },
  action: { flexGrow: 1, minWidth: 88 },
});
