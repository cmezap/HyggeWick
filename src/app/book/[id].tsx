import { useAppViewport } from '@/components/app-viewport';
import { Stack, useFocusEffect, useLocalSearchParams, usePathname, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInUp, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { BookReview } from '@/components/book-review';
import { BookCategoryIcon, BookCategorySheet } from '@/components/book-category-sheet';
import { RelatedAuthorBooks } from '@/components/related-author-books';
import { ReadingConstellation } from '@/components/reading-constellation';
import { ReadingStateIcon, readingStateOptions } from '@/components/reading-state-icon';
import { Skeleton, SkeletonGroup, SkeletonLine } from '@/components/ui/skeleton';
import { ThemedText } from '@/components/themed-text';
import { BookCover, BookCoverSkeleton } from '@/components/book-cover';
import { ThemedView } from '@/components/themed-view';
import { ReadingNoteEditor } from '@/components/reading-note-editor';
import { Button, IconButton } from '@/components/ui';
import { SurfaceScheme, useTheme } from '@/hooks/use-theme';
import { removeImportedDocument } from '@/features/library/document-storage';
import { formatReadingTime, getBookById, getBookReadingTimeByDay, setBookFavorite, setBookReadingState, type Book, type BookReadingTimeDay, type ReadingState } from '@/features/library/book-repository';
import { deleteFavoriteQuote, getFavoriteQuotes, type FavoriteQuote } from '@/features/library/quote-repository';
import { combineReadingFragments } from '@/features/library/fragment-repository';
import { deleteReadingBookmark, getReadingBookmarks, type ReadingBookmark } from '@/features/library/bookmark-repository';
import { deleteReadingNote, getReadingNotes, updateReadingNote, type ReadingNote } from '@/features/library/reading-note-repository';
import { deleteReadingHighlight, getReadingHighlights, HIGHLIGHT_COLORS, updateReadingHighlightColor, type ReadingHighlight } from '@/features/library/highlight-repository';
import { openBook as openLibraryBook } from '@/features/library/open-book';
import { getBookReadingActivity, type BookReadingDay } from '@/features/profile/profile-repository';
import { Borders, Layout, Radii, Spacing, Typography } from '@/theme';

type DetailSection = 'resumen' | 'actividad' | 'recuerdos' | 'diario';
type MemoryKind = 'Fragmento' | 'Nota' | 'Marcador';
const detailSections = ['resumen', 'actividad', 'diario', 'recuerdos'] as const;
const summaryBanners = [
  require('../../../assets/images/book-summary-moonlit-window.png'),
  require('../../../assets/images/book-summary-observatory.png'),
  require('../../../assets/images/book-summary-magic-portal.png'),
];
const diarySticker = require('../../../assets/images/hyggewick-magic-quill.png');

export default function BookDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SurfaceScheme.Provider value="dark"><BookDetail key={id} id={id} /></SurfaceScheme.Provider>;
}

