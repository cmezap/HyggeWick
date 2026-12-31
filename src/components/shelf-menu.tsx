import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { shelfObjectSizes, shelfSectionLabels, type ShelfObjectSize } from '@/features/library/shelf-layout';
import { useTheme } from '@/hooks/use-theme';
import { Borders, Layout, Radii, Spacing } from '@/theme';

const subsectionOptions = [
  { kind: 'stack', icon: { ios: 'square.stack', android: 'layers', web: 'layers' } },
  { kind: 'spine', icon: { ios: 'books.vertical', android: 'shelves', web: 'shelves' } },
  { kind: 'cover', icon: { ios: 'book.closed', android: 'book', web: 'book' } },
  { kind: 'decoration', icon: { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' } },
  { kind: 'spacer', icon: { ios: 'arrow.left.and.right', android: 'space_bar', web: 'space_bar' } },
] as const;

const addOptionHeight = 60;
export const shelfAddMenuHeight = 2 * addOptionHeight + Spacing.half + 2 * (Spacing.one + Borders.subtle);

export type ShelfMenuPlacement = { left: number; width: number; top?: number; bottom?: number };
export type ShelfMenuAction = 'edit' | 'more' | 'remove' | 'group-series' | ShelfObjectSize | ShelfZoom | typeof subsectionOptions[number]['kind'];
export const shelfZoomOptions = [{ action: 'small', label: 'Pequeño', scale: 0.8 }, { action: 'medium', label: 'Mediano', scale: 1 }, { action: 'large', label: 'Grande', scale: 1.25 }] as const;
export type ShelfZoom = typeof shelfZoomOptions[number]['action'];
export type ShelfMenuKind = 'zoom' | 'edit' | 'book' | 'decoration' | 'sections';
const editOption = { action: 'edit', label: 'Editar estante', icon: { ios: 'pencil', android: 'edit', web: 'edit' } } as const;
const groupSeriesOption = { action: 'group-series', label: 'Juntar tomos', icon: { ios: 'books.vertical', android: 'library_books', web: 'library_books' } } as const;
const moreOption = { action: 'more', label: 'Más opciones', icon: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' } } as const;
const removeOption = { action: 'remove', label: 'Quitar adorno', icon: { ios: 'trash', android: 'delete_outline', web: 'delete_outline' } } as const;

export function ShelfMenu({ kind, placement, saving, objectSize, zoom, onChoose, onClose }: {
  kind: ShelfMenuKind; placement: ShelfMenuPlacement; saving: boolean;
  zoom?: ShelfZoom;
  objectSize?: ShelfObjectSize;
  onChoose: (action: ShelfMenuAction) => void; onClose: () => void;
}) {
  const theme = useTheme();
  const actions = kind === 'zoom'
    ? shelfZoomOptions.map(option => ({ ...option, icon: { ios: 'magnifyingglass', android: 'search', web: 'search' } as const }))
    : kind === 'sections'
    ? subsectionOptions.map(({ kind: action, icon }) => ({
      action, icon, label: action === 'decoration' ? 'Objeto' : shelfSectionLabels[action],
    }))
    : kind === 'book' ? [editOption, groupSeriesOption, moreOption] : kind === 'decoration' ? [
      ...(objectSize === undefined ? [] : shelfObjectSizes.map(action => ({
        action, label: action + '%', icon: { ios: 'arrow.up.and.down', android: 'height', web: 'height' } as const,
      }))), removeOption,
    ] : [editOption];

  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Cerrar opciones del estante" onPress={onClose} />
      <View style={[styles.menu, kind === 'sections' && styles.addMenu, placement, { backgroundColor: theme.surfaceElevated, borderColor: theme.borderEmphasized }]}>
        {actions.map(({ action, label, icon }) => (
          <Pressable key={action} accessibilityRole="button" accessibilityLabel={typeof action === 'number' ? label + ' de la altura de un libro' : label}
            accessibilityState={{ selected: (action === objectSize || action === zoom) }} disabled={saving} onPress={() => onChoose(action)}
            style={({ pressed }) => [styles.option, kind === 'sections' && styles.addOption, (action === objectSize || action === zoom) && { backgroundColor: theme.surfaceSelected }, pressed && { backgroundColor: theme.surfaceSelected }]}>
            <SymbolView name={icon} size={18} tintColor={action === 'remove' ? theme.error : theme.accentLavender} accessible={false} />
            <ThemedText type="small" themeColor={action === 'remove' ? 'error' : 'textSecondary'} style={styles.label} maxFontSizeMultiplier={1.25} numberOfLines={kind === 'sections' ? 2 : 1}>{label}</ThemedText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex: 21 },
  menu: {
    position: 'absolute', flexDirection: 'row', gap: Spacing.half, padding: Spacing.one,
    borderWidth: Borders.subtle, borderRadius: Radii.large, boxShadow: '0 4px 16px #09081155',
  },
  option: {
    flex: 1, justifyContent: 'center', alignItems: 'center', gap: Spacing.half, minHeight: Layout.standardTouchTarget,
    borderRadius: Radii.medium, paddingHorizontal: Spacing.half,
  },
  addMenu: { flexWrap: 'wrap' },
  addOption: { flexBasis: '30%', flexGrow: 1, height: addOptionHeight },
  label: { fontSize: 11, lineHeight: 15, textAlign: 'center' },
});
