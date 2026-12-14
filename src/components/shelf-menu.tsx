import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { shelfSectionLabels } from '@/features/library/shelf-layout';
import { useTheme } from '@/hooks/use-theme';
import { Borders, Layout, Radii, Spacing } from '@/theme';

const subsectionOptions = [
  { kind: 'stack', icon: { ios: 'square.stack', android: 'layers', web: 'layers' } },
  { kind: 'spine', icon: { ios: 'books.vertical', android: 'shelves', web: 'shelves' } },
  { kind: 'cover', icon: { ios: 'book.closed', android: 'book', web: 'book' } },
] as const;

export type ShelfMenuPlacement = { left: number; width: number; top?: number; bottom?: number };
export type ShelfMenuAction = 'edit' | 'more' | 'remove' | 'group-series' | typeof subsectionOptions[number]['kind'];
export type ShelfMenuKind = 'edit' | 'book' | 'decoration' | 'sections';
const editOption = { action: 'edit', label: 'Editar estante', icon: { ios: 'pencil', android: 'edit', web: 'edit' } } as const;
const groupSeriesOption = { action: 'group-series', label: 'Juntar tomos', icon: { ios: 'books.vertical', android: 'library_books', web: 'library_books' } } as const;
const moreOption = { action: 'more', label: 'Más opciones', icon: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' } } as const;
const removeOption = { action: 'remove', label: 'Quitar adorno', icon: { ios: 'trash', android: 'delete_outline', web: 'delete_outline' } } as const;

export function ShelfMenu({ kind, placement, saving, onChoose, onClose }: {
  kind: ShelfMenuKind; placement: ShelfMenuPlacement; saving: boolean;
  onChoose: (action: ShelfMenuAction) => void; onClose: () => void;
}) {
  const theme = useTheme();
  const actions = kind === 'sections'
    ? subsectionOptions.map(({ kind: action, icon }) => ({ action, icon, label: shelfSectionLabels[action] }))
    : kind === 'book' ? [editOption, groupSeriesOption, moreOption] : kind === 'decoration' ? [removeOption] : [editOption];

  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Cerrar opciones del estante" onPress={onClose} />
      <View style={[styles.menu, placement, { backgroundColor: theme.surfaceElevated, borderColor: theme.borderEmphasized }]}>
        {actions.map(({ action, label, icon }) => (
          <Pressable key={action} accessibilityRole="button" disabled={saving} onPress={() => onChoose(action)}
            style={({ pressed }) => [styles.option, pressed && { backgroundColor: theme.surfaceSelected }]}>
            <SymbolView name={icon} size={18} tintColor={action === 'remove' ? theme.error : theme.accentLavender} accessible={false} />
            <ThemedText type="small" themeColor={action === 'remove' ? 'error' : 'textSecondary'} style={styles.label} maxFontSizeMultiplier={1.25} numberOfLines={1}>{label}</ThemedText>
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
  label: { fontSize: 11, textAlign: 'center' },
});
