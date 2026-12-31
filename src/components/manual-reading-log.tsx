import DateTimePicker from '@expo/ui/community/datetime-picker';
import { useContext, useEffect, useRef, useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ThemedText as Text } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { formatReadingTime } from '@/features/library/book-repository';
import { createId } from '@/features/library/document-storage';
import { getManualSessions, readingIntervalMinutes, readingIntervalWarning, saveManualSession, type ManualSession } from '@/features/library/manual-reading-session';
import { localDateKey, shiftDateKey } from '@/features/profile/reading-streak';
import { SurfaceScheme, useTheme } from '@/hooks/use-theme';
import { Borders, Radii, Spacing } from '@/theme';

const initial = () => ({ date: localDateKey(), start: '', end: '', minutes: '', pages: '' });
const pickerFields = [
  { key: 'date', label: 'Fecha' },
  { key: 'start', label: 'Hora de inicio (opcional)' },
  { key: 'end', label: 'Hora final (opcional)' },
] as const;
type PickerField = (typeof pickerFields)[number]['key'];
const numberFields = [
  { key: 'minutes', label: 'Minutos de lectura', placeholder: 'Se calcula si indicas las dos horas' },
  { key: 'pages', label: 'Páginas leídas (opcional)', placeholder: '0' },
] as const;

