import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ReadingCard, readingAction } from '@/components/reading-card';
import { ThemedText as Text } from '@/components/themed-text';
import { Button, ProgressBar } from '@/components/ui';
import { saveReadingGoals, validTarget, type GoalProgress, type ReadingGoals } from '@/features/profile/reading-goals';
import { useTheme } from '@/hooks/use-theme';
import { Layout, Radii, Spacing, Typography } from '@/theme';

const candle = require('../../assets/images/streak-best-candle.png');
const annualBooks = require('../../assets/images/goal-annual-books.png');
const reader = require('../../assets/images/shelf-decor/magical-companions/hyggewick-lector.png');

function GoalRow({ label, icon, value, target, unit }: {
  label: string; icon: number; value: number; target: number; unit: string;
}) {
  const complete = value >= target;
  return <View style={s.row}>
    <Image source={icon} contentFit="contain" style={s.icon} accessible={false} />
    <View style={s.meter}>
      <View style={s.between}>
        <Text type="smallBold" style={s.label}>{label}</Text>
        <Text type="smallBold" style={[s.value, complete && s.complete]}>
          {complete && '✓  '}{value} / {target} {unit}
        </Text>
      </View>
      <ProgressBar size="medium" accessibilityLabel={label + ' en ' + unit} value={value} max={target}
        style={[s.track, complete && s.litTrack]} fillColor={complete ? '#75D3FF' : '#F5C56D'} />
    </View>
  </View>;
}

export function ReadingGoalsCard({ goals, pagesToday, onEdit }: {
  goals: GoalProgress; pagesToday: number; onEdit?: () => void;
}) {
  const router = useRouter();
  const timed = goals.unit === 'minutes';
  return <ReadingCard title="Metas de lectura" background="runes"
    accessory={
      <Pressable accessibilityRole="button" accessibilityLabel="Editar metas de lectura en Progreso"
        onPress={onEdit ?? (() => router.push({ pathname: '/activity', params: { goals: 'edit' } }))}
        hitSlop={8} style={({ pressed }) => [s.adjustButton, pressed && readingAction.pressed]}>
        <Text style={s.adjustLabel}>Ajustar  ›</Text>
      </Pressable>
    }>
    <GoalRow label="Meta diaria" icon={candle}
      value={timed ? goals.minutesToday : pagesToday} target={goals[goals.unit]} unit={timed ? 'min' : 'pág.'} />
    <GoalRow label={'Meta anual · ' + goals.year} icon={annualBooks}
      value={goals.finished} target={goals.books} unit={goals.books === 1 ? 'libro' : 'libros'} />
  </ReadingCard>;
}

