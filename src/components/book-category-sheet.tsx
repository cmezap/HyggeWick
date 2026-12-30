import { BottomSheet, RNHostView } from '@expo/ui';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Skeleton, SkeletonGroup, SkeletonLine } from '@/components/ui/skeleton';
import { StableSymbol } from '@/components/stable-symbol';
import { ThemedText } from '@/components/themed-text';
import { Button, IconButton } from '@/components/ui';
import {
  createBookCategory, getBookCategories, MAX_BOOK_CATEGORY_NAME_LENGTH, setBookCategory,
  type Book, type BookCategory,
} from '@/features/library/book-repository';
import { useTheme } from '@/hooks/use-theme';
import { Borders, Layout, Radii, Spacing, Typography } from '@/theme';

type Props = {
  book: Book | null;
  selectedCategoryId: number | null;
  onChoose: (category: BookCategory | null) => void;
  onClose: () => void;
};

const FOLDER_FILLED_ICON = { ios: 'folder.fill', android: 'folder', web: 'folder' } as const;
const FOLDER_OPEN_ICON = { ios: 'folder', android: 'folder_open', web: 'folder_open' } as const;

export function BookCategoryIcon({ assigned, color, size = 21 }: { assigned: boolean; color: string; size?: number }) {
  return <StableSymbol name={assigned ? FOLDER_FILLED_ICON : FOLDER_OPEN_ICON} size={size} tintColor={color} accessible={false} />;
}

export function BookCategorySheet({ book, selectedCategoryId, onChoose, onClose }: Props) {
  const theme = useTheme();
  const [categories, setCategories] = useState<BookCategory[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<'create' | 'assign' | null>(null);
  const writeInProgress = useRef(false);

  useEffect(() => {
    let active = true;
    void getBookCategories().then(
      (items) => {
        if (!active) return;
        setCategories(items);
        setLoadState('ready');
      },
      () => { if (active) setLoadState('error'); },
    );
    return () => { active = false; };
  }, [attempt]);

  async function createCategory() {
    if (!name.trim() || writeInProgress.current) return;
    writeInProgress.current = true;
    setSaving('create');
    setError(null);
    try {
      const category = await createBookCategory(name);
      if (!category) {
        setError('Ya existe una categoría con ese nombre.');
        return;
      }
      setCategories((current) => [...current, category].sort((a, b) => a.name.localeCompare(b.name, 'es')));
      setName('');
      Keyboard.dismiss();
    } catch {
      setError('No se pudo crear la categoría. Inténtalo de nuevo.');
    } finally {
      writeInProgress.current = false;
      setSaving(null);
    }
  }

  async function chooseCategory(category: BookCategory | null) {
    if (writeInProgress.current) return;
    const id = category?.id ?? null;
    if (!book || book.categoryId === id) {
      onChoose(category);
      return;
    }

    writeInProgress.current = true;
    setSaving('assign');
    setError(null);
    try {
      await setBookCategory(book.id, id);
      onChoose(category);
    } catch {
      setError('No se pudo cambiar la categoría del libro. Inténtalo de nuevo.');
    } finally {
      writeInProgress.current = false;
      setSaving(null);
    }
  }

  function renderOption(category: BookCategory | null) {
    const selected = (category?.id ?? null) === selectedCategoryId;
    return (
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
        disabled={saving !== null}
        onPress={() => void chooseCategory(category)}
        style={({ pressed }) => [
          styles.option,
          (selected || pressed) && { backgroundColor: theme.surfaceSelected },
        ]}
      >
        <ThemedText style={styles.optionName}>
          {category?.name ?? (book ? 'Sin categoría' : 'Todas las categorías')}
        </ThemedText>
        {selected ? (
          <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={18} tintColor={theme.accent} />
        ) : null}
      </Pressable>
    );
  }

  return (
    <BottomSheet isPresented onDismiss={onClose} snapPoints={['full']} containerColor={theme.surfaceElevated}>
      <RNHostView>
        <View style={styles.content}>
          <View style={styles.header}>
            <View style={styles.optionName}>
              <ThemedText type="subtitle" accessibilityRole="header">{book ? 'Categoría del libro' : 'Categorías'}</ThemedText>
              {book ? <ThemedText numberOfLines={2} themeColor="textSecondary">{book.title}</ThemedText> : null}
            </View>
            <IconButton
              variant="subtle"
              accessibilityLabel="Cerrar categorías"
              disabled={saving !== null}
              onPress={onClose}
              icon={<SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={18} tintColor={theme.textSecondary} />}
            />
          </View>

          {loadState === 'loading' ? <SkeletonGroup label="Cargando categorías" style={styles.list}>
            <View style={styles.createRow}>
              <Skeleton style={[styles.input, { borderWidth: 0 }]} />
              <Skeleton style={{ width: 96, height: Layout.minimumTouchTarget }} />
            </View>
            {[0, 1, 2].map(index => <View key={index} style={styles.option}>
              <SkeletonLine height={Typography.body.lineHeight} width="66%" />
            </View>)}
          </SkeletonGroup> : null}
          {loadState === 'error' ? (
            <View style={styles.form}>
              <ThemedText themeColor="error" selectable>No se pudieron cargar las categorías.</ThemedText>
              <Button title="Reintentar" variant="secondary" onPress={() => {
                setLoadState('loading');
                setAttempt((current) => current + 1);
              }} />
            </View>
          ) : null}
          {error ? <ThemedText themeColor="error" accessibilityLiveRegion="polite" selectable>{error}</ThemedText> : null}
          {loadState === 'ready' ? (
            <FlatList
              data={categories}
              keyExtractor={(category) => String(category.id)}
              renderItem={({ item }) => renderOption(item)}
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
              contentContainerStyle={styles.list}
              ListHeaderComponent={
                <View style={styles.form}>
                  <View style={styles.createRow}>
                    <TextInput
                      accessibilityLabel="Nombre de la nueva categoría"
                      placeholder="Nueva categoría"
                      placeholderTextColor={theme.textMuted}
                      value={name}
                      onChangeText={(value) => { setName(value); setError(null); }}
                      maxLength={MAX_BOOK_CATEGORY_NAME_LENGTH}
                      editable={saving === null}
                      returnKeyType="done"
                      onSubmitEditing={() => void createCategory()}
                      style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.backgroundSecondary }]}
                    />
                    <Button title="Crear" size="small" disabled={!name.trim() || saving === 'assign'} loading={saving === 'create'} onPress={() => void createCategory()} />
                  </View>
                  {renderOption(null)}
                </View>
              }
            />
          ) : null}
        </View>
      </RNHostView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, width: '100%', maxWidth: Layout.readingMaxWidth, alignSelf: 'center', gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  form: { gap: Spacing.two },
  createRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: {
    ...Typography.body,
    flex: 1,
    minHeight: Layout.minimumTouchTarget,
    borderWidth: Borders.subtle,
    borderRadius: Radii.medium,
    paddingHorizontal: Spacing.three,
  },
  list: { paddingBottom: Spacing.five },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: Layout.standardTouchTarget,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radii.medium,
  },
  optionName: { flex: 1 },
});