export function ManualReadingLog({ bookId, onSaved, primary = false }: {
  bookId: string; onSaved: () => void; primary?: boolean;
}) {
  const theme = useTheme();
  const systemScheme = useColorScheme();
  const surfaceScheme = useContext(SurfaceScheme);
  const [sessions, setSessions] = useState<ManualSession[]>([]);
  const [visible, setVisible] = useState(false);
  const [form, setForm] = useState(initial);
  const interval = readingIntervalMinutes(form.start, form.end);
  const timeWarning = readingIntervalWarning(interval);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [listError, setListError] = useState(false);
  const [historyVisible, setHistoryVisible] = useState(false);
  const [picker, setPicker] = useState<{ field: PickerField; value: Date } | null>(null);
  const lock = useRef(false);
  const id = useRef('');

  useEffect(() => {
    if (!visible || !historyVisible) return;
    let active = true;
    setListError(false);
    void getManualSessions(bookId).then(items => { if (active) setSessions(items); })
      .catch(() => { if (active) setListError(true); });
    return () => { active = false; };
  }, [bookId, visible, historyVisible]);

  async function save() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await saveManualSession(bookId, id.current, form);
      setVisible(false);
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar la sesión.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function openPicker(field: PickerField) {
    Keyboard.dismiss();
    const value = field === 'date' ? new Date(form.date + 'T12:00:00')
      : form[field] ? new Date(form.date + 'T' + form[field] + ':00') : new Date();
    setPicker({ field, value });
  }

  function applyPicker(field: PickerField, date: Date) {
    const value = field === 'date' ? localDateKey(date)
      : [date.getHours(), date.getMinutes()].map(part => String(part).padStart(2, '0')).join(':');
    setForm(current => ({ ...current, [field]: value }));
    setError('');
    setPicker(null);
  }

  return <>
      <Button title="Registrar lectura" variant={primary ? 'primary' : 'secondary'}
        size="medium" style={s.trigger} disabled={busy}
        icon={<SymbolView name={{ ios: 'clock', android: 'more_time', web: 'more_time' }}
          size={16} tintColor={primary ? theme.textOnAccent : theme.accentLavender} accessible={false} />}
        onPress={() => {
        id.current = createId();
        setForm(initial());
        setError('');
        setHistoryVisible(false);
        setPicker(null);
        setVisible(true);
      }} />
    <Modal visible={visible} animationType="slide" onRequestClose={() => {
      if (picker) setPicker(null);
      else if (!busy) setVisible(false);
    }}>
      <SafeAreaView style={[s.screen, { backgroundColor: theme.background }]}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.form}>
          <Text type="subtitle" accessibilityRole="header">Registrar lectura</Text>
          {pickerFields.map(({ key, label }) => {
            const isDate = key === 'date';
            const value = isDate ? new Date(form.date + 'T12:00:00').toLocaleDateString('es-CO', { dateStyle: 'long' })
              : form[key] || 'Elegir hora';
            const currentPicker = picker?.field === key ? picker : null;
            return <View key={key} style={s.session}>
              <Text type="smallBold">{label}</Text>
              <View style={s.pickerRow}>
                {Platform.OS === 'web' ? <input type={isDate ? 'date' : 'time'} aria-label={label}
                  value={form[key]} max={isDate ? localDateKey() : undefined} disabled={busy}
                  onChange={event => {
                    const picked = event.currentTarget.value;
                    if (picked || !isDate) setForm(current => ({ ...current, [key]: picked }));
                    setError('');
                  }}
                  style={{ flex: 1, minWidth: 0, minHeight: 48, paddingInline: Spacing.three, borderRadius: Radii.medium,
                    border: '1px solid ' + theme.border, background: theme.surface, color: theme.text,
                    colorScheme: surfaceScheme ?? systemScheme ?? 'light', fontSize: 16 }} />
                  : <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + value}
                    accessibilityState={{ expanded: Boolean(currentPicker) }} disabled={busy} onPress={() => openPicker(key)}
                    style={[s.input, s.pickerButton, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                    <SymbolView name={isDate ? { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }
                      : { ios: 'clock', android: 'schedule', web: 'schedule' }} size={19} tintColor={theme.accent} accessible={false} />
                    <Text themeColor={form[key] ? 'text' : 'textMuted'} style={s.pickerText}>{value}</Text>
                  </Pressable>}
                {!isDate && !!form[key] && <Button title="Quitar" size="small" variant="ghost"
                  accessibilityLabel={'Quitar ' + label.toLowerCase()} disabled={busy}
                  onPress={() => {
                    setForm(current => ({ ...current, [key]: '' }));
                    setError('');
                    if (currentPicker) setPicker(null);
                  }} />}
              </View>
              {currentPicker && Platform.OS !== 'web' && <View style={Platform.OS === 'ios'
                ? [s.pickerPanel, { backgroundColor: theme.surface, borderColor: theme.border }] : undefined}>
                <DateTimePicker value={currentPicker.value} mode={isDate ? 'date' : 'time'}
                  maximumDate={isDate ? new Date() : undefined} is24Hour locale="es_CO"
                  display={Platform.OS === 'ios' ? (isDate ? 'inline' : 'spinner') : (isDate ? 'calendar' : 'clock')}
                  accentColor={theme.accent} themeVariant={surfaceScheme ?? (systemScheme === 'dark' ? 'dark' : 'light')}
                  positiveButton={{ label: 'Elegir' }} negativeButton={{ label: 'Cancelar' }}
                  onDismiss={() => setPicker(null)}
                  onValueChange={(_, date) => {
                    if (Platform.OS === 'ios') setPicker({ field: key, value: date });
                    else applyPicker(key, date);
                  }} />
                {Platform.OS === 'ios' && <View style={s.row}>
                  <Button title="Cancelar" size="small" variant="ghost" onPress={() => setPicker(null)} />
                  <Button title="Elegir" size="small" onPress={() => applyPicker(key, currentPicker.value)} />
                </View>}
              </View>}
              {isDate && <View style={s.dateOptions}>
                <Button title="Hoy" size="small" variant="ghost" disabled={busy}
                  onPress={() => { setPicker(null); setForm(current => ({ ...current, date: localDateKey() })); }} />
                <Button title="Ayer" size="small" variant="ghost" disabled={busy}
                  onPress={() => { setPicker(null); setForm(current => ({ ...current, date: shiftDateKey(localDateKey(), -1) })); }} />
              </View>}
            </View>;
          })}
          {timeWarning && <Text type="smallBold" accessibilityRole="alert" accessibilityLiveRegion="polite" themeColor="error">{timeWarning}</Text>}
          {numberFields.map(({ key, label, placeholder }) => <View key={key} style={s.session}>
            <Text type="smallBold">{label}</Text>
            <TextInput accessibilityLabel={label} placeholder={placeholder} placeholderTextColor={theme.textMuted}
              keyboardType="number-pad"
              editable={!busy && (key !== 'minutes' || interval === null)}
              value={key === 'minutes' && interval !== null ? (interval > 0 ? String(interval) : '') : form[key]}
              onChangeText={value => setForm(current => ({ ...current, [key]: value.trim() }))}
              style={[s.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]} />
            {key === 'minutes' && interval !== null && interval > 0 && <Text type="small" themeColor="textSecondary">
              Calculado a partir de las horas de inicio y fin.
            </Text>}
          </View>)}
          {error && <Text accessibilityRole="alert" themeColor="error">{error}</Text>}
          <View style={s.row}>
            <Button title="Cancelar" variant="ghost" disabled={busy} onPress={() => setVisible(false)} />
            <Button title="Guardar sesión" loading={busy} disabled={Boolean(picker || timeWarning)} onPress={() => void save()} />
          </View>
          <Button title={historyVisible ? 'Ocultar historial' : 'Ver historial'} variant="ghost" size="small"
            accessibilityState={{ expanded: historyVisible }} onPress={() => setHistoryVisible(!historyVisible)} />
          {historyVisible && <>
            {listError && <Text type="small" themeColor="error">No se pudo cargar el historial de sesiones.</Text>}
            {sessions.map(session => <View key={session.id} style={[s.session, { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.divider }]}>
              <Text type="smallBold">{new Date(session.date + 'T12:00:00').toLocaleDateString('es-CO', { dateStyle: 'medium' })}</Text>
              <Text type="small" themeColor="textSecondary">
                {[session.start && (session.end ? session.start + '–' + session.end : 'Desde las ' + session.start),
                  formatReadingTime(session.seconds), session.pages && session.pages + ' pág.'].filter(Boolean).join(' · ')}
              </Text>
            </View>)}
          </>}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </>;
}

const s = StyleSheet.create({
  trigger: { alignSelf: 'stretch' },
  screen: { flex: 1 },
  form: { width: '100%', maxWidth: 520, alignSelf: 'center', gap: Spacing.three, padding: Spacing.four },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, justifyContent: 'space-between', alignItems: 'center' },
  dateOptions: { flexDirection: 'row', gap: Spacing.two },
  pickerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  pickerButton: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  pickerText: { flex: 1 },
  pickerPanel: { borderWidth: Borders.subtle, borderRadius: Radii.medium, padding: Spacing.two, gap: Spacing.two },
  session: { gap: Spacing.half, paddingVertical: Spacing.one },
  input: { borderWidth: 1, borderRadius: Radii.medium, minHeight: 48, paddingHorizontal: Spacing.three, fontSize: 16 },
});
