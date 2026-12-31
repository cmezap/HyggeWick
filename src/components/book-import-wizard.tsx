import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { FadeInLeft, FadeInRight, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BookCover } from '@/components/book-cover';
import { BookPageCountTip } from '@/components/book-page-count-tip';
import { WordLimitCount } from '@/components/word-limit-count';
import { PdfPageCountProbe } from '@/components/pdf-page-count-probe';
import { ThemedText as Text } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { createBookCategory, getAllBooks, getBookCategories, getBookById, insertBook, recordPdfPageCount, updateBookMetadata, type BookCategory } from '@/features/library/book-repository';
import { seriesKey } from '@/features/library/shelf-series';
import { downloadOpenLibraryCover, storeBookCover } from '@/features/library/document-storage';
import { lookupCatalogResult, searchBookCatalog, type CatalogResult } from '@/features/library/book-catalog';
import { catalogPageCount, type OpenLibraryMetadata } from '@/features/library/open-library';
import { countWords, limitWordEdit, MAX_SYNOPSIS_WORDS } from '@/features/library/book-text-limits';
import { useTheme } from '@/hooks/use-theme';
import { Borders, Radii, Spacing } from '@/theme';

const steps = [
  { title: 'Datos del libro', icon: { ios: 'book.closed', android: 'menu_book', web: 'menu_book' } },
  { title: 'Portada', icon: { ios: 'photo', android: 'image', web: 'image' } },
  { title: 'Organización', icon: { ios: 'books.vertical', android: 'library_books', web: 'library_books' } },
] as const;
const arcaneBackground = require('../../assets/images/shelf-cabinet/banner-runes.jpg');
const coverOptions = [
  { id: 'default', label: 'Estilo HyggeWick' },
  { id: 'api', label: 'Portada del catálogo' },
  { id: 'custom', label: 'Imagen personalizada' },
] as const;
const optional = (value: string) => value.trim() || null;

