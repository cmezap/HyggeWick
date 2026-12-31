import { useAppViewport } from '@/components/app-viewport';
import { Stack, useFocusEffect, useLocalSearchParams, usePathname, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { deleteManualSession, getManualSessions, groupBookReadingDays, type ManualSession } from '@/features/library/manual-reading-session';
import { ManualReadingLog } from '@/components/manual-reading-log';
import { BookReview } from '@/components/book-review';
import { BookCategoryIcon, BookCategorySheet } from '@/components/book-category-sheet';
import { RelatedAuthorBooks } from '@/components/related-author-books';
import { constellationHeight, ReadingConstellation } from '@/components/reading-constellation';
import { ReadingStateIcon, readingStateOptions } from '@/components/reading-state-icon';
import { Skeleton, SkeletonGroup, SkeletonLine } from '@/components/ui/skeleton';
import { ThemedText } from '@/components/themed-text';
import { BookCover } from '@/components/book-cover';
import { ThemedView } from '@/components/themed-view';
import { ReadingNoteEditor } from '@/components/reading-note-editor';
import { Button, IconButton } from '@/components/ui';
import { SurfaceScheme, useTheme } from '@/hooks/use-theme';
import { cachedBook, forgetBook, rememberBook } from '@/features/library/book-detail-cache';
import { removeImportedDocument } from '@/features/library/document-storage';
import { formatReadingTime, getBookById, getBookReadingTimeByDay, setBookFavorite, setBookReadingState, type Book, type BookReadingTimeDay, type ReadingState } from '@/features/library/book-repository';
import { addFavoriteQuote, deleteFavoriteQuote, getFavoriteQuotes, type FavoriteQuote } from '@/features/library/quote-repository';
import { combineReadingFragments } from '@/features/library/fragment-repository';
import { deleteReadingBookmark, getReadingBookmarks, type ReadingBookmark } from '@/features/library/bookmark-repository';
import { createReadingNote, deleteReadingNote, getReadingNotes, updateReadingNote, type ReadingNote } from '@/features/library/reading-note-repository';
import { deleteReadingHighlight, getReadingHighlights, HIGHLIGHT_COLORS, updateReadingHighlightColor, type ReadingHighlight } from '@/features/library/highlight-repository';
import { openBook as openLibraryBook } from '@/features/library/open-book';
import { deleteBookReadingDay, getBookReadingActivity, type BookReadingDay } from '@/features/profile/profile-repository';
import { Borders, Layout, Radii, Spacing, Typography } from '@/theme';

type DetailSection = 'resumen' | 'actividad' | 'recuerdos' | 'diario';
type MemoryKind = 'Fragmento' | 'Nota' | 'Marcador';
type DiaryRemoval = { key: string; label: string; undoable: boolean; deadline: number };
type DiaryEntry = { session: ManualSession } | { day: BookReadingDay };
const diaryDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
const diaryUndoMs = 5000;
const detailSections = ['resumen', 'actividad', 'diario', 'recuerdos'] as const;
const summaryBanners = [
  require('../../../assets/images/book-summary-moonlit-window.png'),
  require('../../../assets/images/book-summary-observatory.png'),
  require('../../../assets/images/book-summary-magic-portal.png'),
];
const diarySticker = require('../../../assets/images/hyggewick-magic-quill.png');

export default function BookDetailScreen() {
  const { id, imported } = useLocalSearchParams<{ id: string; imported?: string }>();
  return <SurfaceScheme.Provider value="dark"><BookDetail key={id} id={id} imported={imported === 'yes'} /></SurfaceScheme.Provider>;
}

function BookDetail({ id, imported }: { id: string; imported: boolean }) {
  const theme = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const [importNotice, setImportNotice] = useState(false);
  useEffect(() => {
    if (!imported) return;
    setImportNotice(true);
    router.setParams({ imported: undefined });
  }, [imported, router]);
  useEffect(() => {
    if (!importNotice) return;
    const timer = setTimeout(() => setImportNotice(false), 2800);
    return () => clearTimeout(timer);
  }, [importNotice]);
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
  const [initial] = useState(() => cachedBook(id));
  const [book, setBook] = useState<Book | null>(initial?.book ?? null);
  const [deleting, setDeleting] = useState(false);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [savingReadingState, setSavingReadingState] = useState<ReadingState | null>(null);
  const readingStateWrite = useRef(false);
  const [loading, setLoading] = useState(!initial?.details);
  const [error, setError] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<FavoriteQuote[]>(() => initial?.details?.quotes ?? []);
  const [quotesError, setQuotesError] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<ReadingBookmark[]>(() => initial?.details?.bookmarks ?? []);
  const [bookmarksError, setBookmarksError] = useState<string | null>(null);
  const [notes, setNotes] = useState<ReadingNote[]>(() => initial?.details?.notes ?? []);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState<ReadingNote | null>(null);
  const [creatingQuote, setCreatingQuote] = useState(false);
  const [noteEditorVisible, setNoteEditorVisible] = useState(false);
  const [highlights, setHighlights] = useState<ReadingHighlight[]>(() => initial?.details?.highlights ?? []);
  const [highlightsError, setHighlightsError] = useState<string | null>(null);
  const [manualSessions, setManualSessions] = useState<ManualSession[]>(() => initial?.details?.manualSessions ?? []);
  const [readingDays, setReadingDays] = useState<BookReadingDay[]>(() => initial?.details?.readingDays ?? []);
  const [readingTimeDays, setReadingTimeDays] = useState<BookReadingTimeDay[]>(() => initial?.details?.readingTimeDays ?? []);
  const [constellationVisible, setConstellationVisible] = useState(false);
  const [readingTimeError, setReadingTimeError] = useState(false);
  const [activityError, setActivityError] = useState(false);
  const [showFullSynopsis, setShowFullSynopsis] = useState(false);
  const [showFullDiary, setShowFullDiary] = useState(false);
  const [diaryRemovals, setDiaryRemovals] = useState<DiaryRemoval[]>([]);
  const diaryTimers = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; deadline: number }>());
  const diaryWrites = useRef(Promise.resolve());
  const diaryMounted = useRef(false);
  useEffect(() => {
    diaryMounted.current = true;
    return () => { diaryMounted.current = false; };
  }, []);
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

  const recordViewport = ({ nativeEvent }: { nativeEvent: { layout: { height: number } } }) => {
    scrollViewport.current.height = nativeEvent.layout.height;
    updateConstellationVisibility();
  };

  const recordSectionOffset = (section: DetailSection) => (event: { nativeEvent: { layout: { y: number } } }) => {
    sectionOffsets.current[section] = event.nativeEvent.layout.y;
    if (section === 'actividad') updateConstellationVisibility();
  };

  useEffect(() => {
    if (!book || loading || error || activityError || readingTimeError ||
        quotesError || notesError || bookmarksError || highlightsError) return;
    rememberBook(book, { quotes, bookmarks, notes, highlights, readingDays, manualSessions, readingTimeDays });
  }, [book, loading, quotes, bookmarks, notes, highlights, readingDays, manualSessions, readingTimeDays,
    error, activityError, readingTimeError, quotesError, notesError, bookmarksError, highlightsError]);

  useFocusEffect(useCallback(() => {
    let active = true;
    // Retain mounted content and its scroll position during background refreshes.
    const snapshot = cachedBook(id);
    if (snapshot) setBook(snapshot.book);
    setError(null);
    setQuotesError(null);
    setBookmarksError(null);
    setNotesError(null);
    setHighlightsError(null);
    setReadingTimeError(false);
    setActivityError(false);
    void getBookById(id).then(async (result) => {
      if (!active) return;
      setBook(result);
      if (!result) {
        forgetBook(id);
        setError('No se encontró este libro en la biblioteca.');
      } else {
        rememberBook(result);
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
        try { const [timeDays, sessions] = await Promise.all([getBookReadingTimeByDay(result.id), getManualSessions(result.id)]);
          if (active) { setReadingTimeDays(timeDays); setManualSessions(sessions); } }
        catch { if (active) setReadingTimeError(true); }
      }
    }).catch(() => { if (active) setError('No se pudieron cargar los datos del libro.'); })
      .finally(() => { if (active) setLoading(false); });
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
    if (!book || note.page === null) return;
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
    if (!book) throw new Error('No se encontró el libro.');
    if (creatingQuote) {
      const quote = await addFavoriteQuote({ bookId: book.id, text: content });
      setQuotes(current => [quote, ...current]);
      setQuotesError(null);
      setMemoryFilter('Fragmento');
    } else if (editingNote) {
      const updated = await updateReadingNote(editingNote.id, book.id, { title, content });
      setNotes(current => current.map(item => item.id === updated.id ? updated : item));
    } else {
      const note = await createReadingNote({ bookId: book.id, page: null, title, content });
      setNotes(current => [note, ...current]);
      setNotesError(null);
      setMemoryFilter('Nota');
    }
    setShowFullCollection(true);
    setCreatingQuote(false);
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
      const updated = await getBookById(book.id);
      if (updated) setBook(updated);
    } catch {
      setError('No se pudo actualizar el estado de lectura.');
    } finally {
      readingStateWrite.current = false;
      setSavingReadingState(null);
    }
  };

  const hasReadingProgress = Boolean(book && (book.lastOpenedAt || book.currentPage > 1 || book.readingTimeSeconds > 0));
  const showPageProgress = Boolean(book && (book.filePath || book.totalPages));
  const fragments = combineReadingFragments(highlights, quotes);
  const hiddenDiaryEntries = new Set(diaryRemovals.map(item => item.key));
  const diaryDays = groupBookReadingDays(
    readingDays.filter(day => !hiddenDiaryEntries.has('day:' + day.date)),
    manualSessions.filter(session => !hiddenDiaryEntries.has('session:' + session.id)),
  );

  const removeDiaryEntry = ({ key, label, entry }: Pick<DiaryRemoval, 'key' | 'label'> & { entry: DiaryEntry }) => {
    if (diaryTimers.current.has(key)) return;
    const deadline = Date.now() + diaryUndoMs;
    setDiaryRemovals(current => [...current, { key, label, undoable: true, deadline }]);
    const timer = setTimeout(() => {
      if (diaryMounted.current) {
        setDiaryRemovals(current => current.map(item => item.key === key ? { ...item, undoable: false } : item));
      }
      diaryWrites.current = diaryWrites.current.then(async () => {
        try {
          if ('session' in entry) {
            const { session } = entry;
            await deleteManualSession(id, session.id);
            if (diaryMounted.current) setManualSessions(current => current.filter(item => item.id !== session.id));
          } else {
            const { day } = entry;
            await deleteBookReadingDay(id, day);
            if (diaryMounted.current) {
              const deletedPages = new Set(day.pages);
              setReadingDays(current => current.map(item => item.date === day.date
                ? { ...item, pages: item.pages.filter(page => !deletedPages.has(page)) } : item).filter(item => item.pages.length));
            }
          }
          forgetBook(id);
        } catch {
          if (diaryMounted.current) setError('No se pudo eliminar el registro de lectura.');
          return;
        } finally {
          diaryTimers.current.delete(key);
          if (diaryMounted.current) setDiaryRemovals(current => current.filter(item => item.key !== key));
        }
        if (!diaryMounted.current || !('session' in entry)) return;
        try {
          const [updated, timeDays] = await Promise.all([getBookById(id), getBookReadingTimeByDay(id)]);
          if (diaryMounted.current) {
            if (updated) setBook(updated);
            setReadingTimeDays(timeDays);
          }
        } catch {
          if (diaryMounted.current) setReadingTimeError(true);
        }
      });
    }, diaryUndoMs);
    diaryTimers.current.set(key, { timer, deadline });
  };

  const undoDiaryRemoval = (key: string) => {
    const pending = diaryTimers.current.get(key);
    if (!pending || Date.now() >= pending.deadline) return;
    clearTimeout(pending.timer);
    diaryTimers.current.delete(key);
    setDiaryRemovals(current => current.filter(item => item.key !== key));
  };

  const diaryTrash = (label: string, action: () => void) => <IconButton accessibilityLabel={label}
    variant="subtle" onPress={action}
    icon={<SymbolView name={{ ios: 'trash', android: 'delete_outline', web: 'delete_outline' }} size={17} tintColor={theme.textMuted} />} />;
  const constellationPages = diaryDays.filter(day => day.count > 0);
  const hasMemories = fragments.length + notes.length + bookmarks.length > 0;
  const synopsis = book?.description?.trim() ?? '';
  const synopsisLimit = compactSummary ? 190 : 340;
  const synopsisInline = synopsis.replace(/\s+/g, ' ');
  const synopsisPreview = synopsisInline.length > synopsisLimit
    ? synopsisInline.slice(0, synopsisLimit).replace(/\s+\S*$/, '') + '…'
    : synopsisInline;
  const expandableSynopsis = synopsisPreview !== synopsisInline || /\n\s*\n/.test(synopsis);

  const summaryArtwork = (
    <View pointerEvents="none" style={[styles.summaryArtwork, phone ? styles.phoneArtwork : styles.tabletArtwork]}>
      <Image source={summaryBanner} contentFit="cover" contentPosition="left center"
        style={[StyleSheet.absoluteFill, !phone && styles.tabletArtworkZoom]} accessible={false} />
      <LinearGradient colors={[theme.background, `${theme.background}00`, `${theme.background}00`, theme.background]}
        locations={phone ? [0, 0.42, 0.74, 1] : [0, 0.22, 0.86, 1]}
        start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill} />
      <LinearGradient colors={[theme.background, `${theme.background}00`, `${theme.background}00`, theme.background]}
        locations={phone ? [0, 0.18, 0.52, 1] : book && !hasReadingProgress ? [0, 0.1, 0.48, 0.72] : [0, 0.1, 0.72, 1]}
        style={StyleSheet.absoluteFill} />
    </View>
  );
  const lowerSkeleton = loading && <DetailPanelsSkeleton paired={pairedActivity} activityWidth={activityWidth} />;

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
    {(!book && loading) || !contentWidth ? (
      <ScrollView onLayout={recordViewport} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={[styles.content, { width: contentWidth }]}>
          <View style={[styles.summary, phone && styles.phoneSummary]}>
            {summaryArtwork}
            <SkeletonGroup label="Cargando ficha del libro" style={[styles.hero, compactSummary && styles.heroCompact]}>
              <View style={[styles.coverColumn, compactSummary && styles.coverColumnCompact]}>
                <View style={[styles.cover, { aspectRatio: 2 / 3 }]} />
                <View style={styles.summaryIcons}>
                  {[0, 1, 2, 3].map(index => <Skeleton key={index} style={[styles.iconSkeleton, styles.coverAction]} />)}
                </View>
              </View>
              <View style={[styles.heroCopy, compactSummary && styles.heroCopyCompact]}>
                <View style={{ height: styles.title.lineHeight * fontScale, marginTop: styles.title.marginTop }} />
                <SkeletonLine width="68%" height={styles.author.lineHeight} />
                <SkeletonLine width="47%" />
                <View style={styles.primaryActions}>
                  <Skeleton style={{ width: 180, height: Layout.standardTouchTarget }} />
                </View>
                <View style={styles.readingStateActions}>
                  <ThemedText type="smallBold" themeColor="textSecondary">Estado de lectura</ThemedText>
                  <View style={styles.readingStateButtons}>
                    {readingStateOptions.map(({ state }) => <Skeleton key={state} style={styles.iconSkeleton} />)}
                  </View>
                </View>
              </View>
            </SkeletonGroup>
          </View>
          {lowerSkeleton}
        </View>
      </ScrollView>
    ) : book ? <ScrollView ref={scrollRef} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      onLayout={recordViewport}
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
        <View onLayout={recordSectionOffset('resumen')} style={[styles.summary, phone && styles.phoneSummary]}>
          {summaryArtwork}
          <View style={[styles.hero, compactSummary && styles.heroCompact]}>
            <View style={[styles.coverColumn, compactSummary && styles.coverColumnCompact]}>
              <BookCover book={book} style={styles.cover} />
            <View style={[styles.summaryIcons, { backgroundColor: theme.navigation, borderColor: theme.divider }]}>
              <IconButton accessibilityLabel={book.isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos'} variant="subtle" style={styles.coverAction} onPress={() => void toggleFavorite()}
                icon={<SymbolView name={{ ios: book.isFavorite ? 'heart.fill' : 'heart', android: book.isFavorite ? 'favorite' : 'favorite_border', web: book.isFavorite ? 'favorite' : 'favorite_border' }} size={21} tintColor={book.isFavorite ? theme.accentSoft : theme.textSecondary} />} />
              <IconButton accessibilityLabel={book.categoryId === null ? 'Asignar categoría' : 'Cambiar categoría'}
                variant="subtle" style={styles.coverAction} onPress={() => setCategoryPickerOpen(true)}
                icon={<BookCategoryIcon assigned={book.categoryId !== null} size={18} color={theme.textSecondary} />} />
              <IconButton accessibilityLabel="Editar libro" variant="subtle" style={styles.coverAction}
                disabled={deleting} onPress={editBook}
                icon={<SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} size={18} tintColor={theme.textSecondary} />} />
              <IconButton accessibilityLabel="Eliminar libro" variant="subtle" style={styles.coverAction}
                disabled={deleting} accessibilityState={{ busy: deleting }} onPress={confirmDeleteBook}
                icon={<SymbolView name={{ ios: 'trash', android: 'delete_outline', web: 'delete_outline' }} size={18} tintColor={theme.error} />} />
            </View>
            </View>
            <View style={[styles.heroCopy, compactSummary && styles.heroCopyCompact, !phone && styles.heroCopyTablet]}>
              <ThemedText type="title" style={styles.title}>{book.title.replace(/\.pdf$/i, '')}</ThemedText>
              {book.author ? <ThemedText type="subtitle" themeColor="textSecondary" style={styles.author}>{book.author}</ThemedText> : null}
              {book.genre || book.series || book.volumeNumber ? <ThemedText type="small" themeColor="textMuted">{[book.genre, book.series, book.volumeNumber ? `Vol. ${book.volumeNumber}` : null].filter(Boolean).join(' · ')}</ThemedText> : null}
              <View style={styles.primaryActions}>
                <View style={styles.readingButtons}>
                  {!!book.filePath && <Button title={hasReadingProgress ? `Continuar en pág. ${book.currentPage}` : 'Comenzar a leer'} onPress={readBook} icon={<SymbolView name={{ ios: 'book.fill', android: 'menu_book', web: 'menu_book' }} size={18} tintColor={theme.textOnAccent} />} />}
                  <ManualReadingLog bookId={book.id} primary={!book.filePath} onSaved={() => {
                    void getBookById(book.id).then(updated => {
                      if (updated) setBook(updated);
                    }).catch(() => setReadingTimeError(true));
                    void Promise.all([getBookReadingTimeByDay(book.id), getManualSessions(book.id)]).then(([days, sessions]) => {
                      setReadingTimeDays(days);
                      setManualSessions(sessions);
                      setReadingTimeError(false);
                    }).catch(() => setReadingTimeError(true));
                  }} />
                </View>
              </View>
              <View style={styles.readingStateActions}>
                <ThemedText type="smallBold" themeColor="textSecondary">Estado de lectura</ThemedText>
                <View style={[styles.stateSelector, { backgroundColor: theme.navigation, borderColor: theme.divider }]}>
                  {readingStateOptions.map(({ state, label }) => {
                    const selected = state === book.readingState;
                    const saving = savingReadingState === state;
                    return <Pressable key={state} accessibilityRole="button" accessibilityLabel={label}
                      accessibilityState={{ selected, busy: saving, disabled: savingReadingState !== null }}
                      disabled={savingReadingState !== null} onPress={() => void changeReadingState(state)}
                      style={({ pressed }) => [styles.stateOption, selected && { backgroundColor: theme.surfaceSelected },
                        pressed && { opacity: 0.7 }]}>
                      {saving ? <Skeleton style={{ width: 17, height: 17 }} /> :
                        <ReadingStateIcon state={state} color={selected ? theme.accent : theme.textMuted} size={17} />}
                      <ThemedText type={selected ? 'smallBold' : 'small'} themeColor={selected ? 'accent' : 'textSecondary'}>{label}</ThemedText>
                    </Pressable>;
                  })}
                </View>
              </View>
            </View>
          </View>
        </View>

        {synopsis ? <View style={[styles.section, styles.panel, { backgroundColor: theme.navigation, borderColor: theme.divider }]}>
          <View style={styles.sectionHeading}>
            <SymbolView name={{ ios: 'text.book.closed', android: 'auto_stories', web: 'auto_stories' }} size={20} tintColor={theme.accent} />
            <ThemedText type="subtitle" accessibilityRole="header" style={Typography.subtitle}>Sinopsis</ThemedText>
          </View>
          <ThemedText themeColor="textSecondary" style={styles.description}>{showFullSynopsis ? synopsis : synopsisPreview}</ThemedText>
          {expandableSynopsis && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showFullSynopsis }}
            style={styles.inlineAction} onPress={() => setShowFullSynopsis(current => !current)}>
            <ThemedText type="smallBold" themeColor="accentLavender">{showFullSynopsis ? 'Ver menos' : 'Leer sinopsis completa'}</ThemedText>
            <SymbolView name={showFullSynopsis
              ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' }
              : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} size={14} tintColor={theme.accentLavender} />
          </Pressable>}
        </View> : null}

        {loading ? lowerSkeleton : (<>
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
                <ReadingConstellation visible={constellationVisible} days={constellationPages}
                  timeDays={readingTimeDays} viewportWidth={chartViewportWidth} />
              </View>
              {activityError ? <ThemedText type="small" themeColor="error">No se pudo cargar el historial de páginas.</ThemedText> : null}
              {readingTimeError ? <ThemedText type="small" themeColor="error">No se pudo cargar el tiempo de lectura diario.</ThemedText> : null}
              {hasReadingProgress || (!book.filePath && book.totalPages) ? <View style={[styles.progressSection, { borderTopColor: theme.divider }]}>
                <View style={styles.panelHeader}>
                  <View style={styles.sectionHeading}>
                    <SymbolView name={{ ios: 'safari', android: 'explore', web: 'explore' }} size={21}
                      tintColor={theme.accent} accessible={false} />
                    <ThemedText type="subtitle" accessibilityRole="header" style={styles.progressTitle}>Tu recorrido</ThemedText>
                  </View>
                  {showPageProgress && <ThemedText type="smallBold" themeColor="accent">
                    {Math.round(book.readingProgress * 100)} % completado
                  </ThemedText>}
                </View>
                {showPageProgress && <View accessibilityRole="progressbar"
                  accessibilityLabel="Progreso de lectura"
                  accessibilityValue={{ min: 0, max: 100, now: Math.round(book.readingProgress * 100) }}
                  style={[styles.progressTrack, { backgroundColor: theme.progressTrack }]}>
                  <Animated.View style={[styles.progressFill, animatedProgressStyle]}>
                    <LinearGradient colors={['#5B3BCB', '#A76CF2', '#72D2FF', '#FFE2A0']}
                      locations={[0, 0.42, 0.8, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                      style={StyleSheet.absoluteFill} />
                    <LinearGradient colors={['#FFFFFF55', '#FFFFFF00']} style={StyleSheet.absoluteFill} />
                  </Animated.View>
                </View>}
                <View style={styles.progressDetails}>
                  {!!book.filePath && <ThemedText type="small" themeColor="textSecondary">
                    Pág. {book.currentPage}{book.totalPages ? ' de ' + book.totalPages : ''}
                  </ThemedText>}
                  {!book.filePath && !!book.totalPages && <ThemedText type="small" themeColor="textSecondary">
                    {Math.round(book.readingProgress * book.totalPages)} de {book.totalPages} págs.
                  </ThemedText>}
                  <ThemedText type="small" themeColor="textSecondary">
                    {formatReadingTime(book.readingTimeSeconds ?? 0, true)} de lectura
                  </ThemedText>
                  {book.lastOpenedAt && <ThemedText type="small" themeColor="textMuted">
                    Última sesión · {new Date(book.lastOpenedAt).toLocaleDateString('es-CO')}
                  </ThemedText>}
                </View>
              </View> : null}
            </View>

            <View onLayout={recordSectionOffset('diario')} style={[styles.section, styles.panel, pairedActivity && styles.diaryWide, { backgroundColor: theme.navigation, borderColor: theme.divider }]}>
              <ThemedText type="subtitle" accessibilityRole="header" style={Typography.subtitle}>Diario de lectura</ThemedText>
              {(activityError || readingTimeError) && !diaryDays.length ? <ThemedText type="small" themeColor="error">No se pudo cargar el diario.</ThemedText> : diaryDays.length ? <View>
                {diaryDays.slice(0, showFullDiary ? 8 : 3).map((day) => <View key={day.date} style={[styles.timelineEntry, { borderBottomColor: theme.divider }]}>
                  <SymbolView name={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} size={18} tintColor={theme.accentSoft} />
                  <View style={styles.timelineCopy}>
                    <ThemedText type="smallBold">{diaryDate(day.date)}</ThemedText>
                    {day.pages.length > 0 && <View style={styles.diaryRecord}>
                      <ThemedText type="small" themeColor="textMuted" style={styles.timelineCopy}>{day.pages.length} {day.pages.length === 1 ? 'página nueva' : 'páginas nuevas'} · Última: {day.pages[day.pages.length - 1]}</ThemedText>
                      {diaryTrash('Eliminar páginas registradas el ' + diaryDate(day.date), () => removeDiaryEntry({
                        key: 'day:' + day.date, label: 'Páginas del ' + diaryDate(day.date), entry: { day },
                      }))}
                    </View>}
                    {day.sessions.map(session => {
                      const details = [session.start && (session.end ? session.start + '–' + session.end : session.start),
                        formatReadingTime(session.seconds, true), session.pages && session.pages + ' pág.'].filter(Boolean).join(' · ');
                      return <View key={session.id} style={styles.diaryRecord}>
                        <ThemedText type="small" themeColor="textSecondary" style={styles.timelineCopy}>Sesión manual · {details}</ThemedText>
                        {diaryTrash(`Eliminar sesión del ${diaryDate(day.date)}. ${details}`, () => removeDiaryEntry({
                          key: 'session:' + session.id, label: `Sesión del ${diaryDate(day.date)} · ${details}`, entry: { session },
                        }))}
                      </View>;
                    })}
                  </View>
                </View>)}
                {diaryDays.length > 3 ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: showFullDiary }}
                  onPress={() => setShowFullDiary((value) => !value)} style={styles.collectionAction}>
                  <ThemedText type="smallBold" themeColor="accent">{showFullDiary ? 'Mostrar menos' : 'Ver más fechas'}</ThemedText>
                </Pressable> : null}
              </View>
              : <View style={styles.emptyState}>
                <View style={styles.emptyCopy}>
                  <ThemedText type="smallBold">Aún no hay registros</ThemedText>
                  <ThemedText type="small" themeColor="textMuted">Aquí aparecerán las páginas visitadas y las sesiones que registres.</ThemedText>
                </View>
                <View style={styles.emptyStickerSlot}>
                  <Image source={diarySticker} contentFit="contain" style={styles.emptySticker} accessible={false} />
                </View>
              </View>}
            </View>
          </View>

          <View onLayout={recordSectionOffset('recuerdos')} style={[styles.section, styles.panel, { backgroundColor: theme.navigation, borderColor: theme.divider }]}>
            <View style={styles.panelHeader}>
            <ThemedText type="subtitle" accessibilityRole="header" style={Typography.subtitle}>{showFullCollection && hasMemories ? 'Recuerdos' : 'Fragmentos'}</ThemedText>
            <View style={styles.readingStateButtons}>
              <Button title="Nueva frase" size="small" variant="ghost" icon={<SymbolView name={{ ios: 'quote.opening', android: 'format_quote', web: 'format_quote' }} size={16} tintColor={theme.accent} />} onPress={() => {
                setEditingNote(null);
                setCreatingQuote(true);
                setNoteEditorVisible(true);
              }} />
              <Button title="Nueva nota" size="small" variant="ghost" icon={<SymbolView name={{ ios: 'square.and.pencil', android: 'edit_note', web: 'edit_note' }} size={16} tintColor={theme.accent} />} onPress={() => {
                setEditingNote(null);
                setCreatingQuote(false);
                setNoteEditorVisible(true);
              }} />
            </View>
            </View>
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
            {!hasMemories && !quotesError && !highlightsError && !notesError && !bookmarksError &&
              <ThemedText themeColor="textMuted" style={styles.quietNote}>Todavía no hay frases, notas ni marcadores guardados.</ThemedText>}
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
        </>)}
        <BookReview key={book.id} book={book} onSaved={(rating, review) =>
          setBook(current => current && { ...current, rating, review })} />
        {book.author?.trim() ? <RelatedAuthorBooks author={book.author.trim()} authorId={book.openLibraryAuthor ?? null}
          title={book.title} workKey={book.openLibraryWork ?? null} language={book.language} /> : null}
      </View>
    </ScrollView> : <View style={styles.errorState}>
      <ThemedText type="subtitle">No encontramos este libro</ThemedText>
      <ThemedText themeColor="textSecondary">{error ?? 'Vuelve a la Biblioteca e inténtalo de nuevo.'}</ThemedText>
      <Button title="Volver a Biblioteca" onPress={() => router.replace('/library')} />
    </View>}
    {book && noteEditorVisible ? <ReadingNoteEditor visible bookTitle={book.title} page={editingNote?.page ?? null} note={editingNote}
      kind={creatingQuote ? 'quote' : 'note'}
      onClose={() => { setNoteEditorVisible(false); setEditingNote(null); setCreatingQuote(false); }} onSave={saveNoteChanges} /> : null}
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
    {importNotice && <View pointerEvents="none" style={[styles.errorNotice, { backgroundColor: theme.surfaceElevated }]}>
      <ThemedText type="smallBold" accessibilityLiveRegion="polite" themeColor="success">Libro importado</ThemedText>
    </View>}
    {error && book ? <Pressable style={[styles.errorNotice, { backgroundColor: theme.surfaceElevated }]} onPress={() => setError(null)}>
      <ThemedText type="small" themeColor="error">{error} · Cerrar</ThemedText>
    </Pressable> : null}
    <View pointerEvents="box-none" style={styles.diaryUndoDock}>
      {diaryRemovals.filter(item => item.undoable).map(item => <View key={item.key}
        style={[styles.diaryUndoNotice, { backgroundColor: theme.surfaceElevated, borderColor: theme.borderEmphasized }]}>
        <View style={styles.diaryUndoContent}>
          <View style={styles.timelineCopy}>
            <ThemedText type="smallBold" accessibilityLiveRegion="polite">Registro eliminado</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>{item.label}</ThemedText>
          </View>
          <Button title="Deshacer" size="small" variant="ghost" onPress={() => undoDiaryRemoval(item.key)} />
        </View>
        <DiaryUndoCountdown deadline={item.deadline} />
      </View>)}
    </View>
  </ThemedView>;
}

