import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, type Href } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { lazy, Suspense, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText as Text } from '@/components/themed-text';
import { Button, Surface } from '@/components/ui';
import { shelfDecorationArt } from '@/components/shelf-decoration-art';
import { formatReadingTime } from '@/features/library/book-repository';
import { trophyIds } from '@/features/library/library-shelves';
import { useTheme } from '@/hooks/use-theme';
import { Radii, Spacing } from '@/theme';

import { balance, chapters, cost, enter, testSparks } from './game';
import { resetQuest, saveQuest, type Progress } from './repository';
import { Timeline } from './timeline';

const GuardianGallery = lazy(async () => ({ default: (await import('./guardian-gallery')).GuardianGallery }));
type Panel = 'gallery' | 'guide' | 'reset' | null;
const prizes = trophyIds.map(id => shelfDecorationArt[id]);

function CampaignArtwork({ wide }: { wide: boolean }) {
  const theme = useTheme();
  return (
    <View style={wide ? s.artWide : s.art}>
      <Image source={require('../../../assets/images/duel/campaign.jpg')} style={StyleSheet.absoluteFill}
        contentFit="cover" accessibilityLabel="HyggeWick sonríe al descubrir una brújula dorada que flota sobre su mano" />
      <LinearGradient pointerEvents="none" colors={[theme.sidebar, theme.sidebar + '00']} locations={[0, .16]}
        start={wide ? { x: 0, y: .5 } : { x: .5, y: 1 }} end={wide ? { x: 1, y: .5 } : { x: .5, y: 0 }}
        style={StyleSheet.absoluteFill} />
    </View>
  );
}

export function AdventureLoading({ wide }: { wide: boolean }) {
  const theme = useTheme();
  return <>
    <View style={s.between}><Text type="title">Progreso</Text></View>
    <View style={[s.banner, { borderColor: theme.border, backgroundColor: theme.sidebar }, wide && s.horizontal]}
      accessible accessibilityLabel="Cargando progreso" accessibilityState={{ busy: true }}>
      <CampaignArtwork wide={wide} />
      {wide && <View style={[s.copy, { flex: 1, minHeight: 268 }]} />}
    </View>
  </>;
}

export function Adventure({ data, wide, reload, read }: {
  data: Progress; wide: boolean; reload: () => void; read: () => void;
}) {
  const theme = useTheme();
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const { quest } = data;
  const lock = useRef(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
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
  }

  async function reset() {
    if (lock.current || failed || panel !== 'reset') return;
    lock.current = true;
    setBusy(true);
    try {
      await resetQuest(data.revision);
      setPanel(null);
      reload();
    } catch {
      setFailed(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function begin() {
    if (lock.current || failed || !available) return;
    lock.current = true;
    setBusy(true);
    try {
      const next = enter(quest, credit);
      if (next !== quest) await saveQuest(next, data.revision);
      setPanel(null);
      router.push('/duel' as Href);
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
  const duelTitle = battle ? (battle.hp ? 'Continuar' : 'Reintentar gratis') : available ? `Jugar  ·  ✦ ${cost}` : 'Ir a leer';

  return <>
    <View style={s.between}>
      <Text type="title">Progreso</Text>
      <Button size="small" variant="secondary" title={`✦  ${sparks} ${sparks === 1 ? 'chispa' : 'chispas'}  ⓘ`}
        onPress={() => setPanel('guide')} />
    </View>
    <View style={[s.banner, { borderColor: theme.border, backgroundColor: theme.sidebar }, wide && s.horizontal]}>
      <CampaignArtwork wide={wide} />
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
          {testSparks > 0 && <Button title="Reiniciar progreso del juego" variant="ghost" size="small"
            disabled={busy || failed || (!level && !battle)} onPress={() => setPanel('reset')} />}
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
        {(wide || width > 480) && <Image source={icon} contentFit="contain" style={s.highlightIcon} />}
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
            <Text type="subtitle" style={s.title}>{panel === 'reset' ? '¿Reiniciar la aventura?' :
              panel === 'guide' ? 'Cómo jugar' : 'Guardianes de la biblioteca'}</Text>
            <Button size="small" title={panel === 'reset' ? 'Cancelar' : 'Cerrar'} variant="secondary" disabled={busy} onPress={close} />
          </View>
          {error}
          {panel === 'reset' && <>
            <Text>Volverás al capítulo 1 y se borrará la partida actual. Los premios se bloquearán de nuevo. Los adornos que ya colocaste seguirán en tus estantes.</Text>
            <Text themeColor="textSecondary">Recuperarás las chispas gastadas. Tu historial de lectura y tu racha se conservarán.</Text>
            <Button title="Sí, reiniciar" loading={busy} disabled={failed} onPress={reset} />
          </>}
          <Suspense fallback={<Text>Cargando aventura…</Text>}>
          {panel === 'gallery' && <GuardianGallery level={level} active={focused}
            action={available && !busy && !failed ? duelTitle : undefined} begin={begin} />}
          {panel === 'guide' && <>
            {testSparks > 0 && <Text type="smallBold" themeColor="accent">Saldo inicial de prueba · {testSparks} chispas</Text>}
            <Text>Ganas una chispa por cada 10 minutos de lectura acumulada. Si leíste ayer, los primeros 10 minutos de hoy te dan una chispa extra.</Text>
            <Text themeColor="textSecondary">Abrir un duelo cuesta {cost} chispas. Puedes salir con la ×, continuar y reintentar gratis. Tu racha está a salvo.</Text>
            <Text type="smallBold" themeColor="accent">Llama y Destello</Text>
            <Text>Calca la runa en 3 segundos sin levantar el dedo. Empieza por cualquiera de las dos estrellas. El anillo dorado indica cuánto tiempo te queda. Llama causa 12 de daño y Destello 24. Un trazo preciso hace un 50 % más. Si te alejas demasiado o se acaba el tiempo, fallas.</Text>
            <Text type="smallBold" themeColor="accent">Escudo</Text>
            <Text>Toca la escena cuando el marcador pase por el centro turquesa para bloquear todo el daño y cargar Destello. En la zona violeta bloqueas la mitad. Fuera de ella recibes el ataque completo.</Text>
            <Button title="Ver jefes" variant="secondary" onPress={() => setPanel('gallery')} />
          </>}
          </Suspense>
        </ScrollView>
      </View>
    </Modal>
  </>;
}

const s = StyleSheet.create({
  highlights: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.three },
  highlightIcon: { width: 44, height: 48 },
  highlight: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center', paddingHorizontal: Spacing.two },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  group: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  artWide: { flex: 1.55 },
  art: { width: '100%', aspectRatio: 2 },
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
});
