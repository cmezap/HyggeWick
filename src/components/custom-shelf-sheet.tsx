import { BottomSheet, RNHostView } from '@expo/ui';
import { SymbolView } from 'expo-symbols';
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { BookCover } from '@/components/book-cover';
import { ThemedText } from '@/components/themed-text';
import { Button, IconButton } from '@/components/ui';
import type { Book } from '@/features/library/book-repository';
import { MAX_CUSTOM_SHELF_NAME_LENGTH, type CustomShelf } from '@/features/library/library-shelves';
import { useTheme } from '@/hooks/use-theme';
import { Borders, Layout, Radii, Spacing, Typography } from '@/theme';

const batchSize = 8;
const cardWidth = 112;
const cardGap = Spacing.two;

export function CustomShelfSheet({ books, shelf, first, onSave, onRemove, onClose }: {
  books: readonly Book[];
  shelf?: CustomShelf;
  first: boolean;
  onSave: (name: string, selectedIds: string[]) => Promise<void>;
  onRemove?: () => Promise<void>;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [name, setName] = useState(shelf?.name ?? '');
  const [selected, setSelected] = useState(() => new Set(shelf?.bookIds));
  const [query, setQuery] = useState('');
  const [batch, setBatch] = useState({ query: '', count: batchSize });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const saveInFlight = useRef(false);
  const needle = useDeferredValue(query.trim().toLocaleLowerCase('es'));
  const matches = useMemo(() => books.filter(book => `${book.title} ${book.author ?? ''}`.toLocaleLowerCase('es').includes(needle)), [books, needle]);
  const limit = batch.query === needle ? batch.count : batchSize;
  const visibleBooks = useMemo(() => matches.slice(0, limit), [matches, limit]);
  const inputStyle = [styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }];

  async function commit(action: () => Promise<void>, fallback: string) {
    if (saveInFlight.current) return;
    saveInFlight.current = true;
    setSaving(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : fallback);
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  return <>
    <BottomSheet isPresented onDismiss={() => { if (!saveInFlight.current) onClose(); }} snapPoints={['full']} containerColor={theme.surfaceElevated}>
    <RNHostView>
      <View style={styles.content} accessibilityElementsHidden={confirmRemove}
        importantForAccessibility={confirmRemove ? 'no-hide-descendants' : 'auto'}>
        <View style={styles.row}>
          <ThemedText type="subtitle" accessibilityRole="header" style={styles.grow}>{shelf ? 'Editar estante personalizado' : 'Crear estante personalizado'}</ThemedText>
          <IconButton variant="subtle" accessibilityLabel="Cerrar editor de estante" disabled={saving} onPress={onClose}
            icon={<SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={18} tintColor={theme.textSecondary} />} />
        </View>
        <TextInput accessibilityLabel="Nombre del estante" placeholder={first ? 'Nombre del estante' : 'Nombre del estante (opcional)'}
          placeholderTextColor={theme.textMuted} value={name} onChangeText={setName} editable={!saving}
          maxLength={MAX_CUSTOM_SHELF_NAME_LENGTH} style={inputStyle} />
        <ThemedText type="smallBold">Libros de tu biblioteca</ThemedText>
        {books.length > 0 && <TextInput accessibilityLabel="Buscar libros en tu biblioteca" placeholder="Buscar por título o autor"
          placeholderTextColor={theme.textMuted} value={query} onChangeText={setQuery} editable={!saving} style={inputStyle} />}
        <FlatList key={needle} horizontal data={visibleBooks} keyExtractor={book => book.id} extraData={selected}
          style={styles.carousel} contentContainerStyle={styles.options}
          ItemSeparatorComponent={() => <View style={styles.cardGap} />}
          keyboardShouldPersistTaps="handled" nestedScrollEnabled showsHorizontalScrollIndicator={visibleBooks.length > 1}
          initialNumToRender={4} maxToRenderPerBatch={batchSize} windowSize={5}
          snapToInterval={cardWidth + cardGap} decelerationRate="fast" onEndReachedThreshold={0.6}
          getItemLayout={(_, index) => ({ length: cardWidth, offset: index * (cardWidth + cardGap), index })}
          onEndReached={() => {
            if (limit >= matches.length) return;
            setBatch(current => {
              const count = current.query === needle ? current.count : batchSize;
              return count === limit ? { query: needle, count: Math.min(count + batchSize, matches.length) } : current;
            });
          }}
          ListEmptyComponent={<ThemedText type="small" themeColor="textSecondary">
            {books.length ? 'No se encontraron libros.' : 'Aún no hay libros en tu biblioteca.'}
          </ThemedText>}
          renderItem={({ item }) => {
            const checked = selected.has(item.id);
            return <Pressable accessibilityRole="checkbox" accessibilityLabel={item.title}
              accessibilityState={{ checked }} disabled={saving}
              onPress={() => setSelected(current => {
                const next = new Set(current);
                if (next.has(item.id)) next.delete(item.id);
                else next.add(item.id);
                return next;
              })}
              style={[styles.option, { borderColor: checked ? theme.borderSelected : theme.border,
                backgroundColor: checked ? theme.surfaceSelected : theme.surface }]}>
              <View style={styles.cover}>
                <BookCover book={item} />
                <View style={[styles.check, { backgroundColor: checked ? theme.accentLavender : theme.surfaceElevated }]}>
                  <SymbolView name={checked ? { ios: 'checkmark', android: 'check', web: 'check' }
                    : { ios: 'plus', android: 'add', web: 'add' }}
                    size={16} tintColor={checked ? theme.textOnAccent : theme.accentLavender} accessible={false} />
                </View>
              </View>
              <ThemedText type="smallBold" numberOfLines={2}>{item.title.replace(/\.pdf$/i, '')}</ThemedText>
            </Pressable>;
          }} />
        {!confirmRemove && !!error && <ThemedText type="small" themeColor="error" accessibilityRole="alert">{error}</ThemedText>}
        <Button title={shelf ? 'Guardar cambios' : 'Crear estante'} disabled={first && !name.trim()}
          loading={saving} onPress={() => {
            if (!first || name.trim()) void commit(
              () => {
                const available = new Set(books.map(book => book.id));
                return onSave(name, [...selected].filter(id => available.has(id)));
              }, 'No se pudo guardar el estante.',
            );
          }} />
        {onRemove && <Button title="Eliminar estante" size="small" variant="ghost" disabled={saving}
          icon={<SymbolView name={{ ios: 'trash', android: 'delete_outline', web: 'delete_outline' }}
            size={17} tintColor={theme.error} accessible={false} />}
          onPress={() => { setError(''); setConfirmRemove(true); }} />}
      </View>
    </RNHostView>
    </BottomSheet>
    {onRemove && confirmRemove && <Modal transparent visible animationType="fade"
        onRequestClose={() => { if (!saveInFlight.current) setConfirmRemove(false); }}>
        <View style={styles.dialogBackdrop}>
          <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: theme.surfaceElevated, borderColor: theme.borderEmphasized }]}>
            <ThemedText type="subtitle" accessibilityRole="header">¿Eliminar estante?</ThemedText>
            <ThemedText themeColor="textSecondary">Solo se eliminará el estante. Los libros permanecerán en tu biblioteca.</ThemedText>
            {!!error && <ThemedText type="small" themeColor="error" accessibilityRole="alert">{error}</ThemedText>}
            <View style={styles.actions}>
              <Button title="Cancelar" size="small" variant="ghost" disabled={saving} onPress={() => { setError(''); setConfirmRemove(false); }} />
              <Button title="Confirmar" size="small" variant="secondary" loading={saving}
                onPress={() => void commit(onRemove, 'No se pudo eliminar el estante.')} />
            </View>
          </View>
        </View>
      </Modal>}
  </>;
}

const styles = StyleSheet.create({
  content: { flex: 1, width: '100%', maxWidth: Layout.readingMaxWidth, alignSelf: 'center', gap: Spacing.two, padding: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: Spacing.two },
  grow: { flex: 1, minWidth: 0 },
  input: { ...Typography.body, minHeight: Layout.standardTouchTarget, paddingHorizontal: Spacing.two, borderWidth: Borders.subtle, borderRadius: Radii.medium },
  carousel: { flexGrow: 0 },
  options: { alignItems: 'flex-start', paddingBottom: Spacing.three },
  cardGap: { width: cardGap },
  option: { width: cardWidth, gap: Spacing.one, padding: Spacing.one, borderWidth: Borders.subtle, borderRadius: Radii.medium },
  cover: { position: 'relative' },
  check: { position: 'absolute', top: 4, right: 4, width: 25, height: 25, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  dialogBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.four, backgroundColor: '#090711A8' },
  dialog: { width: '100%', maxWidth: 420, borderWidth: Borders.subtle, borderRadius: Radii.large, padding: Spacing.four, gap: Spacing.three },
});