function DiaryUndoCountdown({ deadline }: { deadline: number }) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const remaining = useSharedValue(1);
  const progressStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: remaining.value }] }));

  useEffect(() => {
    const update = () => {
      const duration = Math.max(0, deadline - Date.now());
      remaining.value = duration / diaryUndoMs;
      return duration;
    };
    const duration = update();
    if (reducedMotion) {
      const interval = setInterval(update, 1000);
      return () => clearInterval(interval);
    }
    remaining.value = withTiming(0, { duration, easing: Easing.linear });
    return () => cancelAnimation(remaining);
  }, [deadline, reducedMotion, remaining]);

  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[styles.diaryCountdownTrack, { backgroundColor: theme.progressTrack }]}>
    <Animated.View style={[styles.diaryCountdownFill, progressStyle]}>
      <LinearGradient colors={[theme.accentLavender, theme.accent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
        style={StyleSheet.absoluteFill} />
    </Animated.View>
  </View>;
}

function DetailPanelsSkeleton({ paired, activityWidth }: { paired: boolean; activityWidth: number }) {
  const theme = useTheme();
  const panel = [styles.section, styles.panel, { backgroundColor: theme.navigation, borderColor: theme.divider }];
  return <>
    <View style={[styles.activityGroup, paired && styles.activityGroupWide]}>
      <View style={[panel, { width: activityWidth, backgroundColor: theme.backgroundSecondary }]}>
        <View style={styles.sectionHeading}>
          <SymbolView name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} size={21} tintColor={theme.accent} />
          <ThemedText type="subtitle" accessibilityRole="header" style={Typography.subtitle}>Constelación de lectura</ThemedText>
        </View>
        <Skeleton style={{ height: constellationHeight }} />
        <View style={[styles.progressSection, { borderTopColor: theme.divider }]}>
          <ThemedText type="subtitle" style={styles.progressTitle}>Tu recorrido</ThemedText>
          <Skeleton style={styles.progressTrack} />
          <SkeletonGroup label="Cargando recorrido" style={styles.progressDetails}>
            {[0, 1, 2].map(index => <SkeletonLine key={index} width={82} />)}
          </SkeletonGroup>
        </View>
      </View>
      <View style={[panel, paired && styles.diaryWide]}>
        <ThemedText type="subtitle" accessibilityRole="header" style={Typography.subtitle}>Diario de lectura</ThemedText>
        <SkeletonGroup label="Cargando diario">
          {[0, 1, 2].map(index => <View key={index} style={[styles.timelineEntry, { borderBottomColor: theme.divider }]}>
            <Skeleton style={{ width: 18, height: 18 }} />
            <View style={styles.timelineCopy}>
              <SkeletonLine width="52%" />
              <SkeletonLine width="82%" />
            </View>
          </View>)}
        </SkeletonGroup>
      </View>
    </View>
    <View style={panel}>
      <ThemedText type="subtitle" accessibilityRole="header" style={Typography.subtitle}>Fragmentos</ThemedText>
      <SkeletonGroup label="Cargando fragmentos" style={styles.section}>
        <SkeletonLine height={Typography.body.lineHeight} />
        <SkeletonLine height={Typography.body.lineHeight} width="82%" />
        <SkeletonLine width="38%" />
      </SkeletonGroup>
    </View>
  </>;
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
  summary: { gap: Spacing.four, padding: Spacing.three, overflow: 'visible' },
  phoneSummary: { overflow: 'hidden' },
  summaryArtwork: { position: 'absolute', top: 0, right: 0, height: '100%', aspectRatio: 1.12, maxWidth: '72%', opacity: 0.8, overflow: 'hidden' },
  // Enlarge the entire banner, including its fades, without moving the content below it.
  tabletArtwork: { transformOrigin: '100% 0%', transform: [{ scale: 1.5 }] },
  tabletArtworkZoom: { transform: [{ scale: 1.2 }] },
  phoneArtwork: { height: 306.13, maxHeight: '100%', maxWidth: '93.61%' },
  hero: { minWidth: 0, flexDirection: 'row', alignItems: 'stretch', gap: Spacing.four },
  heroCompact: { flexDirection: 'column', alignItems: 'stretch' },
  coverColumn: { width: 164, flexShrink: 0, justifyContent: 'space-between', gap: Spacing.two },
  coverColumnCompact: { width: 144, alignSelf: 'flex-start' },
  cover: { width: '100%', borderRadius: Radii.medium, flexShrink: 0 },
  coverAction: { flex: 1, minWidth: 0, height: Layout.minimumTouchTarget },
  heroCopy: { flex: 1, minWidth: 0, gap: Spacing.one },
  heroCopyCompact: { flex: 0 },
  heroCopyTablet: { maxWidth: 560 },
  title: { fontFamily: Typography.literary.fontFamily, fontSize: 29, lineHeight: 34, marginTop: 0 },
  author: { fontSize: 17, lineHeight: 22 },
  primaryActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.two },
  iconSkeleton: { width: Layout.standardTouchTarget, height: Layout.standardTouchTarget, borderRadius: Radii.pill },
  summaryIcons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', borderWidth: Borders.subtle, borderRadius: Radii.medium },
  readingButtons: { gap: Spacing.two, alignItems: 'stretch', maxWidth: '100%' },
  readingStateActions: { gap: Spacing.one, marginTop: 'auto', paddingTop: Spacing.two },
  stateSelector: { flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'flex-start', borderWidth: Borders.subtle, borderRadius: Radii.medium, padding: Spacing.half, gap: Spacing.half },
  stateOption: { flexDirection: 'row', alignItems: 'center', minHeight: Layout.minimumTouchTarget, borderRadius: Radii.small, paddingHorizontal: Spacing.two, gap: Spacing.one },
  readingStateButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  panel: { padding: Spacing.three, borderRadius: Radii.large, borderWidth: Borders.subtle },
  activityGroup: { gap: Spacing.three },
  activityGroupWide: { flexDirection: 'row', alignItems: 'stretch' },
  diaryWide: { flex: 1, minWidth: 0 },
  emptyState: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 144 },
  emptyCopy: { flex: 1, minWidth: 0, gap: Spacing.one },
  emptyStickerSlot: { width: '46%', maxWidth: 184, alignSelf: 'stretch', flexShrink: 0 },
  emptySticker: { position: 'absolute', top: '5%', bottom: '5%', left: 0, right: 0 },
  panelHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  constellationCornerTop: { position: 'absolute', top: 4, right: 4, width: 132, aspectRatio: 1.5, opacity: 0.42, transform: [{ scaleX: -1 }] },
  constellationCornerBottom: { position: 'absolute', bottom: 4, left: 4, width: 100, aspectRatio: 1.5, opacity: 0.24, transform: [{ rotate: '180deg' }] },
  section: { gap: Spacing.two },
  description: { lineHeight: 24, maxWidth: 760 },
  inlineAction: { alignSelf: 'flex-start', minHeight: Layout.minimumTouchTarget, flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.two },
  progressSection: { gap: Spacing.two, paddingTop: Spacing.two + Spacing.one, marginTop: Spacing.one, borderTopWidth: Borders.subtle },
  progressTitle: { ...Typography.literary, fontSize: 19, lineHeight: 26 },
  progressDetails: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.three, rowGap: Spacing.one },
  progressTrack: { height: 7, borderRadius: Radii.pill, overflow: 'hidden' }, progressFill: { height: '100%', borderRadius: Radii.pill, overflow: 'hidden' },
  quietNote: { lineHeight: 22, maxWidth: 640 },
  timelineEntry: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two, paddingVertical: Spacing.two, borderBottomWidth: Borders.subtle },
  timelineCopy: { flex: 1, gap: Spacing.one },
  diaryRecord: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  diaryUndoDock: { position: 'absolute', left: Spacing.three, right: Spacing.three, bottom: Spacing.three, alignItems: 'center', gap: Spacing.one },
  diaryUndoNotice: { width: '100%', maxWidth: 480, gap: Spacing.one,
    padding: Spacing.two, paddingLeft: Spacing.three, borderRadius: Radii.medium, borderWidth: Borders.subtle },
  diaryUndoContent: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  diaryCountdownTrack: { height: 4, borderRadius: 2, overflow: 'hidden' },
  diaryCountdownFill: { flex: 1, transformOrigin: 'left center' },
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
  fragmentMark: { width: 4, alignSelf: 'stretch', borderRadius: Radii.small },
  memoryEntry: { borderWidth: Borders.subtle, borderRadius: Radii.medium, padding: Spacing.three, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  memoryText: { flex: 1, minWidth: 0, gap: Spacing.one }, memoryPreview: { fontFamily: Typography.literary.fontFamily, fontSize: 17, lineHeight: 25 },
  collectionActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.three },
  collectionAction: { alignSelf: 'flex-start', paddingVertical: Spacing.two },
  errorState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.five, gap: Spacing.three },
  errorNotice: { position: 'absolute', bottom: Spacing.three, left: Spacing.three, right: Spacing.three, padding: Spacing.three, borderRadius: Radii.medium },
});
