import { useAppViewport } from '@/components/app-viewport';
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import { Stack, useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { ThemedText } from '@/components/themed-text';
import { BookMetadataLookup } from '@/components/book-metadata-lookup';
import { ThemedView } from '@/components/themed-view';
import { Button, Surface } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { getBookById, updateBookMetadata, type Book } from '@/features/library/book-repository';
import { downloadOpenLibraryCover, storeBookCover } from '@/features/library/document-storage';
import type { OpenLibraryMetadata } from '@/features/library/open-library';
import { Borders, Layout, Radii, Spacing, Typography } from '@/theme';

type Form = { title: string; author: string; description: string; genre: string; series: string; volumeNumber: string; language: string; coverPath: string | null; hideCoverDetails: boolean;
  isbn: string | null; openLibraryAuthor: string | null; openLibraryWork: string | null; remoteCover: string | null };
const EMPTY_FORM: Form = { title: '', author: '', description: '', genre: '', series: '', volumeNumber: '', language: '', coverPath: null, hideCoverDetails: false,
  isbn: null, openLibraryAuthor: null, openLibraryWork: null, remoteCover: null };
const optional = (value: string) => value.trim() || null;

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
  const [initial, setInitial] = useState<Form>(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const saveInFlight = useRef(false);
  const allowLeave = useRef(false);
  const visibleCover = form.remoteCover ?? form.coverPath;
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
    setInitial(EMPTY_FORM);
    void getBookById(id).then((result) => {
      if (!active) return;
      if (!result) { setError('No se encontró este libro en la biblioteca.'); return; }
      setBook(result);
      const value: Form = { ...EMPTY_FORM, title: result.title, author: result.author ?? '', description: result.description ?? '', genre: result.genre ?? '', series: result.series ?? '', volumeNumber: result.volumeNumber ?? '', language: result.language ?? '', coverPath: result.coverPath, hideCoverDetails: Boolean(result.hideCoverDetails),
        isbn: result.isbn ?? null, openLibraryAuthor: result.openLibraryAuthor ?? null, openLibraryWork: result.openLibraryWork ?? null };
      setForm(value); setInitial(value);
    }).catch(() => { if (active) setError('No se pudieron cargar los metadatos del libro.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]));

  const returnToBook = useCallback(() => {
    allowLeave.current = true;
    router.navigate({ pathname: '/book/[id]', params: { id } });
  }, [id, router]);
  const leave = useCallback(() => {
    if (saveInFlight.current) return;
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
    if (saveInFlight.current) { event.preventDefault(); return; }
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
    setForm((current) => ({
      ...current, title: metadata.title, author: metadata.author || current.author,
      description: metadata.description || current.description, genre: metadata.genre || current.genre,
      language: metadata.language || current.language, isbn: metadata.isbn,
      openLibraryAuthor: metadata.authorId, openLibraryWork: metadata.workKey,
      remoteCover: useCover ? metadata.coverUrl : null,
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
      setForm((current) => ({ ...current, coverPath, remoteCover: null }));
    } catch (pickError) {
      setError(pickError instanceof Error ? pickError.message : 'No se pudo seleccionar la portada.');
    } finally { setPicking(false); }
  };

  const save = async () => {
    if (saveInFlight.current || picking || loading || book?.id !== id) return;
    const title = form.title.trim();
    if (!title) { setError('El título es obligatorio.'); return; }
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
      const updated = await updateBookMetadata(id, {
        title,
        author: optional(form.author),
        description: optional(form.description),
        genre: optional(form.genre),
        series: optional(form.series),
        volumeNumber: optional(form.volumeNumber),
        language: optional(form.language),
        coverPath, isbn: form.isbn, openLibraryAuthor: form.openLibraryAuthor, openLibraryWork: form.openLibraryWork,
        hideCoverDetails: coverPath ? form.hideCoverDetails : false,
      });
      if (!updated) { setError('No se encontró este libro en la biblioteca.'); return; }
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

  const field = (label: string, key: keyof Form, options: { multiline?: boolean; required?: boolean } = {}) => (
    <View style={styles.field} key={key}>
      <ThemedText type="smallBold">{label}{options.required ? ' *' : ''}</ThemedText>
      <TextInput value={String(form[key] ?? '')} onChangeText={(value) => setField(key, value)} multiline={options.multiline} editable={!saving}
        textAlignVertical={options.multiline ? 'top' : 'center'} accessibilityLabel={label}
        placeholder={label} placeholderTextColor={theme.textMuted}
        style={[styles.input, options.multiline && styles.multiline, { color: theme.text, backgroundColor: theme.backgroundSecondary, borderColor: theme.border }]} />
    </View>
  );

  return <ThemedView style={styles.screen}>
    <Stack.Screen options={{ title: 'Editar metadatos', headerShown: false }} />
    <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
      <View style={styles.container}>
        <View style={styles.heading}>
          <Button title="Volver" variant="ghost" onPress={leave} />
          <View style={styles.headingCopy}><ThemedText type="title">Editar libro</ThemedText><ThemedText themeColor="textSecondary">Actualiza la información de tu biblioteca.</ThemedText></View>
        </View>
        {loading ? <View style={styles.loading}><ActivityIndicator color={theme.accent} /></View> : book?.id === id ? <>
          <BookMetadataLookup key={id} isbn={form.isbn} initialTitle={initial.title.replace(/\.pdf$/i, '')}
            initialAuthor={initial.author} disabled={saving || picking} onApply={applyMetadata} />
          <Surface variant="subtle" style={styles.formCard}>
            <View style={[styles.formGrid, wide && styles.wideGrid]}>
              <View style={styles.coverColumn}>
                <View style={[styles.coverPreview, { backgroundColor: theme.surfaceSelected, borderColor: theme.border }]}>
                  {visibleCover ? <Image source={{ uri: visibleCover }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <ThemedText themeColor="textMuted">Sin portada personalizada</ThemedText>}
                </View>
                <Button title={picking ? 'Seleccionando…' : 'Elegir portada'} variant="secondary" loading={picking} disabled={saving} onPress={() => void chooseCover()} />
                {visibleCover ? (
                  <>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: form.hideCoverDetails }}
                      accessibilityLabel="Ocultar título y detalles sobre la portada"
                      disabled={saving} onPress={() => setField('hideCoverDetails', !form.hideCoverDetails)}
                      style={[
                        styles.checkboxRow,
                        { borderColor: form.hideCoverDetails ? theme.borderEmphasized : theme.border, backgroundColor: theme.surfaceSelected },
                      ]}
                    >
                      <View style={[styles.checkboxBox, { borderColor: form.hideCoverDetails ? theme.accent : theme.textMuted, backgroundColor: form.hideCoverDetails ? theme.accent : 'transparent' }]}>
                        {form.hideCoverDetails ? (
                          <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={12} tintColor={theme.textOnAccent} />
                        ) : null}
                      </View>
                      <View style={styles.checkboxCopy}>
                        <ThemedText type="smallBold" style={{ color: theme.text }}>Dejar imagen limpia</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 10, lineHeight: 13 }}>
                          Oculta título, autor y ornamentos sobre la portada
                        </ThemedText>
                      </View>
                    </Pressable>
                    <Button title={form.remoteCover ? 'Quitar portada de Open Library' : 'Quitar portada'} variant="ghost" disabled={saving}
                      onPress={() => setForm((current) => ({ ...current, remoteCover: null, coverPath: current.remoteCover ? current.coverPath : null,
                        hideCoverDetails: current.remoteCover && current.coverPath ? current.hideCoverDetails : false }))} />
                  </>
                ) : null}
              </View>
              <View style={styles.fields}>
                {field('Título', 'title', { required: true })}
                {field('Autor', 'author')}
                {form.isbn ? <ThemedText type="small" themeColor="textMuted">ISBN {form.isbn} · Open Library</ThemedText> : null}
                {field('Descripción o sinopsis', 'description', { multiline: true })}
                <View style={styles.twoFields}>{field('Género o categoría', 'genre')}{field('Idioma', 'language')}</View>
                <View style={styles.twoFields}>{field('Serie', 'series')}{field('Número de volumen', 'volumeNumber')}</View>
              </View>
            </View>
            <ThemedText type="small" themeColor="textMuted">* Campo obligatorio</ThemedText>
          </Surface>
          {error ? <ThemedText themeColor="error" accessibilityRole="alert">{error}</ThemedText> : null}
          <View style={styles.actions}><Button title="Cancelar" variant="secondary" disabled={saving} onPress={leave} /><Button title="Guardar cambios" loading={saving} disabled={picking} onPress={() => void save()} /></View>
        </> : error ? <ThemedText themeColor="error">{error}</ThemedText> : null}
      </View>
    </ScrollView>
  </ThemedView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, scrollContent: { flexGrow: 1, padding: Spacing.four }, container: { width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center', gap: Spacing.four },
  heading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three }, headingCopy: { flex: 1, gap: Spacing.one },
  formCard: { gap: Spacing.four }, formGrid: { gap: Spacing.four }, wideGrid: { flexDirection: 'row', alignItems: 'flex-start' },
  coverColumn: { gap: Spacing.two, alignItems: 'stretch' }, coverPreview: { width: 150, aspectRatio: 2 / 3, borderWidth: Borders.subtle, borderRadius: Radii.medium, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', padding: Spacing.two },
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
  checkboxCopy: { flex: 1, gap: 1 },
  fields: { flex: 1, minWidth: 0, gap: Spacing.three }, field: { flex: 1, minWidth: 0, gap: Spacing.one }, twoFields: { flexDirection: 'row', gap: Spacing.three },
  input: { minHeight: 48, borderWidth: Borders.subtle, borderRadius: Radii.medium, paddingHorizontal: Spacing.three, ...Typography.body }, multiline: { minHeight: 120, paddingTop: Spacing.two },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: Spacing.two }, loading: { minHeight: 200, justifyContent: 'center', alignItems: 'center' },
});
