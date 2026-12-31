import { BottomSheet, RNHostView } from '@expo/ui';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { loadQuest } from '@/features/duel/repository';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { cabinetDecorationArt, shelfDecorationArt } from '@/components/shelf-decoration-art';
import { ThemedText } from '@/components/themed-text';
import { Button, IconButton } from '@/components/ui';
import {
  cabinetDecorationIds, selectableShelfDecorationIds, allTrophyIds, type CabinetDecorationId, type ShelfDecorationId, type ShelfKey,
} from '@/features/library/library-shelves';
import { useTheme } from '@/hooks/use-theme';
import { Borders, Layout, Radii, Spacing } from '@/theme';

type DecorationTarget = {
  key: ShelfKey;
  name: string;
  placed: readonly ShelfDecorationId[];
  saving: boolean;
};

const decorationScopes = [{ key: 'ornaments', label: 'Adornos' }, { key: 'cabinet', label: 'Estante' }] as const;

export function ShelfDecorationSheet({ targets, objectsOnly = false, cabinetDecorations, savingCabinet, onToggleCabinetDecoration, onAdd, onClose }: {
  targets: readonly DecorationTarget[];
  objectsOnly?: boolean;
  cabinetDecorations: readonly CabinetDecorationId[];
  savingCabinet: boolean;
  onToggleCabinetDecoration: (id: CabinetDecorationId) => void;
  onAdd: (key: ShelfKey, ids: ShelfDecorationId[]) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [unlocked, setUnlocked] = useState(0);
  useEffect(() => {
    let active = true;
    loadQuest().then(({ unlockedTrophies }) => { if (active) setUnlocked(unlockedTrophies); })
      .catch(error => console.warn('No se pudieron cargar los premios', error));
    return () => { active = false; };
  }, []);
  const [scope, setScope] = useState<(typeof decorationScopes)[number]['key']>('ornaments');
  const [targetKey, setTargetKey] = useState<ShelfKey | null>(targets.length === 1 ? targets[0]!.key : null);
  const [selected, setSelected] = useState<ShelfDecorationId[]>([]);
  const target = targets.find(({ key }) => key === targetKey);
  const available = selected.filter((id) => !target?.placed.includes(id));
  return (
    <BottomSheet isPresented onDismiss={onClose} snapPoints={['full']} containerColor={theme.surfaceElevated}>
      <RNHostView>
        <View style={styles.content}>
          <View style={styles.header}>
            {scope === 'ornaments' && target && targets.length > 1 ? (
              <IconButton variant="subtle" accessibilityLabel="Cambiar estante" disabled={target.saving}
                onPress={() => { setTargetKey(null); setSelected([]); }}
                icon={<SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} size={18} tintColor={theme.textSecondary} />} />
            ) : null}
            <View style={styles.heading}>
              <ThemedText type="subtitle" accessibilityRole="header">{objectsOnly ? 'Añadir objeto' : 'Decorar'}</ThemedText>
              <ThemedText themeColor="textSecondary" numberOfLines={2}>
                {scope === 'cabinet' ? 'Postes del librero' : (target?.name ?? 'Elige un estante')}
              </ThemedText>
            </View>
            <IconButton variant="subtle" accessibilityLabel="Cerrar decoración" onPress={onClose}
              icon={<SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={18} tintColor={theme.textSecondary} />} />
          </View>
          {!objectsOnly && <View style={[styles.scopes, { borderColor: theme.border }]}>
            {decorationScopes.map(({ key, label }) => {
              const active = key === scope;
              return (
                <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: active }}
                  disabled={savingCabinet || target?.saving} onPress={() => setScope(key)}
                  style={[styles.scope, active && { backgroundColor: theme.surfaceSelected }]}>
                  <ThemedText type={active ? 'smallBold' : 'small'} themeColor={active ? 'accentLavender' : 'textSecondary'}>
                    {label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>}
          {scope === 'cabinet' ? (
            <View style={styles.options}>
              {cabinetDecorationIds.map((id) => {
                const { label, source } = cabinetDecorationArt[id];
                const checked = cabinetDecorations.includes(id);
                return (
                  <Pressable key={id} accessibilityRole="checkbox" accessibilityLabel={label}
                    accessibilityState={{ checked, disabled: savingCabinet, busy: savingCabinet }}
                    onPress={() => onToggleCabinetDecoration(id)} disabled={savingCabinet}
                    style={[styles.shelfOption, {
                      backgroundColor: checked ? theme.surfaceSelected : theme.surface,
                      borderColor: checked ? theme.accent : theme.border,
                    }]}>
                    <Image source={source} accessible={false} contentFit="contain" style={styles.preview} />
                    <ThemedText type="smallBold" style={styles.heading}>{label}</ThemedText>
                    {checked ? <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                      size={16} tintColor={theme.accent} accessible={false} /> : null}
                  </Pressable>
                );
              })}
            </View>
          ) : target ? <FlatList
            key="ornaments"
            data={[...allTrophyIds.slice(0, unlocked), ...selectableShelfDecorationIds]}
            keyExtractor={(id) => id}
            numColumns={2}
            nestedScrollEnabled
            contentContainerStyle={styles.options}
            columnWrapperStyle={styles.options}
            renderItem={({ item }) => {
              const added = target.placed.includes(item);
              const checked = added || selected.includes(item);
              const { label, source } = shelfDecorationArt[item];
              return (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={added ? `${label}, ya añadido` : label}
                  accessibilityState={{ checked, disabled: added || target.saving }}
                  disabled={added || target.saving}
                  onPress={() => setSelected((current) => current.includes(item) ? current.filter((id) => id !== item) : [...current, item])}
                  style={[
                    styles.option,
                    { backgroundColor: checked ? theme.surfaceSelected : theme.surface, borderColor: checked && !added ? theme.accent : theme.border },
                  ]}
                >
                  <Image source={source} accessible={false} contentFit="contain" style={styles.preview} />
                  <ThemedText type="smallBold" style={styles.label}>{label}</ThemedText>
                  {checked ? <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} style={styles.check} size={16} tintColor={theme.accent} accessible={false} /> : null}
                </Pressable>
              );
            }}
          /> : (
            <FlatList
              key="shelves"
              data={targets}
              keyExtractor={({ key }) => key}
              nestedScrollEnabled
              contentContainerStyle={styles.options}
              renderItem={({ item }) => (
                <Pressable accessibilityRole="button" disabled={item.saving}
                  onPress={() => { setTargetKey(item.key); setSelected([]); }}
                  style={[styles.shelfOption, { backgroundColor: theme.surface, borderColor: theme.border }]}
                >
                  <ThemedText type="smallBold" style={styles.heading}>{item.name}</ThemedText>
                  <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
                    size={16} tintColor={theme.accentLavender} accessible={false} />
                </Pressable>
              )}
            />
          )}
          {scope === 'ornaments' && target ? (
            <Button title="Añadir adornos" disabled={!available.length} loading={target.saving}
              onPress={() => onAdd(target.key, available)} />
          ) : null}
        </View>
      </RNHostView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, width: '100%', maxWidth: Layout.readingMaxWidth, alignSelf: 'center', gap: Spacing.two, paddingBottom: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  heading: { flex: 1 },
  scopes: { flexDirection: 'row', borderRadius: Radii.pill, borderWidth: Borders.subtle, padding: Spacing.half },
  scope: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill, minHeight: Layout.minimumTouchTarget },
  options: { gap: Spacing.two },
  shelfOption: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: Layout.standardTouchTarget,
    borderWidth: Borders.subtle, borderRadius: Radii.medium, padding: Spacing.two,
  },
  option: {
    flexBasis: '50%', flexShrink: 1, alignItems: 'center', justifyContent: 'center',
    gap: Spacing.one, borderRadius: Radii.medium, borderWidth: Borders.subtle, padding: Spacing.two,
  },
  preview: { width: 72, height: 72 },
  label: { textAlign: 'center' },
  check: { position: 'absolute', top: Spacing.two, right: Spacing.two },
});
