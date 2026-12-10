import { useAppViewport, useLayoutFade } from '@/components/app-viewport';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SymbolView } from 'expo-symbols';

import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui';
import type { ReaderPreferences } from '@/features/library/reader-preferences';
import { useTheme } from '@/hooks/use-theme';
import { Layout, Radii, Spacing } from '@/theme';

const categories = [
  { id: 'appearance', label: 'Apariencia y color' },
  { id: 'layout', label: 'Diseño y páginas' },
  { id: 'reading', label: 'Lectura y resaltado' },
] as const;

type Props = {
  visible: boolean;
  preferences: ReaderPreferences;
  onChange: <Key extends keyof ReaderPreferences>(key: Key, value: ReaderPreferences[Key]) => void;
  onClose: () => void;
};

type Option<Value> = { value: Value; label: string; swatch?: string };

function Options<Value extends string | boolean>({ label, value, options, onChange }: {
  label: string;
  value: Value;
  options: readonly Option<Value>[];
  onChange: (value: Value) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.group, { borderBottomColor: theme.divider }]}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <View style={styles.options}>
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <Pressable key={String(option.value)} accessibilityRole="radio"
              accessibilityLabel={`${label}: ${option.label}`} accessibilityState={{ checked: selected }}
              onPress={() => onChange(option.value)}
              style={[styles.option, {
                backgroundColor: selected ? theme.surfaceSelected : theme.surfaceElevated,
                borderColor: selected ? theme.accent : theme.border,
              }]}>
              {option.swatch ? <View style={[styles.swatch, { backgroundColor: option.swatch, borderColor: theme.borderEmphasized }]} /> : null}
              <ThemedText type={selected ? 'smallBold' : 'small'}>{option.label}</ThemedText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function ReaderSettings({ visible, preferences: prefs, onChange, onClose }: Props) {
  const theme = useTheme();
  const { width, fontScale } = useAppViewport();
  const wide = width / fontScale >= 700;
  const layoutFade = useLayoutFade(wide);
  const reduceMotion = useReducedMotion();
  const [category, setCategory] = useState<(typeof categories)[number]['id']>('appearance');

  return (
    <Modal visible={visible} animationType={reduceMotion ? 'none' : 'slide'} presentationStyle="fullScreen"
      onRequestClose={onClose}>
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.surfaceElevated }]}>
        <View style={[styles.header, { borderBottomColor: theme.divider }]}>
          <IconButton accessibilityLabel="Cerrar configuración" variant="subtle" onPress={onClose}
            icon={<SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} size={22} tintColor={theme.accent} />} />
          <ThemedText accessibilityRole="header" type="subtitle" style={styles.title}>Configuración de lectura</ThemedText>
        </View>
        <Animated.View style={[styles.body, wide && styles.bodyWide, layoutFade]}>
          <View style={[styles.categories, wide && styles.categoriesWide, { backgroundColor: theme.backgroundSecondary, borderColor: theme.divider }]}>
            {categories.map(({ id, label }) => (
              <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: category === id }}
                onPress={() => setCategory(id)} style={[styles.category, category === id && { backgroundColor: theme.surfaceSelected }]}>
                <ThemedText type={category === id ? 'smallBold' : 'small'}>{label}</ThemedText>
              </Pressable>
            ))}
          </View>
          <ScrollView key={category} style={styles.pane} contentContainerStyle={styles.controls}>
            {category === 'appearance' ? <>
              <Options label="Modo de color" value={prefs.colorMode} onChange={(value) => onChange('colorMode', value)}
                options={[
                  { value: 'day', label: 'Día', swatch: '#FFFDF8' },
                  { value: 'night', label: 'Noche', swatch: '#22212B' },
                  { value: 'night_contrast', label: 'Contraste', swatch: '#080808' },
                  { value: 'sepia', label: 'Sepia', swatch: '#EBD5B1' },
                  { value: 'grayscale', label: 'Grises', swatch: '#A8A8A8' },
                ]} />
              <View style={[styles.group, styles.switchRow, { borderBottomColor: theme.divider }]}>
                <ThemedText type="smallBold" style={styles.title}>Mantener pantalla encendida</ThemedText>
                <Switch accessibilityLabel="Mantener pantalla encendida" value={prefs.keepAwake}
                  trackColor={{ false: theme.borderEmphasized, true: theme.progress }}
                  onValueChange={(value) => onChange('keepAwake', value)} />
              </View>
            </> : null}
            {category === 'layout' ? <>
              <Options label="Desplazamiento" value={prefs.horizontal} onChange={(value) => onChange('horizontal', value)}
                options={[{ value: false, label: 'Vertical' }, { value: true, label: 'Horizontal' }]} />
              <Options label="Ajuste de página" value={prefs.fitMode} onChange={(value) => onChange('fitMode', value)}
                options={[{ value: 'width', label: 'Ancho' }, { value: 'both', label: 'Página completa' }, { value: 'height', label: 'Alto' }]} />
              <Options label="Espacio entre páginas" value={prefs.pageGapEnabled} onChange={(value) => onChange('pageGapEnabled', value)}
                options={[{ value: true, label: 'Con separación' }, { value: false, label: 'Continuo' }]} />
              <Options label="Márgenes de página" value={prefs.paddingPreset} onChange={(value) => onChange('paddingPreset', value)}
                options={[{ value: 'none', label: 'Sin margen' }, { value: 'compact', label: 'Moderado' }, { value: 'moderate', label: 'Amplio' }]} />
            </> : null}
            {category === 'reading' ? (
              <Options label="Estilo de resaltado" value={prefs.continuousHighlight} onChange={(value) => onChange('continuousHighlight', value)}
                options={[{ value: true, label: 'Continuo' }, { value: false, label: 'Exacto' }]} />
            ) : null}
          </ScrollView>
        </Animated.View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { flex: 1, minWidth: 0 },
  body: { flex: 1 },
  bodyWide: { flexDirection: 'row' },
  categories: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one, padding: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth },
  categoriesWide: { width: Layout.tabletNavigationWidth, flexDirection: 'column', borderRightWidth: StyleSheet.hairlineWidth, borderBottomWidth: 0 },
  category: { minHeight: Layout.minimumTouchTarget, justifyContent: 'center', paddingHorizontal: Spacing.two, borderRadius: Radii.medium },
  pane: { flex: 1 },
  controls: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: Spacing.three },
  group: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: Spacing.three, gap: Spacing.two },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  option: { minHeight: Layout.minimumTouchTarget, borderWidth: 1, borderRadius: Radii.medium, paddingHorizontal: Spacing.two, flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  swatch: { width: 16, height: 16, borderRadius: 8, borderWidth: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center' },
});
