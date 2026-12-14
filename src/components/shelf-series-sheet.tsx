import { BottomSheet, RNHostView } from '@expo/ui';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, IconButton } from '@/components/ui';
import type { Book } from '@/features/library/book-repository';
import { useTheme } from '@/hooks/use-theme';
import { Borders, Layout, Radii, Spacing, Typography } from '@/theme';

export function ShelfSeriesSheet({ books, initialName, initialSelectedIds, onConfirm, onClose }: {
  books: readonly Book[];
  initialName: string;
  initialSelectedIds: string[];
  onConfirm: (name: string, selected: Book[]) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [name, setName] = useState(initialName);
  const [selectedIds, setSelectedIds] = useState(initialSelectedIds);
  const booksById = new Map(books.map((book) => [book.id, book]));
  const selectedBooks = selectedIds.flatMap((id) => booksById.get(id) ?? []);
  const canConfirm = name.trim().length > 0 && selectedBooks.length >= 2;

  return (
    <BottomSheet isPresented onDismiss={onClose} snapPoints={['full']} containerColor={theme.surfaceElevated}>
      <RNHostView>
        <View style={styles.content}>
          <View style={styles.header}>
            <View style={styles.heading}>
              <ThemedText type="subtitle" accessibilityRole="header">Juntar tomos</ThemedText>
              <ThemedText themeColor="textSecondary">
                {books.length < 2 ? 'Se necesitan al menos dos libros en este estante.' : 'Elige los libros de la saga en este estante.'}
              </ThemedText>
            </View>
            <IconButton
              variant="subtle" accessibilityLabel="Cerrar selección de tomos" onPress={onClose}
              icon={<SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={18} tintColor={theme.textSecondary} />}
            />
          </View>
          {books.length >= 2 ? (
            <>
              <TextInput
                accessibilityLabel="Nombre de la saga"
                placeholder="Nombre de la saga"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
                value={name}
                onChangeText={setName}
                returnKeyType="done"
              />
              <FlatList
                data={books}
                keyExtractor={({ id }) => id}
                contentContainerStyle={styles.options}
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
                renderItem={({ item }) => {
                  const checked = selectedIds.includes(item.id);
                  return (
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityLabel={item.title}
                      accessibilityState={{ checked }}
                      onPress={() => setSelectedIds((current) => current.includes(item.id)
                        ? current.filter((id) => id !== item.id) : [...current, item.id])}
                      style={[styles.option, {
                        backgroundColor: checked ? theme.surfaceSelected : theme.surface,
                        borderColor: checked ? theme.accentLavender : theme.border,
                      }]}
                    >
                      <SymbolView
                        name={checked ? { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }
                          : { ios: 'circle', android: 'radio_button_unchecked', web: 'radio_button_unchecked' }}
                        size={18} tintColor={checked ? theme.accentLavender : theme.textMuted} accessible={false}
                      />
                      <ThemedText style={styles.heading} numberOfLines={2}>{item.title}</ThemedText>
                    </Pressable>
                  );
                }}
              />
              <Button title="Juntar tomos" disabled={!canConfirm} onPress={() => onConfirm(name.trim(), selectedBooks)} />
            </>
          ) : null}
        </View>
      </RNHostView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1, width: '100%', maxWidth: Layout.readingMaxWidth, alignSelf: 'center',
    gap: Spacing.two, paddingBottom: Spacing.three,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  heading: { flex: 1 },
  input: {
    ...Typography.body, minHeight: Layout.standardTouchTarget, paddingHorizontal: Spacing.two,
    borderWidth: Borders.subtle, borderRadius: Radii.medium,
  },
  options: { gap: Spacing.one },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: Layout.standardTouchTarget,
    padding: Spacing.two, borderWidth: Borders.subtle, borderRadius: Radii.medium,
  },
});
