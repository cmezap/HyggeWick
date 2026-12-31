import { useAppViewport } from '@/components/app-viewport';
import * as DocumentPicker from 'expo-document-picker';
import { Stack, useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { ThemedText } from '@/components/themed-text';
import { BookMetadataLookup } from '@/components/book-metadata-lookup';
import { BookCover } from '@/components/book-cover';
import { BookPageCountTip } from '@/components/book-page-count-tip';
import { WordLimitCount } from '@/components/word-limit-count';
import { PdfPageCountProbe } from '@/components/pdf-page-count-probe';
import { ThemedView } from '@/components/themed-view';
import { Button, Surface } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { rememberBook } from '@/features/library/book-detail-cache';
import { createBookCategory, getAllBooks, getBookById, getBookCategories, MAX_BOOK_CATEGORY_NAME_LENGTH, recordPdfPageCount, updateBookMetadata, type Book, type BookCategory } from '@/features/library/book-repository';
import { seriesKey } from '@/features/library/shelf-series';
import { downloadOpenLibraryCover, storeBookCover } from '@/features/library/document-storage';
import { catalogPageCount, type OpenLibraryMetadata } from '@/features/library/open-library';
import { countWords, limitWordEdit, MAX_SYNOPSIS_WORDS } from '@/features/library/book-text-limits';
import { Borders, Layout, Radii, Spacing, Typography } from '@/theme';

type Form = { title: string; author: string; description: string; genre: string; series: string; volumeNumber: string; language: string; coverPath: string | null; decorateCover: boolean;
  categoryId: number | null; totalPages: string;
  isbn: string | null; openLibraryAuthor: string | null; openLibraryWork: string | null; remoteCover: string | null };
const EMPTY_FORM: Form = { title: '', author: '', description: '', genre: '', series: '', volumeNumber: '', language: '', coverPath: null, decorateCover: false, categoryId: null, totalPages: '',
  isbn: null, openLibraryAuthor: null, openLibraryWork: null, remoteCover: null };
const optional = (value: string) => value.trim() || null;
type Group = 'category' | 'series';

export default function MetadataEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <MetadataEditor key={id} id={id} />;
}