export function BookImportWizard({ id, fileName, onDone, onCancel }: { id: string; fileName?: string; onDone: () => void; onCancel?: () => void }) {
  const theme = useTheme();
  const defaultTitle = (fileName ?? '').replace(/\.pdf$/i, '').trim() || fileName || '';
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [seriesOpen, setSeriesOpen] = useState(false);
  const reducedMotion = useReducedMotion();
  const dragX = useSharedValue(0);
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateX: dragX.value }] }));
  const [title, setTitle] = useState(defaultTitle);
  const [author, setAuthor] = useState('');
  const [description, setDescription] = useState('');
  const [catalogSynopsis, setCatalogSynopsis] = useState<string>();
  const usingCatalogSynopsis = description.trim() === catalogSynopsis?.trim();
  const synopsisWordCount = countWords(description);
  const [genre, setGenre] = useState('');
  const [language, setLanguage] = useState('');
  const [volumeNumber, setVolumeNumber] = useState('');
  const [pageTotal, setPageTotal] = useState('');
  const [pdfUri, setPdfUri] = useState<string>();
  const [detectedPages, setDetectedPages] = useState<number | null>(null);
  const pdfCountWrite = useRef<Promise<void> | null>(null);
  const [series, setSeries] = useState('');
  const [sagas, setSagas] = useState<string[]>([]);
  const [categories, setCategories] = useState<BookCategory[]>([]);
  const [category, setCategory] = useState<number | null>(null);
  const [creating, setCreating] = useState<'category' | 'series' | null>(null);
  const [newName, setNewName] = useState('');
  const [more, setMore] = useState(false);
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupTitle, setLookupTitle] = useState('');
  const [lookupAuthor, setLookupAuthor] = useState('');
  const [candidate, setCandidate] = useState<CatalogResult | null>(null);
  const [metadata, setMetadata] = useState<OpenLibraryMetadata | null>(null);
  const [matches, setMatches] = useState<CatalogResult[]>();
  const [searching, setSearching] = useState(false);
  const [loadingResult, setLoadingResult] = useState(false);
  const [searchNote, setSearchNote] = useState('');
  const [selected, setSelected] = useState<CatalogResult>();
  const [isbn, setIsbn] = useState<string | null>(null);
  const [apiCover, setApiCover] = useState<string | null>(null);
  const [cover, setCover] = useState<(typeof coverOptions)[number]['id']>('default');
  const [decorateCover, setDecorateCover] = useState(false);
  const [custom, setCustom] = useState<{ uri: string; name: string }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const saveLock = useRef(false);
  const searchVersion = useRef(0);
  const savedCover = useRef<{ source: string; path: string } | null>(null);

  async function search(name: string, writer: string) {
    if (!name.trim() && !writer.trim()) return;
    const version = ++searchVersion.current;
    setLoadingResult(false);
    setSearching(true);
    setSearchNote('');
    setMatches(undefined);
    setCandidate(null);
    setMetadata(null);
    try {
      const next = await searchBookCatalog(name, writer);
      if (version !== searchVersion.current) return;
      setMatches(next);
    } catch {
      if (version === searchVersion.current) setSearchNote('La búsqueda no está disponible. Puedes continuar con los datos manuales.');
    } finally {
      if (version === searchVersion.current) setSearching(false);
    }
  }

  useEffect(() => {
    let active = true;
    void Promise.allSettled([getBookCategories(), getAllBooks()]).then(([groups, books]) => {
      if (!active) return;
      if (groups.status === 'fulfilled') setCategories(current => [...new Map([...groups.value, ...current].map(item => [item.id, item])).values()]);
      if (books.status === 'fulfilled') setSagas(current => [...new Set([...current, ...books.value.flatMap(book => book.series ? [book.series] : [])])].sort());
    });
    return () => { active = false; ++searchVersion.current; };
  }, [defaultTitle]);

  useEffect(() => {
    if (!fileName) return;
    let active = true;
    void getBookById(id).then(book => {
      if (!active || !book) return;
      if (book.pdfPageCountVerified) setDetectedPages(book.totalPages);
      else if (book.filePath) setPdfUri(book.filePath);
    }).catch(() => {});
    return () => { active = false; };
  }, [id, fileName]);

  function closeLookup() {
    ++searchVersion.current;
    setLookupOpen(false);
    setCandidate(null);
    setMetadata(null);
    setSearching(false);
    setLoadingResult(false);
  }

  function openLookup() {
    setLookupTitle(title);
    setLookupAuthor(author);
    setLookupOpen(true);
    void search(title, author);
  }

  async function chooseResult(result: CatalogResult) {
    const version = ++searchVersion.current;
    setCandidate(result);
    setMetadata(null);
    setSearchNote('');
    setLoadingResult(true);
    try {
      const data = await lookupCatalogResult(result);
      if (version === searchVersion.current) setMetadata(data);
    } catch {
      if (version === searchVersion.current) setSearchNote('No se pudieron cargar los datos adicionales.');
    } finally {
      if (version === searchVersion.current) setLoadingResult(false);
    }
  }

  function applyResult(result: CatalogResult) {
    setSelected({ ...result, workKey: metadata?.workKey ?? (result.google ? '' : result.workKey), authorId: metadata?.authorId ?? result.authorId });
    setTitle(metadata?.title || result.title);
    setAuthor(metadata?.author || result.author);
    setApiCover(metadata?.coverUrl ?? result.coverUrl);
    setIsbn(metadata?.isbn ?? null);
    if (metadata?.description?.trim()) {
      setDescription(metadata.description);
      setCatalogSynopsis(metadata.description);
    }
    if (metadata?.genre) setGenre(metadata.genre);
    if (metadata?.language) setLanguage(metadata.language);
    const count = catalogPageCount(metadata?.pageCount);
    if (count !== null) setPageTotal(String(count));
    closeLookup();
  }

  async function chooseImage() {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: false });
      if (!result.canceled && result.assets[0]) {
        setCustom(result.assets[0]);
        setCover('custom');
      }
    } catch {
      setError('No se pudo abrir el selector de imágenes.');
    }
  }

  async function finish(skip = false) {
    if (saveLock.current) return;
    if (!skip && !usingCatalogSynopsis && synopsisWordCount > MAX_SYNOPSIS_WORDS) {
      setError(`La sinopsis admite hasta ${MAX_SYNOPSIS_WORDS} palabras.`);
      setMore(true);
      return;
    }
    const manualTotal = Number(pageTotal);
    if (!skip && !detectedPages && pageTotal.trim() && (!/^\d+$/.test(pageTotal.trim()) || !Number.isSafeInteger(manualTotal) || manualTotal < 1)) {
      setError('Indica un número entero de páginas mayor que cero.');
      return;
    }
    saveLock.current = true;
    setSaving(true);
    setError('');
    try {
      const source = skip ? null : cover === 'api' ? apiCover : cover === 'custom' ? custom?.uri : null;
      let coverPath: string | null = null;
      if (source) {
        coverPath = savedCover.current?.source === source ? savedCover.current.path : cover === 'api'
          ? (await downloadOpenLibraryCover(source)).uri
          : await storeBookCover(source, custom!.name);
        savedCover.current = { source, path: coverPath };
      }
      if (!fileName && !(await getBookById(id))) {
        await insertBook({ id, title: title.trim(), originalFileName: '', filePath: '', fileSize: 0, dateAdded: new Date().toISOString() });
      }
      await pdfCountWrite.current;
      const book = await updateBookMetadata(id, {
        title: skip ? defaultTitle : optional(title) ?? defaultTitle,
        author: skip ? 'Usuario' : optional(author) ?? 'Usuario',
        coverPath, hideCoverDetails: Boolean(coverPath) && !decorateCover,
        categoryId: skip ? null : category,
        series: skip ? null : optional(series),
        volumeNumber: skip ? null : optional(volumeNumber),
        description: skip ? null : optional(description),
        genre: skip ? null : optional(genre),
        language: skip ? null : optional(language),
        isbn: skip ? null : isbn,
        openLibraryAuthor: skip ? null : selected?.authorId ?? null,
        openLibraryWork: skip ? null : selected?.workKey || null,
        totalPages: skip || detectedPages || !pageTotal.trim() ? undefined : manualTotal,
      }, { catalogSynopsis });
      if (!book) throw new Error('No se encontró el libro importado.');
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar el libro.');
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  async function addGroup() {
    const name = newName.trim().replace(/\s+/g, ' ').normalize('NFC');
    if (!name || !creating || saveLock.current) return;
    setError('');
    if (creating === 'series') {
      const existing = sagas.find(saga => seriesKey(saga) === seriesKey(name));
      if (!existing) setSagas(current => [...current, name]);
      setSeries(existing ?? name);
      setCreating(null);
      return;
    }

    saveLock.current = true;
    setSaving(true);
    try {
      const created = await createBookCategory(name);
      const choice = created ?? (await getBookCategories()).find(item =>
        item.name.toLocaleLowerCase('es') === name.toLocaleLowerCase('es'));
      if (!choice) throw new Error('No se pudo crear la categoría.');
      setCategories(current => current.some(item => item.id === choice.id) ? current : [...current, choice]);
      setCategory(choice.id);
      setCreating(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo crear la categoría.');
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  function groupHeader(label: string, group: 'category' | 'series') {
    return <View style={s.header}>
      <Text type="smallBold" style={s.grow}>{label}</Text>
      <Button title="+" accessibilityLabel={group === 'category' ? 'Crear categoría' : 'Crear saga'}
        variant="ghost" size="small" disabled={saving} onPress={() => {
          setNewName('');
          setError('');
          setSeriesOpen(false);
          setCreating(group);
        }} />
    </View>;
  }

  function groupInput() {
    return <View style={s.field}>
      {field(creating === 'category' ? 'Nombre de la categoría' : 'Nombre de la saga', newName, setNewName)}
      <View style={s.footer}>
        <Button title="Cancelar" variant="ghost" size="small" disabled={saving} onPress={() => { setCreating(null); setError(''); }} />
        <Button title="Crear" size="small" loading={saving} disabled={!newName.trim()} onPress={() => void addGroup()} />
      </View>
    </View>;
  }

  function field(label: string, value: string, change: (value: string) => void, multiline = false, numeric = false) {
    return <View style={s.field}>
      <Text type="smallBold">{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={change} editable={!saving}
        inputMode={numeric ? 'numeric' : 'text'} multiline={multiline}
        style={[s.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.backgroundSecondary }, multiline && s.multiline]} />
    </View>;
  }

  function choice(label: string, active: boolean, action: () => void, disabled = false, key = label) {
    return <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: active, disabled }}
      disabled={disabled || saving} onPress={action} style={[s.choice, {
        borderColor: active ? theme.accent : theme.border,
        backgroundColor: active ? theme.surfaceSelected : theme.surface,
        opacity: disabled ? 0.5 : 1,
      }]}>
      <Text type="smallBold" themeColor={active ? 'accent' : 'text'}>{label}</Text>
    </Pressable>;
  }

  const preview = cover === 'api' ? apiCover : cover === 'custom' ? custom?.uri : null;
  const synopsis = metadata?.description?.trim().replace(/\s+/g, ' ');
  const editionPages = catalogPageCount(metadata?.pageCount);
  const synopsisWords = synopsis?.split(' ') ?? [];
  const canAdvance = !saving && !lookupOpen && !loadingResult && !creating && (Boolean(fileName) || Boolean(title.trim()));
  function changeStep(delta: number) {
    if (saving || lookupOpen || seriesOpen || (delta > 0 && !canAdvance)) return;
    const next = step + delta;
    if (next < 0 || next >= steps.length) return;
    setDirection(delta);
    setError('');
    setStep(next);
  }

  const swipe = Gesture.Pan()
    .enabled(!saving && !lookupOpen && !seriesOpen && !creating)
    .activeOffsetX([-22, 22])
    .failOffsetY([-14, 14])
    .onUpdate(event => {
      const forward = event.translationX < 0 && canAdvance && step < steps.length - 1;
      const backward = event.translationX > 0 && step > 0;
      if (!reducedMotion) dragX.value = Math.max(-32, Math.min(32, event.translationX * (forward || backward ? 0.24 : 0.08)));
    })
    .onEnd(event => {
      if (event.translationX < -65) scheduleOnRN(changeStep, 1);
      else if (event.translationX > 65) scheduleOnRN(changeStep, -1);
    })
    .onFinalize(() => {
      dragX.value = reducedMotion ? 0 : withSpring(0, { stiffness: 300, damping: 30 });
    });

  return <Modal animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={() => {
    if (lookupOpen) closeLookup();
    else if (seriesOpen) setSeriesOpen(false);
    else if (!saving && step > 0) changeStep(-1);
    else if (!saving && fileName) void finish(true);
    else if (!saving) onCancel?.();
  }}>
    <GestureHandlerRootView style={s.screen}>
    <SafeAreaView style={[s.screen, { backgroundColor: theme.background }]}>
      {pdfUri && <PdfPageCountProbe uri={pdfUri} onCount={count => {
        setDetectedPages(count);
        pdfCountWrite.current = recordPdfPageCount(id, count).catch(() => { setDetectedPages(null); });
      }} />}
      <Image source={arcaneBackground} contentFit="cover" style={[StyleSheet.absoluteFill, s.background]} accessible={false} />
      <LinearGradient colors={['#100B1B44', theme.background]} locations={[0, 0.88]} style={StyleSheet.absoluteFill} />
      <ScrollView key={step} accessibilityElementsHidden={lookupOpen || seriesOpen} importantForAccessibility={lookupOpen || seriesOpen ? "no-hide-descendants" : "auto"}
        keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
        <View style={s.header}>
          <View style={s.grow}>
            <Text type="smallBold" themeColor="accent">Agregar libro</Text>
          </View>
          {step === 0 && !fileName && <Button title="Cancelar" variant="ghost" size="small" onPress={onCancel} />}
          {step === 0 && fileName && <Button title="Ahora no" variant="ghost" size="small" disabled={saving} onPress={() => void finish(true)} />}
        </View>
        <View style={s.steps} accessible accessibilityLabel={`Paso ${step + 1} de ${steps.length}. ${steps[step]!.title}`}>
          {steps.map((item, index) => <View key={item.title} style={[s.step, {
            backgroundColor: index === step ? theme.surfaceSelected : theme.surface,
            borderColor: index === step ? theme.borderSelected : theme.border,
          }]}>
            <SymbolView name={item.icon} size={18} tintColor={index <= step ? theme.accent : theme.textMuted} accessible={false} />
            <Text type="small" themeColor={index === step ? 'text' : 'textSecondary'}>{item.title}</Text>
          </View>)}
        </View>
        <View style={s.deck}>
          <View pointerEvents="none" style={[s.deckBack, { backgroundColor: theme.surfaceSelected, borderColor: theme.border }]} />
          <GestureDetector gesture={swipe}>
            <Animated.View collapsable={false} style={dragStyle}>
              <Animated.View entering={reducedMotion ? undefined : (direction > 0 ? FadeInRight : FadeInLeft).duration(240)}
                style={[s.card, { backgroundColor: theme.surfaceElevated, borderColor: theme.borderEmphasized }]}>
                <View style={[s.cardHeader, { borderColor: theme.divider }]}>
                  <SymbolView name={steps[step]!.icon} size={25} tintColor={theme.accent} accessible={false} />
                  <Text type="subtitle" accessibilityRole="header" style={s.grow}>{steps[step]!.title}</Text>
                  <Text type="small" themeColor="accentLavender">{step + 1} / {steps.length}</Text>
                </View>
                {step === 0 && <>
                  {field('Título', title, setTitle)}
                  {field('Autor', author, setAuthor)}
                  <Button title="Buscar en catálogos" variant="secondary" disabled={saving} onPress={openLookup} />
                </>}
                {step === 1 && <>
                  <View style={s.preview}>
                    <BookCover book={{ id, title: optional(title) ?? defaultTitle, author: optional(author) ?? 'Usuario',
                      genre: optional(genre), series: optional(series), volumeNumber: optional(volumeNumber),
                      coverPath: preview ?? null, hideCoverDetails: Boolean(preview) && !decorateCover }} />
                  </View>
                  <View style={s.choices}>{coverOptions.map(({ id: option, label }) =>
                    choice(label, cover === option, () => option === 'custom' && !custom ? void chooseImage() : setCover(option),
                      option === 'api' && !apiCover))}</View>
                  {cover === 'custom' && <Button title="Cambiar imagen" variant="ghost" size="small" onPress={() => void chooseImage()} />}
                  {!!preview && <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: decorateCover }}
                    onPress={() => setDecorateCover(current => !current)} style={[s.dropdownRow, s.dropdown, { borderColor: theme.border }]}>
                    <SymbolView name={decorateCover
                      ? { ios: 'checkmark.square.fill', android: 'check_box', web: 'check_box' }
                      : { ios: 'square', android: 'check_box_outline_blank', web: 'check_box_outline_blank' }}
                      size={21} tintColor={theme.accent} />
                    <Text type="small" style={s.grow}>Añadir texto y decoración HyggeWick</Text>
                  </Pressable>}
                </>}
                {step === 2 && <>
                  {groupHeader('Categoría', 'category')}
                  <View style={s.choices}>{choice('Sin categoría', category === null, () => setCategory(null))}
                    {categories.map(item => choice(item.name, category === item.id, () => setCategory(item.id), false, "category-" + item.id))}</View>
                  {creating === 'category' && groupInput()}
                  {groupHeader('Saga', 'series')}
                  <View style={[s.dropdown, { borderColor: theme.border, backgroundColor: theme.backgroundSecondary }]}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Saga: ${series || 'Sin saga'}`}
                      accessibilityState={{ expanded: seriesOpen }} disabled={saving} style={s.dropdownRow}
                      onPress={() => setSeriesOpen(current => !current)}>
                      <Text type="smallBold" style={s.grow}>{series || 'Sin saga'}</Text>
                      <SymbolView name={seriesOpen ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' }
                        : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} size={17} tintColor={theme.accentLavender} />
                    </Pressable>
                  </View>
                  {creating === 'series' && groupInput()}
                  {detectedPages ? <Text type="small" themeColor="accent">{detectedPages} páginas detectadas en el PDF</Text>
                    : field('Número de páginas', pageTotal, setPageTotal, false, true)}
                  {!fileName && <BookPageCountTip />}
                  <Button title={more ? 'Ocultar datos adicionales' : 'Añadir datos adicionales'} variant="ghost" size="small"
                    accessibilityState={{ expanded: more }} onPress={() => setMore(!more)} />
                  {more && <>
                    <View style={s.field}>
                      {field('Sinopsis', description, value => setDescription(previous => limitWordEdit(previous, value, MAX_SYNOPSIS_WORDS)), true)}
                      <WordLimitCount words={synopsisWordCount} limit={MAX_SYNOPSIS_WORDS} catalog={usingCatalogSynopsis} />
                    </View>
                    {field('Género', genre, setGenre)}
                    {field('Idioma', language, setLanguage)}
                    {field('Número de volumen', volumeNumber, setVolumeNumber)}
                  </>}
                </>}
                {error ? <Text accessibilityRole="alert" themeColor="error">{error}</Text> : null}
                <View style={s.footer}>
                  {step > 0 && <Button title="Atrás" variant="ghost" disabled={saving} onPress={() => {
                    if (seriesOpen) setSeriesOpen(false);
                    else changeStep(-1);
                  }} />}
                  <Button title={step === 2 ? 'Guardar libro' : 'Continuar'} loading={saving && !creating} disabled={loadingResult || Boolean(creating) || (!fileName && !title.trim())}
                    onPress={() => step === 2 ? void finish() : changeStep(1)} />
                </View>
              </Animated.View>
            </Animated.View>
          </GestureDetector>
        </View>
      </ScrollView>
      {seriesOpen && <View style={s.overlay} accessibilityViewIsModal>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Cerrar selector de sagas" onPress={() => setSeriesOpen(false)} />
        <View style={[s.seriesMenu, { backgroundColor: theme.surfaceElevated, borderColor: theme.borderEmphasized }]}>
          <View style={s.dropdownRow}>
            <Text type="subtitle" accessibilityRole="header" style={s.grow}>Elegir saga</Text>
            <Button title="Cerrar" variant="ghost" size="small" onPress={() => setSeriesOpen(false)} />
          </View>
          <ScrollView style={s.seriesList} keyboardShouldPersistTaps="handled">
            {['', ...sagas].map(name => <Pressable key={name} accessibilityRole="radio"
              accessibilityState={{ checked: series === name }} onPress={() => { setSeries(name); setSeriesOpen(false); }}
              style={[s.dropdownRow, s.dropdownOption, { borderColor: theme.divider },
                series === name && { backgroundColor: theme.surfaceSelected }]}>
              <Text type="small" style={s.grow} themeColor={series === name ? 'accent' : 'textSecondary'}>{name || 'Sin saga'}</Text>
              {series === name && <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={16} tintColor={theme.accent} />}
            </Pressable>)}
          </ScrollView>
        </View>
      </View>}
      {lookupOpen && <View style={s.overlay} accessibilityViewIsModal>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Cerrar búsqueda" onPress={closeLookup} />
        <View style={[s.lookup, { backgroundColor: theme.surfaceElevated }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.lookupContent}>
            <View style={s.header}>
              <Text type="subtitle" accessibilityRole="header" style={s.grow}>Buscar libro</Text>
              <Button title="Cerrar" variant="ghost" size="small" onPress={closeLookup} />
            </View>
            {candidate ? <>
              <View style={[s.catalogHero, { backgroundColor: theme.backgroundSecondary, borderColor: theme.border }]}>
                <View style={s.catalogCover}>
                  <BookCover book={{ id, title: metadata?.title || candidate.title, author: metadata?.author || candidate.author,
                    genre: metadata?.genre ?? null, series: null, volumeNumber: null,
                    coverPath: metadata?.coverUrl ?? candidate.coverUrl ?? null, hideCoverDetails: true }} />
                </View>
                <View style={s.catalogInfo}>
                  <Text type="subtitle" accessibilityRole="header">{metadata?.title || candidate.title}</Text>
                  {!!(metadata?.author || candidate.author) && <Text themeColor="accent">{metadata?.author || candidate.author}</Text>}
                  {[candidate.firstYear && 'Primera publicación · ' + candidate.firstYear,
                    metadata?.publicationDate && 'Edición · ' + metadata.publicationDate,
                    metadata?.publisher, metadata?.language, metadata?.genre, editionPages && editionPages + ' págs.',
                    metadata?.isbn && 'ISBN ' + metadata.isbn].filter(Boolean)
                    .map((detail, index) => <Text key={index} type="small" themeColor="textSecondary">{detail}</Text>)}
                </View>
              </View>
              <View style={[s.synopsis, { borderColor: theme.divider }]}>
                <Text type="smallBold" accessibilityRole="header" themeColor="accent">Sinopsis</Text>
                <Text numberOfLines={3} themeColor="textSecondary">{synopsis
                  ? synopsisWords.slice(0, 28).join(' ') + (synopsisWords.length > 28 ? '…' : '')
                  : loadingResult ? 'Consultando sinopsis…' : 'Sinopsis no disponible.'}</Text>
              </View>
              {loadingResult && <Text type="small" accessibilityLiveRegion="polite">Cargando datos de la edición…</Text>}
              {!!searchNote && <Text type="small" themeColor="textSecondary">{searchNote}</Text>}
              <View style={s.footer}>
                <Button title="Volver a resultados" variant="ghost" size="small" onPress={() => {
                  ++searchVersion.current;
                  setCandidate(null);
                  setMetadata(null);
                  setSearchNote('');
                  setLoadingResult(false);
                }} />
                <Button title="Usar estos datos" size="small" disabled={loadingResult} onPress={() => applyResult(candidate)} />
              </View>
            </> : <>
              {field('Buscar por título', lookupTitle, setLookupTitle)}
              {field('Buscar por autor', lookupAuthor, setLookupAuthor)}
              <Button title="Buscar" variant="secondary" loading={searching}
                disabled={!lookupTitle.trim() && !lookupAuthor.trim()} onPress={() => void search(lookupTitle, lookupAuthor)} />
              {!!searchNote && <Text type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">{searchNote}</Text>}
              {matches?.length === 0 && <Text type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">
                No se encontraron coincidencias.
              </Text>}
              {matches?.map(result => <Pressable key={result.workKey} accessibilityRole="button"
                onPress={() => void chooseResult(result)} style={[s.result, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                {result.coverUrl && <Image source={result.coverUrl} contentFit="contain" style={s.thumbnail} />}
                <View style={s.grow}>
                  <Text type="smallBold">{result.title}</Text>
                  <Text type="small" themeColor="textSecondary">{[result.author, result.firstYear].filter(Boolean).join(' · ')}</Text>
                </View>
              </Pressable>)}
            </>}
          </ScrollView>
        </View>
      </View>}
    </SafeAreaView>
    </GestureHandlerRootView>
  </Modal>;
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  background: { opacity: 0.72 },
  steps: { flexDirection: 'row', gap: Spacing.one, alignItems: 'stretch' },
  step: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: Spacing.one, borderWidth: Borders.subtle, borderRadius: Radii.medium, padding: Spacing.one },
  deck: { marginBottom: Spacing.two },
  deckBack: { position: 'absolute', left: 7, right: 7, top: 10, bottom: -6, borderRadius: Radii.large, borderWidth: Borders.subtle },
  card: { gap: Spacing.three, padding: Spacing.three, borderWidth: Borders.subtle, borderRadius: Radii.large },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderBottomWidth: Borders.subtle, paddingBottom: Spacing.two },
  dropdown: { borderRadius: Radii.medium, borderWidth: Borders.subtle, overflow: 'hidden' },
  dropdownRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 48, paddingHorizontal: Spacing.three, paddingVertical: Spacing.one },
  dropdownOption: { borderTopWidth: Borders.subtle },
  seriesMenu: { width: '100%', maxWidth: 460, maxHeight: '80%', borderRadius: Radii.medium, borderWidth: Borders.subtle, overflow: 'hidden' },
  seriesList: { flexShrink: 1 },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: '#090711A8', justifyContent: 'center', alignItems: 'center', padding: Spacing.three },
  lookup: { width: '100%', maxWidth: 560, maxHeight: '88%', borderRadius: Radii.large, overflow: 'hidden' },
  lookupContent: { padding: Spacing.three, gap: Spacing.two },
  result: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 60,
    padding: Spacing.two, borderRadius: Radii.medium, borderWidth: Borders.subtle },
  thumbnail: { width: 36, height: 54 },
  catalogHero: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three, padding: Spacing.two, borderRadius: Radii.medium, borderWidth: Borders.subtle },
  catalogCover: { width: '30%', maxWidth: 128, aspectRatio: 2 / 3 },
  catalogInfo: { flex: 1, minWidth: 0, gap: Spacing.one },
  synopsis: { gap: Spacing.one, paddingVertical: Spacing.two, borderBottomWidth: Borders.subtle },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', padding: Spacing.four, gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  grow: { flex: 1 },
  field: { gap: Spacing.one },
  input: { minHeight: 48, borderRadius: Radii.medium, borderWidth: Borders.subtle, paddingHorizontal: Spacing.three, fontSize: 16 },
  multiline: { minHeight: 100, paddingTop: Spacing.two, textAlignVertical: 'top' },
  preview: { width: 132, aspectRatio: 2 / 3, borderRadius: Radii.medium, overflow: 'hidden', alignSelf: 'center' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  choice: { minHeight: 44, justifyContent: 'center', borderRadius: Radii.medium, borderWidth: Borders.subtle, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two },
});
