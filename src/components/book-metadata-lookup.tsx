import { useRef, useState } from 'react';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Skeleton, SkeletonGroup, SkeletonLine } from '@/components/ui/skeleton';
import { ThemedText } from '@/components/themed-text';
import { Button, Surface } from '@/components/ui';
import { lookupCatalogIsbn, lookupCatalogResult, searchBookCatalog, type CatalogResult } from '@/features/library/book-catalog';
import { catalogPageCount, normalizeIsbn, type OpenLibraryMetadata } from '@/features/library/open-library';
import { useTheme } from '@/hooks/use-theme';
import { Borders, Layout, Radii, Spacing, Typography } from '@/theme';

export function BookMetadataLookup({ disabled, onApply }: {
  disabled: boolean;
  onApply: (metadata: OpenLibraryMetadata, useCover: boolean) => void;
}) {
  const theme = useTheme();
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'isbn' | 'book'>('book');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [results, setResults] = useState<CatalogResult[]>([]);
  const [candidate, setCandidate] = useState<OpenLibraryMetadata | null>(null);
  const [useCover, setUseCover] = useState(false);
  const [coverReady, setCoverReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const pending = useRef(false);
  const busy = disabled || loading;

  const clearPreview = () => {
    setResults([]);
    setCandidate(null);
    setMessage(null);
  };

  const runLookup = async (lookup: () => Promise<void>) => {
    if (disabled || pending.current) return;
    setUseCover(false);
    setCoverReady(false);
    pending.current = true;
    setMessage(null);
    setLoading(true);
    try {
      await lookup();
    } catch {
      setMessage('No se pudo consultar el catálogo. Comprueba tu conexión e inténtalo de nuevo.');
    } finally {
      pending.current = false;
      setLoading(false);
    }
  };

  const search = () => runLookup(async () => {
    clearPreview();
    if (mode === 'book') {
      if (!title.trim() && !author.trim()) { setMessage('Introduce un título, un autor o ambos.'); return; }
      const matches = await searchBookCatalog(title, author);
      setResults(matches);
      if (!matches.length) setMessage('La búsqueda no encontró coincidencias. Prueba con otro título o autor.');
      return;
    }
    const normalized = normalizeIsbn(input);
    if (!normalized) { setMessage('Introduce un ISBN-10 o ISBN-13 válido.'); return; }
    const result = await lookupCatalogIsbn(normalized);
    setCandidate(result);
    if (!result) setMessage('La búsqueda no encontró una edición para este ISBN.');
  });

  const selectResult = (result: CatalogResult) => runLookup(async () => {
    const metadata = await lookupCatalogResult(result);
    setCandidate(metadata);
    if (!metadata) setMessage('No se pudieron recuperar los datos de este resultado.');
  });

  const inputStyle = [styles.input, { color: theme.text, backgroundColor: theme.backgroundSecondary, borderColor: theme.border }];
  const pageCount = catalogPageCount(candidate?.pageCount);
  const editionDetails = candidate && [candidate.publisher, candidate.publicationDate, pageCount && `${pageCount} págs.`,
    candidate.isbn && `ISBN ${candidate.isbn}`].filter(Boolean).join(' · ');

  return <Surface variant="subtle" style={styles.section}>
    <ThemedText type="subtitle" accessibilityRole="header">Buscar metadatos</ThemedText>
    <View style={styles.search}>
      <Button title="Por título y autor" size="small" variant={mode === 'book' ? 'secondary' : 'ghost'} disabled={busy}
        accessibilityState={{ selected: mode === 'book' }} onPress={() => { setMode('book'); clearPreview(); }} />
      <Button title="Por ISBN" size="small" variant={mode === 'isbn' ? 'secondary' : 'ghost'} disabled={busy}
        accessibilityState={{ selected: mode === 'isbn' }} onPress={() => { setMode('isbn'); clearPreview(); }} />
    </View>
    <View style={styles.search}>
      {mode === 'isbn' ? <TextInput value={input} editable={!busy}
        onChangeText={(value) => { setInput(value); clearPreview(); }}
        accessibilityLabel="ISBN del libro" placeholder="ISBN-10 o ISBN-13" placeholderTextColor={theme.textMuted}
        autoCapitalize="characters" autoCorrect={false} returnKeyType="search" maxLength={30}
        onSubmitEditing={() => void search()}
        style={inputStyle} /> : <>
        <TextInput value={title} editable={!busy} onChangeText={(value) => { setTitle(value); clearPreview(); }}
          accessibilityLabel="Título para buscar" placeholder="Título" placeholderTextColor={theme.textMuted}
          returnKeyType="search" maxLength={160} onSubmitEditing={() => void search()} style={inputStyle} />
        <TextInput value={author} editable={!busy} onChangeText={(value) => { setAuthor(value); clearPreview(); }}
          accessibilityLabel="Autor para buscar" placeholder="Autor" placeholderTextColor={theme.textMuted}
          returnKeyType="search" maxLength={120} onSubmitEditing={() => void search()} style={inputStyle} />
      </>}
      <Button title="Buscar en catálogos" variant="secondary" size="small" disabled={busy} accessibilityState={{ busy: loading }} onPress={() => void search()} />
    </View>
    {message ? <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">{message}</ThemedText> : null}
    {loading && mode === 'book' && !results.length ? (
      <SkeletonGroup label="Buscando libros" style={styles.section}>
        {[0, 1, 2].map(index => (
          <View key={index} style={[styles.result, { borderColor: theme.divider }]}>
            <Skeleton style={styles.thumbnail} />
            <View style={styles.resultCopy}>
              <SkeletonLine width="62%" />
            </View>
          </View>
        ))}
      </SkeletonGroup>
    ) : loading ? (
      <SkeletonGroup label="Cargando vista previa" style={[styles.preview, { borderColor: theme.divider }]}>
        <SkeletonLine width="56%" />
        <SkeletonLine height={Typography.body.lineHeight} width="68%" />
        <SkeletonLine width="47%" />
        <Skeleton style={styles.cover} />
      </SkeletonGroup>
    ) : null}
    {!loading && !candidate && results.length ? <View style={styles.section}>
      <ThemedText type="smallBold">Elige un resultado</ThemedText>
      {results.map((result) => <Pressable key={result.workKey} accessibilityRole="button" disabled={busy}
        onPress={() => void selectResult(result)} style={[styles.result, { borderColor: theme.divider }]}>
        {result.coverUrl ? <Image source={result.coverUrl} accessible={false} contentFit="contain" style={styles.thumbnail} /> : null}
        <View style={styles.resultCopy}>
          <ThemedText type="smallBold">{result.title}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {[result.author, result.firstYear, result.google ? 'Google Books' : 'Open Library'].filter(Boolean).join(' · ')}
          </ThemedText>
        </View>
      </Pressable>)}
    </View> : null}
    {candidate ? <View style={[styles.preview, { borderColor: theme.divider }]}>
      <ThemedText type="smallBold" themeColor="accentSoft">Vista previa del catálogo</ThemedText>
      <ThemedText type="subtitle">{candidate.title}</ThemedText>
      {candidate.author ? <ThemedText themeColor="textSecondary">{candidate.author}</ThemedText> : null}
      {editionDetails ? <ThemedText type="small" themeColor="textMuted">{editionDetails}</ThemedText> : null}
      {candidate.genre || candidate.language ? <ThemedText type="small" themeColor="textSecondary">
        {[candidate.genre, candidate.language].filter(Boolean).join(' · ')}
      </ThemedText> : null}
      {candidate.description ? <ThemedText type="small" themeColor="textSecondary">{candidate.description}</ThemedText> : null}
      {candidate.coverUrl ? <View style={styles.coverRow}>
        <Image key={candidate.coverUrl} source={candidate.coverUrl} accessibilityLabel="Portada del catálogo"
          style={styles.cover} contentFit="contain" onLoad={() => setCoverReady(true)} onError={() => { setCoverReady(false); setUseCover(false); }} />
        {coverReady ? <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: useCover, disabled }} disabled={disabled}
          onPress={() => setUseCover((value) => !value)} style={styles.coverOption}>
          <ThemedText type="smallBold" themeColor={useCover ? 'accent' : 'textSecondary'}>{useCover ? '☑' : '☐'} Usar esta portada</ThemedText>
        </Pressable> : null}
      </View> : null}
      <View style={styles.search}>
        <Button title="Aplicar al formulario" size="small" disabled={disabled} onPress={() => {
          onApply(candidate, coverReady && useCover);
          setCandidate(null);
          setResults([]);
          setMessage('Datos aplicados al formulario. Puedes revisarlos y editar antes de guardar.');
        }} />
        <Button title={results.length ? 'Volver a resultados' : 'Descartar resultado'} variant="ghost" size="small" onPress={() => setCandidate(null)} />
      </View>
    </View> : null}
  </Surface>;
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  search: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  input: { ...Typography.body, flexGrow: 1, flexBasis: 135, minHeight: Layout.standardTouchTarget,
    borderWidth: Borders.subtle, borderRadius: Radii.medium, paddingHorizontal: Spacing.two },
  preview: { borderTopWidth: Borders.subtle, paddingTop: Spacing.three, gap: Spacing.two },
  result: { minHeight: Layout.standardTouchTarget, borderBottomWidth: Borders.subtle, paddingVertical: Spacing.two,
    flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  resultCopy: { flex: 1, minWidth: 0, gap: Spacing.one },
  thumbnail: { width: 32, height: 46 },
  coverRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  cover: { width: 50, height: 70 },
  coverOption: { flex: 1, justifyContent: 'center', minHeight: Layout.standardTouchTarget },
});