function MetadataEditor({ id }: { id: string }) {
  const theme = useTheme();
  const router = useRouter();
  const navigation = useNavigation();
  const { width } = useAppViewport();
  const wide = width >= Layout.tabletBreakpoint;
  const [book, setBook] = useState<Book | null>(null);
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [catalogSynopsis, setCatalogSynopsis] = useState<string>();
  const [initial, setInitial] = useState<Form>(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [categories, setCategories] = useState<BookCategory[]>([]);
  const [seriesOptions, setSeriesOptions] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Group | null>(null);
  const [creating, setCreating] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupError, setGroupError] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);
  const groupWrite = useRef(false);
  const saveInFlight = useRef(false);
  const pdfCountWrite = useRef<Promise<void> | null>(null);
  const allowLeave = useRef(false);
  const visibleCover = form.remoteCover ?? form.coverPath;
  const synopsisWordCount = countWords(form.description);
  const usingCatalogSynopsis = form.description.trim() === catalogSynopsis?.trim();
  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(initial), [form, initial]);
  const guardedNavigation = useMemo(() => navigation as unknown as {
    addListener: (event: 'beforeRemove', callback: (event: { preventDefault: () => void; data: { action: unknown } }) => void) => () => void;
    dispatch: (action: unknown) => void;
  }, [navigation]);

  useFocusEffect(useCallback(() => {
    let active = true;
    allowLeave.current = false;
    setLoading(true);
    setError(null);
    setBook(null);
    setForm(EMPTY_FORM);
    setCatalogSynopsis(undefined);
    setInitial(EMPTY_FORM);
    setExpanded(null);
    setCreating(false);
    void getBookById(id).then((result) => {
      if (!active) return;
      if (!result) { setError('No se encontró este libro en la biblioteca.'); return; }
      setBook(result);
      const value: Form = { ...EMPTY_FORM, title: result.title, author: result.author ?? '', description: result.description ?? '', genre: result.genre ?? '', series: result.series ?? '', volumeNumber: result.volumeNumber ?? '', language: result.language ?? '', coverPath: result.coverPath,
        categoryId: result.categoryId, totalPages: result.totalPages?.toString() ?? '',
        isbn: result.isbn ?? null, openLibraryAuthor: result.openLibraryAuthor ?? null, openLibraryWork: result.openLibraryWork ?? null };
      setForm(value); setInitial(value);
    }).catch(() => { if (active) setError('No se pudieron cargar los metadatos del libro.'); })
      .finally(() => { if (active) setLoading(false); });
    void getBookCategories().then(items => { if (active) setCategories(items); }).catch(() => {});
    void getAllBooks().then(books => {
      if (!active) return;
      const names = books.flatMap(item => item.series?.trim() ? [item.series.trim()] : []);
      setSeriesOptions([...new Map(names.map(name => [seriesKey(name), name])).values()].sort((a, b) => a.localeCompare(b, 'es')));
    }).catch(() => {});
    return () => { active = false; };
  }, [id]));

  const returnToBook = useCallback(() => {
    allowLeave.current = true;
    router.navigate({ pathname: '/book/[id]', params: { id } });
  }, [id, router]);
  const leave = useCallback(() => {
    if (saveInFlight.current || groupWrite.current) return;
    if (!dirty) { returnToBook(); return; }
    Alert.alert('¿Descartar cambios?', 'Los cambios que no hayas guardado se perderán.', [
      { text: 'Seguir editando', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: returnToBook },
    ]);
  }, [dirty, returnToBook]);

  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      leave();
      return true;
    });
    return () => subscription.remove();
  }, [leave]));
  useEffect(() => guardedNavigation.addListener('beforeRemove', (event) => {
    if (allowLeave.current) return;
    if (saveInFlight.current || groupWrite.current) { event.preventDefault(); return; }
    if (!dirty) return;
    event.preventDefault();
    Alert.alert('¿Descartar cambios?', 'Los cambios que no hayas guardado se perderán.', [
      { text: 'Seguir editando', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => { allowLeave.current = true; guardedNavigation.dispatch(event.data.action); } },
    ]);
  }), [dirty, guardedNavigation]);

  const setField = <K extends keyof Form>(field: K, value: Form[K]) => setForm((current) => ({
    ...current, [field]: value, openLibraryAuthor: field === 'author' && value !== current.author ? null : current.openLibraryAuthor,
  }));

  const applyMetadata = (metadata: OpenLibraryMetadata, useCover: boolean) => {
    setError(null);
    const count = catalogPageCount(metadata.pageCount);
    const description = metadata.description?.trim() ? metadata.description : undefined;
    if (description !== undefined) setCatalogSynopsis(description);
    setForm((current) => ({
      ...current, title: metadata.title, author: metadata.author || current.author,
      description: description ?? current.description,
      genre: metadata.genre || current.genre,
      language: metadata.language || current.language, isbn: metadata.isbn,
      openLibraryAuthor: metadata.authorId, openLibraryWork: metadata.workKey,
      remoteCover: useCover ? metadata.coverUrl : null,
      decorateCover: useCover && metadata.coverUrl ? false : current.decorateCover,
      totalPages: !book?.pdfPageCountVerified && count !== null ? String(count) : current.totalPages,
    }));
  };

  const chooseCover = async () => {
    setError(null); setPicking(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: false, multiple: false });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset || (asset.mimeType && !asset.mimeType.startsWith('image/'))) { setError('Selecciona un archivo de imagen.'); return; }
      const coverPath = await storeBookCover(asset.uri, asset.name);
      setForm((current) => ({ ...current, coverPath, remoteCover: null, decorateCover: false }));
    } catch (pickError) {
      setError(pickError instanceof Error ? pickError.message : 'No se pudo seleccionar la portada.');
    } finally { setPicking(false); }
  };

  const save = async () => {
    if (saveInFlight.current || groupWrite.current || picking || loading || book?.id !== id) return;
    const title = form.title.trim();
    if (!title) { setError('El título es obligatorio.'); return; }
    const descriptionChanged = form.description !== initial.description;
    if (descriptionChanged && !usingCatalogSynopsis && synopsisWordCount > MAX_SYNOPSIS_WORDS) {
      setError(`La sinopsis admite hasta ${MAX_SYNOPSIS_WORDS} palabras.`);
      return;
    }
    const pageInput = form.totalPages.trim();
    const totalPages = pageInput ? Number(pageInput) : null;
    if (!book.pdfPageCountVerified && totalPages !== null && (!/^\d+$/.test(pageInput) || !Number.isSafeInteger(totalPages) || totalPages <= 0)) {
      setError('Escribe un número entero de páginas mayor que cero o deja el campo vacío.');
      return;
    }
    saveInFlight.current = true;
    setError(null); setSaving(true);
    let downloaded: Awaited<ReturnType<typeof downloadOpenLibraryCover>> | undefined;
    let saved = false;
    try {
      if (form.remoteCover) {
        try { downloaded = await downloadOpenLibraryCover(form.remoteCover); }
        catch (coverError) { setError(coverError instanceof Error ? coverError.message : 'No se pudo descargar la portada.'); return; }
      }
      const coverPath = downloaded?.uri ?? form.coverPath;
      await pdfCountWrite.current;
      const updated = await updateBookMetadata(id, {
        title,
        author: optional(form.author),
        description: descriptionChanged ? optional(form.description) : undefined,
        genre: optional(form.genre),
        series: optional(form.series),
        volumeNumber: optional(form.volumeNumber),
        language: optional(form.language),
        coverPath, isbn: form.isbn, openLibraryAuthor: form.openLibraryAuthor, openLibraryWork: form.openLibraryWork,
        hideCoverDetails: Boolean(coverPath) && !form.decorateCover,
        categoryId: form.categoryId !== initial.categoryId ? form.categoryId : undefined,
        totalPages: !book.pdfPageCountVerified && form.totalPages !== initial.totalPages ? totalPages : undefined,
      }, { catalogSynopsis });
      if (!updated) { setError('No se encontró este libro en la biblioteca.'); return; }
      rememberBook(updated);
      saved = true;
      const savedForm = { ...form, title, coverPath, remoteCover: null };
      setForm(savedForm); setInitial(savedForm);
      returnToBook();
    } catch { setError('No se pudieron guardar los cambios. Inténtalo de nuevo.'); }
    finally {
      if (!saved && downloaded) {
        try { downloaded.delete(); } catch { /* The catalog never references this file. */ }
      }
      saveInFlight.current = false;
      setSaving(false);
    }
  };

  const field = (label: string, key: 'title' | 'author' | 'description' | 'genre' | 'language' | 'volumeNumber' | 'totalPages',
    options: { multiline?: boolean; required?: boolean; numeric?: boolean } = {}) => (
    <View style={styles.field} key={key}>
      <ThemedText type="smallBold">{label}{options.required ? ' *' : ''}</ThemedText>
      <TextInput value={String(form[key] ?? '')} onChangeText={value => {
        if (key === 'description') {
          setForm(current => ({ ...current, description: limitWordEdit(current.description, value, MAX_SYNOPSIS_WORDS) }));
        } else setField(key, value);
      }} multiline={options.multiline} editable={!saving}
        inputMode={options.numeric ? 'numeric' : 'text'} textAlignVertical={options.multiline ? 'top' : 'center'} accessibilityLabel={label}
        placeholder={label} placeholderTextColor={theme.textMuted}
        style={[styles.input, options.multiline && styles.multiline, { color: theme.text, backgroundColor: theme.backgroundSecondary, borderColor: theme.border }]} />
    </View>
  );

  const selectGroup = (group: Group, value: string) => {
    if (group === 'category') setField('categoryId', value ? Number(value) : null);
    else setField('series', value);
    setExpanded(null);
    setCreating(false);
  };

  const addGroup = async (group: Group) => {
    const name = groupName.trim();
    if (!name || groupWrite.current || saveInFlight.current) return;
    if (group === 'series') {
      const existing = seriesOptions.find(item => seriesKey(item) === seriesKey(name));
      if (!existing) setSeriesOptions(items => [...items, name].sort((a, b) => a.localeCompare(b, 'es')));
      selectGroup(group, existing ?? name);
      return;
    }
    groupWrite.current = true;
    setSavingGroup(true);
    setGroupError('');
    try {
      const category = await createBookCategory(name);
      const items = category
        ? [...categories, category].sort((a, b) => a.name.localeCompare(b.name, 'es'))
        : await getBookCategories();
      setCategories(items);
      const selected = category ?? items.find(item => item.name.toLocaleLowerCase('es') === name.toLocaleLowerCase('es'));
      if (!selected) throw new Error('No se encontró la categoría.');
      selectGroup(group, String(selected.id));
    } catch {
      setGroupError('No se pudo crear la categoría.');
    } finally {
      groupWrite.current = false;
      setSavingGroup(false);
    }
  };

  const groupPicker = (group: Group, label: string, emptyLabel: string, selectedValue: string, options: { value: string; label: string }[]) => {
    const open = expanded === group;
    const selectedLabel = options.find(option => option.value === selectedValue)?.label || selectedValue || emptyLabel;
    return <View style={styles.field}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <View style={[styles.groupPicker, { borderColor: theme.border, backgroundColor: theme.backgroundSecondary }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + selectedLabel}
          accessibilityState={{ expanded: open }} disabled={saving || savingGroup} style={styles.groupRow}
          onPress={() => { setExpanded(open ? null : group); setCreating(false); setGroupName(''); setGroupError(''); }}>
          <ThemedText type="smallBold" style={styles.grow}>{selectedLabel}</ThemedText>
          <SymbolView name={open ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' }
            : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} size={18} tintColor={theme.accent} />
        </Pressable>
        {open && <>
          {[{ value: '', label: emptyLabel }, ...options].map(option => <Pressable key={option.value}
            accessibilityRole="radio" accessibilityState={{ checked: option.value === selectedValue }}
            disabled={saving || savingGroup} onPress={() => selectGroup(group, option.value)}
            style={[styles.groupRow, styles.groupOption, { borderColor: theme.divider },
              option.value === selectedValue && { backgroundColor: theme.surfaceSelected }]}>
            <ThemedText type="small" style={styles.grow}>{option.label}</ThemedText>
            {option.value === selectedValue && <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={16} tintColor={theme.accent} />}
          </Pressable>)}
          <View style={styles.groupActions}>
            {creating ? <>
              <TextInput value={groupName} onChangeText={setGroupName} editable={!saving && !savingGroup}
                maxLength={MAX_BOOK_CATEGORY_NAME_LENGTH} accessibilityLabel={'Nombre de ' + label.toLowerCase()}
                placeholder={'Nombre de ' + label.toLowerCase()} placeholderTextColor={theme.textMuted}
                style={[styles.input, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]} />
              {groupError ? <ThemedText type="small" themeColor="error" accessibilityRole="alert">{groupError}</ThemedText> : null}
              <View style={styles.actions}>
                <Button title="Cancelar" size="small" variant="ghost" disabled={savingGroup} onPress={() => setCreating(false)} />
                <Button title="Crear" size="small" disabled={!groupName.trim() || saving} loading={savingGroup} onPress={() => void addGroup(group)} />
              </View>
            </> : <Button title={group === 'category' ? '+ Crear categoría' : '+ Crear saga'} size="small" variant="ghost"
              disabled={saving} onPress={() => { setGroupName(''); setGroupError(''); setCreating(true); }} />}
          </View>
        </>}
      </View>
    </View>;
  };

  return <ThemedView style={styles.screen}>
    <Stack.Screen options={{ title: 'Editar metadatos', headerShown: false }} />
    <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
      <View style={styles.container}>
        <View style={styles.heading}>
          <Button title="Volver" variant="ghost" onPress={leave} />
          <View style={styles.headingCopy}><ThemedText type="title">Editar libro</ThemedText><ThemedText themeColor="textSecondary">Actualiza la información de tu biblioteca.</ThemedText></View>
        </View>
        {loading ? null : book?.id === id ? <>
          {!!book.filePath && !book.pdfPageCountVerified && <PdfPageCountProbe uri={book.filePath} onCount={count => {
            pdfCountWrite.current = recordPdfPageCount(id, count).then(() => {
              setBook(current => current?.id === id ? { ...current, totalPages: count, pdfPageCountVerified: true } : current);
            }).catch(() => {});
          }} />}
          <BookMetadataLookup key={id} disabled={saving || picking} onApply={applyMetadata} />
          <Surface variant="subtle" style={styles.formCard}>
            <View style={[styles.formGrid, wide && styles.wideGrid]}>
              <View style={[styles.coverColumn, wide && styles.wideCoverColumn]}>
                <BookCover style={styles.coverPreview} book={{ id, title: form.title, author: form.author, genre: form.genre,
                  series: form.series, volumeNumber: form.volumeNumber, coverPath: visibleCover, hideCoverDetails: !form.decorateCover }} />
                <Button title={picking ? 'Seleccionando…' : 'Elegir portada'} variant="secondary" loading={picking} disabled={saving} onPress={() => void chooseCover()} />
                {visibleCover ? (
                  <>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: form.decorateCover }}
                      accessibilityLabel="Añadir texto y decoración HyggeWick"
                      disabled={saving} onPress={() => setField('decorateCover', !form.decorateCover)}
                      style={[
                        styles.checkboxRow,
                        { borderColor: form.decorateCover ? theme.borderEmphasized : theme.border, backgroundColor: theme.surfaceSelected },
                      ]}
                    >
                      <View style={[styles.checkboxBox, { borderColor: form.decorateCover ? theme.accent : theme.textMuted, backgroundColor: form.decorateCover ? theme.accent : 'transparent' }]}>
                        {form.decorateCover ? (
                          <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={12} tintColor={theme.textOnAccent} />
                        ) : null}
                      </View>
                      <ThemedText type="smallBold" style={styles.grow}>Añadir texto y decoración HyggeWick</ThemedText>
                    </Pressable>
                    <Button title={form.remoteCover ? 'Quitar portada del catálogo' : 'Quitar portada'} variant="ghost" disabled={saving}
                      onPress={() => setForm((current) => ({ ...current, remoteCover: null, coverPath: current.remoteCover ? current.coverPath : null,
                        decorateCover: false }))} />
                  </>
                ) : null}
              </View>
              <View style={styles.fields}>
                {field('Título', 'title', { required: true })}
                {field('Autor', 'author')}
                {form.isbn ? <ThemedText type="small" themeColor="textMuted">ISBN {form.isbn}</ThemedText> : null}
                <View style={styles.field}>
                  {field('Sinopsis', 'description', { multiline: true })}
                  <WordLimitCount words={synopsisWordCount} limit={MAX_SYNOPSIS_WORDS} catalog={usingCatalogSynopsis} />
                </View>
                <View style={styles.twoFields}>{field('Género', 'genre')}{field('Idioma', 'language')}</View>
                {groupPicker('category', 'Categoría', 'Sin categoría', String(form.categoryId ?? ''),
                  categories.map(item => ({ value: String(item.id), label: item.name })))}
                {groupPicker('series', 'Saga o serie', 'Sin saga',
                  seriesOptions.find(name => seriesKey(name) === seriesKey(form.series)) ?? form.series,
                  seriesOptions.map(name => ({ value: name, label: name })))}
                <View style={styles.twoFields}>
                  {field('Número de volumen', 'volumeNumber')}
                  {book.pdfPageCountVerified ? <View style={styles.field}>
                    <ThemedText type="smallBold">Número de páginas</ThemedText>
                    <ThemedText type="small" themeColor="accent">{book.totalPages} detectadas en el PDF</ThemedText>
                  </View> : field('Número de páginas', 'totalPages', { numeric: true })}
                </View>
                <BookPageCountTip />
              </View>
            </View>
            <ThemedText type="small" themeColor="textMuted">* Campo obligatorio</ThemedText>
          </Surface>
          {error ? <ThemedText themeColor="error" accessibilityRole="alert">{error}</ThemedText> : null}
          <View style={styles.actions}><Button title="Cancelar" variant="secondary" disabled={saving || savingGroup} onPress={leave} /><Button title="Guardar cambios" loading={saving} disabled={picking || savingGroup || creating} onPress={() => void save()} /></View>
        </> : error ? <ThemedText themeColor="error">{error}</ThemedText> : null}
      </View>
    </ScrollView>
  </ThemedView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, scrollContent: { flexGrow: 1, padding: Spacing.four }, container: { width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center', gap: Spacing.four },
  heading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three }, headingCopy: { flex: 1, gap: Spacing.one },
  formCard: { gap: Spacing.four }, formGrid: { gap: Spacing.four }, wideGrid: { flexDirection: 'row', alignItems: 'flex-start' },
  coverColumn: { gap: Spacing.two }, wideCoverColumn: { width: 210 }, coverPreview: { width: 150, alignSelf: 'center' },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.two,
    borderRadius: Radii.medium,
    borderWidth: Borders.subtle,
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: Radii.small,
    borderWidth: Borders.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1, minWidth: 0 },
  groupPicker: { borderWidth: Borders.subtle, borderRadius: Radii.medium, overflow: 'hidden' },
  groupRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingVertical: Spacing.one },
  groupOption: { borderTopWidth: Borders.subtle },
  groupActions: { padding: Spacing.two, gap: Spacing.two },
  fields: { flex: 1, minWidth: 0, gap: Spacing.three }, field: { flex: 1, minWidth: 0, gap: Spacing.one }, twoFields: { flexDirection: 'row', gap: Spacing.three },
  input: { minHeight: 48, borderWidth: Borders.subtle, borderRadius: Radii.medium, paddingHorizontal: Spacing.three, ...Typography.body }, multiline: { minHeight: 120, paddingTop: Spacing.two },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: Spacing.two },
});