export function ReadingGoalsEditor({ goals, onClose, onSave }: {
  goals: GoalProgress; onClose: () => void; onSave: (values: ReadingGoals) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [unit, setUnit] = useState(goals.unit);
  const [values, setValues] = useState({
    minutes: String(goals.minutes), pages: String(goals.pages), books: String(goals.books),
  });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const validDay = validTarget(Number(values[unit]), unit);
  const validYear = validTarget(Number(values.books), 'books');

  function field(key: keyof typeof values, label: string) {
    return <TextInput accessibilityLabel={label} keyboardType="number-pad" maxLength={4}
      selectTextOnFocus editable={!saving} value={values[key]}
      onChangeText={text => setValues(prev => ({ ...prev, [key]: text.replace(/\D/g, '') }))}
      style={[s.input, { color: theme.text, backgroundColor: theme.background, borderColor: theme.borderEmphasized }]} />;
  }

  async function save() {
    if (saving || !validDay || !validYear) return;
    const next = {
      unit, minutes: unit === 'minutes' ? Number(values.minutes) : goals.minutes,
      pages: unit === 'pages' ? Number(values.pages) : goals.pages, books: Number(values.books),
    };
    setSaving(true);
    setFailed(false);
    try {
      await saveReadingGoals(next);
      onSave(next);
    } catch {
      setSaving(false);
      setFailed(true);
    }
  }

  return <Modal transparent animationType="fade" onRequestClose={() => { if (!saving) onClose(); }}
    supportedOrientations={['portrait', 'landscape']}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[s.scrim, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <ScrollView keyboardShouldPersistTaps="handled" style={[s.editor, { backgroundColor: theme.surfaceElevated }]}
        contentContainerStyle={s.body}>
        <View style={s.row}>
          <Image source={reader} style={s.icon} contentFit="contain" accessible={false} />
          <Text type="subtitle" accessibilityRole="header" style={s.title}>Metas de lectura</Text>
        </View>
        <Text type="smallBold" themeColor="accent">Meta diaria</Text>
        <View style={[s.tabs, { backgroundColor: theme.backgroundSecondary }]}>
          {(['minutes', 'pages'] as const).map(option => <Pressable key={option}
            accessibilityRole="radio" accessibilityState={{ checked: unit === option }}
            disabled={saving} onPress={() => setUnit(option)}
            style={[s.tab, option === unit && { backgroundColor: theme.accent }]}>
            <Text type="smallBold" themeColor={unit === option ? 'textOnAccent' : 'textSecondary'}>
              {option === 'minutes' ? 'Minutos' : 'Páginas'}
            </Text>
          </Pressable>)}
        </View>
        <View style={s.row}>
          {field(unit, unit === 'minutes' ? 'Minutos diarios' : 'Páginas diarias')}
          <Text style={s.description}>{unit === 'minutes' ? 'minutos al día' : 'páginas al día'}</Text>
        </View>
        {!validDay && <Text type="small" themeColor="error">{unit === 'minutes'
          ? 'Elige entre 1 y 1440 minutos.' : 'Indica al menos una página.'}</Text>}
        <Text type="smallBold" themeColor="accent">Meta anual · {goals.year}</Text>
        <View style={s.row}>
          {field('books', 'Libros por año')}
          <Text style={s.description}>libros terminados al año</Text>
        </View>
        {!validYear && <Text type="small" themeColor="error">Indica al menos un libro.</Text>}
        <Text type="small" themeColor="textSecondary">Cada libro cuenta una sola vez en el año, al llegar al final o marcarlo como terminado.</Text>
        {failed && <Text accessibilityRole="alert" themeColor="error">No se pudieron guardar las metas. Vuelve a intentarlo.</Text>}
        <View style={s.actions}>
          <Button title="Cancelar" size="small" variant="ghost" disabled={saving} onPress={onClose} />
          <Button title="Guardar" size="small" disabled={!validDay || !validYear} loading={saving} onPress={save} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </Modal>;
}

const s = StyleSheet.create({
  between: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  icon: { width: 44, height: 48 },
  adjustButton: { alignSelf: 'center', backgroundColor: '#1B1233', borderRadius: 20, borderWidth: 1,
    borderColor: '#E7B457', paddingHorizontal: 7, paddingVertical: 2 },
  adjustLabel: { fontSize: 11, lineHeight: 16, color: '#FFE2A2' },
  title: { fontSize: 18, lineHeight: 26, flexShrink: 1 },
  meter: { flex: 1, minWidth: 0, gap: Spacing.one },
  label: { color: '#FFF3DE', fontSize: 13, lineHeight: 19 },
  value: { color: '#FFE2A2', fontVariant: ['tabular-nums'], fontSize: 13, lineHeight: 19, marginLeft: 'auto' },
  complete: { color: '#A5E5FF' },
  track: { borderWidth: 1, borderColor: '#795598', backgroundColor: '#211433' },
  litTrack: { borderColor: '#75D3FF', boxShadow: '0 0 7px #3FA4FF88' },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#09051BC9', paddingHorizontal: Spacing.three },
  editor: { width: '100%', maxWidth: 440, flexGrow: 0, borderRadius: Radii.large },
  body: { padding: Spacing.three, gap: Spacing.three },
  tabs: { flexDirection: 'row', borderRadius: Radii.pill, padding: Spacing.one },
  tab: { flex: 1, minHeight: Layout.minimumTouchTarget, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center' },
  input: { width: 90, textAlign: 'center', ...Typography.bodyLarge, fontWeight: '600', minHeight: Layout.standardTouchTarget,
    borderWidth: 1, borderRadius: Radii.medium, paddingHorizontal: Spacing.two },
  description: { flex: 1 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: Spacing.two },
});