function BookDetail({ id }: { id: string }) {
  const theme = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const [summaryBanner] = useState(() => summaryBanners[Math.floor(Math.random() * summaryBanners.length)]);
  const { width: screenWidth, fontScale } = useAppViewport();
  const screen = useWindowDimensions();
  const phone = Math.min(screen.width, screen.height) < 600;
  const contentWidth = Math.max(0, Math.min(1080, screenWidth - 2 * Spacing.four));
  const compactSummary = contentWidth / fontScale < 410;
  const pairedActivity = contentWidth / fontScale >= 660;
  const activityWidth = pairedActivity ? Math.floor((contentWidth - Spacing.three) * 0.6) : contentWidth;
  const chartViewportWidth = activityWidth - 2 * (Spacing.three + Borders.subtle);
  const reduceMotion = useReducedMotion();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const sectionOffsets = useRef<Partial<Record<DetailSection, number>>>({});
  const activityOffset = useRef(0);
  const chartLayout = useRef<{ y: number; height: number } | null>(null);
  const scrollViewport = useRef({ y: 0, height: 0 });
  const progressValue = useSharedValue(0);
  const [activeSection, setActiveSection] = useState<DetailSection>('resumen');
  const [memoryFilter, setMemoryFilter] = useState<MemoryKind | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [savingReadingState, setSavingReadingState] = useState<ReadingState | null>(null);
  const readingStateWrite = useRef(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<FavoriteQuote[]>([]);
  const [quotesLoading, setQuotesLoading] = useState(true);
  const [quotesError, setQuotesError] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<ReadingBookmark[]>([]);
  const [bookmarksLoading, setBookmarksLoading] = useState(true);
  const [bookmarksError, setBookmarksError] = useState<string | null>(null);
  const [notes, setNotes] = useState<ReadingNote[]>([]);
  const [notesLoading, setNotesLoading] = useState(true);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState<ReadingNote | null>(null);
  const [noteEditorVisible, setNoteEditorVisible] = useState(false);
  const [highlights, setHighlights] = useState<ReadingHighlight[]>([]);
  const [highlightsLoading, setHighlightsLoading] = useState(true);
  const [highlightsError, setHighlightsError] = useState<string | null>(null);
  const [readingDays, setReadingDays] = useState<BookReadingDay[]>([]);
  const [readingTimeDays, setReadingTimeDays] = useState<BookReadingTimeDay[]>([]);
  const [constellationVisible, setConstellationVisible] = useState(false);
  const [readingTimeError, setReadingTimeError] = useState(false);
  const [activityError, setActivityError] = useState(false);
  const [showFullDiary, setShowFullDiary] = useState(false);
  const [showFullCollection, setShowFullCollection] = useState(false);

  useEffect(() => {
    if (!book) return;
    progressValue.value = reduceMotion
      ? book.readingProgress
      : withTiming(book.readingProgress, { duration: 560 });
  }, [book?.id, book?.readingProgress, reduceMotion]);

  const animatedProgressStyle = useAnimatedStyle(() => ({
    width: `${Math.max(0, Math.min(progressValue.value, 1)) * 100}%`,
  }));

  const scrollToSection = (section: DetailSection) => {
    setActiveSection(section);
    const y = sectionOffset(section);
    if (y != null) scrollRef.current?.scrollTo({ y: section === 'resumen' ? 0 : Math.max(0, y + Spacing.five - Spacing.two), animated: !reduceMotion });
  };

  const sectionOffset = (section: DetailSection) => {
    const local = sectionOffsets.current[section];
    return local == null ? undefined : local + (section === 'actividad' || section === 'diario' ? activityOffset.current : 0);
  };

  const updateConstellationVisibility = () => {
    const panelTop = sectionOffset('actividad');
    const chart = chartLayout.current;
    const viewport = scrollViewport.current;
    if (!chart || panelTop == null || viewport.height <= 0) return;
    const chartTop = Spacing.five + panelTop + chart.y;
    const overlap = Math.min(chartTop + chart.height, viewport.y + viewport.height) - Math.max(chartTop, viewport.y);
    const visible = overlap >= Math.min(96, viewport.height / 2);
    if (visible !== constellationVisible) setConstellationVisible(visible);
  };

  const recordSectionOffset = (section: DetailSection) => (event: { nativeEvent: { layout: { y: number } } }) => {
    sectionOffsets.current[section] = event.nativeEvent.layout.y;
    if (section === 'actividad') updateConstellationVisibility();
  };

  useFocusEffect(useCallback(() => {
    let active = true;
    chartLayout.current = null;
    scrollViewport.current = { y: 0, height: 0 };
    setConstellationVisible(false);
    setLoading(true); setError(null);
    setQuotesLoading(true); setQuotesError(null);
    setBookmarksLoading(true); setBookmarksError(null);
    setNotesLoading(true); setNotesError(null);
    setHighlightsLoading(true); setHighlightsError(null);
    setQuotes([]);
    setBookmarks([]);
    setNotes([]);
    setHighlights([]);
    setReadingDays([]);
    setReadingTimeDays([]);
    setReadingTimeError(false);
    setActivityError(false);
    void getBookById(id).then(async (result) => {
      if (active) {
        setBook(result);
        if (!result) setError('No se encontró este libro en la biblioteca.');
      }
      if (result) {
        // Each repository can initialize a SQLite table on first access. Run
        // those migrations serially to avoid concurrent schema/transaction
        // races; keep showing genuine query failures for each section.
        try { const items = await getFavoriteQuotes(result.id); if (active) setQuotes(items); }
        catch { if (active) setQuotesError('No se pudieron cargar los fragmentos de versiones anteriores.'); }
        try { const items = await getReadingBookmarks(result.id); if (active) setBookmarks(items); }
        catch { if (active) setBookmarksError('No se pudieron cargar los marcadores.'); }
        try { const items = await getReadingNotes(result.id); if (active) setNotes(items); }
        catch { if (active) setNotesError('No se pudieron cargar las notas de lectura.'); }
        try { const items = await getReadingHighlights(result.id); if (active) setHighlights(items); }
        catch { if (active) setHighlightsError('No se pudieron cargar los fragmentos resaltados.'); }
        try { const days = await getBookReadingActivity(result.id); if (active) setReadingDays(days); }
        catch { if (active) setActivityError(true); }
        try { const timeDays = await getBookReadingTimeByDay(result.id); if (active) setReadingTimeDays(timeDays); }
        catch { if (active) setReadingTimeError(true); }
      }
    }).catch(() => { if (active) setError('No se pudieron cargar los datos del libro.'); })
      .finally(() => { if (active) { setLoading(false); setQuotesLoading(false); setBookmarksLoading(false); setNotesLoading(false); setHighlightsLoading(false); } });
    return () => { active = false; };
  }, [id]));

  const goBack = useCallback(() => router.navigate('/library'), [router]);

  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack();
      return true;
    });
    return () => back.remove();
  }, [goBack]));

  const readBook = () => {
    if (!book) return;
    const issue = openLibraryBook(book, pathname);
    if (issue === 'missing') setError(`No se encontró el PDF de “${book.title}”.`);
    else if (issue === 'inaccessible') setError(`No se pudo acceder al PDF de “${book.title}”.`);
  };

  const editBook = () => {
    if (book) router.push({ pathname: '/metadata/[id]', params: { id: book.id } } as unknown as Href);
  };

  const removeQuote = (quote: FavoriteQuote) => Alert.alert(
    'Eliminar fragmento', '¿Quieres quitar este fragmento de tu colección?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => {
        void deleteFavoriteQuote(quote.id, quote.bookId).then(() => {
          setQuotes((current) => current.filter((item) => item.id !== quote.id));
          setQuotesError(null);
        }).catch(() => setQuotesError('No se pudo eliminar el fragmento. Inténtalo de nuevo.'));
      } },
    ],
  );

  const openQuotePage = (quote: FavoriteQuote) => {
    if (!book || quote.page == null) return;
    const issue = openLibraryBook(book, pathname, quote.page);
    if (issue === 'missing') setError(`No se encontró el PDF de “${book.title}”.`);
    else if (issue === 'inaccessible') setError(`No se pudo acceder al PDF de “${book.title}”.`);
  };

  const removeBookmark = (bookmark: ReadingBookmark) => Alert.alert(
    'Eliminar marcador', '¿Quieres quitar este marcador de lectura?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => {
        void deleteReadingBookmark(bookmark.id, bookmark.bookId).then(() => {
          setBookmarks((current) => current.filter((item) => item.id !== bookmark.id));
          setBookmarksError(null);
        }).catch(() => setBookmarksError('No se pudo eliminar el marcador. Inténtalo de nuevo.'));
      } },
    ],
  );

  const openBookmarkPage = (bookmark: ReadingBookmark) => {
    if (!book) return;
    const issue = openLibraryBook(book, pathname, bookmark.page);
    if (issue === 'missing') setError(`No se encontró el PDF de “${book.title}”.`);
    else if (issue === 'inaccessible') setError(`No se pudo acceder al PDF de “${book.title}”.`);
  };

  const removeNote = (note: ReadingNote) => Alert.alert(
    'Eliminar nota', '¿Quieres quitar esta reflexión de tu diario de lectura?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => {
        void deleteReadingNote(note.id, note.bookId).then(() => {
          setNotes((current) => current.filter((item) => item.id !== note.id));
          setNotesError(null);
        }).catch(() => setNotesError('No se pudo eliminar la nota. Inténtalo de nuevo.'));
      } },
    ],
  );

  const openNotePage = (note: ReadingNote) => {
    if (!book) return;
    const issue = openLibraryBook(book, pathname, note.page);
    if (issue === 'missing') setError(`No se encontró el PDF de “${book.title}”.`);
    else if (issue === 'inaccessible') setError(`No se pudo acceder al PDF de “${book.title}”.`);
  };

  const openHighlight = (highlight: ReadingHighlight) => {
    if (!book) return;
    const issue = openLibraryBook(book, pathname, highlight.page);
    if (issue === 'missing') setError(`No se encontró el PDF de “${book.title}”.`);
    else if (issue === 'inaccessible') setError(`No se pudo acceder al PDF de “${book.title}”.`);
  };

  const removeHighlight = (highlight: ReadingHighlight) => Alert.alert(
    'Eliminar fragmento', '¿Quieres quitar este fragmento del libro?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => {
        void deleteReadingHighlight(highlight.id, highlight.bookId).then(() => {
          setHighlights((current) => current.filter((item) => item.id !== highlight.id));
          setHighlightsError(null);
        }).catch(() => setHighlightsError('No se pudo eliminar el fragmento. Inténtalo de nuevo.'));
      } },
    ],
  );

  const changeHighlightColor = (highlight: ReadingHighlight) => {
    const index = HIGHLIGHT_COLORS.indexOf(highlight.color as typeof HIGHLIGHT_COLORS[number]);
    const color = HIGHLIGHT_COLORS[(index + 1 + HIGHLIGHT_COLORS.length) % HIGHLIGHT_COLORS.length];
    void updateReadingHighlightColor(highlight.id, highlight.bookId, color).then(() => {
      setHighlights((current) => current.map((item) => item.id === highlight.id ? { ...item, color } : item));
    }).catch(() => setHighlightsError('No se pudo cambiar el color del fragmento.'));
  };

  const saveNoteChanges = async ({ title, content }: { title: string; content: string }) => {
    if (!book || !editingNote) throw new Error('No se encontró la nota que quieres editar.');
    const updated = await updateReadingNote(editingNote.id, book.id, { title, content });
    setNotes((current) => current.map((item) => item.id === updated.id ? updated : item));
    setEditingNote(null);
    setNoteEditorVisible(false);
  };

  const confirmDeleteBook = () => {
    if (!book || deleting) return;
    Alert.alert('Eliminar libro',
      `¿Eliminar «${book.title}» de HyggeWick? Se borrarán la copia importada, el progreso, las notas, los fragmentos y los marcadores. Esta acción no se puede deshacer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Eliminar', style: 'destructive', onPress: async () => {
          setDeleting(true);
          try {
            await removeImportedDocument(book);
            goBack();
          } catch {
            setDeleting(false);
            Alert.alert('No se pudo eliminar el libro', 'Inténtalo de nuevo.');
          }
        } },
      ]);
  };

  const toggleFavorite = async () => {
    if (!book) return;
    const next = !book.isFavorite;
    setBook((current) => current ? { ...current, isFavorite: next } : current);
    try { await setBookFavorite(book.id, next); }
    catch {
      setBook((current) => current ? { ...current, isFavorite: !next } : current);
      setError('No se pudo actualizar el favorito.');
    }
  };

  const changeReadingState = async (state: ReadingState) => {
    if (!book || state === book.readingState || readingStateWrite.current) return;
    readingStateWrite.current = true;
    setSavingReadingState(state);
    try {
      await setBookReadingState(book.id, state);
      setBook((current) => current ? { ...current, readingState: state } : current);
    } catch {
      setError('No se pudo actualizar el estado de lectura.');
    } finally {
      readingStateWrite.current = false;
      setSavingReadingState(null);
    }
  };

  const hasReadingProgress = Boolean(book && (book.lastOpenedAt || book.currentPage > 1));
  const fragments = combineReadingFragments(highlights, quotes);
  const hasMemories = fragments.length + notes.length + bookmarks.length > 0;
  const memoriesLoading = quotesLoading || highlightsLoading || notesLoading || bookmarksLoading;

  return <ThemedView style={styles.screen}>
    <Stack.Screen options={{ title: book?.title ?? 'Libro', headerShown: false }} />
    <View style={[styles.topBar, { borderBottomColor: theme.divider }]}>
      <IconButton accessibilityLabel="Volver" variant="subtle" onPress={goBack}
        icon={<SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} size={21} tintColor={theme.accent} />} />
      <ThemedText type="smallBold" themeColor="textSecondary" numberOfLines={1}>Ficha del libro</ThemedText>
      <View style={styles.topBarSpacer} />
    </View>
    {book || loading ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.contextNav} style={[styles.contextNavScroll, { borderBottomColor: theme.divider }]}>
      {([
        ['resumen', 'Resumen', 'book.closed'],
        ['actividad', 'Actividad', 'chart.bar'],
        ['diario', 'Diario', 'calendar'],
        ['recuerdos', 'Recuerdos', 'quote.opening']
      ] as const).map(([section, label, symbol]) => <Pressable key={section} disabled={loading} accessibilityRole="button" accessibilityState={{ selected: activeSection === section }}
        onPress={() => scrollToSection(section)} style={[styles.contextNavItem, activeSection === section && { borderBottomColor: theme.accent, borderBottomWidth: 2 }]}>
        <SymbolView name={{ ios: symbol, android: section === 'resumen' ? 'menu_book' : section === 'actividad' ? 'bar_chart' : section === 'recuerdos' ? 'format_quote' : 'calendar_month', web: section === 'resumen' ? 'menu_book' : section === 'actividad' ? 'bar_chart' : section === 'recuerdos' ? 'format_quote' : 'calendar_month' }} size={15} tintColor={activeSection === section ? theme.accent : theme.textMuted} />
        <ThemedText type="small" style={{ color: activeSection === section ? theme.text : theme.textMuted }}>{label}</ThemedText>
      </Pressable>)}
    </ScrollView> : null}
    {loading || !contentWidth ? (
      <SkeletonGroup label="Cargando ficha del libro" style={styles.scrollContent}>
        <View style={[styles.content, { width: contentWidth }]}>
          <View style={styles.summary}>
            <View style={[styles.hero, compactSummary && styles.heroCompact]}>
              <BookCoverSkeleton style={[styles.cover, compactSummary && styles.coverCompact]} />
              <View style={[styles.heroCopy, compactSummary && styles.heroCopyCompact]}>
                <SkeletonLine width="55%" />
                <View style={{ marginTop: styles.title.marginTop }}>
                  <SkeletonLine width="92%" height={styles.title.lineHeight} />
                </View>
                <SkeletonLine width="68%" height={styles.author.lineHeight} />
                <SkeletonLine width="47%" />
                <View style={styles.primaryActions}>
                  <Skeleton style={{ width: 180, height: Layout.standardTouchTarget }} />
                  <View style={styles.summaryIcons}>
                    {[0, 1, 2, 3].map(index => <Skeleton key={index} style={styles.iconSkeleton} />)}
                  </View>
                </View>
                <View style={styles.readingStateActions}>
                  <SkeletonLine width="44%" />
                  <View style={styles.readingStateButtons}>
                    {readingStateOptions.map(({ state }) => <Skeleton key={state} style={styles.iconSkeleton} />)}
                  </View>
                </View>
              </View>
            </View>
          </View>
        </View>
      </SkeletonGroup>
    ) : book ? <ScrollView ref={scrollRef} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      onLayout={({ nativeEvent }) => {
        scrollViewport.current.height = nativeEvent.layout.height;
        updateConstellationVisibility();
      }}
      onScroll={(event) => {
        // Keep the section tab in sync with the last section whose top has passed
        // the reading viewport's anchor line.
        scrollViewport.current.y = event.nativeEvent.contentOffset.y;
        updateConstellationVisibility();
        const y = scrollViewport.current.y + 100 - Spacing.five;
        let current: DetailSection = 'resumen';
        for (const section of detailSections) {
          if (pairedActivity && section === 'diario' && activeSection !== 'diario') continue;
          const top = sectionOffset(section);
          if (top != null && top <= y) current = section;
        }
        if (current !== activeSection) setActiveSection(current);
      }} scrollEventThrottle={120}>
      <View style={[styles.content, { width: contentWidth }]}>
        <View onLayout={recordSectionOffset('resumen')} style={styles.summary}>
          {/* The artwork occupies the left third of each 3:1 banner. */}
          <View pointerEvents="none" style={[styles.summaryArtwork, phone && styles.phoneArtwork]}>
            <Image source={summaryBanner} contentFit="cover" contentPosition="left center"
              style={[StyleSheet.absoluteFill, !phone && styles.tabletArtworkZoom]} accessible={false} />
            <LinearGradient colors={[theme.background, `${theme.background}00`, `${theme.background}00`, theme.background]}
              locations={phone ? [0, 0.42, 0.74, 1] : [0, 0.22, 0.86, 1]}
              start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill} />
            <LinearGradient colors={[theme.background, `${theme.background}00`, `${theme.background}00`, theme.background]}
              locations={phone ? [0, 0.18, 0.52, 1] : [0, 0.1, 0.72, 1]} style={StyleSheet.absoluteFill} />
          </View>
          <View style={[styles.hero, compactSummary && styles.heroCompact]}>
            <BookCover book={book} style={[styles.cover, compactSummary && styles.coverCompact]} />
            <View style={[styles.heroCopy, compactSummary && styles.heroCopyCompact]}>
              <ThemedText type="smallBold" themeColor="accent" style={styles.eyebrow}>TU BIBLIOTECA · {book.readingState === 'finished' ? 'TERMINADO' : book.readingState === 'reading' ? 'EN LECTURA' : 'PENDIENTE'}</ThemedText>
              <ThemedText type="title" style={styles.title}>{book.title.replace(/\.pdf$/i, '')}</ThemedText>
              {book.author ? <ThemedText type="subtitle" themeColor="textSecondary" style={styles.author}>{book.author}</ThemedText> : null}
              <ThemedText type="small" themeColor="textMuted">Añadido el {new Date(book.dateAdded).toLocaleDateString('es-CO')}</ThemedText>
              {book.genre || book.series || book.volumeNumber ? <ThemedText type="small" themeColor="textMuted">{[book.genre, book.series, book.volumeNumber ? `Vol. ${book.volumeNumber}` : null].filter(Boolean).join(' · ')}</ThemedText> : null}
              <View style={styles.primaryActions}>
                <Button title={hasReadingProgress ? `Continuar en pág. ${book.currentPage}` : 'Comenzar a leer'} onPress={readBook} icon={<SymbolView name={{ ios: 'book.fill', android: 'menu_book', web: 'menu_book' }} size={18} tintColor={theme.textOnAccent} />} />
                <View style={styles.summaryIcons}>
                  <IconButton accessibilityLabel={book.isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos'} variant="subtle" onPress={() => void toggleFavorite()}
                    icon={<SymbolView name={{ ios: book.isFavorite ? 'heart.fill' : 'heart', android: book.isFavorite ? 'favorite' : 'favorite_border', web: book.isFavorite ? 'favorite' : 'favorite_border' }} size={21} tintColor={book.isFavorite ? theme.accentSoft : theme.textSecondary} />} />
                  <IconButton
                    accessibilityLabel={book.categoryId === null ? 'Asignar categoría' : 'Cambiar categoría'}
                    variant="subtle"
                    onPress={() => setCategoryPickerOpen(true)}
                    icon={<BookCategoryIcon assigned={book.categoryId !== null} color={book.categoryId === null ? theme.textSecondary : theme.accentSoft} />}
                  />
                  <IconButton accessibilityLabel="Editar libro" variant="subtle" onPress={editBook} disabled={deleting}
                    icon={<SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} size={21} tintColor={theme.textSecondary} />} />
                  <IconButton accessibilityLabel="Eliminar libro" variant="subtle" onPress={confirmDeleteBook}
                    disabled={deleting} accessibilityState={{ busy: deleting }}
                    icon={deleting ? <Skeleton style={{ width: 21, height: 21 }} /> :
                      <SymbolView name={{ ios: 'trash', android: 'delete_outline', web: 'delete_outline' }} size={21} tintColor={theme.error} />} />
                </View>
              </View>
              <View style={styles.readingStateActions}>
                <ThemedText type="smallBold" themeColor="textSecondary">Estado de lectura</ThemedText>
                <View style={styles.readingStateButtons}>
                  {readingStateOptions.map(({ state, label }) => {
                    const selected = state === book.readingState;
                    const saving = savingReadingState === state;
                    return <IconButton key={state} variant={selected ? 'default' : 'subtle'}
                      accessibilityLabel={label} accessibilityHint="Cambia el estado de lectura"
                      accessibilityState={{ selected, busy: saving }} disabled={savingReadingState !== null}
                      onPress={() => void changeReadingState(state)}
                      icon={saving ? <Skeleton style={{ width: 21, height: 21 }} /> :
                        <ReadingStateIcon state={state} color={selected ? theme.accent : theme.textSecondary} />} />;
                  })}
                </View>
              </View>
            </View>
          </View>
        </View>

        {hasReadingProgress ? <View style={[styles.progressSection, styles.panel, { backgroundColor: theme.navigation, borderColor: theme.divider }]}>
          <View style={styles.sectionHeading}>
            <SymbolView name={{ ios: 'safari', android: 'explore', web: 'explore' }} size={36}
              tintColor={theme.accent} accessible={false} />
            <ThemedText type="subtitle" accessibilityRole="header" style={Typography.subtitle}>Tu recorrido</ThemedText>
          </View>
          <View style={styles.statsRow}>
            <Animated.View entering={reduceMotion ? undefined : FadeInUp.duration(250)} style={styles.stat}><ThemedText style={[styles.statValue, { color: theme.accent }]}>{Math.round(book.readingProgress * 100)}%</ThemedText><ThemedText type="small" themeColor="textMuted">completado</ThemedText></Animated.View>
            <Animated.View entering={reduceMotion ? undefined : FadeInUp.duration(250).delay(35)} style={styles.stat}><ThemedText style={styles.statValue}>{book.currentPage}{book.totalPages ? <ThemedText style={styles.statTotal}> / {book.totalPages}</ThemedText> : null}</ThemedText><ThemedText type="small" themeColor="textMuted">página</ThemedText></Animated.View>
            <Animated.View entering={reduceMotion ? undefined : FadeInUp.duration(250).delay(70)} style={styles.stat}><ThemedText style={styles.statValue}>{formatReadingTime(book.readingTimeSeconds ?? 0, true)}</ThemedText><ThemedText type="small" themeColor="textMuted">tiempo acumulado</ThemedText></Animated.View>
            <Animated.View entering={reduceMotion ? undefined : FadeInUp.duration(250).delay(105)} style={styles.stat}><ThemedText style={styles.statValueSmall}>{book.lastOpenedAt ? new Date(book.lastOpenedAt).toLocaleDateString('es-CO') : '—'}</ThemedText><ThemedText type="small" themeColor="textMuted">última sesión</ThemedText></Animated.View>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: theme.progressTrack }]}><Animated.View style={[styles.progressFill, animatedProgressStyle, { backgroundColor: theme.accent }]} /></View>
        </View> : null}

        {book.description ? <View style={[styles.section, styles.descriptionSection]}>
          <ThemedText type="subtitle" accessibilityRole="header" style={Typography.subtitle}>Sobre esta historia</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.description}>{book.description}</ThemedText>
        </View> : null}

        <View onLayout={({ nativeEvent }) => {
          activityOffset.current = nativeEvent.layout.y;
          updateConstellationVisibility();
        }} style={[styles.activityGroup, pairedActivity && styles.activityGroupWide]}>
          <View onLayout={recordSectionOffset('actividad')} style={[styles.section, styles.panel, { width: activityWidth, backgroundColor: theme.backgroundSecondary, borderColor: theme.divider }]}>
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Image source={require('../../../assets/images/constellation-corner-stars.png')} contentFit="contain"
                style={styles.constellationCornerTop} accessible={false} />
              <Image source={require('../../../assets/images/constellation-corner-stars.png')} contentFit="contain"
                style={styles.constellationCornerBottom} accessible={false} />
            </View>
            <View style={styles.sectionHeading}>
              <SymbolView name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} size={21} tintColor={theme.accent} />
              <ThemedText type="subtitle" accessibilityRole="header" style={Typography.subtitle}>Constelación de lectura</ThemedText>
            </View>
            <View onLayout={({ nativeEvent }) => {
              chartLayout.current = nativeEvent.layout;
              updateConstellationVisibility();
            }}>
              <ReadingConstellation visible={constellationVisible} days={readingDays}
                timeDays={readingTimeDays} viewportWidth={chartViewportWidth} />
            </View>
            {activityError ? <ThemedText type="small" themeColor="error">No se pudo cargar el historial de páginas.</ThemedText> : null}
            {readingTimeError ? <ThemedText type="small" themeColor="error">No se pudo cargar el tiempo de lectura diario.</ThemedText> : null}
          </View>

          <View onLayout={recordSectionOffset('diario')} style={[styles.section, styles.panel, pairedActivity && styles.diaryWide, { backgroundColor: theme.navigation, borderColor: theme.divider }]}>
            <ThemedText type="subtitle" accessibilityRole="header" style={Typography.subtitle}>Diario de lectura</ThemedText>
            {activityError ? <ThemedText type="small" themeColor="error">No se pudo cargar el diario.</ThemedText> : readingDays.length ? <View>
              {readingDays.slice(0, showFullDiary ? 8 : 3).map((day) => <View key={day.date} style={[styles.timelineEntry, { borderBottomColor: theme.divider }]}>
                <SymbolView name={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} size={18} tintColor={theme.accentSoft} />
                <View style={styles.timelineCopy}>
                  <ThemedText type="smallBold">{new Date(`${day.date}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })}</ThemedText>
                  <ThemedText type="small" themeColor="textMuted">{day.pages.length} {day.pages.length === 1 ? 'página nueva' : 'páginas nuevas'} · Última: {day.pages[day.pages.length - 1]}</ThemedText>
                </View>
              </View>)}
              {readingDays.length > 3 ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: showFullDiary }}
                onPress={() => setShowFullDiary((value) => !value)} style={styles.collectionAction}>
                <ThemedText type="smallBold" themeColor="accent">{showFullDiary ? 'Mostrar menos' : 'Ver más fechas'}</ThemedText>
              </Pressable> : null}
            </View>
            : <View style={styles.emptyState}>
              <View style={styles.emptyCopy}>
                <ThemedText type="smallBold">Aún no hay registros</ThemedText>
                <ThemedText type="small" themeColor="textMuted">Las primeras visitas a cada página aparecerán aquí cuando leas.</ThemedText>
              </View>
              <View style={styles.emptyStickerSlot}>
                <Image source={diarySticker} contentFit="contain" style={styles.emptySticker} accessible={false} />
              </View>
            </View>}
          </View>
        </View>

        <View onLayout={recordSectionOffset('recuerdos')} style={[styles.section, styles.panel, { backgroundColor: theme.navigation, borderColor: theme.divider }]}>
          <ThemedText type="subtitle" accessibilityRole="header" style={Typography.subtitle}>{showFullCollection && hasMemories ? 'Recuerdos' : 'Fragmentos'}</ThemedText>
          {hasMemories ? <View style={styles.memoryCounts}>
            {([
              ['Fragmento', 'Fragmentos', fragments.length, 'highlighter', 'ink_highlighter', theme.success],
              ['Nota', 'Notas', notes.length, 'pencil', 'edit_note', theme.accentLavender],
              ['Marcador', 'Marcadores', bookmarks.length, 'bookmark', 'bookmark', theme.accentLavender],
            ] as const).map(([kind, label, count, iosSymbol, nativeSymbol, color], index) => {
              const selected = memoryFilter === kind;
              return <View key={kind} style={styles.memoryCountCell}>
                {index > 0 ? <View style={[styles.memoryCountDivider, phone && styles.phoneDivider, { backgroundColor: theme.divider }]} /> : null}
                <Pressable accessibilityRole="button" accessibilityLabel={`${count} ${label.toLowerCase()}`} accessibilityState={{ selected: selected }}
                  onPress={() => { setShowFullCollection(true); setMemoryFilter(selected ? null : kind); }}
                  style={[styles.memoryCountButton, phone && styles.phoneCountButton]}>
                  <View style={styles.countRow}>
                    <SymbolView name={{ ios: iosSymbol, android: nativeSymbol, web: nativeSymbol }} size={16} tintColor={selected ? styles.activeMemory.color : color} style={selected && styles.activeMemoryIcon} />
                    <ThemedText numberOfLines={1} adjustsFontSizeToFit style={[styles.memoryCountValue, phone && styles.phoneCountValue, selected && styles.activeMemory]}>{count}</ThemedText>
                  </View>
                  <ThemedText type="small" themeColor="textMuted" numberOfLines={1} adjustsFontSizeToFit
                    style={[phone && styles.phoneCountLabel, selected && styles.activeMemory]}>{label}</ThemedText>
                </Pressable>
              </View>;
            })}
          </View> : null}
          {memoriesLoading ? <SkeletonGroup label="Cargando recuerdos" style={styles.quotesLoading}>
            <SkeletonLine width="48%" /><SkeletonLine /><SkeletonLine width="78%" />
          </SkeletonGroup> : null}
          {!memoriesLoading && (!showFullCollection || !hasMemories) && !fragments.length && !quotesError && !highlightsError ? <View style={styles.fragmentInvitation}>
            <ThemedText style={styles.memoryPreview} themeColor="accent">La próxima página puede tener algo que quieras guardar.</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Guarda las frases que te acompañen, anota lo que te hagan pensar y marca las páginas a las que quieras volver.
            </ThemedText>
            {book.status === 'available' ? <Button title={hasReadingProgress ? 'Volver al libro' : 'Comenzar a leer'}
              size="small" variant="secondary" onPress={readBook} style={styles.fragmentInvitationAction} /> : null}
          </View> : null}
          {(() => {
            const latest: Array<{ kind: MemoryKind; date: string; text: string; page: number | null; run?: () => void; remove: () => void; change?: () => void; legacyNote?: string | null; color?: string }> = [
              ...fragments.map((item) => item.source === 'pdf'
                ? { kind: 'Fragmento' as const, date: item.createdAt, text: item.text, page: item.page, color: item.color, run: () => openHighlight(item), remove: () => removeHighlight(item), change: () => changeHighlightColor(item) }
                : { kind: 'Fragmento' as const, date: item.createdAt, text: item.text, page: item.page, run: item.page == null ? undefined : () => openQuotePage(item), remove: () => removeQuote(item), legacyNote: item.note }),
              ...notes.map((item) => ({ kind: 'Nota' as const, date: item.updatedAt, text: item.content, page: item.page, run: () => { setEditingNote(item); setNoteEditorVisible(true); }, remove: () => removeNote(item) })),
              ...bookmarks.map((item) => ({ kind: 'Marcador' as const, date: item.createdAt, text: item.name, page: item.page, run: () => openBookmarkPage(item), remove: () => removeBookmark(item) })),
            ].sort((a, b) => b.date.localeCompare(a.date));
            const filtered = memoryFilter ? latest.filter((item) => item.kind === memoryFilter) : latest;
            const latestFragment = filtered.find((item) => item.kind === 'Fragmento');
            const visible = showFullCollection ? filtered : latestFragment ? [latestFragment] : [];
            return <>
              {visible.map((item, index) => <View key={`${item.kind}-${item.date}-${index}`} style={[styles.memoryEntry, { borderColor: theme.divider, backgroundColor: theme.backgroundSecondary }]}>
                {item.kind === 'Fragmento' ? <View style={[styles.fragmentMark, { backgroundColor: item.color ?? theme.accentLavender }]} /> : null}
                <Pressable accessibilityRole={item.run ? 'button' : undefined} onPress={item.run} disabled={!item.run} style={styles.memoryText}>
                  <ThemedText type="small" themeColor="accentSoft">{item.kind}{item.page ? ` · Página ${item.page}` : ''}</ThemedText>
                  <ThemedText style={styles.memoryPreview} numberOfLines={showFullCollection ? 4 : 3}>{item.text}</ThemedText>
                  {item.kind === 'Fragmento' && item.run ? <ThemedText type="smallBold" themeColor="accent">Ir a la página</ThemedText> : null}
                  {item.legacyNote ? <ThemedText type="small" themeColor="textSecondary">{item.legacyNote}</ThemedText> : null}
                </Pressable>
                {showFullCollection && item.change ? <IconButton accessibilityLabel="Cambiar color del fragmento" variant="subtle" onPress={item.change} icon={<SymbolView name={{ ios: 'highlighter', android: 'ink_highlighter', web: 'ink_highlighter' }} size={18} tintColor={theme.accentSoft} />} /> : null}
                {showFullCollection ? <IconButton accessibilityLabel={`Eliminar ${item.kind.toLowerCase()}`} variant="subtle" onPress={item.remove} icon={<SymbolView name={{ ios: 'trash', android: 'delete_outline', web: 'delete_outline' }} size={18} tintColor={theme.textMuted} />} /> : null}
              </View>)}
              {filtered.length === 0 && memoryFilter ? <ThemedText type="small" themeColor="textMuted" style={styles.quietNote}>Todavía no hay recuerdos de esta categoría.</ThemedText> : null}
              {latest.length ? <View style={styles.collectionActions}>
                <Pressable accessibilityRole="button" onPress={() => { setMemoryFilter(null); setShowFullCollection((value) => !value); }} style={styles.collectionAction}><ThemedText type="smallBold" themeColor="accentSoft">{showFullCollection ? 'Volver a Fragmentos' : `Ver colección completa · ${latest.length}`}</ThemedText></Pressable>
                {memoryFilter ? <Pressable accessibilityRole="button" onPress={() => setMemoryFilter(null)} style={styles.collectionAction}><ThemedText type="small" themeColor="textMuted">Ver todas las categorías</ThemedText></Pressable> : null}
              </View> : null}
            </>;
          })()}
          {[quotesError, highlightsError, notesError, bookmarksError].filter(Boolean).map((message, index) => <ThemedText key={index} type="small" themeColor="error" accessibilityRole="alert">{message}</ThemedText>)}
        </View>
        <BookReview key={book.id} book={book} />
        {book.author?.trim() ? <RelatedAuthorBooks author={book.author.trim()} authorId={book.openLibraryAuthor ?? null}
          title={book.title} workKey={book.openLibraryWork ?? null} language={book.language} /> : null}
      </View>
    </ScrollView> : <View style={styles.errorState}>
      <ThemedText type="subtitle">No encontramos este libro</ThemedText>
      <ThemedText themeColor="textSecondary">{error ?? 'Vuelve a la Biblioteca e inténtalo de nuevo.'}</ThemedText>
      <Button title="Volver a Biblioteca" onPress={() => router.replace('/library')} />
    </View>}
    {book && editingNote ? <ReadingNoteEditor visible={noteEditorVisible} bookTitle={book.title} page={editingNote.page} note={editingNote}
      onClose={() => { setNoteEditorVisible(false); setEditingNote(null); }} onSave={saveNoteChanges} /> : null}
    {book && categoryPickerOpen ? (
      <BookCategorySheet
        book={book}
        selectedCategoryId={book.categoryId}
        onChoose={(category) => {
          setBook((current) => current ? { ...current, categoryId: category?.id ?? null } : current);
          setCategoryPickerOpen(false);
        }}
        onClose={() => setCategoryPickerOpen(false)}
      />
    ) : null}
    {error && book ? <Pressable style={[styles.errorNotice, { backgroundColor: theme.surfaceElevated }]} onPress={() => setError(null)}>
      <ThemedText type="small" themeColor="error">{error} · Cerrar</ThemedText>
    </Pressable> : null}
  </ThemedView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, minWidth: 0 },
  topBar: { minHeight: 50, paddingHorizontal: Spacing.two, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderBottomWidth: Borders.subtle },
  topBarSpacer: { width: Layout.standardTouchTarget },
  contextNavScroll: { maxHeight: 43, borderBottomWidth: Borders.subtle, flexGrow: 0 },
  contextNav: { minWidth: '100%', paddingHorizontal: Spacing.four, flexDirection: 'row', alignItems: 'stretch', justifyContent: 'center', gap: Spacing.five },
  contextNavItem: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: Spacing.one, borderBottomWidth: 2, borderBottomColor: 'transparent', paddingHorizontal: Spacing.one },
  scrollContent: { flexGrow: 1, paddingHorizontal: Spacing.four, paddingVertical: Spacing.five },
  content: { alignSelf: 'center', gap: Spacing.five },
  summary: { gap: Spacing.four, padding: Spacing.three, overflow: 'hidden' },
  summaryArtwork: { position: 'absolute', top: 0, right: 0, height: '100%', aspectRatio: 1.12, maxWidth: '72%', opacity: 0.8, overflow: 'hidden' },
  tabletArtworkZoom: { transform: [{ scale: 1.2 }] },
  phoneArtwork: { height: 306.13, maxHeight: '100%', maxWidth: '93.61%' },
  hero: { minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  heroCompact: { flexDirection: 'column', alignItems: 'stretch' },
  cover: { width: 146, alignSelf: 'center', borderRadius: Radii.medium, flexShrink: 0 },
  coverCompact: { width: 130, alignSelf: 'flex-start' },
  heroCopy: { flex: 1, minWidth: 0, gap: Spacing.one },
  heroCopyCompact: { flex: 0 },
  title: { fontFamily: Typography.literary.fontFamily, fontSize: 29, lineHeight: 34, marginTop: 1 },
  author: { fontSize: 17, lineHeight: 22 }, eyebrow: { letterSpacing: 1.5, fontSize: 10 },
  primaryActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.two },
  iconSkeleton: { width: Layout.standardTouchTarget, height: Layout.standardTouchTarget, borderRadius: Radii.pill },
  summaryIcons: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  readingStateActions: { gap: Spacing.one, marginTop: Spacing.two },
  readingStateButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  panel: { padding: Spacing.three, borderRadius: Radii.large, borderWidth: Borders.subtle },
  activityGroup: { gap: Spacing.three },
  activityGroupWide: { flexDirection: 'row', alignItems: 'stretch' },
  diaryWide: { flex: 1, minWidth: 0 },
  emptyState: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 144 },
  emptyCopy: { flex: 1, minWidth: 0, gap: Spacing.one },
  emptyStickerSlot: { width: '46%', maxWidth: 184, alignSelf: 'stretch', flexShrink: 0 },
  emptySticker: { position: 'absolute', top: '5%', bottom: '5%', left: 0, right: 0 },
  fragmentInvitation: { gap: Spacing.two, paddingVertical: Spacing.two },
  fragmentInvitationAction: { alignSelf: 'flex-start', marginTop: Spacing.one },
  constellationCornerTop: { position: 'absolute', top: 4, right: 4, width: 132, aspectRatio: 1.5, opacity: 0.42, transform: [{ scaleX: -1 }] },
  constellationCornerBottom: { position: 'absolute', bottom: 4, left: 4, width: 100, aspectRatio: 1.5, opacity: 0.24, transform: [{ rotate: '180deg' }] },
  section: { gap: Spacing.two }, descriptionSection: { maxWidth: 760 }, description: { lineHeight: 25 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.two },
  progressSection: { gap: Spacing.three },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: Spacing.three, columnGap: Spacing.two },
  stat: { flexGrow: 1, flexBasis: 132, gap: 2 },
  statValue: { fontFamily: Typography.literary.fontFamily, fontSize: 26, lineHeight: 32 },
  statValueSmall: { fontFamily: Typography.literary.fontFamily, fontSize: 18, lineHeight: 32 },
  statTotal: { fontSize: 15, color: '#9B97AA' },
  progressTrack: { height: 5, borderRadius: Radii.small, overflow: 'hidden' }, progressFill: { height: '100%' },
  quietNote: { lineHeight: 22, maxWidth: 640 },
  timelineEntry: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two, paddingVertical: Spacing.two, borderBottomWidth: Borders.subtle },
  timelineCopy: { flex: 1, gap: Spacing.one },
  memoryCounts: { flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-between', marginVertical: Spacing.one },
  memoryCountCell: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  memoryCountDivider: { width: 1, alignSelf: 'stretch', marginRight: Spacing.two },
  activeMemory: { color: '#FFDC88', textShadowColor: '#FFB45299', textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 } },
  activeMemoryIcon: { borderRadius: 8, boxShadow: '0 0 9px 1px #FFB45266' },
  phoneDivider: { position: 'absolute', left: 0, top: 4, bottom: 4, marginRight: 0 },
  phoneCountButton: { flex: 1, flexDirection: 'column', flexWrap: 'nowrap', gap: 3, minHeight: 54 },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: '100%' },
  phoneCountValue: { flexShrink: 1, fontSize: 18, lineHeight: 24, fontVariant: ['tabular-nums'] },
  phoneCountLabel: { width: '100%', textAlign: 'center', fontSize: 12, lineHeight: 17 },
  memoryCountButton: { minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: Spacing.one, paddingHorizontal: 2 },
  memoryCountValue: { fontFamily: Typography.literary.fontFamily, fontSize: 21, lineHeight: 25 },
  quotesLoading: { minHeight: 64, justifyContent: 'center' },
  fragmentMark: { width: 4, alignSelf: 'stretch', borderRadius: Radii.small },
  memoryEntry: { borderWidth: Borders.subtle, borderRadius: Radii.medium, padding: Spacing.three, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  memoryText: { flex: 1, minWidth: 0, gap: Spacing.one }, memoryPreview: { fontFamily: Typography.literary.fontFamily, fontSize: 17, lineHeight: 25 },
  collectionActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.three },
  collectionAction: { alignSelf: 'flex-start', paddingVertical: Spacing.two },
  errorState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.five, gap: Spacing.three },
  errorNotice: { position: 'absolute', bottom: Spacing.three, left: Spacing.three, right: Spacing.three, padding: Spacing.three, borderRadius: Radii.medium },
});
